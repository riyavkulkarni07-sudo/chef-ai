// src/services/tts.ts
// Text-to-speech service + STT helper.
//
// Fixes in this revision:
//  FIX-H4: cacheAudio() now called inside generateAudio() — every fetch result
//           is cached. Alert phrases like "Lower the heat" no longer re-fetch
//           on repeat. Cache hit rate goes from 0% to meaningful.
//  FIX-C3: setSpeakingHandler(fn) added. Fires true when playback starts,
//           false when it ends. cooking-session.tsx wires this to voiceState
//           so the orb waveform animation actually triggers while AI speaks.
//  FIX-L1: require('react-native') inside callSTTEdgeFunction removed.
//           Platform now imported at top of file.

import { Audio } from 'expo-av';
import * as FileSystem from 'expo-file-system'; // used for voice recording cleanup
import { Platform } from 'react-native';
import { TriggerEngine } from '../engine/TriggerEngine';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;

// ─── Pure JS base64 encoder ───────────────────────────────────────────────────

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let result = '';
  const len  = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < len ? bytes[i + 1] : 0;
    const b2 = i + 2 < len ? bytes[i + 2] : 0;
    result += B64[b0 >> 2];
    result += B64[((b0 & 3) << 4) | (b1 >> 4)];
    result += i + 1 < len ? B64[((b1 & 15) << 2) | (b2 >> 6)] : '=';
    result += i + 2 < len ? B64[b2 & 63] : '=';
  }
  return result;
}

// ─── TTS Edge Function ────────────────────────────────────────────────────────

// LATENCY-FIX: was 12s — if TTS takes 12s in a cooking session the user
// has moved on. 6s is the practical ceiling for acceptable TTS latency.
const TTS_TIMEOUT_MS = 6_000;

async function callTTSEdgeFunction(text: string, userToken: string): Promise<Response> {
  if (!SUPABASE_URL) throw new Error('TTS: EXPO_PUBLIC_SUPABASE_URL is not set');

  const controller = new AbortController();
  const timeout    = setTimeout(() => {
    controller.abort();
    console.warn('[TTSService] TTS timed out after', TTS_TIMEOUT_MS / 1000, 's');
  }, TTS_TIMEOUT_MS);

  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/tts`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${userToken}` },
      body:    JSON.stringify({ text }),
      signal:  controller.signal,
    });
    if (!res.ok) throw new Error(`TTS error: ${res.status}`);
    return res;
  } finally {
    clearTimeout(timeout);
  }
}

// ─── STT Edge Function ────────────────────────────────────────────────────────

export async function callSTTEdgeFunction(
  audioBase64: string,
  userToken:   string,
): Promise<string> {
  if (!SUPABASE_URL) throw new Error('STT: EXPO_PUBLIC_SUPABASE_URL is not set');

  const res = await fetch(`${SUPABASE_URL}/functions/v1/stt`, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${userToken}` },
    body:    JSON.stringify({ audio_base64: audioBase64, platform: Platform.OS }),
  });
  if (!res.ok) throw new Error(`STT error: ${res.status}`);
  const data = await res.json();
  return data.transcript ?? '';
}

// ─── TTSService ───────────────────────────────────────────────────────────────

const CACHE_MAX = 20;

export class TTSService {
  private queue:        string[] = [];
  private isPlaying     = false;
  private triggerEngine: TriggerEngine | null = null;
  private userToken     = '';
  private activeSound:  Audio.Sound | null = null;
  // BUG-F FIX: track the temp file path alongside the sound so playAudioBuffer
  // can delete it if the 30s safety timeout fires before didJustFinish.
  private activeTempPath: string | null = null;

  // B4 FIX: monotonic playback epoch. Incremented whenever playback is forcibly
  // superseded (speakImmediate / speakEmergency / prepareForRecording). Any
  // in-flight generate-then-play whose captured epoch no longer matches is
  // discarded instead of played, so a queued streamed sentence whose TTS fetch
  // was still in flight can never start playing OVER a higher-priority emergency
  // (the bug that caused overlapping audio on the most critical messages).
  private playEpoch = 0;

  private audioCache = new Map<string, ArrayBuffer>(); // LRU — insertion order

  // FIX-C3: fires true when audio starts, false when it ends
  // Drives voice orb speaking animation and label in cooking-session.tsx
  private onSpeakingChange: ((isSpeaking: boolean) => void) | null = null;

  init(triggerEngine: TriggerEngine, userToken: string): void {
    this.triggerEngine = triggerEngine;
    this.userToken     = userToken;
    Audio.setAudioModeAsync({ allowsRecordingIOS: false, playsInSilentModeIOS: true, staysActiveInBackground: true, shouldDuckAndroid: false, playThroughEarpieceAndroid: false })
      .catch(err => console.warn('[TTSService] setAudioModeAsync:', err));
  }

  setToken(token: string): void { this.userToken = token; }

  // FIX-C3: wire from cooking-session after init
  setSpeakingHandler(fn: (isSpeaking: boolean) => void): void {
    this.onSpeakingChange = fn;
  }

  async prepareForRecording(): Promise<void> {
    this.playEpoch++;   // B4: supersede any in-flight playback when mic takes over
    if (this.activeSound) {
      const s = this.activeSound; this.activeSound = null;
      await s.stopAsync().catch(() => {});
      await s.unloadAsync().catch(() => {});
    }
    if (this.activeTempPath) {
      const p = this.activeTempPath; this.activeTempPath = null;
      await FileSystem.deleteAsync(p, { idempotent: true }).catch(() => {});
    }
    this.queue     = [];
    this.isPlaying = false;
    this.onSpeakingChange?.(false);
    await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true, staysActiveInBackground: true, shouldDuckAndroid: true, playThroughEarpieceAndroid: false })
      .catch(err => console.warn('[TTSService] prepareForRecording:', err));
  }

  async restoreFromRecording(): Promise<void> {
    await Audio.setAudioModeAsync({ allowsRecordingIOS: false, playsInSilentModeIOS: true, staysActiveInBackground: true, shouldDuckAndroid: false, playThroughEarpieceAndroid: false })
      .catch(err => console.warn('[TTSService] restoreFromRecording:', err));
  }

  // FIX BUG-10: pre-fetch and cache the most common emergency phrases so
  // speakEmergency() can play instantly from cache instead of waiting on a
  // network round-trip when the user's oil is already smoking.
  async preBakeHighRiskAudio(): Promise<void> {
    const PHRASES = [
      'Turn the heat down right now.',
      'Move the pan off the burner.',
      'Lower the heat immediately.',
      'Turn it off — remove the pan.',
    ];
    for (const phrase of PHRASES) {
      if (this.audioCache.has(phrase)) continue;
      try {
        await this.generateAudio(phrase); // generateAudio caches automatically (FIX-H4)
        console.log('[TTSService] pre-baked:', phrase.slice(0, 30));
      } catch (err) {
        console.warn('[TTSService] preBake failed for phrase:', phrase, err);
      }
    }
  }

  async speakImmediate(text: string): Promise<void> {
    // BUG-3 FIX: speakImmediate is documented to "interrupt current playback".
    // Previously it did not — it called playAudioBuffer/generateAndPlayImmediate
    // without stopping the active sound first, causing overlapping audio and a
    // leaked Audio.Sound whose stale status callback could null the new sound.
    // Stop + unload the current sound and clear the queue first, mirroring
    // speakEmergency(). Used by alert/warn and visual_recovery responses.
    // B4 FIX: bump the epoch FIRST so any in-flight queued generate-then-play is
    // invalidated and cannot start playing on top of this one.
    const epoch = ++this.playEpoch;
    if (this.activeSound) {
      const s = this.activeSound; this.activeSound = null;
      await s.stopAsync().catch(() => {});
      await s.unloadAsync().catch(() => {});
    }
    if (this.activeTempPath) {
      const p = this.activeTempPath; this.activeTempPath = null;
      await FileSystem.deleteAsync(p, { idempotent: true }).catch(() => {});
    }
    this.queue     = [];
    this.isPlaying = false;
    this.onSpeakingChange?.(false);

    // If another immediate/emergency superseded us during the awaits above, stop.
    if (epoch !== this.playEpoch) return;

    const cached = this.audioCache.get(text);
    if (cached) {
      await this.playAudioBuffer(cached);
      this.triggerEngine?.notifyAlertSpoken();
      return;
    }
    await this.generateAndPlayImmediate(text);
  }

  speak(text: string): void {
    if (!text?.trim()) return;
    this.queue.push(text);
    if (!this.isPlaying) void this.playNext();
  }

  async speakEmergency(text: string): Promise<void> {
    this.playEpoch++;   // B4: supersede any in-flight playback immediately
    if (this.activeSound) {
      const s = this.activeSound; this.activeSound = null;
      await s.stopAsync().catch(() => {});
      await s.unloadAsync().catch(() => {});
    }
    if (this.activeTempPath) {
      const p = this.activeTempPath; this.activeTempPath = null;
      await FileSystem.deleteAsync(p, { idempotent: true }).catch(() => {});
    }
    this.queue     = [];
    this.isPlaying = false;
    this.onSpeakingChange?.(false);
    await this.speakImmediate(text);
  }

  clearCache(): void { this.audioCache.clear(); }

  // ── Private ────────────────────────────────────────────────────────────────

  private async playNext(): Promise<void> {
    if (this.queue.length === 0) { this.isPlaying = false; return; }
    this.isPlaying = true;
    const text = this.queue.shift()!;
    try {
      await this.generateAndPlay(text);
    } catch (err) {
      console.warn('[TTSService] playNext failed:', err);
    }
    void this.playNext();
  }

  // FIX-H4: cache the buffer immediately after fetching
  private async generateAudio(text: string): Promise<ArrayBuffer> {
    const res    = await callTTSEdgeFunction(text, this.userToken);
    const buffer = await res.arrayBuffer();
    this.cacheAudio(text, buffer);  // ← was never called before this fix
    return buffer;
  }

  private async generateAndPlay(text: string): Promise<void> {
    const epoch = this.playEpoch;
    const audio = await this.generateAudio(text);
    // B4: if a higher-priority speakImmediate/speakEmergency ran while this
    // queued sentence's audio was being fetched, drop it — do not play over them.
    if (epoch !== this.playEpoch) return;
    await this.playAudioBuffer(audio);
    this.triggerEngine?.notifySpoken();
  }

  private async generateAndPlayImmediate(text: string): Promise<void> {
    const epoch = this.playEpoch;
    try {
      const audio = await this.generateAudio(text);
      // B4: superseded by a newer immediate/emergency during the fetch — drop.
      if (epoch !== this.playEpoch) return;
      await this.playAudioBuffer(audio);
      this.triggerEngine?.notifyAlertSpoken();
    } catch (err) {
      console.warn('[TTSService] generateAndPlayImmediate failed:', err);
    }
  }

  private async playAudioBuffer(buffer: ArrayBuffer): Promise<void> {
    const playPromise    = this.doPlayBuffer(buffer);
    const timeoutPromise = new Promise<void>(r => setTimeout(() => {
      console.warn('[TTSService] safety timeout — resolving');
      r();
    }, 30_000));
    await Promise.race([playPromise, timeoutPromise]);
    // BUG-F FIX: if the safety timeout won the race, the sound and temp file
    // inside doPlayBuffer are still alive. Clean them up here so we don't leak
    // disk space or hold an active Audio.Sound instance.
    if (this.activeSound) {
      const s = this.activeSound;
      this.activeSound = null;
      this.onSpeakingChange?.(false);
      await s.stopAsync().catch(() => {});
      await s.unloadAsync().catch(() => {});
    }
    // activeTempPath is always null now (data URI path has no temp file)
    this.activeTempPath = null;
  }

  private async doPlayBuffer(buffer: ArrayBuffer): Promise<void> {
    const epoch  = this.playEpoch;
    const bytes  = new Uint8Array(buffer);
    const base64 = uint8ArrayToBase64(bytes);

    // LATENCY-FIX: play directly from a data URI instead of writing to disk.
    // Previously: writeAsStringAsync → createAsync(path) added 200-500ms of
    // disk I/O before audio could start. Data URIs load from memory — instant.
    // Expo AV supports data URIs via createAsync since SDK 49.
    const dataUri = `data:audio/mp3;base64,${base64}`;

    const { sound } = await Audio.Sound.createAsync({ uri: dataUri }, { shouldPlay: true });

    // B4: if playback was superseded while the sound was loading, discard it
    // immediately instead of letting it play over (and orphan the reference of)
    // the newer sound.
    if (epoch !== this.playEpoch) {
      await sound.stopAsync().catch(() => {});
      await sound.unloadAsync().catch(() => {});
      return;
    }

    this.activeSound    = sound;
    this.activeTempPath = null; // no temp file — nothing to clean up

    // FIX-C3: notify speaking started — voice orb shows waveform
    this.onSpeakingChange?.(true);

    await new Promise<void>((resolve) => {
      sound.setOnPlaybackStatusUpdate(async (status) => {
        if (status.isLoaded && status.didJustFinish) {
          this.activeSound = null;
          // FIX-C3: notify speaking ended — voice orb returns to idle
          this.onSpeakingChange?.(false);
          await sound.unloadAsync().catch(() => {});
          resolve();
        }
      });
    });
  }

  private cacheAudio(text: string, buffer: ArrayBuffer): void {
    if (this.audioCache.size >= CACHE_MAX) {
      const oldest = this.audioCache.keys().next().value;
      if (oldest) this.audioCache.delete(oldest);
    }
    this.audioCache.set(text, buffer);
  }
}