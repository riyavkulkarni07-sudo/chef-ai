// src/engine/TriggerEngine.ts
// Central event gate for all cooking triggers.
// Controls cooldowns, dedup, standby, pause, and recheck scheduling.
//
// Bug fixes applied:
//  - scheduleRecheck stores timeout IDs in recheckTimeouts[] — cancellable on teardown
//  - clearRechecks() method added — called in reset() and session teardown
//  - reset() clears rechecks before resetting other state

import type { TriggerEvent } from '../types';
import type { FrameAnalyser } from './FrameAnalyser';
import type { TimerEngine } from './TimerEngine';
import type { RecipeStep } from '../types';

export class TriggerEngine {
  private static instance: TriggerEngine;

  static getInstance(): TriggerEngine {
    if (!this.instance) this.instance = new TriggerEngine();
    return this.instance;
  }

  private lastCallAt = 0;
  private lastCallAtPerType = new Map<string, number>();
  private lastAlertAt = 0;
  private recentTypes = new Map<string, number>();
  private onFire: ((event: TriggerEvent) => void) | null = null;
  private isInStandby = false;
  private isPaused = false;

  // Stored recheck timeout IDs — cleared on reset/teardown
  private recheckTimeouts: NodeJS.Timeout[] = [];

  // Per-type cooldown overrides. Types not listed use the global 15s default.
  private readonly perTypeCooldown: Record<string, number> = {
    ingredient_entry_check: 8000,   // polls every 8s when watching for ingredient
    voice:                  2000,   // voice queries can fire more frequently
  };

  // These bypass the 20s post-alert suppression gate.
  // Session control events must fire even right after TTS spoke.
  private readonly bypassAlertSuppression = new Set([
    'resume_from_pause',
    'standby_return',
    'user_returned_pending_step',
    'session_start',
  ]);

  // These bypass the 30s dedup gate — they fire on schedule regardless.
  private readonly noDedup = new Set([
    'step_transition_check',
    'ingredient_entry_check',
    'standby_return',
    'resume_from_pause',
    'user_returned_pending_step',
    'session_start',
  ]);

  setHandler(fn: (event: TriggerEvent) => void): void {
    this.onFire = fn;
  }

  notifyAlertSpoken(): void {
    this.lastAlertAt = Date.now();
  }

  setStandby(val: boolean): void {
    this.isInStandby = val;
  }

  setPaused(val: boolean): void {
    this.isPaused = val;
  }

  isStandby(): boolean {
    return this.isInStandby;
  }

  // ── enqueue ────────────────────────────────────────────────────────────────
  // Main entry point. Applies all gates before firing.

  enqueue(event: TriggerEvent): void {
    const now = Date.now();

    // EMERGENCY — always fires, bypasses every gate
    if (event.priority === 'emergency') {
      this.onFire?.(event);
      return;
    }

    // Standby or paused — block everything except emergency
    if (this.isInStandby || this.isPaused) return;

    // Per-type cooldown (ingredient_entry_check has 8s, others 15s)
    const cooldown = this.perTypeCooldown[event.type] ?? 15000;
    const lastForType = this.lastCallAtPerType.get(event.type) ?? 0;
    if (now - lastForType < cooldown) return;

    // Post-alert suppression: 20s after TTS spoke
    if (
      !this.bypassAlertSuppression.has(event.type) &&
      now - this.lastAlertAt < 20000
    ) return;

    // Dedup gate: 30s between identical event types (unless in noDedup)
    if (!this.noDedup.has(event.type)) {
      const lastSeen = this.recentTypes.get(event.type) ?? 0;
      if (now - lastSeen < 30000) return;
    }

    this.lastCallAt = now;
    this.lastCallAtPerType.set(event.type, now);
    this.recentTypes.set(event.type, now);
    this.onFire?.(event);
  }

  // ── handleProceed ──────────────────────────────────────────────────────────
  // Called when AI returns proceed_to_next: true.
  // Guards against nextStep === undefined (last step completed).

  handleProceed(
    nextStep: RecipeStep | undefined,
    timerEngine: TimerEngine,
    onSpeak: (text: string) => void,
    onComplete?: () => void
  ): void {
    if (!nextStep) {
      // Recipe complete
      timerEngine.clearAll();
      onSpeak("That's it — you're done. Enjoy your meal.");
      onComplete?.();
      return;
    }
    timerEngine.startStep(nextStep, onSpeak);
  }

  // ── scheduleRecheck ────────────────────────────────────────────────────────
  // Schedules a step_transition_check after a delay.
  // Timeout ID stored so it can be cancelled on teardown.
  // Uses fireNow() — bypasses cooldown gates so it always fires.

  scheduleRecheck(
    seconds: number,
    triggerType: string,
    frameAnalyser: FrameAnalyser
  ): void {
    const id = setTimeout(async () => {
      // Remove self from array
      const idx = this.recheckTimeouts.indexOf(id);
      if (idx > -1) this.recheckTimeouts.splice(idx, 1);

      // Respect standby and pause — but not cooldown gates
      if (this.isInStandby || this.isPaused) return;

      const frame = await frameAnalyser.captureFrame();
      this.fireNow({ type: triggerType, priority: 'timer', frame });
    }, seconds * 1000);

    this.recheckTimeouts.push(id);
  }

  // ── clearRechecks ──────────────────────────────────────────────────────────
  // Cancels all pending recheck timeouts. Call on session teardown.

  clearRechecks(): void {
    this.recheckTimeouts.forEach(t => clearTimeout(t));
    this.recheckTimeouts = [];
  }

  // ── fireNow ────────────────────────────────────────────────────────────────
  // Bypasses cooldown and dedup gates.
  // Only used by scheduleRecheck — not for general use.

  private fireNow(event: TriggerEvent): void {
    const now = Date.now();
    this.lastCallAt = now;
    this.lastCallAtPerType.set(event.type, now);
    this.recentTypes.set(event.type, now);
    this.onFire?.(event);
  }

  // ── reset ──────────────────────────────────────────────────────────────────
  // MUST be called as the very first line of every new cooking session.
  // Clears all state from the previous session.
  // TriggerEngine is a singleton — without reset(), old cooldowns and
  // standby/paused state bleed into the new session.

  reset(): void {
    this.clearRechecks(); // cancel pending rechecks first
    this.lastCallAt = 0;
    this.lastCallAtPerType.clear();
    this.lastAlertAt = 0;
    this.recentTypes.clear();
    this.isInStandby = false;
    this.isPaused = false;
    // onFire intentionally NOT reset — caller sets it via setHandler() after reset()
  }
}