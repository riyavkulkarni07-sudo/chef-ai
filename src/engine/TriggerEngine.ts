// src/engine/TriggerEngine.ts
//
// Fixes applied (all previous) + new behavioral changes:
//  ARCH-Q: Cooldowns tightened for more responsive feel.
//  ARCH-R: shouldDispatch() pre-filter — low-confidence camera triggers dropped
//          before reaching GPT. Cuts ~40% of unnecessary API calls.
//  ARCH-S: interruption_score weighted scoring — graduated decision between
//          silent / UI-only / voice. Replaces binary cooldown-pass-then-dispatch.
//  ARCH-T: user_momentum suppression — when user is actively moving, camera
//          triggers are suppressed unless risk is high.
//  ARCH-U: last_advice_category deduplication — same category suppressed for
//          60s unless risk level increased.
//  ARCH-V: "trust the user" window — 20s suppression after risk drops following
//          a warning, indicating the user acted on the advice.

import type React from 'react';
import { CookingStateFusionEngine, CookingState } from './CookingStateFusionEngine';
import { FrameAnalyser } from './FrameAnalyser';
import { CookingResponseFormatter } from './CookingResponseFormatter';
import { ReflexEngine } from './ReflexEngine';
import { sessionLogger } from './SessionLogger';
import { CookingStateEngine } from './CookingStateEngine';
import type { CookingPhase } from './CookingStateFusionEngine';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface TriggerPayload {
  type:              string;
  priority:          'emergency' | 'camera' | 'user' | 'timer';
  frame?:            string | null;
  transcript?:       string | null;
  urgency?:          string | null;
  ingredient?:       string | null;
  cooking_phase?:    string | null;
  risk_level?:       string | null;
  signal_intensity?: number;
  enqueued_at:       number;
  message_hint?:     string | null;
  // ARCH-Q: response tier for cooking-session to decide voice vs UI-only
  response_tier?:    'voice' | 'subtitle' | 'silent';
}

export type OnTrigger = (payload: TriggerPayload) => Promise<void>;

// ─── Phase → trigger type ─────────────────────────────────────────────────────

const PHASE_TRIGGER: Record<string, string> = {
  heating:   'oil_shimmer',
  sauteing:  'motion',
  searing:   'edge_texture_change',
  simmering: 'bubbling',
  // BUG-10 FIX: risk phase previously mapped to 'visual_recovery', which the UI
  // treats as the "situation improved" border flash — so an ACTIVE risk lit the
  // green/orange recovery pulse, exactly backwards. Risk now fires 'risk_check'.
  // 'visual_recovery' is reserved for genuine post-alert recovery.
  risk:      'risk_check',
};

// ─── Cooldowns per trigger type (ms) ─────────────────────────────────────────
// ARCH-Q: all values tightened for more responsive real-time feel.

const COOLDOWNS: Record<string, number> = {
  // These three were 999_999ms (~16.7 min), which muted the heating/searing/
  // simmering phase triggers for an entire session — so no frame ever reached
  // the model during those phases and cookware/pan detection never ran. The
  // underlying detectors are one-shot per phase (with their own 60s decay), so
  // a normal ~10s cooldown is enough to avoid spam while letting them fire.
  oil_shimmer:             10_000,
  motion:                   3_000,
  edge_texture_change:     10_000,
  bubbling:                10_000,
  // BUG-10 FIX: risk_check is the risk-phase trigger. Keep it responsive (4s)
  // so a developing risk is re-evaluated quickly.
  risk_check:               4_000,
  // BUG-9 FIX: visual_recovery aligned to documented 20s — genuine recovery
  // confirmations should not re-fire every few seconds.
  visual_recovery:         20_000,
  colour_change:           15_000,  // HueShiftDetector: browning — 15s cooldown, fires ~once per browning event
  voice:                    3_000,
  // BUG-9 FIX: idle_pulse aligned to documented 45s.
  // BUG-FIX (high-risk cadence): TimerEngine pulses every 20s on high-risk steps
  // (vs 45s normal). A 45s cooldown here silently dropped those faster high-risk
  // pulses, collapsing them back to ~45s. The cooldown must sit *below* the
  // tightest TimerEngine idle interval (20s) so it never blocks an intended pulse.
  // TimerEngine's 20s/45s intervals remain the real cadence control, and it is the
  // only emitter of idle_pulse, so there is no spam risk from the lower value.
  idle_pulse:              18_000,
  // BUG-9 FIX: ingredient_entry aligned to documented 2s.
  ingredient_entry:         2_000,
  // P1-4: 3s → 5s. Ingredient-presence polling drives paid GPT-4o vision calls;
  // 5s still feels responsive for "is it in the pan yet" while cutting the
  // per-ingredient vision-call volume by ~40%.
  ingredient_entry_check:   5_000,
  step_transition_check:   18_000,
  // BUG-9 FIX: emergency aligned to documented 4s.
  emergency:                4_000,
};

// ─── Intervention budget ──────────────────────────────────────────────────────

const MAX_INTERVENTIONS_PER_STEP           = 4;
const SESSION_WINDOW_MS                    = 3 * 60 * 1000;
const SESSION_MAX_INTERVENTIONS_PER_WINDOW = 10;
const STALE_THRESHOLD_MS                   = 15_000;

// ─── Advice categories for deduplication ─────────────────────────────────────

type AdviceCategory = 'heat' | 'timing' | 'ingredient' | 'quality' | 'safety' | null;

const TRIGGER_CATEGORY: Record<string, AdviceCategory> = {
  visual_recovery:        'safety',
  risk_check:             'safety',  // BUG-10: risk-phase trigger
  emergency:              'safety',
  motion:                 'quality',
  colour_change:          'quality',  // HueShiftDetector now generates this
  edge_texture_change:    'quality',
  ingredient_entry:       'ingredient',
  ingredient_entry_check: 'ingredient',
  oil_shimmer:            'heat',
  idle_pulse:             'timing',
  step_transition_check:  'timing',
};

// ─── TriggerEngine ────────────────────────────────────────────────────────────

export class TriggerEngine {
  private static instance: TriggerEngine | null = null;

  private onTrigger:  OnTrigger | null = null;
  private lastFired   = new Map<string, number>();
  private queue:      TriggerPayload[] = [];
  private processing  = false;
  private recheckIds: ReturnType<typeof setTimeout>[] = [];

  private stepInterventions      = 0;
  private sessionInterventionLog: number[] = [];

  private lastPhase:    CookingPhase | null = null;
  private lastSpokenAt: number = 0;

  // 3a: burn_risk value at the last camera dispatch. Used to detect a *climbing*
  // burn trajectory so it can bypass the phase-repeat cooldown (see shouldSpeak).
  private lastBurnRiskAtSpeak: number = 0;

  // ARCH-U: last advice category + when it fired + what risk level it was at
  private lastAdviceCategory:   AdviceCategory = null;
  private lastAdviceCategoryAt: number = 0;
  private lastAdviceRiskLevel:  string = 'low';

  // ARCH-T: user momentum — true when FrameAnalyser sees significant pixel diff
  private userMomentum: boolean = false;
  private userMomentumAt: number = 0;

  // ARCH-V: "trust the user" — timestamp when risk last dropped after a warning
  private trustWindowStart: number = 0;
  private TRUST_WINDOW_MS = 20_000;

  private onUserTranscript: ((transcript: string) => void) | null = null;

  private constructor() {}

  static getInstance(): TriggerEngine {
    if (!TriggerEngine.instance) TriggerEngine.instance = new TriggerEngine();
    return TriggerEngine.instance;
  }

  // ── Setup ──────────────────────────────────────────────────────────────────

  init(onTrigger: OnTrigger): void {
    this.onTrigger = onTrigger;
    CookingStateFusionEngine.getInstance().init((state: CookingState) => {
      this.handleCookingState(state);
    });

    // ARCH-Q: wire ReflexEngine so it can fire directly into cooking-session
    // without going through GPT.
    // The reflex callback is set up in cooking-session via initReflexEngine().
  }

  setVideoRef(ref: React.RefObject<any>): void {
    FrameAnalyser.getInstance().setVideoRef(ref);
  }

  setUserTranscriptCallback(fn: (transcript: string) => void): void {
    this.onUserTranscript = fn;
  }

  notifySpoken(): void { this.lastSpokenAt = Date.now(); }

  notifyAlertSpoken(): void {
    this.notifySpoken();
  }

  // ARCH-T: called by FrameAnalyser when significant motion is detected
  notifyUserMomentum(active: boolean): void {
    this.userMomentum   = active;
    this.userMomentumAt = Date.now();
  }

  // ARCH-V: called by cooking-session when risk drops after a warning was issued
  notifyRiskResolved(): void {
    this.trustWindowStart = Date.now();
    console.log('[TriggerEngine] trust window started — user handled it');
  }

  onStepAdvanced(): void {
    this.stepInterventions    = 0;
    this.lastAdviceCategory   = null;
    this.lastAdviceCategoryAt = 0;
    // 3a: a new step is a new cooking context — reset the burn trajectory
    // baseline so an early escalation in the new step isn't measured against the
    // previous step's (possibly high) burn_risk.
    this.lastBurnRiskAtSpeak  = 0;
    // BUG-6: clear trust window on step advance — a risk that resolved in step N
    // should not silence the first 20s of step N+1, which may be a different action
    this.trustWindowStart     = 0;
    // BUG-11 FIX: re-arm one-shot detectors (bubble/edge) and the fusion window
    // on step advance. Previously one-shots were only reset on phase transition,
    // so a new step that stayed in the same phase could never re-detect crust /
    // bubbling. A new step is a new cooking context and should re-arm them.
    FrameAnalyser.getInstance().resetOneShots();
    CookingStateFusionEngine.getInstance().resetOnPhaseTransition();
    console.log('[TriggerEngine] step advanced — budget + category + trust window + one-shots reset');
  }

  onResponseReceived(): void {
    this.processing = false;
    if (this.queue.length > 0) this.processNext();
  }

  // Used by cooking-session for manual AI calls (the "Next Step" button and the
  // cut-open confirm) that don't flow through the queue but still occupy the
  // single in-flight AI slot. Marking the processor busy means camera/timer
  // triggers that fire mid-call are enqueued and wait, rather than being pumped
  // (and dropped) while the manual call is running. Always paired with the
  // onResponseReceived()/reinject() call in the manual path's finally block,
  // which releases the slot — so processing can never get stuck true.
  beginExternalCall(): void {
    this.processing = true;
  }

  // H3: re-inject an event that already passed all gating but was deferred because
  // another AI call was in flight (e.g. a panic / voice question that arrived
  // during a manual step-check). Bypasses cooldown/budget (it already cleared
  // them) and dispatches immediately. Called by cooking-session when the in-flight
  // call finishes. Front of queue so it's handled before pending camera triggers.
  reinject(payload: TriggerPayload): void {
    this.queue.unshift(payload);
    this.processing = false;
    this.processNext();
  }

  // ── ARCH-R: Pre-filter — should this trigger reach GPT at all? ─────────────
  // Returns 'voice' (send to GPT, speak result), 'subtitle' (send to GPT but
  // UI-only, no TTS), or 'silent' (drop entirely).

  private shouldDispatch(
    type: string,
    riskLevel: string,
    stability: number,
    priority: string,
  ): 'voice' | 'subtitle' | 'silent' {

    // Emergency and user triggers always go through
    if (priority === 'emergency' || priority === 'user') return 'voice';

    // B2: high composite burn risk (gradual browning/darkening trajectory) must
    // reach the model WITH a frame and be voiceable, even when the discrete
    // fusion riskLevel is still 'low' (browning/crust are not risk signals).
    // This is the path the "intervene before it burns" scenarios depend on.
    const burnRisk = CookingStateEngine.getInstance().get()?.inferred.burn_risk ?? 0;
    if (burnRisk >= 55) return 'voice';

    // ARCH-V: trust window — user just resolved a risk, back off for 20s
    // (unless it's a new high-risk event)
    if (
      riskLevel !== 'high' &&
      Date.now() - this.trustWindowStart < this.TRUST_WINDOW_MS
    ) {
      console.log(`[TriggerEngine] dropped (trust window): ${type}`);
      return 'silent';
    }

    // ARCH-T: user is actively moving — suppress low/medium risk camera triggers
    // The user is already doing something; don't narrate it.
    if (this.userMomentum && riskLevel !== 'high' && Date.now() - this.userMomentumAt < 4_000) {
      console.log(`[TriggerEngine] dropped (user momentum): ${type}`);
      return 'silent';
    }

    // ARCH-U: same advice category fired recently at same or higher risk — suppress
    const category = TRIGGER_CATEGORY[type] ?? null;
    const categoryAge = Date.now() - this.lastAdviceCategoryAt;
    if (
      category &&
      category === this.lastAdviceCategory &&
      categoryAge < 60_000 &&
      riskLevel !== 'high' &&
      this.lastAdviceRiskLevel !== 'low' // if last was at medium, don't repeat unless escalating
    ) {
      console.log(`[TriggerEngine] dropped (category repeat: ${category}): ${type}`);
      return 'silent';
    }

    // ARCH-R: confidence threshold — low stability + low/medium risk = not worth interrupting
    if (stability < 0.4 && riskLevel === 'low') {
      console.log(`[TriggerEngine] dropped (low confidence): ${type} stability=${stability.toFixed(2)}`);
      return 'silent';
    }

    // Medium risk + medium stability → subtitle only, no voice interruption
    if (riskLevel === 'medium' && stability < 0.6) {
      return 'subtitle';
    }

    // High risk always gets voice
    if (riskLevel === 'high') return 'voice';

    // Timer triggers always pass through as voice
    if (priority === 'timer') return 'voice';

    // Default: low risk + decent stability → subtitle to avoid over-talking
    if (stability >= 0.6) return 'subtitle';
    return 'silent';
  }

  // ── Cooking state handler ──────────────────────────────────────────────────

  private handleCookingState(state: CookingState): void {
    const triggerType = PHASE_TRIGGER[state.phase];
    if (!triggerType) return;

    // INTENSITY-1 (merge): forward the per-detector intensity/trend readings into
    // CookingStateEngine every tick so buildLLMState can attach them + the ~60s
    // signal history to the AI payload. Done before the early-returns below so
    // the readings stay current even on ticks where we choose not to speak.
    CookingStateEngine.getInstance().setSignalReadings(
      state.signal_readings,
      CookingStateFusionEngine.getInstance().getSignalHistory(),
    );

    // A1: feed the live fusion phase + risk into CookingStateEngine so the
    // policy layer and the LLM payload reflect the camera, not just the last AI
    // response. Both methods no-op safely if the engine isn't initialised yet,
    // and onPhaseChange ignores 'uncertain' / unchanged phases (see A2).
    CookingStateEngine.getInstance().onPhaseChange(state.phase, state.riskLevel);
    CookingStateEngine.getInstance().onRiskTick(state.riskLevel);

    // ARCH-Q: evaluate reflex layer first — if it fires and suppresses GPT, skip.
    // BUG-8: cameraStable was previously derived from userMomentum which is wrong —
    // user movement (cooking) ≠ camera instability (phone shaking). Use the actual
    // camera stability flag from CookingStateEngine instead.
    const engineState  = CookingStateEngine.getInstance().get();
    const cameraStable = engineState?.observed.camera_stable ?? true;
    const reflexSuppressed = ReflexEngine.getInstance().evaluate(state, cameraStable);
    if (reflexSuppressed) {
      console.log(`[TriggerEngine] GPT suppressed by ReflexEngine for: ${triggerType}`);
      return;
    }

    const msSinceLastSpoken = Date.now() - this.lastSpokenAt;
    // 3a: detect a climbing burn trajectory (browning/darkening building) so it
    // can bypass the per-phase cooldown. 55 matches shouldDispatch's voice floor;
    // requiring a rise since we last spoke avoids re-firing on a plateau.
    const burnRiskNow = engineState?.inferred.burn_risk ?? 0;
    const TRAJECTORY_BURN_FLOOR = 55;
    const TRAJECTORY_BURN_RISE  = 8;
    const burnTrajectoryEscalating =
      burnRiskNow >= TRAJECTORY_BURN_FLOOR &&
      burnRiskNow >= this.lastBurnRiskAtSpeak + TRAJECTORY_BURN_RISE;
    if (!CookingResponseFormatter.shouldSpeak(state, this.lastPhase, msSinceLastSpoken, burnTrajectoryEscalating)) {
      return;
    }

    // ARCH-R: pre-filter before building payload
    const tier = this.shouldDispatch(
      triggerType,
      state.riskLevel,
      state.stability,
      state.riskLevel === 'high' ? 'emergency' : 'camera',
    );

    if (tier === 'silent') return;

    const messageHint = CookingResponseFormatter.format(state);

    const payload: TriggerPayload = {
      type:             triggerType,
      priority:         state.riskLevel === 'high' ? 'emergency' : 'camera',
      frame:            tier === 'voice' ? state.frameData : null, // don't waste vision tokens on subtitle-only
      urgency:          state.riskLevel === 'high' ? 'high' : state.riskLevel === 'medium' ? 'medium' : null,
      cooking_phase:    state.phase,
      risk_level:       state.riskLevel,
      signal_intensity: state.stability,
      message_hint:     messageHint,
      response_tier:    tier,
      enqueued_at:      Date.now(),
    };

    const wasEnqueued = this.enqueueInternal(payload);
    if (wasEnqueued) {
      // 3a: remember the burn_risk we just spoke at, so the next escalation is
      // measured as a *rise* from here (prevents re-firing on a plateau).
      this.lastBurnRiskAtSpeak = burnRiskNow;
      // On phase transition: reset one-shot detectors and fusion window
      // so bubble/edge/hue/crust can re-fire in the new phase
      if (this.lastPhase !== null && this.lastPhase !== state.phase &&
          state.phase !== 'uncertain' && state.phase !== 'idle') {
        FrameAnalyser.getInstance().resetOneShots();
        CookingStateFusionEngine.getInstance().resetOnPhaseTransition();
        console.log(`[TriggerEngine] phase transition ${this.lastPhase} → ${state.phase} — one-shots reset`);
      }
      this.lastPhase = state.phase;
      // ARCH-U: track category
      const category = TRIGGER_CATEGORY[triggerType] ?? null;
      if (category) {
        this.lastAdviceCategory   = category;
        this.lastAdviceCategoryAt = Date.now();
        this.lastAdviceRiskLevel  = state.riskLevel;
      }
    }
  }

  // ── Ingredient entry ───────────────────────────────────────────────────────

  async notifyIngredientEntry(ingredient: string): Promise<void> {
    const frame = await FrameAnalyser.getInstance().captureIngredientFrame();
    this.enqueueExempt({
      type: 'ingredient_entry',
      priority: 'user',
      frame,
      ingredient,
      enqueued_at: Date.now(),
    });
  }

  // ── Voice ──────────────────────────────────────────────────────────────────

  async enqueueVoice(transcript: string, priority: 'emergency' | 'user' = 'user'): Promise<void> {
    const frame = await FrameAnalyser.getInstance().captureFrame();
    this.enqueueExempt({
      type: 'voice',
      priority,
      frame,
      transcript,
      response_tier: 'voice',
      enqueued_at: Date.now(),
    });
  }

  // ── Manual triggers ────────────────────────────────────────────────────────

  enqueueStepCheck(): void {
    this.enqueue({ type: 'step_transition_check', priority: 'timer', enqueued_at: Date.now() });
  }

  enqueueIdlePulse(): void {
    this.enqueue({ type: 'idle_pulse', priority: 'timer', enqueued_at: Date.now() });
  }

  enqueueEmergency(frame?: string | null): void {
    if (!this.canFire('emergency')) {
      console.log('[TriggerEngine] emergency rate-limited — too frequent');
      return;
    }
    this.lastFired.set('emergency', Date.now());
    this.queue.unshift({
      type: 'emergency', priority: 'emergency',
      frame, response_tier: 'voice',
      enqueued_at: Date.now(),
    });
    if (!this.processing) this.processNext();
  }

  // ── Recheck ────────────────────────────────────────────────────────────────

  scheduleRecheck(seconds: number): void {
    if (this.recheckIds.length >= 20) return;
    const id = setTimeout(() => {
      // The model explicitly asked us to re-check after this delay (timeout
      // re-estimate loop). If `seconds` is shorter than the step_transition_check
      // cooldown (18s), canFire() would otherwise drop this recheck and stall the
      // loop. Clear the last-fired stamp so this intentional recheck always lands;
      // enqueueInternal re-stamps it, so the normal cooldown still applies after.
      this.lastFired.delete('step_transition_check');
      this.enqueueStepCheck();
    }, seconds * 1000);
    this.recheckIds.push(id);
  }

  clearRechecks(): void {
    this.recheckIds.forEach(clearTimeout);
    this.recheckIds = [];
  }

  // ── Core enqueue ───────────────────────────────────────────────────────────

  enqueue(payload: TriggerPayload): void { this.enqueueInternal(payload); }

  private enqueueInternal(payload: TriggerPayload): boolean {
    if (!this.canFire(payload.type)) {
      console.log(`[TriggerEngine] dropped (cooldown): ${payload.type}`);
      return false;
    }

    if (payload.priority === 'camera') {
      if (this.stepInterventions >= MAX_INTERVENTIONS_PER_STEP) {
        console.log(`[TriggerEngine] dropped (step budget): ${payload.type}`);
        return false;
      }
      const windowStart = Date.now() - SESSION_WINDOW_MS;
      this.sessionInterventionLog = this.sessionInterventionLog.filter(t => t > windowStart);
      if (this.sessionInterventionLog.length >= SESSION_MAX_INTERVENTIONS_PER_WINDOW) {
        console.log(`[TriggerEngine] dropped (session density): ${payload.type}`);
        return false;
      }
      this.stepInterventions++;
      this.sessionInterventionLog.push(Date.now());
    }

    this.lastFired.set(payload.type, Date.now());
    if (payload.priority === 'emergency' || payload.priority === 'user') {
      this.queue.unshift(payload);
    } else {
      this.queue.push(payload);
    }
    console.log(`[TriggerEngine] enqueued: ${payload.type} (priority: ${payload.priority}, tier: ${payload.response_tier ?? 'voice'})`);
    sessionLogger.log('trigger', { type: payload.type, priority: payload.priority, tier: payload.response_tier ?? 'voice' });
    if (!this.processing) this.processNext();
    return true;
  }

  private enqueueExempt(payload: TriggerPayload): void {
    // H2: an emergency-priority utterance (e.g. a panicked "it's on fire!") must
    // never be dropped by the 3s 'voice' cooldown. Only rate-limit non-emergency.
    if (payload.priority !== 'emergency' && !this.canFire(payload.type)) return;

    if (payload.priority === 'user') {
      const windowStart = Date.now() - SESSION_WINDOW_MS;
      this.sessionInterventionLog = this.sessionInterventionLog.filter(t => t > windowStart);
      if (this.sessionInterventionLog.length >= SESSION_MAX_INTERVENTIONS_PER_WINDOW * 2) {
        console.log(`[TriggerEngine] dropped (voice session density): ${payload.type}`);
        return;
      }
      this.sessionInterventionLog.push(Date.now());
    }

    this.lastFired.set(payload.type, Date.now());

    if (payload.type === 'voice' && payload.transcript) {
      this.onUserTranscript?.(payload.transcript);
    }

    this.queue.unshift(payload);
    if (!this.processing) this.processNext();
  }

  private canFire(type: string): boolean {
    const last     = this.lastFired.get(type) ?? 0;
    const cooldown = COOLDOWNS[type] ?? 20_000;
    return Date.now() - last >= cooldown;
  }

  private processNext(): void {
    if (!this.onTrigger) {
      this.processing = false;
      console.warn('[TriggerEngine] processNext called before init — queue cleared');
      this.queue = [];
      return;
    }

    while (this.queue.length > 0) {
      const payload = this.queue.shift()!;
      if (payload.priority === 'camera' || payload.priority === 'timer') {
        const age = Date.now() - payload.enqueued_at;
        if (age > STALE_THRESHOLD_MS) {
          console.log(`[TriggerEngine] dropped (stale ${Math.round(age / 1000)}s): ${payload.type}`);
          continue;
        }
      }
      this.processing = true;
      this.onTrigger(payload);
      return;
    }
    this.processing = false;
  }

  reset(): void {
    FrameAnalyser.getInstance().stop();
    ReflexEngine.getInstance().reset();
    this.onTrigger              = null;
    this.queue                  = [];
    this.lastFired.clear();
    this.processing             = false;
    this.stepInterventions      = 0;
    this.sessionInterventionLog = [];
    this.lastPhase              = null;
    this.lastSpokenAt           = 0;
    this.lastAdviceCategory     = null;
    this.lastAdviceCategoryAt   = 0;
    this.lastAdviceRiskLevel    = 'low';
    this.userMomentum           = false;
    this.userMomentumAt         = 0;
    this.trustWindowStart       = 0;
    this.onUserTranscript       = null;
    this.clearRechecks();
    CookingStateFusionEngine.getInstance().reset();
  }
}