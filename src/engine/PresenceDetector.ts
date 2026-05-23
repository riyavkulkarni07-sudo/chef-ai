// src/engine/PresenceDetector.ts
// On-device presence detection. Runs entirely locally — no API calls.
//
// ALIVE IMPACT: Presence detection decides when the AI goes silent (user left)
// and when it wakes back up (user returned). Getting this wrong means either
// a silent AI while the user is cooking, or an AI that keeps talking into
// an empty kitchen. Both kill the "alive" feeling.
//
// Fixes applied:
//  BUG-104: Auto-recovery from 'gone' state. Previously the user had to
//           explicitly call onResumeCommand() (a UI tap) to come back.
//           Now any motion signal OR voice trigger resets presence to 'active'.
//           onFrameMotion() is now wired to FrameAnalyser signals in cooking-session.
//  BUG-105: occupiedSince timestamp added. A user who taps "pause" and never
//           resumes was permanently stuck at 'occupied', which blocked standby
//           and left the AI awake forever. After 15 minutes of occupied state,
//           auto-transition to 'gone' → standby activates normally.
//  BUG-106: reset() now clears onStateChange handler. Prevents old session's
//           callback from firing into a new session's React state.
//  BUG-107: Converted to singleton. TriggerEngine, cooking-session, and
//           StandbyOverlay were potentially creating separate instances with
//           no shared state.

import type { PresenceState } from '../types';

const GONE_THRESHOLD_SECONDS     = 60;    // 60s of no motion → gone
const TICK_INTERVAL_MS           = 10_000; // check every 10s
const OCCUPIED_AUTO_GONE_MS      = 15 * 60_000; // BUG-105: 15min occupied → gone

export class PresenceDetector {
  // BUG-107: singleton instance
  private static instance: PresenceDetector | null = null;

  private lastSeenAt    = Date.now();
  private occupiedSince = 0;          // BUG-105: when 'occupied' began
  private currentState: PresenceState = 'active';
  private tickInterval: ReturnType<typeof setInterval> | null = null;
  private onStateChange: ((state: PresenceState) => void) | null = null;

  private constructor() {}

  // BUG-107: singleton accessor
  static getInstance(): PresenceDetector {
    if (!PresenceDetector.instance) {
      PresenceDetector.instance = new PresenceDetector();
    }
    return PresenceDetector.instance;
  }

  setHandler(fn: (state: PresenceState) => void): void {
    this.onStateChange = fn;
  }

  getState(): PresenceState {
    return this.currentState;
  }

  start(): void {
    if (this.tickInterval) clearInterval(this.tickInterval);
    this.lastSeenAt = Date.now();
    this.tickInterval = setInterval(() => this.tick(), TICK_INTERVAL_MS);
  }

  stop(): void {
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
  }

  // BUG-104: onFrameMotion is now actually effective.
  // FrameAnalyser motion signals (motion_started, motion_stopped) call this
  // from cooking-session.tsx so presence updates on real cooking activity,
  // not just voice commands.
  onFrameMotion(diffMagnitude: number): void {
    if (diffMagnitude > 5) {
      this.lastSeenAt = Date.now();
      if (this.currentState === 'gone') {
        // BUG-104: motion while gone = user returned to kitchen
        this.setState('active');
      }
    }
  }

  // BUG-104: called by VoiceEngine when any speech is detected.
  // If the user speaks, they're obviously present.
  onVoiceActivity(): void {
    this.lastSeenAt = Date.now();
    if (this.currentState === 'gone') {
      this.setState('active');
    }
  }

  onPauseCommand(): void {
    // BUG-105: record when occupied began so we can auto-transition later
    this.occupiedSince = Date.now();
    this.setState('occupied');
  }

  onResumeCommand(): void {
    this.lastSeenAt   = Date.now();
    this.occupiedSince = 0;
    this.setState('active');
  }

  reset(): void {
    this.stop();
    this.lastSeenAt    = Date.now();
    this.occupiedSince = 0;
    this.currentState  = 'active';
    // BUG-106: clear the handler so old session callbacks don't fire
    // Callers must re-register with setHandler() after reset.
    this.onStateChange = null;
  }

  private tick(): void {
    const now = Date.now();

    // BUG-105: occupied for too long → auto-transition to gone.
    // This activates standby correctly even if the user never taps Resume.
    if (
      this.currentState === 'occupied' &&
      this.occupiedSince > 0 &&
      (now - this.occupiedSince) > OCCUPIED_AUTO_GONE_MS
    ) {
      this.occupiedSince = 0;
      this.setState('gone');
      return;
    }

    const secondsSinceSeen = (now - this.lastSeenAt) / 1000;

    if (
      secondsSinceSeen > GONE_THRESHOLD_SECONDS &&
      this.currentState !== 'gone' &&
      this.currentState !== 'occupied'  // occupied has its own timer above
    ) {
      this.setState('gone');
    }
  }

  private setState(state: PresenceState): void {
    if (state === this.currentState) return;
    this.currentState = state;
    this.onStateChange?.(state);
  }
}