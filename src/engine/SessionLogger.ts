// src/engine/SessionLogger.ts
//
// Lightweight, OFF-HOT-PATH session tracer. Its job is to make the first real
// phone cook a diagnostic goldmine instead of a vibe check: it records what the
// system SAW (detector firings), what it DECIDED (triggers, reflexes), and what
// it SAID (AI calls + responses), each timestamped relative to session start.
//
// Two output channels:
//   1. A structured `[TRACE] {json}` console line per event — visible in Metro /
//      `adb logcat` on dev & preview builds, which is exactly the build type used
//      for testing. Zero extra setup.
//   2. A JSON file written to documentDirectory on session end (best-effort), so
//      a full trace can be pulled off a dev build for offline replay.
//
// Design constraints honoured:
//   • Never throws into a caller (all writes are guarded).
//   • Bounded memory (ring buffer) so a long cook can't grow unbounded.
//   • No imports of other engines → no circular-dependency risk.
//   • Detector ticks are NOT logged every frame — callers log only when something
//     fires, keeping volume low and the cooking loop unaffected.

import * as FileSystem from 'expo-file-system';

export type TraceEvent = {
  t: number;                          // ms since session start
  kind: string;                       // 'info'|'detector'|'trigger'|'ai_call'|'ai_response'|'reflex'|'cap'|'smoke_suppressed'
  data?: Record<string, unknown>;
};

class SessionLogger {
  private events: TraceEvent[] = [];
  private startMs = 0;
  private sessionId = '';
  private enabled = true;
  private readonly MAX_EVENTS = 4000;  // ring-buffer cap

  startSession(sessionId: string): void {
    this.sessionId = sessionId;
    this.startMs   = Date.now();
    this.events    = [];
    this.log('info', { event: 'session_start', sessionId });
  }

  // Lets a build/flag disable tracing entirely (e.g. production) without removing hooks.
  setEnabled(on: boolean): void { this.enabled = on; }

  log(kind: string, data?: Record<string, unknown>): void {
    if (!this.enabled) return;
    const t  = this.startMs ? Date.now() - this.startMs : 0;
    const ev: TraceEvent = data ? { t, kind, data } : { t, kind };
    if (this.events.length >= this.MAX_EVENTS) this.events.shift();  // drop oldest
    this.events.push(ev);
    try { console.log(`[TRACE] ${JSON.stringify(ev)}`); } catch { /* non-serializable — skip console only */ }
  }

  getEvents(): TraceEvent[] { return this.events.slice(); }

  // Best-effort flush of the full trace to a JSON file. Never throws.
  async flushToFile(): Promise<string | null> {
    if (!this.enabled || this.events.length === 0) return null;
    try {
      const dir = (FileSystem as any).documentDirectory;
      if (!dir) return null;
      const path = `${dir}solis-trace-${this.sessionId || 'session'}-${Date.now()}.json`;
      const payload = JSON.stringify({
        sessionId:  this.sessionId,
        startedAt:  this.startMs,
        durationMs: this.startMs ? Date.now() - this.startMs : 0,
        events:     this.events,
      });
      await FileSystem.writeAsStringAsync(path, payload);
      console.log(`[TRACE] flushed ${this.events.length} events → ${path}`);
      return path;
    } catch (err) {
      console.warn('[SessionLogger] flush failed:', err);
      return null;
    }
  }

  reset(): void { this.events = []; this.startMs = 0; this.sessionId = ''; }
}

export const sessionLogger = new SessionLogger();