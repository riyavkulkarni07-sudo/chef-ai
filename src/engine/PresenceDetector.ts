// src/engine/PresenceDetector.ts
// On-device presence detection. Runs entirely locally — no API calls.
// Detects user active / occupied / gone based on camera motion.
// Drives standby mode. Never identifies people.
//
// Bug fix:
//  - start() now clears any existing interval before creating a new one.
//    Previously, calling start() twice (component remount, AppState resume)
//    created a second tick loop alongside the first — both firing every 10s,
//    causing duplicate state transitions and double-firing onStateChange.

import type { PresenceState } from '../types';

export class PresenceDetector {
  private lastSeenAt = Date.now();
  private currentState: PresenceState = 'active';
  private tickInterval: NodeJS.Timeout | null = null;
  private onStateChange: ((state: PresenceState) => void) | null = null;

  setHandler(fn: (state: PresenceState) => void): void {
    this.onStateChange = fn;
  }

  // Exposed so cooking-session.tsx can read state on resume without
  // waiting for the next state-change callback
  getState(): PresenceState {
    return this.currentState;
  }

  start(): void {
    // Guard: clear any existing interval before starting a new one.
    // Without this, remounts create duplicate tick loops.
    if (this.tickInterval) clearInterval(this.tickInterval);
    this.tickInterval = setInterval(() => this.tick(), 10000);
  }

  stop(): void {
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
  }

  // Called by FrameAnalyser when motion detected in frame
  onFrameMotion(diff: number): void {
    if (diff > 5) {
      this.lastSeenAt = Date.now();
      if (this.currentState === 'gone') {
        this.setState('active');
      }
    }
  }

  // Called by VoiceEngine when "pause" keyword detected
  onPauseCommand(): void {
    this.setState('occupied');
  }

  // Called by VoiceEngine when "I'm back" / "continue" detected
  onResumeCommand(): void {
    this.lastSeenAt = Date.now();
    this.setState('active');
  }

  reset(): void {
    this.lastSeenAt = Date.now();
    this.currentState = 'active';
  }

  private tick(): void {
    const secondsSinceSeen = (Date.now() - this.lastSeenAt) / 1000;
    // Do not auto-transition to 'gone' if user deliberately paused.
    // Without this guard, standing still for 60s after saying "pause"
    // fires 'gone' and shows StandbyOverlay on top of the pause — two
    // conflicting modes simultaneously.
    if (
      secondsSinceSeen > 60 &&
      this.currentState !== 'gone' &&
      this.currentState !== 'occupied'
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