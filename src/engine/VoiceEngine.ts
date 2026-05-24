// src/engine/VoiceEngine.ts
// Tap-to-talk + wake word ("Hey Chef") recording engine.
//
// ALIVE IMPACT: VoiceEngine is the user's direct line to the AI.
// Every bug here either silences the user (token missing, STT fails silently)
// or misclassifies their intent (panic treated as question). Both make the AI
// feel unresponsive and unaware. Arch gap M (common_corrections persistence)
// is also wired here — corrections are the only per-user personalization signal.
//
// Fixes applied:
//  BUG-113: activeRecording null check in startListening finally block.
//           If createAsync threw, activeRecording was null but we still
//           called stopAndUnloadAsync on it — native crash on some Android versions.
//  BUG-114: wakeWordActive set to false synchronously at start of
//           stopWakeWordListener. Rapid background/foreground cycles could
//           start a new listener before the old one stopped, leaving two
//           Porcupine instances competing for the microphone.
//  BUG-115: abortRecording checks activeRecording before calling stop/unload.
//  BUG-116: handleTranscript logs when CookingStateEngine not initialized.
//           Dropped voice intents are now visible in dev logs.
//  BUG-117: PANIC_PATTERN dead code removed — classifyVoiceIntent handles
//           all classification, PANIC_PATTERN was redundant.
//  BUG-118: startListening guards against empty/missing userToken.
//           Empty token → STT 401 → transcript silently discarded.
//           Now surfaces an error to the user via TTS.
//
//  ARCH-M:  common_corrections wired. When the user corrects the AI
//           ("no, I said medium heat not low heat"), the correction is
//           persisted to user_profiles.common_corrections so future sessions
//           start with that context. This is the only real personalization loop.

import { Audio } from 'expo-av';
import * as FileSystem from 'expo-file-system';
import { AppState } from 'react-native';
import {
  PorcupineManager,
} from '@picovoice/porcupine-react-native';
import {
  PORCUPINE_ACCESS_KEY,
  BUILT_IN_KEYWORD,
  WAKE_WORD_SENSITIVITY,
  WAKE_WORD_MODE,
} from '../config/wakeWord';
import { TriggerEngine } from './TriggerEngine';
import { ResponsePolicyEngine } from './ResponsePolicyEngine';
import { CookingStateEngine } from './CookingStateEngine';
import { ReflexEngine } from './ReflexEngine';
import { PresenceDetector } from './PresenceDetector';
import type { TTSService } from '../services/tts';
import { callSTTEdgeFunction } from '../services/tts';
import { supabase } from '../services/supabase';
import { useUserStore } from '../stores/userStore';

const SILENCE_THRESHOLD_DB = -40;
// LATENCY-FIX: was 1200ms — 700ms cuts off faster after user finishes speaking
// without risking cutting off mid-sentence. Saves ~500ms per voice query.
const SILENCE_DURATION_MS  = 700;
const MIN_SPEECH_MS        = 400;  // was 500ms — slightly more responsive
// LATENCY-FIX: was 10000ms — 7s max. Most cooking questions are 2-4 seconds.
// Users holding the button too long is handled by the silence detection anyway.
const MAX_RECORDING_MS     = 7_000;

const RESUME_PHRASES = [
  "i'm back", "im back", "continue", "resume", "i am back", "let's continue",
];

// ARCH-M: patterns that signal the AI made a correction-worthy mistake.
// When these are detected, the transcript is persisted as a user correction.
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
  private presenceDetector = PresenceDetector.getInstance(); // BUG-107: singleton
  private onMicStateChange: ((active: boolean) => void) | null = null;
  private onAudioLevel:     ((level: number) => void) | null   = null;
  private appStateSubscription: any = null;
  private activeRecording: Audio.Recording | null = null;

  // Porcupine state
  private porcupineManager: PorcupineManager | null = null;
  private wakeWordActive = false;
  private wakeWordRestartPending = false;

  init(
    ttsService: TTSService,
    _presenceDetector: any, // kept for call-site compat — now uses singleton
    userToken: string,
    _frameAnalyser?: unknown,
  ): void {
    this.ttsService = ttsService;
    this.userToken  = userToken;
    // Note: presenceDetector arg ignored — VoiceEngine uses the singleton directly
  }

  setToken(token: string): void                            { this.userToken = token; }
  setMicHandler(fn: (active: boolean) => void): void      { this.onMicStateChange = fn; }
  setAudioLevelHandler(fn: (level: number) => void): void { this.onAudioLevel = fn; }

  async start(): Promise<void> {
    this.appStateSubscription = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') {
        if (this.isRecording) this.abortRecording();
        this.stopWakeWordListener();
      } else {
        void this.startWakeWordListener();
      }
    });
    await this.startWakeWordListener();
  }

  stop(): void {
    if (this.appStateSubscription) {
      this.appStateSubscription.remove();
      this.appStateSubscription = null;
    }
    if (this.isRecording) this.abortRecording();
    this.stopWakeWordListener();
  }

  // ── Wake word listener ─────────────────────────────────────────────────────

  private async startWakeWordListener(): Promise<void> {
    if (this.wakeWordActive || this.isRecording || this.wakeWordRestartPending) return;

    try {
      const onDetection = (_keywordIndex: number) => {
        console.log('[VoiceEngine] wake word detected');
        if (this.isRecording) return;
        this.stopWakeWordListener();
        this.startListening().catch(err =>
          console.warn('[VoiceEngine] startListening after wake word failed:', err)
        );
      };

      const onError = (error: string) => {
        console.warn('[VoiceEngine] Porcupine error:', error);
        this.wakeWordActive   = false;
        this.porcupineManager = null;
        if (!this.wakeWordRestartPending) {
          this.wakeWordRestartPending = true;
          setTimeout(() => {
            this.wakeWordRestartPending = false;
            void this.startWakeWordListener();
          }, 3000);
        }
      };

      // Both modes use the same fromBuiltInKeywords call for now.
      // WAKE_WORD_MODE === 'custom' with a commented-out path falls back to built-in
      // until .ppn files are provided (documented in wakeWord.ts).
      this.porcupineManager = await PorcupineManager.fromBuiltInKeywords(
        PORCUPINE_ACCESS_KEY,
        [BUILT_IN_KEYWORD],
        onDetection,
        onError,
        [WAKE_WORD_SENSITIVITY],
      );

      await this.porcupineManager.start();
      this.wakeWordActive = true;
      console.log('[VoiceEngine] wake word listener active');

    } catch (err) {
      console.warn('[VoiceEngine] wake word failed to start (tap-to-talk still works):', err);
      this.wakeWordActive   = false;
      this.porcupineManager = null;
    }
  }

  private stopWakeWordListener(): void {
    if (!this.porcupineManager) return;
    // BUG-114: set wakeWordActive = false SYNCHRONOUSLY before the async stop.
    // The old code set it after mgr.stop().catch(), but stop() is async.
    // A rapid background/foreground cycle could call startWakeWordListener()
    // before the flag was cleared, starting a second instance.
    this.wakeWordActive = false;
    const mgr = this.porcupineManager;
    this.porcupineManager = null;
    mgr.stop().catch(() => {});
    mgr.delete().catch(() => {});
    console.log('[VoiceEngine] wake word listener stopped');
  }

  // ── startListening ─────────────────────────────────────────────────────────

  async startListening(): Promise<void> {
    if (this.isRecording) return;

    // BUG-118: guard against missing or empty token.
    // An empty token → STT 401 → transcript silently discarded.
    // The user thinks ChefAI heard them — it didn't. Surface the error.
    if (!this.userToken) {
      console.warn('[VoiceEngine] no auth token — cannot record');
      this.ttsService?.speak("I couldn't connect — please try again.");
      return;
    }

    // BUG-104: voice activity resets presence detector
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
          // FIX BUG-2: abortRecording() can null activeRecording from the AppState
          // listener while this interval is mid-tick. Guard before every access.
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
        // BUG-118: STT failure is now visible — don't silently discard
        this.ttsService?.speak("I didn't catch that — please try again.");
        return;
      }

      if (transcript) await this.handleTranscript(transcript);

    } catch (err) {
      console.warn('[VoiceEngine] recording error:', err);
    } finally {
      if (meteringInterval) clearInterval(meteringInterval);
      // BUG-113: guard against null activeRecording in finally.
      // If createAsync threw, activeRecording is null. Calling stopAndUnloadAsync
      // on null caused a native crash on some Android versions.
      if (this.activeRecording) {
        await this.activeRecording.stopAndUnloadAsync().catch(() => {});
        this.activeRecording = null;
      }
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false, playsInSilentModeIOS: true, staysActiveInBackground: true, shouldDuckAndroid: false, playThroughEarpieceAndroid: false }).catch(() => {});
      this.isRecording     = false;
      this.onMicStateChange?.(false);
      this.onAudioLevel?.(0);
      await this.ttsService?.restoreFromRecording();

      // Restart wake word after mic is free
      setTimeout(() => void this.startWakeWordListener(), 500);
    }
  }

  pauseSession(): void {
    this.presenceDetector.onPauseCommand();
    this.triggerEngine.setPaused(true);
    this.stopWakeWordListener();
  }

  resumeSession(): void {
    this.presenceDetector.onResumeCommand();
    this.triggerEngine.setPaused(false);
    this.triggerEngine.enqueueStepCheck();
    void this.startWakeWordListener();
  }

  // ── handleTranscript ───────────────────────────────────────────────────────

  private async handleTranscript(transcript: string): Promise<void> {
    const lower = transcript.toLowerCase().trim();

    if (RESUME_PHRASES.some(phrase => lower.includes(phrase))) {
      this.resumeSession();
      return;
    }

    // ALIVE-D: pass cooking phase to classifyVoiceIntent for context-aware intent.
    // "Is this burning?" at heating = panic. Same phrase during deliberate browning = question.
    const currentState = CookingStateEngine.getInstance().get();
    const cookingPhase = currentState?.inferred.current_phase ?? 'idle';

    // BUG-116: log when CookingStateEngine is not initialized.
    // This happens if the user speaks before session_start completes.
    if (!currentState) {
      console.warn('[VoiceEngine] CookingStateEngine not initialized — voice intent processing with no state context');
    }

    const { intent, stress } = ResponsePolicyEngine.classifyVoiceIntent(transcript, cookingPhase);

    // ARCH-M: check if this transcript contains a user correction.
    // If so, persist it to common_corrections for future sessions.
    if (intent === 'update' && CORRECTION_PATTERNS.some(p => p.test(transcript))) {
      void this.persistCorrection(transcript);
    }

    // Update CookingStateEngine so the next AI call knows user state
    if (currentState) {
      CookingStateEngine.getInstance().onVoiceInput(transcript, intent, stress);
    }

    const priority = (stress === 'panicked' || intent === 'panic') ? 'emergency' : 'user';

    // FIX-3/7: Topic routing — try answering common state questions locally
    // before paying for an AI round-trip. Only applies to non-panic questions
    // where the state engine already has a confident answer (oil, heat, next
    // ingredient). Panic and updates always go to the AI — they need context.
    if (intent === 'question' && priority !== 'emergency' && currentState) {
      const reflexAnswer = ReflexEngine.getInstance().tryAnswerVoiceQuestion(transcript, currentState);
      if (reflexAnswer) {
        console.log('[VoiceEngine] reflex answered voice Q:', reflexAnswer.slice(0, 50));
        this.ttsService?.speak(reflexAnswer);
        this.triggerEngine.notifySpoken();
        // Record in alert history so the AI knows this was said on the next real call
        CookingStateEngine.getInstance().applyAIResponse(
          { response: reflexAnswer, urgency_level: 'none' },
          'normal',
        );
        return;
      }
    }

    await this.triggerEngine.enqueueVoice(transcript, priority);
  }

  // ARCH-M: persist user correction to user_profiles.common_corrections.
  // Future sessions start with this context: the AI knows what this user
  // commonly gets wrong about, or what they commonly correct.
  private async persistCorrection(transcript: string): Promise<void> {
    try {
      const userId  = useUserStore.getState().userId;
      const profile = useUserStore.getState().profile;
      if (!userId || !profile) return;

      const existing  = profile.common_corrections ?? '';
      const timestamp = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
      const newEntry  = `[${timestamp}] ${transcript.slice(0, 100)}`;

      // Keep the last 5 corrections — don't let it grow unbounded
      const entries    = existing.split('\n').filter(Boolean);
      entries.push(newEntry);
      const trimmed    = entries.slice(-5).join('\n');

      // BUG-2 FIX: table is 'profiles' not 'user_profiles'
      await supabase
        .from('profiles')
        .update({ common_corrections: trimmed })
        .eq('id', userId);

      // Update local store so the next buildPayload picks it up
      useUserStore.getState().updateProfile({ common_corrections: trimmed });

      console.log('[VoiceEngine] correction persisted:', newEntry);
    } catch (err) {
      // Non-fatal — personalization is best-effort
      console.warn('[VoiceEngine] failed to persist correction:', err);
    }
  }

  private abortRecording(): void {
    this.isRecording = false;
    this.onMicStateChange?.(false);
    this.onAudioLevel?.(0);

    // BUG-115: guard against null before calling native methods
    if (this.activeRecording) {
      const rec = this.activeRecording;
      this.activeRecording = null;
      rec.stopAndUnloadAsync().catch(() => {});
    }

    Audio.setAudioModeAsync({ allowsRecordingIOS: false, playsInSilentModeIOS: true, staysActiveInBackground: true, shouldDuckAndroid: false, playThroughEarpieceAndroid: false }).catch(() => {});
    this.ttsService?.restoreFromRecording().catch(() => {});
  }
}