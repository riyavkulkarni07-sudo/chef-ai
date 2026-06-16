// src/engine/CookingStateEngine.ts
//
// THE BRAIN — all fixes applied.
//
// Fixes applied:
//  BUG-77: pan_detected update uses !== undefined (not falsy check).
//  BUG-78: oilMap corrected — 'none' maps to 'none', not 'heating'.
//  BUG-79: phase_history pushed BEFORE per-step reset — history no longer empty.
//  BUG-80: buildLLMState has explicit 'panic' and 'confirmation' voice branches.
//  BUG-81: alerts_issued capped at 50 entries.
//  BUG-82: buildRange uses === null || === undefined — duration_s:0 handled.
//
//  ARCH-H: getCompactHistory() returns last 6 turns for AI context.
//          buildPayload in cooking-session should include this so the AI has
//          session memory between calls.
//  ARCH-I: dish_ingredients_added[] tracks ALL ingredients added across steps.
//          Survives step advances — resets only on session end.
//  ARCH-P: Emergency and warning contexts include recent phase_history
//          so the AI understands trajectory, not just current state.

import type { CookingPhase, SignalReading } from './CookingStateFusionEngine';
import type { RecipeStep } from '../types';

// ─── Strict enums ─────────────────────────────────────────────────────────────

export type OilState =
  | 'none' | 'heating' | 'ready' | 'hot' | 'aggressive_bubbling' | 'smoking';

export type HeatLevel =
  | 'unknown' | 'low' | 'medium' | 'high' | 'too_high';

export type UserStress =
  | 'calm' | 'concerned' | 'panicked';

export type VoiceIntent =
  | 'question' | 'update' | 'panic' | 'confirmation' | 'advance' | null;

export type ResponseMode =
  | 'idle' | 'normal' | 'guidance' | 'warning' | 'emergency';

// ─── Structured types ─────────────────────────────────────────────────────────

export interface PhaseRecord {
  phase:    CookingPhase;
  duration: number;
  risk:     'low' | 'medium' | 'high';
}

export interface AlertRecord {
  message:   string;
  mode:      ResponseMode;
  at_step:   number;
  timestamp: number;
}

export interface ExpectedRange {
  min_s: number;
  max_s: number;
}

// FEATURE #7: cooking timeline — timestamped events (ingredient adds, phase
// changes, step advances) so the AI can reason "onions in 4 min ago → add garlic"
// instead of just "I see onions". `t` is seconds since session start.
export interface TimelineEvent {
  event: string;
  t:     number;
}

// ─── Observed / Inferred split ────────────────────────────────────────────────

interface ObservedSignals {
  camera_stable:       boolean;
  pan_detected:        string | null;
  visibility:          'low' | 'medium' | 'high';
  ai_oil_risk:         'none' | 'monitor' | 'warning' | 'emergency';
  last_transcript:     string | null;
  voice_intent:        VoiceIntent;
  ingredients_added:   string[];   // per-step confirmed ingredients
  ingredients_pending: string[];
}

interface InferredStates {
  user_stress:             UserStress;
  current_phase:           CookingPhase;
  oil_state:               OilState;
  heat_level:              HeatLevel;
  current_risk:            'low' | 'medium' | 'high';
  // DECISION-1: current_risk is the reconciled (higher-severity, decaying) view
  // of two independent risk sources. camera_risk comes from the live fusion
  // pipeline (onRiskTick, ~1/s); ai_risk comes from the model's urgency_level
  // (applyAIResponse). reconcileRisk() takes the more severe of the two within
  // RISK_DECAY_MS so a stale source can't pin risk high after things calm down.
  camera_risk:             'low' | 'medium' | 'high';
  camera_risk_at:          number;  // Date.now() of last camera risk update
  ai_risk:                 'low' | 'medium' | 'high';
  ai_risk_at:              number;  // Date.now() of last AI risk update
  consecutive_risk_ticks:  number;
  risk_trend:              'stable' | 'improving' | 'worsening';
  time_in_danger_ms:       number;  // how long we've been at medium+ risk
  danger_started_at:       number | null;
  // FEATURE #5: 0-100 composite burn-risk score from darkening + smoke + heat
  // + risk trend. Lets the AI warn BEFORE a burn instead of after.
  burn_risk:               number;
  // FEATURE #6: rate of darkening from FrameAnalyser luminance history.
  // 'stable' | 'rising' | 'rapid' — "darkening rapidly" reads better than "dark".
  darkening_trend:         'stable' | 'rising' | 'rapid';
  // GAP-FIX: Maillard browning (HueShift detector) feeds burn_risk too, so the
  // AI can pre-empt browning-type burns (onions/grilled cheese) that don't trip
  // the luminance 'darkening' detector. Derived from signal_readings.browning.
  browning_trend:          'stable' | 'rising' | 'rapid';
  browning_intensity:      number;  // 0-1, latest browning detector intensity
  // GAP-FIX: crust formation intensity, for "flip it / crust is ready" reasoning.
  crust_intensity:         number;  // 0-1, latest edge-crust detector intensity
}

export interface InternalState {
  observed:          ObservedSignals;
  inferred:          InferredStates;

  // Recipe context
  recipe_name:       string;
  current_step:      number;
  current_step_text: string;
  total_steps:       number;
  servings:          number;
  skill_level:       string;

  // Phase tracking
  phase_started_at:  number;
  phase_history:     PhaseRecord[];
  expected_range:    ExpectedRange | null;

  // ARCH-I: dish-level ingredient tracking survives step advances
  dish_ingredients_added: string[];

  // FEATURE #7: cooking timeline — capped event log with timestamps
  timeline:          TimelineEvent[];

  // Alert history
  alerts_issued:     AlertRecord[];

  // ARCH-U: advice category deduplication
  last_advice_category:   string | null;
  last_advice_category_at: number;

  // ARCH-T: user momentum (from FrameAnalyser pixel diff)
  user_momentum: boolean;
  step_interventions: number;

  // Temporal anchors
  session_started_at: number;
  step_started_at:    number;
}

// ─── CookingStateEngine ───────────────────────────────────────────────────────

export class CookingStateEngine {
  private static instance: CookingStateEngine | null = null;
  private s: InternalState | null = null;

  // INTENSITY-1 (merge): latest per-detector readings + ~60s history from the
  // fusion engine. Transient (refreshed every tick by TriggerEngine), kept out
  // of InternalState because they are sensor telemetry, not recipe state.
  private signalReadings: Record<string, SignalReading> = {};
  private signalHistory: Array<{ t_s: number; readings: Record<string, { i: number; tr: string }> }> = [];

  private constructor() {}

  // INTENSITY-1 (merge): called by TriggerEngine.handleCookingState every tick.
  setSignalReadings(
    readings: Record<string, SignalReading>,
    history: Array<{ t_s: number; readings: Record<string, { i: number; tr: string }> }>,
  ): void {
    this.signalReadings = readings ?? {};
    this.signalHistory  = history ?? [];

    // GAP-FIX: mirror the browning (Maillard) and crust detector readings into
    // inferred state so recomputeBurnRisk() can factor them in. This lets the AI
    // pre-empt browning-type burns (onions, grilled cheese) that never trip the
    // luminance 'darkening' detector, and reason about crust readiness. Maps the
    // fusion engine's trend vocabulary onto the simpler stable/rising/rapid scale.
    if (this.s) {
      const mapTrend = (tr: string | undefined): 'stable' | 'rising' | 'rapid' => {
        if (tr === 'rapidly_increasing') return 'rapid';
        if (tr === 'increasing')         return 'rising';
        return 'stable';
      };
      const browning = this.signalReadings['browning'];
      const crust    = this.signalReadings['crust'];
      this.s.inferred.browning_trend     = browning ? mapTrend(browning.trend) : 'stable';
      this.s.inferred.browning_intensity = browning ? browning.intensity : 0;
      this.s.inferred.crust_intensity    = crust ? crust.intensity : 0;
      this.recomputeBurnRisk();
    }
  }

  static getInstance(): CookingStateEngine {
    if (!CookingStateEngine.instance) {
      CookingStateEngine.instance = new CookingStateEngine();
    }
    return CookingStateEngine.instance;
  }

  // ── Lifecycle ──────────────────────────────────────────────────────────────

  init(params: {
    recipe_name:        string;
    total_steps:        number;
    servings:           number;
    skill_level:        string;
    first_step:         RecipeStep;
    session_started_at: number;
  }): void {
    const now = Date.now();
    this.s = {
      observed: {
        camera_stable:       true,
        pan_detected:        null,
        visibility:          'high',
        ai_oil_risk:         'none',
        last_transcript:     null,
        voice_intent:        null,
        ingredients_added:   [],
        ingredients_pending: params.first_step.next_ingredient
          ? [params.first_step.next_ingredient] : [],
      },
      inferred: {
        user_stress:            'calm',
        current_phase:          'idle',
        oil_state:              'none',
        heat_level:             'unknown',
        current_risk:           'low',
        camera_risk:            'low',
        camera_risk_at:         0,
        ai_risk:                'low',
        ai_risk_at:             0,
        consecutive_risk_ticks: 0,
        risk_trend:             'stable',
        time_in_danger_ms:      0,
        danger_started_at:      null,
        burn_risk:              0,
        darkening_trend:        'stable',
        browning_trend:         'stable',
        browning_intensity:     0,
        crust_intensity:        0,
      },
      recipe_name:        params.recipe_name,
      current_step:       0,
      current_step_text:  params.first_step.text,
      total_steps:        params.total_steps,
      servings:           params.servings,
      skill_level:        params.skill_level,
      phase_started_at:   now,
      phase_history:      [],
      expected_range:     this.buildRange(params.first_step.duration_seconds),
      // ARCH-I: dish-level tracking starts empty, accumulates all session
      dish_ingredients_added: [],
      // FEATURE #7: timeline starts empty
      timeline:           [],
      alerts_issued:      [],
      step_interventions: 0,
      last_advice_category:    null,
      last_advice_category_at: 0,
      user_momentum:           false,
      session_started_at: params.session_started_at,
      step_started_at:    now,
    };
  }

  reset(): void { this.s = null; }

  get(): InternalState | null { return this.s; }

  // ── ARCH-H: Compact history for AI context ────────────────────────────────
  // Returns the last N alert/response pairs in a format suitable for
  // inclusion in the AI prompt so the model has session memory.
  getCompactHistory(maxEntries = 6): Array<{ mode: string; message: string; seconds_ago: number; step: number }> {
    if (!this.s) return [];
    const now = Date.now();
    return this.s.alerts_issued
      .slice(-maxEntries)
      .map(a => ({
        mode:        a.mode,
        message:     a.message.slice(0, 100),
        seconds_ago: Math.round((now - a.timestamp) / 1000),
        step:        a.at_step + 1,
      }));
  }

  // ── State compiler ─────────────────────────────────────────────────────────

  buildLLMState(
    triggerType: string,
    mode: ResponseMode,
    transcript: string | null = null,
  ): Record<string, unknown> | null {
    if (!this.s) return null;
    const { s } = this;
    const now = Date.now();

    const elapsed_step_s    = Math.round((now - s.step_started_at)    / 1000);
    const elapsed_session_s = Math.round((now - s.session_started_at) / 1000);
    const phase_duration_s  = Math.round((now - s.phase_started_at)   / 1000);

    const recent_modes    = s.alerts_issued.slice(-4).map(a => a.mode);
    const risk_escalating = recent_modes
      .filter(m => m === 'guidance' || m === 'warning' || m === 'emergency').length >= 2;

    const last_alert = s.alerts_issued.length > 0
      ? {
          message:     s.alerts_issued[s.alerts_issued.length - 1].message.slice(0, 80),
          mode:        s.alerts_issued[s.alerts_issued.length - 1].mode,
          seconds_ago: Math.round((now - s.alerts_issued[s.alerts_issued.length - 1].timestamp) / 1000),
        }
      : null;

    // FEATURE #5/#6/#8 + INTENSITY-1 (merge): burn-risk + darkening trend +
    // timeline + the rich per-detector signal_readings and ~60s signal_history
    // are useful in every speaking mode, so bundle them once and spread into
    // each payload. signal_readings gives the AI live intensity+trend per
    // detector ("steam: 0.82 rapidly_increasing"); signal_history gives a ~60s
    // trajectory. Both are the contextual signals that let Solis reason about
    // where things are heading, not just the current phase. Only included when
    // non-empty to keep idle payloads lean.
    const burnContext: Record<string, unknown> = {
      burn_risk:       s.inferred.burn_risk,
      darkening_trend: s.inferred.darkening_trend,
      // GAP-FIX: first-class browning + crust readiness cues, so the AI gets them
      // even if it doesn't parse the full signal_readings map. Powers "lower the
      // heat, browning fast" (onions/grilled cheese) and "flip it, crust is ready".
      browning_trend:  s.inferred.browning_trend,
      crust_intensity: Math.round(s.inferred.crust_intensity * 100) / 100,
      timeline:        s.timeline.slice(-8),
    };
    if (Object.keys(this.signalReadings).length > 0) {
      burnContext.signal_readings = this.signalReadings;
    }
    if (this.signalHistory.length > 0) {
      burnContext.signal_history = this.signalHistory;
    }

    // ── EMERGENCY: single-action, maximum focus ───────────────────────────
    if (mode === 'emergency') {
      return {
        step:             `${s.current_step + 1}/${s.total_steps}`,
        phase:            s.inferred.current_phase,
        phase_for_s:      phase_duration_s,
        // ARCH-P: emergency includes trajectory so AI knows if escalating
        phase_history:    s.phase_history.slice(-2),
        risk:             s.inferred.current_risk,
        risk_consecutive: s.inferred.consecutive_risk_ticks,
        risk_escalating,
        user_stress:      s.inferred.user_stress,
        last_said:        last_alert,
        transcript,
        ...burnContext,
      };
    }

    // ── VOICE: panic ──────────────────────────────────────────────────────
    // BUG-80: 'panic' intent was falling through to normal mode payload.
    // Panic gets warning-level context so the AI has enough to act on.
    if (triggerType === 'voice' && s.observed.voice_intent === 'panic') {
      return {
        step:             `${s.current_step + 1}/${s.total_steps}`,
        step_text:        s.current_step_text.slice(0, 100),
        phase:            s.inferred.current_phase,
        phase_for_s:      phase_duration_s,
        risk:             s.inferred.current_risk,
        risk_escalating,
        oil:              s.inferred.oil_state,
        heat:             s.inferred.heat_level,
        user_stress:      'panicked',
        last_said:        last_alert,
        transcript,
        ...burnContext,
      };
    }

    // ── VOICE: confirmation ───────────────────────────────────────────────
    // BUG-80: 'confirmation' fell through to normal. Confirmation = minimal context.
    if (triggerType === 'voice' && s.observed.voice_intent === 'confirmation') {
      return {
        step:      `${s.current_step + 1}/${s.total_steps}`,
        step_text: s.current_step_text.slice(0, 60),
        phase:     s.inferred.current_phase,
        added:     s.observed.ingredients_added,
        transcript,
      };
    }

    // ── VOICE: advance request ("next", "move on", "what's next") ─────────
    // The user wants to move to the next step. Give the model exactly what it
    // needs to judge whether the CURRENT step is actually complete — the visual
    // cue is supplied separately in the prompt body (current_step), here we add
    // the live trajectory: phase, elapsed time, expected range, visibility and
    // what's already been added. The model then advances or pushes back once.
    if (triggerType === 'voice' && s.observed.voice_intent === 'advance') {
      return {
        step:           `${s.current_step + 1}/${s.total_steps}`,
        step_text:      s.current_step_text.slice(0, 120),
        phase:          s.inferred.current_phase,
        phase_for_s:    phase_duration_s,
        elapsed_step_s,
        expected_range: s.expected_range,
        // pan_visible drives the "can't see → ask, don't guess" fallback.
        pan_visible:    s.observed.visibility !== 'low',
        added:          s.observed.ingredients_added,
        pending:        s.observed.ingredients_pending,
        last_said:      last_alert,
        transcript,
        ...burnContext,
      };
    }

    // ── VOICE: timing question ────────────────────────────────────────────
    if (triggerType === 'voice' && s.observed.voice_intent === 'question') {
      const isTimingQ = transcript && /how (long|much longer|many min|much time)/i.test(transcript);
      if (isTimingQ) {
        return {
          step_text:      s.current_step_text.slice(0, 100),
          phase:          s.inferred.current_phase,
          phase_for_s:    phase_duration_s,
          expected_range: s.expected_range,
          elapsed_step_s,
          // ARCH-I: show what's already in the dish, not just this step
          added_this_step:  s.observed.ingredients_added,
          added_to_dish:    s.dish_ingredients_added,
          transcript,
        };
      }
      return {
        step_text:    s.current_step_text.slice(0, 100),
        phase:        s.inferred.current_phase,
        phase_for_s:  phase_duration_s,
        pan_visible:  s.observed.visibility !== 'low',
        oil:          s.inferred.oil_state,
        heat:         s.inferred.heat_level,
        added:        s.observed.ingredients_added,
        pending:      s.observed.ingredients_pending,
        // ARCH-I: dish-level context for questions about the overall dish
        dish_ingredients: s.dish_ingredients_added,
        user_stress:  s.inferred.user_stress,
        last_said:    last_alert,
        transcript,
        ...burnContext,
      };
    }

    // ── VOICE: update ─────────────────────────────────────────────────────
    if (triggerType === 'voice' && s.observed.voice_intent === 'update') {
      return {
        step_text:   s.current_step_text.slice(0, 100),
        phase:       s.inferred.current_phase,
        phase_for_s: phase_duration_s,
        added:       s.observed.ingredients_added,
        pending:     s.observed.ingredients_pending,
        last_said:   last_alert,
        transcript,
      };
    }

    // ── WARNING / GUIDANCE ────────────────────────────────────────────────
    if (mode === 'warning' || mode === 'guidance') {
      return {
        step:             `${s.current_step + 1}/${s.total_steps}`,
        step_text:        s.current_step_text.slice(0, 100),
        phase:            s.inferred.current_phase,
        phase_for_s:      phase_duration_s,
        // ARCH-P: structured phase history for trajectory understanding
        phase_history:    s.phase_history.slice(-3),
        risk:             s.inferred.current_risk,
        risk_consecutive: s.inferred.consecutive_risk_ticks,
        risk_escalating,
        risk_trend:       s.inferred.risk_trend,
        time_in_danger_s: Math.round(s.inferred.time_in_danger_ms / 1000),
        oil:              s.inferred.oil_state,
        heat:             s.inferred.heat_level,
        pan_visible:      s.observed.visibility !== 'low',
        user_momentum:    s.user_momentum,
        last_said:        last_alert,
        interventions:    s.step_interventions,
        ...burnContext,
      };
    }

    // ── UNCERTAIN — signal lost, include last known context ───────────────
    if (s.inferred.current_phase === 'uncertain') {
      const lastKnown = s.phase_history.length > 0
        ? s.phase_history[s.phase_history.length - 1]
        : null;
      return {
        step:              `${s.current_step + 1}/${s.total_steps}`,
        step_text:         s.current_step_text.slice(0, 100),
        phase:             'uncertain',
        last_known_phase:  lastKnown?.phase ?? null,
        last_known_risk:   lastKnown?.risk  ?? null,
        signal_lost_for_s: Math.round((now - s.phase_started_at) / 1000),
        pan_visible:       s.observed.visibility !== 'low',
        last_said:         last_alert,
        elapsed_step_s,
      };
    }

    // ── IDLE ──────────────────────────────────────────────────────────────
    if (mode === 'idle') return null;

    // ── NORMAL ────────────────────────────────────────────────────────────
    return {
      step:           `${s.current_step + 1}/${s.total_steps}`,
      step_text:      s.current_step_text.slice(0, 100),
      phase:          s.inferred.current_phase,
      phase_for_s:    phase_duration_s,
      // Added: last 2 phase records so AI has trajectory even in normal mode
      phase_history:  s.phase_history.slice(-2),
      pan_visible:    s.observed.visibility !== 'low',
      added:          s.observed.ingredients_added,
      pending:        s.observed.ingredients_pending,
      last_said:      last_alert,
      interventions:  s.step_interventions,
      elapsed_step_s,
      expected_range: s.expected_range,
      pan:            s.observed.pan_detected ?? 'unknown',
      skill:          s.skill_level,
      user_momentum:  s.user_momentum,
      risk_trend:     s.inferred.risk_trend,
      // BUG-12 FIX: documented "full state" for normal mode includes oil, heat,
      // and user_stress — these were previously only sent in warning/panic
      // branches, leaving normal-mode guidance blind to them.
      oil:            s.inferred.oil_state,
      heat:           s.inferred.heat_level,
      user_stress:    s.inferred.user_stress,
      ...burnContext,
    };
  }

  // ── Mutation methods ───────────────────────────────────────────────────────

  applyAIResponse(response: Record<string, unknown>, mode: ResponseMode): void {
    if (!this.s) return;
    const { s } = this;

    // BUG-77: use !== undefined — pan_detected: null should clear the field,
    // pan_detected: "" should also clear it, pan_detected: "cast iron" should set it.
    if (response.pan_detected !== undefined) {
      s.observed.pan_detected = (response.pan_detected as string) || null;
    }

    if (response.visibility_confidence) {
      s.observed.visibility = response.visibility_confidence as 'low' | 'medium' | 'high';
    }
    if (response.oil_risk) {
      s.observed.ai_oil_risk = response.oil_risk as 'none' | 'monitor' | 'warning' | 'emergency';
    }
    if (response.ingredients_confirmed && Array.isArray(response.ingredients_confirmed)) {
      for (const ing of response.ingredients_confirmed as string[]) {
        if (!s.observed.ingredients_added.includes(ing)) {
          s.observed.ingredients_added.push(ing);
        }
        // ARCH-I: also track at dish level — survives step advances
        if (!s.dish_ingredients_added.includes(ing)) {
          s.dish_ingredients_added.push(ing);
          this.pushTimeline(`${ing} added`);  // FEATURE #7
        }
        s.observed.ingredients_pending = s.observed.ingredients_pending.filter(i => i !== ing);
      }
    }

    // BUG-78: oil_state mapping corrected.
    // 'none' = no oil risk = oil is not yet present or just heating gently.
    // Previously mapped 'none' → 'heating' which was wrong (heating = actively warming).
    const oilMap: Record<string, OilState> = {
      none:      'none',               // BUG-78 fix
      monitor:   'heating',            // BUG-78 fix
      warning:   'aggressive_bubbling',
      emergency: 'smoking',
    };
    if (response.oil_risk) {
      s.inferred.oil_state = oilMap[s.observed.ai_oil_risk] ?? s.inferred.oil_state;
    }

    // BUG-14 FIX: 'ready' was a declared OilState that nothing ever assigned,
    // so the Part-4 reflex Q&A branch for oil === 'ready' was unreachable.
    // When the oil is heating (no risk) and the AI signals the step is ready to
    // proceed (current_step_ready), the oil has reached usable temperature —
    // promote 'heating' → 'ready'. Risk states (warning/emergency) are never
    // downgraded by this.
    if (
      response.current_step_ready === true &&
      s.inferred.oil_state === 'heating' &&
      s.observed.ai_oil_risk !== 'warning' &&
      s.observed.ai_oil_risk !== 'emergency'
    ) {
      s.inferred.oil_state = 'ready';
    }

    if (s.observed.ai_oil_risk === 'warning' || s.observed.ai_oil_risk === 'emergency') {
      s.inferred.heat_level = 'too_high';
    } else if (s.inferred.current_phase === 'searing') {
      s.inferred.heat_level = 'high';
    }

    if (response.urgency_level) {
      const riskMap: Record<string, 'low' | 'medium' | 'high'> = {
        none: 'low', warn: 'medium', alert: 'high', emergency: 'high',
      };
      const mapped = riskMap[response.urgency_level as string];
      if (mapped) {
        // DECISION-1: feed the AI risk source, then reconcile against camera.
        s.inferred.ai_risk    = mapped;
        s.inferred.ai_risk_at = Date.now();
        this.refreshReconciledRisk();
      }
    }

    if (typeof response.response === 'string' && response.response.length > 0) {
      s.alerts_issued.push({
        message:       response.response,
        mode,
        at_step:       s.current_step,
        timestamp:     Date.now(),
        // FIX BUG-8: record whether this response carried an oil_risk so
        // onPhaseChange can tell if the AI has ever overridden phase inference
        had_oil_risk:  !!response.oil_risk && response.oil_risk !== 'none',
      } as any);
      s.step_interventions++;

      // BUG-13 FIX: populate the documented last_advice_category fields instead
      // of leaving them permanently null (dead). Category is derived from the
      // response mode so the LLM-state builder / future dedup can read a real
      // value. TriggerEngine keeps its own independent category dedup.
      const modeCategory: Record<string, string> = {
        emergency: 'safety',
        warning:   'safety',
        guidance:  'quality',
        normal:    'timing',
      };
      s.last_advice_category    = modeCategory[mode] ?? null;
      s.last_advice_category_at = Date.now();

      // BUG-81: cap at 50 so the array doesn't grow unbounded across a long session
      if (s.alerts_issued.length > 50) {
        s.alerts_issued.shift();
      }
    }
  }

  onPhaseChange(newPhase: CookingPhase, riskLevel: 'low' | 'medium' | 'high'): void {
    if (!this.s) return;
    const { s } = this;

    // A2: 'uncertain' is the transient between-phase state the fusion engine
    // emits when it briefly loses the signal. Ignore it so it neither resets the
    // phase timer nor pollutes phase_history — we keep showing the last real phase.
    if (newPhase === 'uncertain') return;

    // A1 calls this every fusion tick. If the phase hasn't actually changed,
    // do nothing — otherwise phase_started_at would reset each tick and
    // phase_for_s would be perpetually ~0.
    if (s.inferred.current_phase === newPhase) return;

    if (s.inferred.current_phase !== 'idle') {
      s.phase_history.push({
        phase:    s.inferred.current_phase,
        duration: Math.round((Date.now() - s.phase_started_at) / 1000),
        risk:     riskLevel,
      });
    }

    s.inferred.current_phase = newPhase;
    s.phase_started_at       = Date.now();
    // Keep phase history bounded — last 10 phases is plenty of context.
    if (s.phase_history.length > 10) s.phase_history.shift();
    this.pushTimeline(`phase: ${newPhase}`);  // FEATURE #7

    // FIX BUG-8: only infer oil_state from phase transitions when the AI has
    // never returned an explicit oil_risk signal. Once the AI has weighed in,
    // its assessment owns the field — phase inference would silently overwrite it
    // every tick and make the LLM prompt permanently wrong.
    const aiHasNeverSetOilRisk = s.observed.ai_oil_risk === 'none' &&
      s.alerts_issued.every(a => !(a as any).had_oil_risk);
    if (aiHasNeverSetOilRisk) {
      if (newPhase === 'heating')   s.inferred.oil_state = 'heating';
      if (newPhase === 'sauteing')  s.inferred.oil_state = 'hot';
      if (newPhase === 'simmering') s.inferred.oil_state = 'hot';
    }
    if (newPhase === 'searing') s.inferred.heat_level = 'high';
  }

  // DECISION-1: how long a risk source stays authoritative before it decays
  // back to 'low'. Camera ticks ~1/s so it is effectively always fresh; this
  // mainly bounds how long a single AI urgency keeps risk elevated after the
  // scene has actually calmed down.
  private readonly RISK_DECAY_MS = 7_000;

  private riskSeverity(r: 'low' | 'medium' | 'high'): number {
    return r === 'high' ? 2 : r === 'medium' ? 1 : 0;
  }

  // DECISION-1: reconciled risk = the MORE SEVERE of the camera- and AI-derived
  // risk sources, each ignored once older than RISK_DECAY_MS.
  private reconcileRisk(): 'low' | 'medium' | 'high' {
    if (!this.s) return 'low';
    const inf = this.s.inferred;
    const now = Date.now();
    const cam = (now - inf.camera_risk_at) <= this.RISK_DECAY_MS ? inf.camera_risk : 'low';
    const ai  = (now - inf.ai_risk_at)     <= this.RISK_DECAY_MS ? inf.ai_risk     : 'low';
    return this.riskSeverity(cam) >= this.riskSeverity(ai) ? cam : ai;
  }

  // Recompute current_risk from both sources and refresh the derived risk
  // bookkeeping (trend, danger timer, burn risk). Deliberately does NOT touch
  // consecutive_risk_ticks — that is a camera-cadence counter owned by onRiskTick
  // so it doesn't double-count when an AI response arrives between camera ticks.
  private refreshReconciledRisk(): void {
    if (!this.s) return;
    const inf  = this.s.inferred;
    const prev = inf.current_risk;
    const next = this.reconcileRisk();
    inf.current_risk = next;

    const delta = this.riskSeverity(next) - this.riskSeverity(prev);
    inf.risk_trend = delta > 0 ? 'worsening' : delta < 0 ? 'improving' : 'stable';

    const now = Date.now();
    if (next !== 'low') {
      if (!inf.danger_started_at) inf.danger_started_at = now;
      inf.time_in_danger_ms = now - inf.danger_started_at;
    } else {
      inf.danger_started_at = null;
      inf.time_in_danger_ms = 0;
    }

    // FEATURE #5: keep composite burn risk in sync with reconciled risk.
    this.recomputeBurnRisk();
  }

  // Camera-derived risk tick (called from TriggerEngine.handleCookingState every
  // fusion tick). Feeds the camera_risk source, then reconciles.
  onRiskTick(risk: 'low' | 'medium' | 'high'): void {
    if (!this.s) return;
    const inf = this.s.inferred;

    inf.camera_risk    = risk;
    inf.camera_risk_at = Date.now();

    this.refreshReconciledRisk();

    // consecutive_risk_ticks = consecutive camera ticks at reconciled risk > low
    if (inf.current_risk !== 'low') {
      inf.consecutive_risk_ticks++;
    } else {
      inf.consecutive_risk_ticks = 0;
    }
  }

  // FEATURE #7: append a timestamped event to the cooking timeline (capped).
  private pushTimeline(event: string): void {
    if (!this.s) return;
    const t = Math.round((Date.now() - this.s.session_started_at) / 1000);
    this.s.timeline.push({ event, t });
    // Keep only the last 20 events so the LLM payload stays small.
    if (this.s.timeline.length > 20) this.s.timeline.shift();
  }

  // FEATURE #6: FrameAnalyser reports the darkening rate each tick.
  // 'stable' | 'rising' | 'rapid'. Feeds burn_risk and the AI's wording.
  onDarkeningRate(trend: 'stable' | 'rising' | 'rapid'): void {
    if (!this.s) return;
    this.s.inferred.darkening_trend = trend;
    this.recomputeBurnRisk();
  }

  // FEATURE #5 + GAP-FIX: composite 0-100 burn risk from the signals we track —
  // luminance darkening, MAILLARD BROWNING (HueShift), smoke (via oil_state),
  // heat level, current risk, and risk trend. Deliberately additive + clamped to
  // 100; this is a heuristic the AI uses to warn BEFORE a burn, not a precise
  // physical model. Browning is included so browning-type burns (onions, grilled
  // cheese) raise the score even when the luminance darkening detector hasn't
  // tripped yet.
  private recomputeBurnRisk(): void {
    if (!this.s) return;
    const inf = this.s.inferred;
    let score = 0;

    // Darkening is the strongest direct burn indicator.
    if (inf.darkening_trend === 'rapid')      score += 45;
    else if (inf.darkening_trend === 'rising') score += 22;

    // GAP-FIX: Maillard browning that is climbing is the early-warning signal for
    // onions / grilled cheese / anything browning before it goes truly dark. This
    // is what lets burn_risk rise (and Solis say "lower the heat, browning fast")
    // BEFORE the luminance 'darkening' detector trips. Weighted below darkening
    // since browning is desirable up to a point; the TREND climbing is the cue.
    // 3b (tuning): weights nudged up so rapid browning + high intensity + searing
    // heat (~58) crosses the 55 guidance floor on its OWN — catching acceleration
    // a beat earlier, before luminance darkening has to confirm it. Browning alone
    // still can't reach the 75 warning / 90 emergency bands without corroborating
    // darkening/smoke/risk, so this stays a gentle "keep an eye on it", not an alarm.
    // This is the main knob to tune once intervention-feedback data is in.
    if (inf.browning_trend === 'rapid')        score += 36;
    else if (inf.browning_trend === 'rising')  score += 18;
    // Sustained high browning intensity adds a little more (deep browning).
    if (inf.browning_intensity > 0.7)          score += 14;
    else if (inf.browning_intensity > 0.45)    score += 7;

    // Smoking oil = food is at/over scorch point.
    if (inf.oil_state === 'smoking')             score += 35;
    else if (inf.oil_state === 'aggressive_bubbling') score += 15;

    // Heat level.
    if (inf.heat_level === 'too_high') score += 20;
    else if (inf.heat_level === 'high') score += 8;

    // Sustained risk amplifies.
    if (inf.current_risk === 'high')   score += 20;
    else if (inf.current_risk === 'medium') score += 10;
    if (inf.risk_trend === 'worsening') score += 10;

    // Each consecutive risk tick adds a little, capped.
    score += Math.min(15, inf.consecutive_risk_ticks * 3);

    inf.burn_risk = Math.max(0, Math.min(100, Math.round(score)));
  }

  onVoiceInput(transcript: string, intent: VoiceIntent, stress: UserStress): void {
    if (!this.s) return;
    this.s.observed.last_transcript = transcript;
    this.s.observed.voice_intent    = intent;
    this.s.inferred.user_stress     = stress;
  }

  onStepAdvance(stepIndex: number, step: RecipeStep): void {
    if (!this.s) return;
    const { s } = this;

    // BUG-79: push current phase to history BEFORE resetting per-step state.
    // Previously the push happened after phase_history = [] which discarded it.
    s.phase_history.push({
      phase:    s.inferred.current_phase,
      duration: Math.round((Date.now() - s.phase_started_at) / 1000),
      risk:     s.inferred.current_risk,
    });
    // Keep phase history bounded — last 10 phases is enough for context
    if (s.phase_history.length > 10) s.phase_history.shift();

    s.current_step      = stepIndex;
    s.current_step_text = step.text;
    s.step_started_at   = Date.now();
    s.step_interventions = 0;
    s.phase_started_at  = Date.now();
    s.expected_range    = this.buildRange(step.duration_seconds);

    // Reset per-step observed signals
    s.inferred.current_phase          = 'idle';
    s.inferred.consecutive_risk_ticks  = 0;
    s.inferred.current_risk            = 'low';
    // DECISION-1: clear both risk sources so the prior step can't bleed risk in
    s.inferred.camera_risk             = 'low';
    s.inferred.camera_risk_at          = 0;
    s.inferred.ai_risk                 = 'low';
    s.inferred.ai_risk_at              = 0;
    s.observed.voice_intent            = null;
    s.observed.last_transcript         = null;
    s.observed.ai_oil_risk             = 'none';
    s.observed.visibility              = 'high';
    s.last_advice_category             = null;
    s.last_advice_category_at          = 0;
    s.user_momentum                    = false;
    s.inferred.risk_trend              = 'stable';
    s.inferred.time_in_danger_ms       = 0;
    s.inferred.danger_started_at       = null;
    // FEATURE #5/#6: reset burn-risk signals for the new step
    s.inferred.burn_risk               = 0;
    s.inferred.darkening_trend         = 'stable';
    // GAP-FIX: reset browning/crust signals for the new step too
    s.inferred.browning_trend          = 'stable';
    s.inferred.browning_intensity      = 0;
    s.inferred.crust_intensity         = 0;

    // Per-step ingredient tracking resets; dish-level (ARCH-I) does NOT
    s.observed.ingredients_added   = [];
    s.observed.ingredients_pending = step.next_ingredient ? [step.next_ingredient] : [];

    // FEATURE #7: record the step advance on the timeline
    this.pushTimeline(`step ${stepIndex + 1} started`);
  }

  // ARCH-T: called by TriggerEngine when FrameAnalyser detects motion
  setUserMomentum(active: boolean): void {
    if (!this.s) return;
    this.s.user_momentum = active;
  }

  onCameraStable(stable: boolean): void {
    if (!this.s) return;
    this.s.observed.camera_stable = stable;
    if (!stable) {
      this.s.observed.visibility = 'low';
    } else {
      // BUG-FIX: when the camera re-stabilizes, reset visibility back to
      // 'medium' so the AI no longer receives 'low' for the rest of the session.
      // Previously onCameraStable(true) only set camera_stable=true and left
      // visibility stuck at 'low', meaning the AI thought it was blind for the
      // entire cook after any setup movement at the start of the session.
      if (this.s.observed.visibility === 'low') {
        this.s.observed.visibility = 'medium';
      }
    }
  }

  onIngredientConfirmed(ingredient: string): void {
    if (!this.s) return;
    const obs = this.s.observed;
    if (!obs.ingredients_added.includes(ingredient)) {
      obs.ingredients_added.push(ingredient);
    }
    // ARCH-I: also record at dish level
    if (!this.s.dish_ingredients_added.includes(ingredient)) {
      this.s.dish_ingredients_added.push(ingredient);
      this.pushTimeline(`${ingredient} added`);  // FEATURE #7
    }
    obs.ingredients_pending = obs.ingredients_pending.filter(i => i !== ingredient);
  }

  // BUG-82: was `if (!duration_s)` which treats 0 as absent.
  // Now explicitly checks for null/undefined — duration_s:0 returns null (correct).
  private buildRange(duration_s: number | null): ExpectedRange | null {
    if (duration_s === null || duration_s === undefined) return null;
    if (duration_s <= 0) return null;
    return {
      min_s: Math.round(duration_s * 0.6),
      max_s: Math.round(duration_s * 1.4),
    };
  }
}