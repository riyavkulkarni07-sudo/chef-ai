// src/services/tts.ts
// Text-to-speech service + STT helper function.
//
// Bug fixes applied:
//  - btoa() replaced with Buffer.from() — btoa() doesn't exist in React Native
//  - playAudioBuffer wraps in Promise resolving in didJustFinish callback
//    (previously returned immediately — all audio overlapped)
//  - Audio.setAudioModeAsync called ONCE in init() — not per utterance
//    (previously added 200-800ms latency before every word)
//  - staysActiveInBackground: true — emergency audio plays when screen dims
//  - speakImmediate cache miss now awaits generateAndPlay()
//  - activeSound tracked so speakEmergency() stops current audio cleanly
//  - prepareForRecording / restoreFromRecording for VoiceEngine coordination
//  - Filename uses Math.random() not Date.now() — avoids collisions on rapid calls

import { Audio } from 'expo-av';
import * as FileSystem from 'expo-file-system';
import { TriggerEngine } from '../engine/TriggerEngine';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;

// ─── TTS Edge Function call ───────────────────────────────────────────────────

async function callTTSEdgeFunction(text: string, userToken: string): Promise<Response> {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/tts`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${userToken}`,
    },
    body: JSON.stringify({ text }),
  });
  if (!res.ok) throw new Error(`TTS Edge Function error: ${res.status}`);
  return res;
}

// ─── STT Edge Function call ───────────────────────────────────────────────────
// Exported — used by VoiceEngine after recording 4 seconds of audio.

export async function callSTTEdgeFunction(
  audioBase64: string,
  userToken: string
): Promise<string> {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/stt`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${userToken}`,
    },
    body: JSON.stringify({
      audio_base64: audioBase64,
      encoding: 'LINEAR16',
      sample_rate: 16000,
    }),
  });
  if (!res.ok) throw new Error(`STT error: ${res.status}`);
  const data = await res.json();
  return data.transcript ?? '';
}

// ─── Pre-bake warnings ────────────────────────────────────────────────────────
// Generated at the start of every high-risk step so audio is ready
// before anything goes wrong. Plays from cache in <50ms.

const HIGH_RISK_PRE_BAKE = [
  'Keep an eye on those.',
  'Stir now — heat down.',
  'Turn the heat down right now.',
  'Give that a stir.',
  'Lower the heat.',
  'Watch it — it is catching.',
];

// ─── TTSService ───────────────────────────────────────────────────────────────

export class TTSService {
  private queue: string[] = [];
  private isPlaying = false;
  private audioCacheMap = new Map<string, ArrayBuffer>();
  private triggerEngine: TriggerEngine | null = null;
  private userToken = '';
  // Tracked so speakEmergency() can stop currently-playing audio
  private activeSound: Audio.Sound | null = null;

  // ── init — call once at session start ────────────────────────────────────────
  init(triggerEngine: TriggerEngine, userToken: string) {
    this.triggerEngine = triggerEngine;
    this.userToken = userToken;

    // Set audio mode ONCE — not per utterance.
    // staysActiveInBackground: true keeps emergency audio alive when screen dims.
    Audio.setAudioModeAsync({
      allowsRecordingIOS: false,
      playsInSilentModeIOS: true,
      staysActiveInBackground: true,
    }).catch(err => console.warn('TTSService: setAudioModeAsync failed', err));
  }

  setToken(token: string) {
    this.userToken = token;
  }

  // ── prepareForRecording ────────────────────────────────────────────────────
  // Called by VoiceEngine before starting a 4-second recording.
  // Switches iOS AVAudioSession from playback to record mode.
  async prepareForRecording(): Promise<void> {
    // Stop any current TTS playback cleanly
    if (this.activeSound) {
      await this.activeSound.stopAsync().catch(() => {});
      await this.activeSound.unloadAsync().catch(() => {});
      this.activeSound = null;
    }
    this.queue = [];
    this.isPlaying = false;

    await Audio.setAudioModeAsync({
      allowsRecordingIOS: true,
      playsInSilentModeIOS: true,
      staysActiveInBackground: true,
    }).catch(err => console.warn('TTSService: prepareForRecording failed', err));
  }

  // ── restoreFromRecording ───────────────────────────────────────────────────
  // Called by VoiceEngine after recording ends. Restores playback mode.
  async restoreFromRecording(): Promise<void> {
    await Audio.setAudioModeAsync({
      allowsRecordingIOS: false,
      playsInSilentModeIOS: true,
      staysActiveInBackground: true,
    }).catch(err => console.warn('TTSService: restoreFromRecording failed', err));
  }

  // ── preBakeHighRiskAudio ───────────────────────────────────────────────────
  // Fires in background at start of every high-risk step.
  // All 6 requests fire in parallel — total time ~400-800ms (one network RTT).
  async preBakeHighRiskAudio(): Promise<void> {
    await Promise.all(
      HIGH_RISK_PRE_BAKE
        .filter(text => !this.audioCacheMap.has(text))
        .map(async text => {
          try {
            const audio = await this.generateAudio(text);
            this.audioCacheMap.set(text, audio);
          } catch { /* fail silently — fallback path exists */ }
        })
    );
  }

  // ── speakImmediate ────────────────────────────────────────────────────────
  // Instant playback — bypasses queue, uses cache if available.
  // Used by FrameAnalyser Layer 1 on-device warnings.
  async speakImmediate(text: string): Promise<void> {
    const cached = this.audioCacheMap.get(text);
    if (cached) {
      await this.playAudioBuffer(cached);
      this.triggerEngine?.notifyAlertSpoken();
      return;
    }
    // Cache miss — generate now (slower but still fires).
    // MUST await so notifyAlertSpoken() fires after playback ends.
    await this.generateAndPlay(text);
  }

  // ── speak ──────────────────────────────────────────────────────────────────
  // Normal queue — step narrations, AI response text.
  speak(text: string): void {
    if (!text || !text.trim()) return;
    this.queue.push(text);
    if (!this.isPlaying) this.playNext();
  }

  // ── speakEmergency ────────────────────────────────────────────────────────
  // Emergency — stops current audio, clears queue, speaks immediately.
  speakEmergency(text: string): void {
    // Stop currently-playing sound so emergency isn't masked
    if (this.activeSound) {
      this.activeSound.stopAsync().catch(() => {});
      this.activeSound.unloadAsync().catch(() => {});
      this.activeSound = null;
    }
    this.queue = [];
    this.isPlaying = false;
    // Fire and forget — emergency must not block
    this.speakImmediate(text).catch(err =>
      console.warn('speakEmergency failed', err)
    );
  }

  clearCache(): void {
    this.audioCacheMap.clear();
  }

  // ── Private ────────────────────────────────────────────────────────────────

  private async playNext(): Promise<void> {
    if (this.queue.length === 0) {
      this.isPlaying = false;
      return;
    }
    this.isPlaying = true;
    const text = this.queue.shift()!;
    await this.generateAndPlay(text);
    this.playNext();
  }

  private async generateAudio(text: string): Promise<ArrayBuffer> {
    const res = await callTTSEdgeFunction(text, this.userToken);
    return res.arrayBuffer();
  }

  private async generateAndPlay(text: string): Promise<void> {
    try {
      const audio = await this.generateAudio(text);
      await this.playAudioBuffer(audio);
      // Arm 20-second post-alert suppression gate AFTER playback ends
      this.triggerEngine?.notifyAlertSpoken();
    } catch (err) {
      console.warn('generateAndPlay error', err);
    }
  }

  // ── playAudioBuffer ────────────────────────────────────────────────────────
  // Writes audio to a temp file and plays it.
  // Returns a Promise that resolves AFTER didJustFinish — never before.
  // This ensures queue items play sequentially, not simultaneously.
  private async playAudioBuffer(buffer: ArrayBuffer): Promise<void> {
    return new Promise<void>(async (resolve) => {
      try {
        const bytes = new Uint8Array(buffer);

        // Chunk conversion to avoid stack overflow on large buffers.
        // Uses Buffer.from — NOT btoa() which doesn't exist in React Native.
        const CHUNK = 8192;
        let binary = '';
        for (let i = 0; i < bytes.byteLength; i += CHUNK) {
          binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
        }
        const base64 = Buffer.from(binary, 'binary').toString('base64');

        // Unique filename — Math.random() avoids collisions on rapid calls
        const filename = `chefai_tts_${Math.random().toString(36).slice(2)}.mp3`;
        const path = (FileSystem.cacheDirectory ?? '') + filename;

        await FileSystem.writeAsStringAsync(path, base64, {
          encoding: FileSystem.EncodingType.Base64,
        });

        const { sound } = await Audio.Sound.createAsync(
          { uri: path },
          { shouldPlay: true }
        );
        this.activeSound = sound;

        sound.setOnPlaybackStatusUpdate(async (status) => {
          if (status.isLoaded && status.didJustFinish) {
            this.activeSound = null;
            await sound.unloadAsync().catch(() => {});
            await FileSystem.deleteAsync(path, { idempotent: true }).catch(() => {});
            resolve(); // ← resolves HERE, after audio finishes playing
          }
        });
      } catch (err) {
        console.warn('playAudioBuffer error', err);
        resolve(); // always resolve so queue doesn't hang
      }
    });
  }
}