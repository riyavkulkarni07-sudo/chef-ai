// src/engine/VoiceEngine.ts
// Tap-to-talk recording engine + STT.
//
// WAKE WORD: On-device "Hey Chef" detection runs in WakeWordEngine.ts using
// three ONNX models (openWakeWord). WakeWordEngine pauses its AudioRecord
// before calling startListening() so there is no mic contention. Manual mic
// presses should also call wakeWordEngine.pause() before startListening().
//
// ALIVE IMPACT: VoiceEngine is the user's direct line to the AI. A bug here
// either silences the user (token missing, STT fails silently) or misclassifies
// their intent (panic treated as question).
//
// Behaviour preserved from previous revision:
//  - empty/missing token guard (surfaces an error via TTS instead of silent 401)
//  - null activeRecording guards in the finally / abort paths
//  - common_corrections persistence (ARCH-M)

import { Audio } from 'expo-av';
import * as FileSystem from 'expo-file-system';
import { AppState } from 'react-native';
import { TriggerEngine } from './TriggerEngine';
import { ResponsePolicyEngine } from './ResponsePolicyEngine';
import { CookingStateEngine } from './CookingStateEngine';
import { PresenceDetector } from './PresenceDetector';
import type { TTSService } from '../services/tts';
import { callSTTEdgeFunction } from '../services/tts';
import { supabase } from '../services/supabase';
import { useUserStore } from '../stores/userStore';

const SILENCE_THRESHOLD_DB = -40;
// LATENCY-FIX: 700ms cuts off faster after the user finishes speaking
// without risking cutting off mid-sentence.
const SILENCE_DURATION_MS  = 700;
const MIN_SPEECH_MS        = 400;
// LATENCY-FIX: 7s max. Most cooking questions are 2-4 seconds.
const MAX_RECORDING_MS     = 7_000;

const RESUME_PHRASES = [
  "i'm back", "im back", "continue", "resume", "i am back", "let's continue",
];

// ARCH-M: patterns that signal the AI made a correction-worthy mistake.
const CORRECTION_PATTERNS = [
  /\b(no[,.]?\s+(i said|i meant|not|that'?s wrong))\b/i,
  /\b(wrong[,.]?\s+(i said|i meant|it'?s))\b/i,
  /\b(actually[,.]?\s+i (said|meant|did|wanted))\b/i,
  /\b(not (that|low|high|medium)[,.]?\s+i meant)\b/i,
];

export class VoiceEngine {
  private isRecording      = false;
  private userToken        = '';
  private ttsService:       TTSService | null       = null;
  private triggerEngine    = TriggerEngine.getInstance();
  private presenceDetector = PresenceDetector.getInstance();
  private onMicStateChange: ((active: boolean) => void) | null = null;
  private onAudioLevel:     ((level: number) => void) | null   = null;
  private appStateSubscription: any = null;
  private activeRecording: Audio.Recording | null = null;

  init(
    ttsService: TTSService,
    _presenceDetector: any, // kept for call-site compat — uses the singleton
    userToken: string,
    _frameAnalyser?: unknown,
  ): void {
    this.ttsService = ttsService;
    this.userToken  = userToken;
  }

  setToken(token: string): void                            { this.userToken = token; }
  setMicHandler(fn: (active: boolean) => void): void      { this.onMicStateChange = fn; }
  setAudioLevelHandler(fn: (level: number) => void): void { this.onAudioLevel = fn; }

  async start(): Promise<void> {
    // Abort any in-progress recording when app backgrounds.
    // WakeWordEngine handles its own background/foreground lifecycle separately.
    this.appStateSubscription = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active' && this.isRecording) {
        this.abortRecording();
      }
    });
  }

  stop(): void {
    if (this.appStateSubscription) {
      this.appStateSubscription.remove();
      this.appStateSubscription = null;
    }
    if (this.isRecording) this.abortRecording();
  }

  // ── startListening ─────────────────────────────────────────────────────────

  async startListening(): Promise<void> {
    if (this.isRecording) return;

    // Guard against missing or empty token — an empty token → STT 401 →
    // transcript silently discarded. Surface the error to the user instead.
    if (!this.userToken) {
      console.warn('[VoiceEngine] no auth token — cannot record');
      this.ttsService?.speak("I couldn't connect — please try again.");
      return;
    }

    // Voice activity resets the presence detector — the user is clearly here.
    this.presenceDetector.onVoiceActivity();

    this.isRecording = true;
    this.onMicStateChange?.(true);
    await this.ttsService?.prepareForRecording();

    let meteringInterval: ReturnType<typeof setInterval> | null = null;

    try {
      await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true, staysActiveInBackground: true, shouldDuckAndroid: true, playThroughEarpieceAndroid: false });

      const { recording } = await Audio.Recording.createAsync({
        ...Audio.RecordingOptionsPresets.HIGH_QUALITY,
        isMeteringEnabled: true,
      });

      this.activeRecording = recording;

      const recordingStartMs = Date.now();
      let speechStartMs:  number | null = null;
      let silenceStartMs: number | null = null;
      let speechDetected = false;
      let shouldStop     = false;
      let shouldSubmit   = false;
      let isPolling      = false;

      await new Promise<void>((resolve) => {
        meteringInterval = setInterval(async () => {
          // abortRecording() can null activeRecording from the AppState listener
          // mid-tick. Guard before every access.
          if (shouldStop || isPolling || !this.activeRecording) { resolve(); return; }
          isPolling = true;

          try {
            const status = await this.activeRecording?.getStatusAsync();
            if (!status || !status.isRecording) { resolve(); return; }

            const db         = status.metering ?? -160;
            const normalized = Math.max(0, Math.min(1, (db + 60) / 60));
            this.onAudioLevel?.(normalized);

            const now     = Date.now();
            const totalMs = now - recordingStartMs;

            if (db > SILENCE_THRESHOLD_DB) {
              if (!speechDetected) { speechDetected = true; speechStartMs = now; }
              silenceStartMs = null;
            } else {
              if (!silenceStartMs) silenceStartMs = now;
              const silenceDuration = now - (silenceStartMs ?? now);
              if (speechDetected && silenceDuration >= SILENCE_DURATION_MS) {
                const speechDuration = speechStartMs && silenceStartMs
                  ? silenceStartMs - speechStartMs : 0;
                shouldSubmit = speechDuration >= MIN_SPEECH_MS;
                shouldStop   = true;
                resolve();
                return;
              }
            }

            if (totalMs >= MAX_RECORDING_MS) {
              shouldSubmit = speechDetected;
              shouldStop   = true;
              resolve();
            }
          } finally {
            isPolling = false;
          }
        }, 100);
      });

      if (meteringInterval) { clearInterval(meteringInterval); meteringInterval = null; }

      await this.activeRecording.stopAndUnloadAsync();
      const uri = this.activeRecording.getURI();
      this.activeRecording = null;

      if (!shouldSubmit || !uri) return;

      const audioBase64 = await FileSystem.readAsStringAsync(uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});

      let transcript = '';
      try {
        transcript = await callSTTEdgeFunction(audioBase64, this.userToken);
      } catch (err) {
        console.warn('[VoiceEngine] STT failed:', err);
        // STT failure is visible — don't silently discard.
        this.ttsService?.speak("I didn't catch that — please try again.");
        return;
      }

      if (transcript) await this.handleTranscript(transcript);

    } catch (err) {
      console.warn('[VoiceEngine] recording error:', err);
    } finally {
      if (meteringInterval) clearInterval(meteringInterval);
      // Guard against null activeRecording in finally. If createAsync threw,
      // activeRecording is null; calling stopAndUnloadAsync on null crashes
      // on some Android versions.
      if (this.activeRecording) {
        await this.activeRecording.stopAndUnloadAsync().catch(() => {});
        this.activeRecording = null;
      }
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false, playsInSilentModeIOS: true, staysActiveInBackground: true, shouldDuckAndroid: false, playThroughEarpieceAndroid: false }).catch(() => {});
      this.isRecording     = false;
      this.onMicStateChange?.(false);
      this.onAudioLevel?.(0);
      await this.ttsService?.restoreFromRecording();
    }
  }

  pauseSession(): void {
    this.presenceDetector.onPauseCommand();
    this.triggerEngine.setPaused(true);
  }

  resumeSession(): void {
    this.presenceDetector.onResumeCommand();
    this.triggerEngine.setPaused(false);
    this.triggerEngine.enqueueStepCheck();
  }

  // ── handleTranscript ───────────────────────────────────────────────────────

  private async handleTranscript(transcript: string): Promise<void> {
    const lower = transcript.toLowerCase().trim();

    if (RESUME_PHRASES.some(phrase => lower.includes(phrase))) {
      this.resumeSession();
      return;
    }

    // Pass cooking phase to classifyVoiceIntent for context-aware intent.
    const currentState = CookingStateEngine.getInstance().get();
    const cookingPhase = currentState?.inferred.current_phase ?? 'idle';

    if (!currentState) {
      console.warn('[VoiceEngine] CookingStateEngine not initialized — voice intent processing with no state context');
    }

    const { intent, stress } = ResponsePolicyEngine.classifyVoiceIntent(transcript, cookingPhase);

    // ARCH-M: persist a user correction for future sessions.
    if (intent === 'update' && CORRECTION_PATTERNS.some(p => p.test(transcript))) {
      void this.persistCorrection(transcript);
    }

    if (currentState) {
      CookingStateEngine.getInstance().onVoiceInput(transcript, intent, stress);
    }

    const priority = (stress === 'panicked' || intent === 'panic') ? 'emergency' : 'user';
    await this.triggerEngine.enqueueVoice(transcript, priority);
  }

  // ARCH-M: persist user correction to the profile.
  private async persistCorrection(transcript: string): Promise<void> {
    try {
      const userId  = useUserStore.getState().userId;
      const profile = useUserStore.getState().profile;
      if (!userId || !profile) return;

      const existing  = profile.common_corrections ?? '';
      const timestamp = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
      const newEntry  = `[${timestamp}] ${transcript.slice(0, 100)}`;

      const entries    = existing.split('\n').filter(Boolean);
      entries.push(newEntry);
      const trimmed    = entries.slice(-5).join('\n');

      await supabase
        .from('profiles')
        .update({ common_corrections: trimmed })
        .eq('id', userId);

      useUserStore.getState().updateProfile({ common_corrections: trimmed });

      console.log('[VoiceEngine] correction persisted:', newEntry);
    } catch (err) {
      console.warn('[VoiceEngine] failed to persist correction:', err);
    }
  }

  private abortRecording(): void {
    this.isRecording = false;
    this.onMicStateChange?.(false);
    this.onAudioLevel?.(0);

    if (this.activeRecording) {
      const rec = this.activeRecording;
      this.activeRecording = null;
      rec.stopAndUnloadAsync().catch(() => {});
    }

    Audio.setAudioModeAsync({ allowsRecordingIOS: false, playsInSilentModeIOS: true, staysActiveInBackground: true, shouldDuckAndroid: false, playThroughEarpieceAndroid: false }).catch(() => {});
    this.ttsService?.restoreFromRecording().catch(() => {});
  }
}