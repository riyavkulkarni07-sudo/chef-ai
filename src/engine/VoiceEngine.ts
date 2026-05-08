// src/engine/VoiceEngine.ts
// Wake word detection (Porcupine on-device) + recording (expo-av) +
// transcription (Google Cloud STT via Edge Function) + transcript routing.
//
// Flow:
//   Porcupine detects "Hey Chef" → record 4 seconds → STT → handleTranscript()
//   Porcupine detects "pause"    → PresenceDetector.onPauseCommand()
//                                  + TriggerEngine.setPaused(true)
//
// Bug fixes:
//  - STT fully implemented (was completely missing — voice queries were dead)
//  - Audio session coordination with TTS (prepareForRecording / restoreFromRecording)
//  - Recording and TTS can't run simultaneously on iOS AVAudioSession

import { Audio } from 'expo-av';
import * as FileSystem from 'expo-file-system';
import { AppState } from 'react-native';
import { TriggerEngine } from './TriggerEngine';
import type { PresenceDetector } from './PresenceDetector';
import type { TTSService } from '../services/tts';
import { callSTTEdgeFunction } from '../services/tts';

// Resume phrases — matched case-insensitively
const RESUME_PHRASES = [
  "i'm back", "im back", "continue", "resume", "i am back", "let's continue",
];

// Panic words — trigger emergency regardless of pause/standby state
const PANIC_PATTERN = /\b(burning|smoke|fire|help|overflowing)\b/;

export class VoiceEngine {
  private isRecording = false;
  private userToken = '';
  private ttsService: TTSService | null = null;
  private presenceDetector: PresenceDetector | null = null;
  private triggerEngine = TriggerEngine.getInstance();
  private onMicStateChange: ((active: boolean) => void) | null = null;
  private appStateSubscription: any = null;
  // Porcupine manager — initialised in start()
  private porcupineManager: any = null;

  init(
    ttsService: TTSService,
    presenceDetector: PresenceDetector,
    userToken: string
  ): void {
    this.ttsService = ttsService;
    this.presenceDetector = presenceDetector;
    this.userToken = userToken;
  }

  setToken(token: string): void {
    this.userToken = token;
  }

  setMicHandler(fn: (active: boolean) => void): void {
    this.onMicStateChange = fn;
  }

  // ── start ──────────────────────────────────────────────────────────────────
  // Initialises Porcupine wake word detection and AppState listener.
  // Called after mic permission is granted.

  async start(): Promise<void> {
    // AppState: stop recording if app backgrounds mid-recording
    this.appStateSubscription = AppState.addEventListener(
      'change',
      (state) => {
        if (state !== 'active' && this.isRecording) {
          this.abortRecording();
        }
      }
    );

    await this.initialisePorcupine();
  }

  stop(): void {
    if (this.appStateSubscription) {
      this.appStateSubscription.remove();
      this.appStateSubscription = null;
    }
    this.porcupineManager?.delete?.();
    this.porcupineManager = null;
    if (this.isRecording) this.abortRecording();
  }

  // ── Porcupine init ─────────────────────────────────────────────────────────
  // Loads .ppn files from assets and starts listening for wake words.
  // Two keywords: "Hey Chef" (index 0) and "pause" (index 1).

  private async initialisePorcupine(): Promise<void> {
    try {
      // Dynamic require so the import doesn't crash on simulators without audio
      const { PorcupineManager } = require('@picovoice/porcupine-react-native');
      const { Platform } = require('react-native');

      const accessKey = process.env.EXPO_PUBLIC_PICOVOICE_ACCESS_KEY ?? '';

      // .ppn files must be in the assets/ folder.
      // Exact filenames depend on the version downloaded from console.picovoice.ai.
      // Update these paths if your filenames differ.
      const heyChefKeyword = Platform.OS === 'ios'
        ? { label: 'Hey Chef', filePath: 'Hey-Chef_en_ios_v3_0_0.ppn' }
        : { label: 'Hey Chef', filePath: 'Hey-Chef_en_android_v3_0_0.ppn' };

      const pauseKeyword = Platform.OS === 'ios'
        ? { label: 'pause', filePath: 'pause_en_ios_v3_0_0.ppn' }
        : { label: 'pause', filePath: 'pause_en_android_v3_0_0.ppn' };

      this.porcupineManager = await PorcupineManager.fromKeywordFiles(
        accessKey,
        [heyChefKeyword, pauseKeyword],
        (keywordIndex: number) => {
          if (keywordIndex === 0) {
            // "Hey Chef" detected
            this.handleWakeWord();
          } else if (keywordIndex === 1) {
            // "pause" detected
            this.onPauseKeyword();
          }
        },
        (err: Error) => {
          console.warn('Porcupine error:', err);
        }
      );

      await this.porcupineManager.start();
    } catch (err) {
      console.warn('VoiceEngine: Porcupine init failed', err);
      // Non-fatal — app works without voice in this case
    }
  }

  // ── handleWakeWord ─────────────────────────────────────────────────────────
  // Fires when "Hey Chef" is detected. Records 4 seconds, transcribes, routes.

  private async handleWakeWord(): Promise<void> {
    if (this.isRecording) return; // prevent overlapping recordings
    this.isRecording = true;
    this.onMicStateChange?.(true);

    // Coordinate with TTS: stop playback, switch to recording mode
    await this.ttsService?.prepareForRecording();

    let recording: Audio.Recording | null = null;

    try {
      await Audio.setAudioModeAsync({ allowsRecordingIOS: true });

      const { recording: rec } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      recording = rec;

      // Record for exactly 4 seconds
      await new Promise<void>(resolve => setTimeout(resolve, 4000));

      await recording.stopAndUnloadAsync();

      const uri = recording.getURI();
      if (!uri) return;

      // Read as base64
      const audioBase64 = await FileSystem.readAsStringAsync(uri, {
        encoding: FileSystem.EncodingType.Base64,
      });

      // Delete audio file immediately — never persist audio to disk
      await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});

      // Transcribe via Google Cloud STT
      let transcript = '';
      try {
        transcript = await callSTTEdgeFunction(audioBase64, this.userToken);
      } catch (err) {
        console.warn('VoiceEngine: STT failed', err);
      }

      if (transcript) this.handleTranscript(transcript);

    } catch (err) {
      console.warn('VoiceEngine: recording error', err);
    } finally {
      this.isRecording = false;
      this.onMicStateChange?.(false);
      // Restore TTS audio session
      await this.ttsService?.restoreFromRecording();
    }
  }

  // ── handleTranscript ───────────────────────────────────────────────────────
  // Routes the transcribed text to the correct handler.

  private handleTranscript(transcript: string): void {
    const lower = transcript.toLowerCase().trim();

    // Panic words — always bypass all gates, even if paused
    if (PANIC_PATTERN.test(lower)) {
      this.triggerEngine.enqueue({ type: 'emergency', priority: 'emergency' });
      return;
    }

    // Resume detection — single canonical path
    if (RESUME_PHRASES.some(phrase => lower.includes(phrase))) {
      this.handleResume();
      return;
    }

    // All other voice queries
    this.triggerEngine.enqueue({
      type: 'voice',
      priority: 'user',
      transcript,
    });
  }

  // ── handleResume ───────────────────────────────────────────────────────────
  // Symmetric with onPauseKeyword — both systems updated together.

  private handleResume(): void {
    // 1. Update PresenceDetector state (occupied → active)
    this.presenceDetector?.onResumeCommand();
    // 2. Clear isPaused in TriggerEngine — missing this was the original bug
    this.triggerEngine.setPaused(false);
    // 3. Fire resume trigger — succeeds because isPaused is now false
    this.triggerEngine.enqueue({
      type: 'resume_from_pause',
      priority: 'user',
    });
  }

  // ── onPauseKeyword ─────────────────────────────────────────────────────────
  // Called when Porcupine detects "pause" keyword (keywordIndex === 1).

  private onPauseKeyword(): void {
    this.presenceDetector?.onPauseCommand();
    this.triggerEngine.setPaused(true);
  }

  // ── abortRecording ─────────────────────────────────────────────────────────
  // Called if app backgrounds mid-recording. Cleans up safely.

  private abortRecording(): void {
    this.isRecording = false;
    this.onMicStateChange?.(false);
    this.ttsService?.restoreFromRecording().catch(() => {});
  }
}