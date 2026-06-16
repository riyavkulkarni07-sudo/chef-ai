// src/engine/TimerEngine.ts
// Manages step timers, ingredient entry watching, and idle pulses.
//
// ALIVE IMPACT: TimerEngine decides when the AI checks in during a step.
// If ingredient-entry polling fires too fast (faster than the cooldown),
// half the checks are silently dropped. If the warning timer fires for
// the wrong step, the user gets a confusing "30 seconds" warning mid-step.
// Fixing these makes the AI feel correctly timed and aware.
//
// Fixes applied:
//  BUG-108: _camera param documented and removed from signature.
//           FrameAnalyser owns all frame capture. Call-site updated.
//  BUG-109/BUG-20: entryWatchInterval must be > the ingredient_entry_check
//           cooldown in TriggerEngine (currently 3_000ms) or polls get dropped.
//           Current value is ENTRY_WATCH_INTERVAL_MS = 3_500ms, firing 500ms
//           after the cooldown expires so every check lands. (Earlier revisions
//           used 8_000ms then 10_500ms against a 10_000ms cooldown; both stale now.)
//  BUG-110: warningTimer now captures currentStepId at startStep() time.
//           If the step advances before the 30s warning fires, the callback
//           checks whether the step is still current and skips if stale.
//  BUG-111: entryHardCap callback checks entryWatchInterval !== null before
//           calling startStepTimer. Race: if onIngredientConfirmed fires at
//           t=179s, it clears entryWatchInterval. Hard cap at t=180s then
//           called startStepTimer a second time → two timers, two idle pulses.
//  BUG-112: clearAll() before init() logs a dev warning instead of silently
//           calling undefined methods.

import { TriggerEngine } from './TriggerEngine';
import type { FrameAnalyser } from './FrameAnalyser';
import type { TTSService } from '../services/tts';
import { ReflexEngine } from './ReflexEngine';
import type { RecipeStep } from '../types';

// BUG-109 (updated): interval must be > cooldown. ingredient_entry_check
// cooldown is 3000ms (TriggerEngine COOLDOWNS), so 3500ms fires 500ms after
// the cooldown expires — every poll lands. Previous value of 10500ms was
// correct for the old 10000ms cooldown but wasted 7s per poll after the
// cooldown was tightened to 3000ms.
const ENTRY_WATCH_INTERVAL_MS = 3_500;
const ENTRY_HARD_CAP_MS       = 180_000;

export class TimerEngine {
  private stepTimer:          ReturnType<typeof setTimeout>  | null = null;
  private warningTimer:       ReturnType<typeof setTimeout>  | null = null;
  // Mid-cook reassurance ping for long waits (>2 min): fires once at the
  // halfway point so the cook knows the app is still watching.
  private midCheckTimer:      ReturnType<typeof setTimeout>  | null = null;
  private entryHardCap:       ReturnType<typeof setTimeout>  | null = null;
  private idleTimer:          ReturnType<typeof setInterval> | null = null;
  private entryWatchInterval: ReturnType<typeof setInterval> | null = null;

  // BUG-110: track current step identity to guard stale timer callbacks
  private currentStepIndex = -1;

  private triggerEngine = TriggerEngine.getInstance();
  private frameAnalyser: FrameAnalyser | null = null;
  private ttsService:    TTSService | null    = null;
  private initialized    = false;

  // BUG-108: _camera accepted but ignored — FrameAnalyser owns frame capture.
  // The parameter is kept so cooking-session.tsx doesn't need a call-site change,
  // but it is explicitly unnamed (_) to signal it's intentionally unused.
  init(_camera: unknown, frameAnalyser: FrameAnalyser, ttsService: TTSService): void {
    this.frameAnalyser = frameAnalyser;
    this.ttsService    = ttsService;
    this.initialized   = true;
  }

  startStep(step: RecipeStep, onSpeak: (text: string) => void): void {
    if (!step) {
      console.error('[TimerEngine] startStep: called with undefined step');
      return;
    }

    this.clearAll();

    // BUG-110: capture current step identity
    // Warning timer will check this before speaking
    this.currentStepIndex++;
    const thisStepIndex = this.currentStepIndex;

    if (step.is_high_risk) {
      this.ttsService?.preBakeHighRiskAudio();
    }

    if (step.has_ingredient_entry) {
      this.watchForIngredientEntry(step, onSpeak, thisStepIndex);
    } else {
      this.startStepTimer(step, onSpeak, thisStepIndex);
    }
  }

  onIngredientConfirmed(
    step: RecipeStep,
    onSpeak: (text: string) => void,
  ): void {
    // BUG-111 + L1: exactly one of {confirmation, hard-cap} may start the step
    // timer. The hard cap already self-guards (it bails if the watch was cleared);
    // this guards the REVERSE race — a confirmation arriving just AFTER the hard
    // cap fired and already started the timer. We capture whether an entry watch
    // was still active, clear it, and only start the step timer if it was — so a
    // late confirmation (or a spurious one for a step with no entry watch, whose
    // timer is already running) cannot start a second timer + duplicate idle pulse.
    const wasWatching = this.entryWatchInterval !== null;
    if (this.entryWatchInterval) {
      clearInterval(this.entryWatchInterval);
      this.entryWatchInterval = null;
      this.frameAnalyser?.setEntryWatchMode(false);
    }
    if (this.entryHardCap) {
      clearTimeout(this.entryHardCap);
      this.entryHardCap = null;
    }
    if (wasWatching) {
      this.startStepTimer(step, onSpeak, this.currentStepIndex);
    }
  }

  clearAll(): void {
    if (this.stepTimer)    { clearTimeout(this.stepTimer);       this.stepTimer    = null; }
    if (this.warningTimer) { clearTimeout(this.warningTimer);    this.warningTimer = null; }
    if (this.midCheckTimer){ clearTimeout(this.midCheckTimer);   this.midCheckTimer = null; }
    if (this.entryHardCap) { clearTimeout(this.entryHardCap);   this.entryHardCap = null; }
    if (this.idleTimer)    { clearInterval(this.idleTimer);      this.idleTimer    = null; }
    if (this.entryWatchInterval) {
      clearInterval(this.entryWatchInterval);
      this.entryWatchInterval = null;
    }
    // BUG-112: only call resetEntryWatch if we're initialized
    if (this.initialized) {
      this.frameAnalyser?.resetEntryWatch();
    } else {
      console.warn('[TimerEngine] clearAll called before init — frameAnalyser not available');
    }
  }

  private watchForIngredientEntry(
    step: RecipeStep,
    onSpeak: (text: string) => void,
    stepIndex: number,
  ): void {
    this.frameAnalyser?.setEntryWatchMode(true);

    // BUG-109/BUG-20: ENTRY_WATCH_INTERVAL_MS (3_500ms) > ingredient_entry_check
    // cooldown (3_000ms), so every poll lands instead of being dropped. (The old
    // comment here referenced 10_500ms, which was stale after the cooldown was
    // tightened to 3_000ms.)
    this.entryWatchInterval = setInterval(async () => {
      if (!this.frameAnalyser) return;
      const frame = await this.frameAnalyser.captureFrame();
      this.triggerEngine.enqueue({
        type:        'ingredient_entry_check',
        priority:    'timer',
        frame,
        ingredient:  step.next_ingredient ?? undefined,
        enqueued_at: Date.now(),
      });
    }, ENTRY_WATCH_INTERVAL_MS);

    this.entryHardCap = setTimeout(() => {
      // BUG-111: only proceed if entry watch is still running.
      // If onIngredientConfirmed already cleared it, don't double-start the timer.
      if (!this.entryWatchInterval) return;

      clearInterval(this.entryWatchInterval);
      this.entryWatchInterval = null;
      this.frameAnalyser?.setEntryWatchMode(false);
      this.entryHardCap = null;

      // Hard cap hit — move on to step timer regardless
      this.startStepTimer(step, onSpeak, stepIndex);
    }, ENTRY_HARD_CAP_MS);
  }

  private startStepTimer(
    step: RecipeStep,
    onSpeak: (text: string) => void,
    stepIndex: number,
  ): void {
    if (step.duration_seconds && step.duration_seconds > 0) {
      if (step.duration_seconds > 30) {
        // BUG-110: 30-second warning only fires if this step is still current.
        // Previously fired for the previous step if the user advanced early.
        this.warningTimer = setTimeout(() => {
          // Guard: only speak if we're still on the same step
          if (this.currentStepIndex !== stepIndex) {
            console.log('[TimerEngine] warningTimer: step advanced, skipping stale warning');
            return;
          }
          onSpeak(step.warning_text || '30 seconds — keep an eye on it');
        }, (step.duration_seconds - 30) * 1000);
      }

      // Mid-cook reassurance: for waits longer than 2 minutes, check in once at
      // the halfway point so the cook knows the app is still watching. This is
      // separate from the opening heads-up (spoken by announceStep) and the 30s
      // warning above — together they give a beginning / middle / end rhythm.
      // Stale-guarded like the other timers (skips if the step already advanced).
      const dur = step.duration_seconds;
      if (dur > 120) {
        this.midCheckTimer = setTimeout(() => {
          if (this.currentStepIndex !== stepIndex) {
            console.log('[TimerEngine] midCheckTimer: step advanced, skipping stale reassurance');
            return;
          }
          const remainingMin = Math.max(1, Math.round((dur / 2) / 60));
          onSpeak(`Still going — about ${remainingMin} ${remainingMin === 1 ? 'minute' : 'minutes'} left. I'm keeping watch.`);
        }, (dur / 2) * 1000);
      }

      this.stepTimer = setTimeout(() => {
        // Guard: only enqueue if still on this step
        if (this.currentStepIndex !== stepIndex) {
          console.log('[TimerEngine] stepTimer: step advanced, skipping stale check');
          return;
        }
        this.triggerEngine.enqueueStepCheck();
        // BUG-5: fire ReflexEngine cut-open prompt for high-risk steps
        // when the timer expires — tells user to show the camera for doneness check
        if (step.is_high_risk) {
          ReflexEngine.getInstance().onHighRiskStepTimerExpired();
        }
      }, step.duration_seconds * 1000);
    }

    // Idle-pulse cadence — context-aware so we stay responsive when it matters
    // but don't burn model calls pinging a pot that won't change for 20 minutes.
    //
    // Rationale: each pulse is a model call (~$0.004-0.006). Cadence is driven by
    // the step's monitoring_risk (how fast the food can change), which the model
    // sets per step:
    //   - monitoring_risk "high"   → 10s (searing, garlic, caramelizing, eggs…)
    //   - monitoring_risk "medium" → 45s (veg sauté, pasta, rice absorption)
    //   - monitoring_risk "low"    → 90s (simmering soups/curries, stocks, resting)
    // The step timer, 30s warning, and mid-cook check still fire independently,
    // so the cook is never left without contact even on the 90s cadence. Event
    // triggers (browning, bubbling, motion, user speech) also still fire between
    // pulses — this only sets the *idle floor*, not the only path to the model.
    //
    // FALLBACK: older/cached recipes generated before monitoring_risk existed
    // won't have the field. For those we fall back to the previous heuristic so
    // nothing regresses: physical high-risk steps pulse fast, long steps stretch,
    // everything else uses the default.
    let interval: number;
    if (step.monitoring_risk === 'high') {
      interval = 10_000;
    } else if (step.monitoring_risk === 'medium') {
      interval = 45_000;
    } else if (step.monitoring_risk === 'low') {
      interval = 90_000;
    } else {
      // monitoring_risk absent — legacy fallback (previous behaviour, unchanged)
      const isLongStep = !step.is_high_risk
        && typeof step.duration_seconds === 'number'
        && step.duration_seconds >= 300;
      interval = step.is_high_risk ? 10_000 : isLongStep ? 90_000 : 45_000;
    }

    this.idleTimer = setInterval(() => {
      // Guard: only pulse for current step
      if (this.currentStepIndex !== stepIndex) return;
      this.triggerEngine.enqueueIdlePulse();
    }, interval);
  }
}