// src/engine/TimerEngine.ts
// Manages step timers, ingredient entry watching, and idle pulses.
// Claude decides what happens — timers only signal when to check.
//
// Bug fixes applied:
//  - clearAll() calls frameAnalyser.resetEntryWatch() — polling rate returns
//    to normal between steps (previously stayed fast for entire session)
//  - startStep() guards against undefined step — crash prevented

import { TriggerEngine } from './TriggerEngine';
import type { FrameAnalyser } from './FrameAnalyser';
import type { TTSService } from '../services/tts';
import type { Camera } from 'react-native-vision-camera';
import type { RecipeStep } from '../types';

export class TimerEngine {
  private stepTimer:          NodeJS.Timeout | null = null;
  private warningTimer:       NodeJS.Timeout | null = null;
  private idleTimer:          NodeJS.Timeout | null = null;
  private entryWatchInterval: NodeJS.Timeout | null = null;
  private entryHardCap:       NodeJS.Timeout | null = null;

  private triggerEngine = TriggerEngine.getInstance();
  private camera:        Camera | null = null;
  private frameAnalyser: FrameAnalyser | null = null;
  private ttsService:    TTSService | null = null;

  init(camera: Camera, frameAnalyser: FrameAnalyser, ttsService: TTSService): void {
    this.camera = camera;
    this.frameAnalyser = frameAnalyser;
    this.ttsService = ttsService;
  }

  // ── startStep ──────────────────────────────────────────────────────────────
  // Called when a new step begins (on session_start and after proceed_to_next).
  // Guards against undefined step — possible if Claude returns recipe_steps: [].

  startStep(step: RecipeStep, onSpeak: (text: string) => void): void {
    if (!step) {
      console.error('TimerEngine.startStep: called with undefined step');
      return;
    }

    this.clearAll();
    onSpeak(step.text); // narrate step via TTS — no API call

    // Pre-bake high-risk audio in background so it's ready before anything goes wrong
    if (step.is_high_risk) {
      this.ttsService?.preBakeHighRiskAudio();
    }

    if (step.has_ingredient_entry) {
      // Wait for visual confirmation before starting timer
      this.watchForIngredientEntry(step, onSpeak);
    } else {
      this.startStepTimer(step, onSpeak);
    }
  }

  // ── onIngredientConfirmed ──────────────────────────────────────────────────
  // Called by cooking-session when API returns entry_confirmed: true.
  // Clears the entry watch loop and starts the step timer from THIS exact moment.

  onIngredientConfirmed(
    step: RecipeStep,
    onSpeak: (text: string) => void
  ): void {
    if (this.entryWatchInterval) {
      clearInterval(this.entryWatchInterval);
      this.entryWatchInterval = null;
      this.frameAnalyser?.setEntryWatchMode(false);
    }
    if (this.entryHardCap) {
      clearTimeout(this.entryHardCap);
      this.entryHardCap = null;
    }
    this.startStepTimer(step, onSpeak);
  }

  // ── clearAll ───────────────────────────────────────────────────────────────
  // Cancels all timers. Called between steps and on session teardown.
  // Also resets FrameAnalyser entry watch mode — polling rate returns to normal.

  clearAll(): void {
    [this.stepTimer, this.warningTimer, this.entryHardCap].forEach(t => {
      if (t) clearTimeout(t);
    });
    [this.idleTimer, this.entryWatchInterval].forEach(t => {
      if (t) clearInterval(t);
    });
    this.stepTimer = this.warningTimer = this.idleTimer =
    this.entryWatchInterval = this.entryHardCap = null;

    // Reset FrameAnalyser polling rate — without this, it stays at 2s
    // (entry watch speed) for the rest of the session after any ingredient step
    this.frameAnalyser?.resetEntryWatch();
  }

  // ── Private ────────────────────────────────────────────────────────────────

  private watchForIngredientEntry(
    step: RecipeStep,
    onSpeak: (text: string) => void
  ): void {
    this.frameAnalyser?.setEntryWatchMode(true);

    // Poll every 8 seconds — is ingredient in pan yet?
    this.entryWatchInterval = setInterval(async () => {
      if (!this.frameAnalyser) return;
      const frame = await this.frameAnalyser.captureFrame();
      this.triggerEngine.enqueue({
        type: 'ingredient_entry_check',
        priority: 'timer',
        frame,
        ingredient: step.next_ingredient,
      });
      // When API returns entry_confirmed: true, cooking-session calls
      // onIngredientConfirmed() which clears this interval and starts the timer
    }, 8000);

    // Hard cap: if ingredient not seen in 3 minutes, start timer anyway
    this.entryHardCap = setTimeout(() => {
      if (this.entryWatchInterval) {
        clearInterval(this.entryWatchInterval);
        this.entryWatchInterval = null;
        this.frameAnalyser?.setEntryWatchMode(false);
        this.startStepTimer(step, onSpeak);
      }
    }, 180000);
  }

  private startStepTimer(
    step: RecipeStep,
    onSpeak: (text: string) => void
  ): void {
    if (step.duration_seconds && step.duration_seconds > 0) {
      // T-30 warning — only when step is long enough
      if (step.duration_seconds > 30) {
        this.warningTimer = setTimeout(() => {
          onSpeak(step.warning_text || '30 seconds — keep an eye on it');
        }, (step.duration_seconds - 30) * 1000);
      }

      // T-0: fire step_transition_check for ALL timed steps.
      // Claude looks at the food and decides — never advances on time alone.
      this.stepTimer = setTimeout(async () => {
        const frame = await this.frameAnalyser?.captureFrame();
        this.triggerEngine.enqueue({
          type: 'step_transition_check',
          priority: 'timer',
          frame,
        });
      }, step.duration_seconds * 1000);
    }
    // Steps with no duration_seconds (prep/action steps) advance via
    // action_state_check responses — no stepTimer for these.

    // Idle pulse — check every 45s (20s for high-risk steps)
    const interval = step.is_high_risk ? 20000 : 45000;
    this.idleTimer = setInterval(async () => {
      // Skip camera work during standby — saves battery
      if (this.triggerEngine.isStandby()) return;
      const frame = await this.frameAnalyser?.captureFrame();
      this.triggerEngine.enqueue({
        type: 'idle_pulse',
        priority: 'timer',
        frame,
      });
    }, interval);
  }
}