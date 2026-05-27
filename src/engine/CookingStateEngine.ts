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

import type { CookingPhase } from './CookingStateFusionEngine';
import type { SignalReading } from './CookingStateFusionEngine';
import { CookingStateFusionEngine } from './CookingStateFusionEngine';
import type { RecipeStep } from '../types';

// ─── Strict enums ─────────────────────────────────────────────────────────────

export type OilState =
  | 'none' | 'heating' | 'ready' | 'hot' | 'aggressive_bubbling' | 'smoking';

export type HeatLevel =
  | 'unknown' | 'low' | 'medium' | 'high' | 'too_high';

export type UserStress =
  | 'calm' | 'concerned' | 'panicked';

export type VoiceIntent =
  | 'question' | 'update' | 'panic' | 'confirmation' | null;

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
  consecutive_risk_ticks:  number;
  risk_trend:              'stable' | 'improving' | 'worsening';
  time_in_danger_ms:       number;  // how long we've been at medium+ risk
  danger_started_at:       number | null;
}

interface InternalState {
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

  // FIX-6: dish-specific sensory targets generated at session_start.
  // e.g. "Onions: deep golden, jammy. Chicken: pulls away cleanly, golden sear."
  // Included in AI prompts so responses reference THIS dish's cues, not generic text.
  sensory_targets: string | null;

  // Equipment selected by user on the ingredients screen.
  // e.g. ['Cast iron pan', 'Induction'] — included in all live AI payloads
  // so the AI adjusts timing, heat guidance, and observations accordingly.
  equipment: string[];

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

  // INTENSITY-1: latest signal readings from CookingStateFusionEngine.
  // Updated on every FrameAnalyser tick via updateSignalReadings().
  // Included in buildLLMState so GPT receives intensity + trend per detector.
  signal_readings: Record<string, SignalReading>;

  // SIGNAL-HISTORY-1: last 6 snapshots of signal_readings taken every ~10s.
  // Gives GPT temporal trajectory ("was low 60s ago, now high and rising")
  // rather than just the current snapshot. Updated via updateSignalReadings().
  signal_history: Array<{ t_s: number; readings: Record<string, { i: number; tr: string }> }>;
}

// ─── CookingStateEngine ───────────────────────────────────────────────────────

export class CookingStateEngine {
  private static instance: CookingStateEngine | null = null;
  private s: InternalState | null = null;

  private constructor() {}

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
    equipment?:         string[];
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
        consecutive_risk_ticks: 0,
        risk_trend:             'stable',
        time_in_danger_ms:      0,
        danger_started_at:      null,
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
      sensory_targets:        null,
      equipment:              params.equipment ?? [],
      alerts_issued:      [],
      step_interventions: 0,
      last_advice_category:    null,
      last_advice_category_at: 0,
      user_momentum:           false,
      session_started_at: params.session_started_at,
      step_started_at:    now,
      signal_readings:    {},
      signal_history:     [],
    };
  }

  reset(): void { this.s = null; }

  get(): InternalState | null { return this.s; }

  // FIX-6: Store dish-specific sensory targets generated by session_start.
  // These describe what THIS dish should look/smell/feel like at key moments,
  // so the AI gives answers grounded in the actual dish rather than generic text.
  setSensoryTargets(targets: string): void {
    if (!this.s || !targets) return;
    this.s.sensory_targets = targets;
    console.log('[CookingStateEngine] sensory_targets set:', targets.slice(0, 60));
  }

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
        // FIX-6: dish-specific sensory targets so AI answers reference this dish
        ...(s.sensory_targets ? { sensory_targets: s.sensory_targets } : {}),
        // INTENSITY-1: signal readings for visual/tactile question context
        ...(Object.keys(s.signal_readings).length > 0 ? { signal_readings: s.signal_readings } : {}),
        // SIGNAL-HISTORY-1: temporal trajectory for richer reasoning
        ...(s.signal_history.length > 0 ? { signal_history: s.signal_history } : {}),
        // Equipment: adjusts AI timing and technique answers per cookware
        ...(s.equipment.length > 0 ? { equipment: s.equipment.join(', ') } : {}),
        transcript,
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
        // INTENSITY-1: signal readings give GPT degree + trend, not just presence
        ...(Object.keys(s.signal_readings).length > 0 ? { signal_readings: s.signal_readings } : {}),
        // SIGNAL-HISTORY-1: last ~60s of detector snapshots for trajectory reasoning
        ...(s.signal_history.length > 0 ? { signal_history: s.signal_history } : {}),
        // Equipment: critical for heat correction — cast iron holds heat much
        // longer than nonstick; induction responds instantly vs gas flame.
        ...(s.equipment.length > 0 ? { equipment: s.equipment.join(', ') } : {}),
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
      // FIX-6: dish-specific sensory targets so AI answers reference this dish
      ...(s.sensory_targets ? { sensory_targets: s.sensory_targets } : {}),
      // INTENSITY-1: signal readings give GPT degree + trend context
      ...(Object.keys(s.signal_readings).length > 0 ? { signal_readings: s.signal_readings } : {}),
      // SIGNAL-HISTORY-1: temporal trajectory so GPT knows where signals came from
      ...(s.signal_history.length > 0 ? { signal_history: s.signal_history } : {}),
      // Equipment: adjusts observations and timing for actual cookware in use
      ...(s.equipment.length > 0 ? { equipment: s.equipment.join(', ') } : {}),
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

    if (s.observed.ai_oil_risk === 'warning' || s.observed.ai_oil_risk === 'emergency') {
      s.inferred.heat_level = 'too_high';
    } else if (s.inferred.current_phase === 'searing') {
      s.inferred.heat_level = 'high';
    }

    if (response.urgency_level) {
      const riskMap: Record<string, 'low' | 'medium' | 'high'> = {
        none: 'low', warn: 'medium', alert: 'high', emergency: 'high',
      };
      s.inferred.current_risk = riskMap[response.urgency_level as string] ?? s.inferred.current_risk;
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

      // BUG-81: cap at 50 so the array doesn't grow unbounded across a long session
      if (s.alerts_issued.length > 50) {
        s.alerts_issued.shift();
      }
    }
  }

  onPhaseChange(newPhase: CookingPhase, riskLevel: 'low' | 'medium' | 'high'): void {
    if (!this.s) return;
    const { s } = this;

    if (s.inferred.current_phase !== 'idle' && s.inferred.current_phase !== newPhase) {
      s.phase_history.push({
        phase:    s.inferred.current_phase,
        duration: Math.round((Date.now() - s.phase_started_at) / 1000),
        risk:     riskLevel,
      });
    }

    s.inferred.current_phase = newPhase;
    s.phase_started_at       = Date.now();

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

  onRiskTick(risk: 'low' | 'medium' | 'high'): void {
    if (!this.s) return;
    const prev = this.s.inferred.current_risk;
    this.s.inferred.current_risk = risk;

    // Track consecutive ticks
    if (risk !== 'low') {
      this.s.inferred.consecutive_risk_ticks++;
    } else {
      this.s.inferred.consecutive_risk_ticks = 0;
    }

    // Track risk trend (improving/worsening/stable)
    const riskScore = (r: string) => r === 'high' ? 2 : r === 'medium' ? 1 : 0;
    const delta = riskScore(risk) - riskScore(prev);
    this.s.inferred.risk_trend = delta > 0 ? 'worsening' : delta < 0 ? 'improving' : 'stable';

    // Track time in danger state
    const now = Date.now();
    if (risk !== 'low') {
      if (!this.s.inferred.danger_started_at) {
        this.s.inferred.danger_started_at = now;
      }
      this.s.inferred.time_in_danger_ms = now - this.s.inferred.danger_started_at;
    } else {
      this.s.inferred.danger_started_at = null;
      this.s.inferred.time_in_danger_ms = 0;
    }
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

    // Per-step ingredient tracking resets; dish-level (ARCH-I) does NOT
    s.observed.ingredients_added   = [];
    s.observed.ingredients_pending = step.next_ingredient ? [step.next_ingredient] : [];
  }

  // ARCH-T: called by TriggerEngine when FrameAnalyser detects motion
  setUserMomentum(active: boolean): void {
    if (!this.s) return;
    this.s.user_momentum = active;
  }

  // INTENSITY-1: called by TriggerEngine on every CookingStateFusionEngine tick.
  // Stores the latest per-detector intensity + trend readings so buildLLMState
  // can include them in the prompt without an extra API call.
  updateSignalReadings(readings: Record<string, SignalReading>): void {
    if (!this.s) return;
    this.s.signal_readings = readings;
    // SIGNAL-HISTORY-1: pull the latest snapshot buffer from the fusion engine
    // so buildLLMState can include temporal trajectory in the prompt.
    this.s.signal_history = CookingStateFusionEngine.getInstance().getSignalHistory();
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