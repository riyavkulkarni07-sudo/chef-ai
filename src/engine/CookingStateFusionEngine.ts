// src/engine/CookingStateFusionEngine.ts
// 5-tick rolling window signal fusion engine.
//
// Fixes applied:
//  BUG-72: reset() now called inside init() — singleton window cleared on re-init.
//  BUG-73: min window lowered to 1 tick — first meaningful signal fires immediately.
//  BUG-74: dark_region → 'risk', steam_detected → 'simmering' added to SIGNAL_PHASE.
//  BUG-75: RISK_HIGH_TICKS separate constant replaces RISK_CONFIRM_TICKS * 2.
//  BUG-76: stability counts tick *presence* not signal *sum* — prevents >1.0 values.
//  BUG-98: tick() now accepts frameData as second arg — fusion engine owns the frame.
//  ARCH-K: resetForSession() exposed — ShimmerDetector/EdgeDetector done flags reset.

export type CookingPhase =
  | 'idle'
  | 'heating'
  | 'sauteing'
  | 'searing'
  | 'simmering'
  | 'risk'
  | 'uncertain';

export type CookingSignal =
  | 'oil_shimmer'
  | 'motion_started'
  | 'motion_stopped'
  | 'bubbling'
  | 'edge_crust'
  | 'rapid_darkening'
  | 'smoke_detected'
  | 'dark_region'
  | 'steam_detected'
  | 'colour_change';  // HueShiftDetector: browning/caramelization/Maillard

export type RiskLevel = 'low' | 'medium' | 'high';

export interface CookingState {
  phase:     CookingPhase;
  riskLevel: RiskLevel;
  stability: number;       // 0.0 – 1.0
  frameData: string | null;
}

type OnStateChange = (state: CookingState) => void;

const WINDOW_SIZE         = 5;
const PHASE_CONFIRM_TICKS = 2;
// BUG-75: separate constants so they can be tuned independently
// BUG-FIX: raised from 1 → 3 and from 2 → 5.
// At 1/2, a single dark frame immediately produced medium risk and just 2 frames
// (~3s at 1500ms interval) escalated to emergency — firing visual_recovery on
// the very first warmup frame in a normal kitchen. With 3/5, 4.5s / 7.5s of
// sustained darkness is required, which never happens in ambient conditions.
const RISK_CONFIRM_TICKS  = 3;
const RISK_HIGH_TICKS     = 5;

// BUG-74: dark_region and steam_detected now mapped
const SIGNAL_PHASE: Partial<Record<CookingSignal, CookingPhase>> = {
  rapid_darkening: 'risk',
  smoke_detected:  'risk',
  dark_region:     'risk',      // BUG-74 fix: dark region is a risk signal
  oil_shimmer:     'heating',
  motion_started:  'sauteing',
  motion_stopped:  'sauteing',
  bubbling:        'simmering',
  steam_detected:  'simmering', // BUG-74 fix: steam indicates simmering
  edge_crust:      'searing',
  colour_change:   'searing',  // browning/caramelization maps to searing phase
};

const RISK_SIGNALS: Set<CookingSignal> = new Set([
  'rapid_darkening',
  'smoke_detected',
  'dark_region',
]);

export class CookingStateFusionEngine {
  private static instance: CookingStateFusionEngine | null = null;

  private window:    Array<Set<CookingSignal>> = [];
  private frameLog:  Array<string | null> = [];  // BUG-98: frame per tick
  private onState:   OnStateChange | null = null;
  private lastPhase: CookingPhase = 'idle';
  private lastFrame: string | null = null;

  private constructor() {}

  static getInstance(): CookingStateFusionEngine {
    if (!CookingStateFusionEngine.instance) {
      CookingStateFusionEngine.instance = new CookingStateFusionEngine();
    }
    return CookingStateFusionEngine.instance;
  }

  // BUG-72: reset() called inside init() — window data from prior session
  // never bleeds into the next one even when re-using the singleton.
  init(onState: OnStateChange): void {
    this.reset();
    this.onState = onState;
  }

  reset(): void {
    this.window    = [];
    this.frameLog  = [];
    this.lastPhase = 'idle';
    this.lastFrame = null;
  }

  // ARCH-K: resetForSession() resets the engine for a new cooking session.
  // Called by FrameAnalyser.resetDetectors() at session start so one-shot
  // detectors (ShimmerDetector, EdgeDetector) can re-fire.
  resetForSession(): void {
    this.reset();
  }

  // Called by TriggerEngine on phase transition — clears the rolling window
  // so the new phase can establish itself without old signals bleeding in.
  // One-shot detector resets happen in FrameAnalyser.resetOneShots().
  resetOnPhaseTransition(): void {
    this.window   = [];
    this.frameLog = [];
    // lastPhase preserved intentionally — needed for uncertain phase detection
    console.log('[CookingStateFusionEngine] window cleared for phase transition');
  }

  setLastFrame(frame: string | null): void {
    this.lastFrame = frame;
  }

  // BUG-98: second parameter accepts frameData from FrameAnalyser.
  // Previously FrameAnalyser called setLastFrame() separately; the two calls
  // could race. Now the frame is passed atomically with the signals.
  tick(signals: Set<CookingSignal>, frameData?: string | null): void {
    if (frameData !== undefined) this.lastFrame = frameData || null;

    this.window.push(signals);
    this.frameLog.push(this.lastFrame);
    if (this.window.length > WINDOW_SIZE) {
      this.window.shift();
      this.frameLog.shift();
    }

    // BUG-73: was >= 2, now >= 1 — first real signal fires immediately
    if (this.window.length < 1) return;

    // Count each signal across the window
    const counts = new Map<CookingSignal, number>();
    for (const tickSignals of this.window) {
      for (const sig of tickSignals) {
        counts.set(sig, (counts.get(sig) ?? 0) + 1);
      }
    }

    // ── Risk level ────────────────────────────────────────────────────────
    let riskLevel: RiskLevel = 'low';
    for (const sig of RISK_SIGNALS) {
      const count = counts.get(sig) ?? 0;
      // BUG-75: RISK_HIGH_TICKS is now a separate named constant
      if (count >= RISK_HIGH_TICKS)     { riskLevel = 'high';   break; }
      if (count >= RISK_CONFIRM_TICKS)  { riskLevel = 'medium'; break; }
    }

    // ── Phase ─────────────────────────────────────────────────────────────
    let detectedPhase: CookingPhase = 'idle';
    let phaseTicks    = 0;

    const phaseOrder: CookingPhase[] = [
      'risk', 'heating', 'sauteing', 'simmering', 'searing',
    ];

    for (const phase of phaseOrder) {
      const phaseSignals = Object.entries(SIGNAL_PHASE)
        .filter(([, p]) => p === phase)
        .map(([s]) => s as CookingSignal);

      // BUG-76: count TICKS that had at least one signal for this phase,
      // not the SUM of signals. Prevents stability > 1.0.
      const ticksForPhase = this.window.filter(tickSet =>
        phaseSignals.some(sig => tickSet.has(sig))
      ).length;

      if (ticksForPhase >= PHASE_CONFIRM_TICKS) {
        detectedPhase = phase;
        phaseTicks    = ticksForPhase;
        break;
      }
    }

    if (detectedPhase === 'idle' && this.lastPhase !== 'idle') {
      detectedPhase = 'uncertain';
    }

    // BUG-76: stability is now tick fraction, always in [0, 1]
    const stability = this.window.length > 0
      ? Math.min(1, phaseTicks / this.window.length)
      : 0;

    // Use the most recent frame that had signals
    const latestFrame = [...this.frameLog].reverse().find(f => f !== null) ?? null;

    const state: CookingState = {
      phase:     detectedPhase,
      riskLevel,
      stability,
      frameData: latestFrame,
    };

    this.lastPhase = detectedPhase;
    this.onState?.(state);
  }
}