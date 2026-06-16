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
import { sessionLogger } from './SessionLogger';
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

  // Camera issues
  camera_unstable:       'Hold the phone steady.',
  lens_foggy:            'Your camera lens seems foggy. Please give it a quick wipe.',
  too_dim:               'Your kitchen seems a bit dark. Try turning on a light so I can see better.',

  // High-risk step completion
  cut_open_check:        'Cut into the thickest part and show me the center.',
};

// How long after a reflex fires before it can fire again (ms)
const REFLEX_COOLDOWNS: Record<string, number> = {
  rapid_darkening_high: 6_000,
  oil_emergency:        4_000,
  smoke_detected:       5_000,
  camera_unstable:      8_000,
  lens_foggy:           30_000,   // don't nag — 30s between reminders
  too_dim:              60_000,   // even less — once per minute max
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

  // Fog / dim tracking — set externally by FrameAnalyser callbacks
  private fogActive = false;
  private dimActive = false;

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
    this.fogActive           = false;
    this.dimActive           = false;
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

    // DISABLED (2026-06): the rapid_darkening and oil_emergency voice reflexes
    // bypassed the model and fired off the Luminance/risk heuristics, which are
    // context-blind (they trip on dark/changing scenes that aren't food). The
    // vision model already receives frames and judges burning far more reliably,
    // so burn/heat warnings now go through the model instead of a hardcoded
    // sub-100ms sentence. Tick-counting above is retained (harmless) in case we
    // later re-enable these gated on a real pan-present check. No reflex fires
    // here anymore, so suppressGPT stays false and the model is always consulted.
    //
    // (former rapid_darkening_high block — removed)
    // (former oil_emergency block — removed)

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

    // ── Lens fog (voice — so user hears it while cooking) ────────────────
    if (this.fogActive && this.canFire('lens_foggy')) {
      this.fire('lens_foggy', {
        type:        'voice',
        message:     REFLEX_MESSAGES.lens_foggy,
        urgency:     'warning',
        suppressGPT: false,
      });
    }

    // ── Too dim (voice — user may not be looking at screen) ──────────────
    if (this.dimActive && this.canFire('too_dim')) {
      this.fire('too_dim', {
        type:        'voice',
        message:     REFLEX_MESSAGES.too_dim,
        urgency:     'info',
        suppressGPT: false,
      });
    }

    return suppressGPT;
  }

  // ── External state setters (called by FrameAnalyser callbacks) ─────────
  // FrameAnalyser detects fog/dim conditions over sustained ticks and calls
  // these when the condition starts/stops. ReflexEngine fires the reflex on
  // the next evaluate() tick, respecting its own cooldowns.

  onFogChanged(isFoggy: boolean): void {
    this.fogActive = isFoggy;
  }

  onDimChanged(isDim: boolean): void {
    this.dimActive = isDim;
  }

  // DISABLED (2026-06): this smoke reflex spoke "Move the pan — something is
  // burning." directly to the user, bypassing the model. The underlying
  // SmokeDetector is a grey-and-dimming luminance heuristic with no notion of
  // whether it's even looking at a pan, so it false-fired on non-cooking scenes
  // (e.g. the camera facing the floor under changing light). The vision model
  // already receives frames and can judge actual smoke far more reliably, so
  // this entry point is now a no-op. Kept (rather than deleted) so the
  // FrameAnalyser.setSmokeCallback wiring stays valid; re-enable only if the
  // detector is replaced with one gated on confirmed pan-presence.
  onSmokeDetected(): void {
    return; // intentionally disabled — see note above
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
    sessionLogger.log('reflex', { key, type: response.type });
    this.onReflex?.(response);
  }
}