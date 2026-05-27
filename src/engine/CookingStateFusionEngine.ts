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

// INTENSITY-1: per-detector reading with intensity + trend.
// Passed to CookingStateEngine so buildLLMState can include richer signal context.
export interface SignalReading {
  intensity:  number;  // 0.0-1.0, normalized per detector
  trend:      'rapidly_increasing' | 'increasing' | 'stable' | 'decreasing' | 'rapidly_decreasing';
  delta_60s:  number;  // intensity change over last ~6 ticks (≈5.4s at 900ms)
}

export interface CookingState {
  phase:           CookingPhase;
  riskLevel:       RiskLevel;
  stability:       number;       // 0.0 – 1.0
  frameData:       string | null;
  signal_readings: Record<string, SignalReading>;  // INTENSITY-1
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
  // INTENSITY-1: rolling buffer of per-detector intensity maps for trend tracking.
  // Stores last 6 ticks (~5.4s at 900ms). NOT reset on phase transitions —
  // intensity trends across phases carry useful information (e.g. oil temp
  // doesn't reset when we transition from heating to sauteing).
  private intensityBuffer: Array<Map<string, number>> = [];

  // SIGNAL-HISTORY-1: snapshot buffer for temporal continuity.
  // Stores a compact snapshot of signal_readings every ~10s (every 11th tick
  // at 900ms = 9.9s). Last 6 snapshots = ~60s of detector history.
  // Gives GPT a trajectory ("was 0.06 two minutes ago, now 0.71") rather than
  // just the current moment. Sent to CookingStateEngine via getSignalHistory().
  private signalHistoryBuffer: Array<{ t_s: number; readings: Record<string, { i: number; tr: string }> }> = [];
  private signalHistoryTickCount = 0;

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
    this.window               = [];
    this.frameLog             = [];
    this.lastPhase            = 'idle';
    this.lastFrame            = null;
    this.intensityBuffer      = [];
    this.signalHistoryBuffer  = [];
    this.signalHistoryTickCount = 0;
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

  // SIGNAL-HISTORY-1: returns the last 6 snapshots (oldest first) for
  // inclusion in buildLLMState. Each snapshot is ~10s apart, giving GPT
  // a ~60s trajectory of detector readings to reason from.
  getSignalHistory(): Array<{ t_s: number; readings: Record<string, { i: number; tr: string }> }> {
    return this.signalHistoryBuffer;
  }

  // BUG-98: second parameter accepts frameData from FrameAnalyser.
  // Previously FrameAnalyser called setLastFrame() separately; the two calls
  // could race. Now the frame is passed atomically with the signals.
  // INTENSITY-1: third parameter accepts per-detector intensity readings for
  // trend tracking across the rolling buffer.
  tick(signals: Set<CookingSignal>, frameData?: string | null, intensities?: Map<string, number>): void {
    if (frameData !== undefined) this.lastFrame = frameData || null;

    this.window.push(signals);
    this.frameLog.push(this.lastFrame);
    if (this.window.length > WINDOW_SIZE) {
      this.window.shift();
      this.frameLog.shift();
    }

    // INTENSITY-1: update intensity buffer and compute trends
    const signal_readings: Record<string, SignalReading> = {};
    if (intensities && intensities.size > 0) {
      this.intensityBuffer.push(intensities);
      if (this.intensityBuffer.length > 6) this.intensityBuffer.shift();

      for (const [key, current] of intensities) {
        // Compare against oldest reading in buffer for ~60s delta
        const oldest = this.intensityBuffer[0]?.get(key) ?? current;
        const delta  = current - oldest;
        let trend: SignalReading['trend'] = 'stable';
        if      (delta >  0.15) trend = 'rapidly_increasing';
        else if (delta >  0.05) trend = 'increasing';
        else if (delta < -0.15) trend = 'rapidly_decreasing';
        else if (delta < -0.05) trend = 'decreasing';
        // Only include detectors with meaningful activity to keep prompt lean
        if (current > 0.02 || Math.abs(delta) > 0.02) {
          signal_readings[key] = {
            intensity: Math.round(current * 1000) / 1000,
            trend,
            delta_60s: Math.round(delta * 1000) / 1000,
          };
        }
      }

      // SIGNAL-HISTORY-1: snapshot every 11th tick (~9.9s at 900ms).
      // Only snapshot when at least one detector is active — avoids storing
      // empty snapshots during idle periods before cooking starts.
      this.signalHistoryTickCount++;
      if (this.signalHistoryTickCount >= 11 && Object.keys(signal_readings).length > 0) {
        this.signalHistoryTickCount = 0;
        const snapshot: { t_s: number; readings: Record<string, { i: number; tr: string }> } = {
          t_s:      Math.round(Date.now() / 1000),
          readings: {},
        };
        for (const [k, v] of Object.entries(signal_readings)) {
          // Compact format: only intensity + trend (delta_60s redundant in history)
          snapshot.readings[k] = { i: v.intensity, tr: v.trend };
        }
        this.signalHistoryBuffer.push(snapshot);
        if (this.signalHistoryBuffer.length > 6) this.signalHistoryBuffer.shift();
      }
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
      phase:           detectedPhase,
      riskLevel,
      stability,
      frameData:       latestFrame,
      signal_readings,
    };

    this.lastPhase = detectedPhase;
    this.onState?.(state);
  }
}