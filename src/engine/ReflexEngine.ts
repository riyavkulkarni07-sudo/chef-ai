// src/engine/ReflexEngine.ts
// ─────────────────────────────────────────────────────────────────────────────
// Layer 1 — Deterministic reflex layer. Sits between CookingStateFusionEngine
// and TriggerEngine. Intercepts HIGH-CONFIDENCE signals and fires pre-written
// responses directly — bypassing GPT entirely for sub-100ms reactions.
//
// Only obvious, high-stakes situations are handled here:
//   - Rapid darkening + high risk → immediate heat warning
//   - Oil emergency → take pan off
//   - Sustained camera instability → UI banner (no voice)
//   - Step timer expired on high-risk step → cut-open prompt
//
// Anything ambiguous or medium-confidence passes through to GPT as usual.
// ─────────────────────────────────────────────────────────────────────────────

import type { CookingState } from './CookingStateFusionEngine';
import type { InternalState } from './CookingStateEngine';

export type ReflexResponse = {
  type:       'voice' | 'ui_banner' | 'cut_open_prompt';
  message:    string;
  urgency:    'emergency' | 'warning' | 'info';
  suppressGPT: boolean;  // if true, TriggerEngine should NOT also send to GPT
};

type ReflexCallback = (response: ReflexResponse) => void;

// Hardcoded reflex messages — short, direct, no explanation
const REFLEX_MESSAGES = {
  // Heat/fire emergencies
  rapid_darkening_high:  'Lower the heat right now.',
  oil_emergency:         'Take the pan off the heat.',
  smoke_detected:        'Move the pan — something is burning.',

  // Camera issues (UI only, no voice)
  camera_unstable:       'Hold the phone steady.',

  // High-risk step completion
  cut_open_check:        'Cut into the thickest part and show me the center.',
};

// How long after a reflex fires before it can fire again (ms)
const REFLEX_COOLDOWNS: Record<string, number> = {
  rapid_darkening_high: 6_000,
  oil_emergency:        4_000,
  smoke_detected:       5_000,
  camera_unstable:      8_000,
  cut_open_check:       30_000,
};

export class ReflexEngine {
  private static instance: ReflexEngine | null = null;
  private onReflex: ReflexCallback | null = null;
  private lastFired = new Map<string, number>();

  // Track how many consecutive ticks we've seen the same high-risk state
  private rapidDarkeningTicks = 0;
  private oilEmergencyTicks   = 0;
  private cameraUnstableTicks = 0;

  private constructor() {}

  static getInstance(): ReflexEngine {
    if (!ReflexEngine.instance) ReflexEngine.instance = new ReflexEngine();
    return ReflexEngine.instance;
  }

  init(onReflex: ReflexCallback): void {
    this.onReflex = onReflex;
  }

  reset(): void {
    this.lastFired.clear();
    this.rapidDarkeningTicks = 0;
    this.oilEmergencyTicks   = 0;
    this.cameraUnstableTicks = 0;
  }

  // ── Main entry point — called from CookingStateFusionEngine tick callback ──

  // Returns true if a reflex fired and GPT should be suppressed for this tick.
  evaluate(state: CookingState, cameraStable: boolean): boolean {
    let suppressGPT = false;

    // ── Oil emergency (highest priority) ────────────────────────────────────
    // oilRisk isn't directly on CookingState — we infer from riskLevel + phase.
    // If phase is 'risk' AND riskLevel is 'high' AND it has been sustained,
    // that's a confident enough signal to fire without GPT.
    if (state.phase === 'risk' && state.riskLevel === 'high') {
      this.rapidDarkeningTicks++;
      this.oilEmergencyTicks++;
    } else {
      this.rapidDarkeningTicks = Math.max(0, this.rapidDarkeningTicks - 1);
      this.oilEmergencyTicks   = Math.max(0, this.oilEmergencyTicks - 1);
    }

    // Rapid darkening: 3+ consecutive high-risk ticks (~4.5s) → fire voice
    if (this.rapidDarkeningTicks >= 3 && this.canFire('rapid_darkening_high')) {
      this.fire('rapid_darkening_high', {
        type:        'voice',
        message:     REFLEX_MESSAGES.rapid_darkening_high,
        urgency:     'emergency',
        suppressGPT: true,
      });
      suppressGPT = true;
    }

    // Oil emergency: 5+ consecutive high-risk ticks (~7.5s) → escalate
    if (this.oilEmergencyTicks >= 5 && this.canFire('oil_emergency')) {
      this.fire('oil_emergency', {
        type:        'voice',
        message:     REFLEX_MESSAGES.oil_emergency,
        urgency:     'emergency',
        suppressGPT: true,
      });
      suppressGPT = true;
    }

    // ── Camera instability (UI only, no voice) ───────────────────────────────
    if (!cameraStable) {
      this.cameraUnstableTicks++;
    } else {
      this.cameraUnstableTicks = 0;
    }

    // 6+ consecutive unstable ticks (~9s) → show banner, no voice
    if (this.cameraUnstableTicks >= 6 && this.canFire('camera_unstable')) {
      this.fire('camera_unstable', {
        type:        'ui_banner',
        message:     REFLEX_MESSAGES.camera_unstable,
        urgency:     'info',
        suppressGPT: false,  // still allow GPT to observe the scene
      });
    }

    return suppressGPT;
  }

  // ── High-risk step timer expiry ──────────────────────────────────────────
  // Called from cooking-session when the step timer ends on an is_high_risk step.
  onHighRiskStepTimerExpired(): void {
    if (!this.canFire('cut_open_check')) return;
    this.fire('cut_open_check', {
      type:        'cut_open_prompt',
      message:     REFLEX_MESSAGES.cut_open_check,
      urgency:     'warning',
      suppressGPT: false,  // let GPT evaluate the visual after user shows camera
    });
  }

  // ── Voice Q&A reflex — Fix 3/7 ────────────────────────────────────────────
  // Attempts to answer common mid-cook questions directly from live state,
  // bypassing the AI entirely for ~100ms answers instead of ~2.5s.
  // Returns a spoken answer string, or null if the AI should handle it.
  //
  // SAFETY RULE: never give a definitive "yes it's done / it's cooked" answer —
  // those always go to the AI which can use the camera frame for visual evidence.
  // Only answer questions whose answer is unambiguously readable from state.
  tryAnswerVoiceQuestion(transcript: string, state: InternalState): string | null {
    const t = transcript.toLowerCase().trim();

    // ── Oil readiness ─────────────────────────────────────────────────────
    const asksAboutOil = /\b(oil|pan)\b/.test(t) &&
      /\b(ready|hot|good|ok|okay|warm enough|heat(ed)?|up to temp)\b/.test(t);
    const asksOilReady = /\b(is (the )?(oil|pan) ready|is it ready (to add|for|to fry)|ready to add)\b/.test(t);

    if (asksAboutOil || asksOilReady) {
      const oil = state.inferred.oil_state;
      if (oil === 'smoking')             return "Oil's too hot — take it off the heat now.";
      if (oil === 'aggressive_bubbling') return "Oil's very hot — add carefully.";
      if (oil === 'hot' || oil === 'ready') return "Yes, oil's ready — add when you're set.";
      if (oil === 'heating')             return "Not quite — give it another 30 seconds.";
      if (oil === 'none')                return null; // no oil context, let AI assess
    }

    // ── Heat level ────────────────────────────────────────────────────────
    const asksAboutHeat = /\b(heat|temperature|temp|flame|burner)\b/.test(t) &&
      /\b(too high|too hot|ok|okay|good|right|too low|correct|fine)\b/.test(t);
    const asksHeatTooHigh = /\b(is it too hot|is (the )?heat too high|too much heat|heat too high)\b/.test(t);

    if (asksAboutHeat || asksHeatTooHigh) {
      const heat = state.inferred.heat_level;
      if (heat === 'too_high') return "Heat's too high — lower it now.";
      if (heat === 'high')     return "Heat's high — that's expected for this step.";
      if (heat === 'medium')   return "Heat looks right.";
      if (heat === 'low')      return "Heat's on the low side — you may want to turn it up.";
      // heat === 'unknown' → fall through to AI
    }

    // ── Next ingredient ───────────────────────────────────────────────────
    const asksWhatNext = /\b(what('?s| is) next|what (do|should) i add|what (goes|do i put) in( next)?|next ingredient)\b/.test(t);

    if (asksWhatNext) {
      const pending = state.observed.ingredients_pending;
      if (pending.length > 0) return `Add ${pending[0]} next.`;
      const added = state.observed.ingredients_added;
      if (added.length > 0)   return "All ingredients for this step are in — keep going.";
      // No ingredient context → let AI answer
    }

    return null;
  }

  // ── Internals ─────────────────────────────────────────────────────────────

  private canFire(key: string): boolean {
    const last     = this.lastFired.get(key) ?? 0;
    const cooldown = REFLEX_COOLDOWNS[key] ?? 10_000;
    return Date.now() - last >= cooldown;
  }

  private fire(key: string, response: ReflexResponse): void {
    this.lastFired.set(key, Date.now());
    console.log(`[ReflexEngine] fired: ${key} (${response.type})`);
    this.onReflex?.(response);
  }
}