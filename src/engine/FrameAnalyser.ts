// src/engine/FrameAnalyser.ts
//
// Fixes applied:
//  BUG-98:  CookingStateFusionEngine.tick() now receives frameData as 2nd arg.
//  BUG-99:  sampleCentreRegion pads output to exact ANALYSIS_WIDTH×HEIGHT
//           when source is smaller — no more out-of-bounds reads.
//  BUG-100: LuminanceDetector returns 'dark_region' not 'darkening'
//           ('darkening' was not in CookingSignal union).
//  BUG-101: atob decode replaced with Buffer.from() for better RN performance.
//  BUG-103: snapshotMutex prevents concurrent takeSnapshot() calls.
//  ARCH-K:  resetDetectors() is called from resetForSession() which is exposed
//           so cooking-session can reset one-shot detectors (ShimmerDetector,
//           EdgeDetector) between sessions without re-creating the singleton.
//  ARCH-O:  warmupComplete flag — after first successful frame decode, fires
//           a one-time 'session_warmup' callback so cooking-session can show
//           "I can see your pan — ready when you are".

import * as FileSystem from 'expo-file-system';
import jpeg from 'jpeg-js';
import { CookingStateFusionEngine } from './CookingStateFusionEngine';
import type { CookingSignal } from './CookingStateFusionEngine';
import type { Camera } from 'react-native-vision-camera';

export type { CookingSignal };

// ─── Config ───────────────────────────────────────────────────────────────────

const ANALYSIS_INTERVAL_MS = 900; // LATENCY-FIX: was 1500ms — halves detection window for fast events like smoke/oil
const SNAPSHOT_QUALITY     = 50;
const ANALYSIS_WIDTH       = 160;
const ANALYSIS_HEIGHT      = 120;

const CAMERA_SHAKE_FRACTION   = 0.50;
const CAMERA_SHAKE_PIXEL_DIFF = 80;
// BUG-FIX: raised from 3 → 6. At 3 ticks (4.5s), the "hold steady" banner
// fires immediately during normal phone placement at session start. 6 ticks
// (9s) gives enough grace for the user to position their phone without the
// banner appearing during deliberate setup movement.
const CAMERA_SHAKE_NOTIFY_TICKS = 6;

// ─── Detector thresholds ──────────────────────────────────────────────────────

// BUG-FIX: raised from 0.20 → 0.50. At 0.20, normal kitchen lighting (shadows,
// dark worktops, unlit hob) would immediately trigger dark_region on the very
// first decoded frame, causing visual_recovery at emergency priority before
// the user has even touched the stove. 0.50 requires half the frame to be
// genuinely dark — only fires in an actually unlit or smoke-obscured environment.
const LUMINANCE_DARK_THRESHOLD  = 0.50;
// Raised 0.35 → 0.55 proportionally so rapid_darkening also requires a
// meaningful change, not just a slight scene exposure adjustment.
const LUMINANCE_RAPID_THRESHOLD = 0.55;
const MOTION_CHANGE_THRESHOLD   = 10;
const MOTION_FRACTION_ACTIVE    = 0.06;
const SHIMMER_VARIANCE          = 22;
const BUBBLE_SMALL_DIFF_MIN     = 4;
const BUBBLE_SMALL_DIFF_MAX     = 28;
const BUBBLE_FRACTION           = 0.020;
const EDGE_DELTA_THRESHOLD      = 40;
const STEAM_SOFT_MOTION_MIN     = 3;
const STEAM_SOFT_MOTION_MAX     = 18;
const STEAM_FRACTION            = 0.012;

// ─── Utility ──────────────────────────────────────────────────────────────────

function luminance(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

// ─── Detectors ────────────────────────────────────────────────────────────────

class LuminanceDetector {
  private history: number[] = [];

  // BUG-100: was returning 'darkening' which is not in CookingSignal.
  // Now returns 'dark_region' which IS in the union and maps to 'risk' phase.
  tick(pixels: Uint8ClampedArray, total: number): CookingSignal | null {
    let dark = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (luminance(pixels[i], pixels[i + 1], pixels[i + 2]) < 35) dark++;
    }
    const fraction = dark / total;
    this.history.push(fraction);
    if (this.history.length > 4) this.history.shift();

    if (this.history.length >= 2) {
      const delta =
        this.history[this.history.length - 1] -
        this.history[this.history.length - 2];
      if (delta > 0.10 && fraction > LUMINANCE_RAPID_THRESHOLD) {
        return 'rapid_darkening';
      }
    }
    // BUG-100 fix: 'dark_region' instead of 'darkening'
    if (fraction > LUMINANCE_DARK_THRESHOLD) return 'dark_region';
    return null;
  }

  reset(): void { this.history = []; }
}

class MotionDetector {
  private prev: Uint8ClampedArray | null = null;
  private wasActive = false;

  tick(pixels: Uint8ClampedArray, total: number): CookingSignal | null {
    if (!this.prev) { this.prev = pixels.slice(); return null; }

    let changed = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const diff =
        Math.abs(pixels[i]     - this.prev[i])     +
        Math.abs(pixels[i + 1] - this.prev[i + 1]) +
        Math.abs(pixels[i + 2] - this.prev[i + 2]);
      if (diff > MOTION_CHANGE_THRESHOLD * 3) changed++;
    }
    this.prev = pixels.slice();

    const active = changed / total > MOTION_FRACTION_ACTIVE;
    if (active && !this.wasActive)  { this.wasActive = true;  return 'motion_started'; }
    if (!active && this.wasActive)  { this.wasActive = false; return 'motion_stopped'; }
    return null;
  }

  reset(): void { this.prev = null; this.wasActive = false; }
}

class ShimmerDetector {
  private done = false;

  tick(pixels: Uint8ClampedArray, width: number, height: number): CookingSignal | null {
    if (this.done) return null;
    const x0 = Math.floor(width * 0.375);
    const x1 = Math.floor(width * 0.625);
    const y0 = Math.floor(height * 0.375);
    const y1 = Math.floor(height * 0.625);

    const brightnesses: number[] = [];
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = (y * width + x) * 4;
        brightnesses.push(luminance(pixels[i], pixels[i + 1], pixels[i + 2]));
      }
    }

    if (brightnesses.length === 0) return null;
    const mean = brightnesses.reduce((a, b) => a + b, 0) / brightnesses.length;
    const variance =
      brightnesses.reduce((a, b) => a + (b - mean) ** 2, 0) / brightnesses.length;

    if (variance > SHIMMER_VARIANCE) { this.done = true; return 'oil_shimmer'; }
    return null;
  }

  // ARCH-K: reset() makes done=false so shimmer can fire again in a new session
  reset(): void { this.done = false; }
}

// Time-based decay: reset done after 60s so bubble resumption is caught
const BUBBLE_DECAY_MS = 60_000;

class BubbleDetector {
  private done = false;
  private lastFiredAt: number | null = null;

  tick(pixels: Uint8ClampedArray, prev: Uint8ClampedArray | null, total: number): CookingSignal | null {
    // Decay: if bubbling fired 60s+ ago and subsided, allow re-detection
    if (this.done && this.lastFiredAt !== null && Date.now() - this.lastFiredAt >= BUBBLE_DECAY_MS) {
      this.done = false;
      this.lastFiredAt = null;
    }
    if (this.done || !prev) return null;

    let small = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const diff =
        (Math.abs(pixels[i]     - prev[i])     +
         Math.abs(pixels[i + 1] - prev[i + 1]) +
         Math.abs(pixels[i + 2] - prev[i + 2])) / 3;
      if (diff > BUBBLE_SMALL_DIFF_MIN && diff < BUBBLE_SMALL_DIFF_MAX) small++;
    }

    if (small / total > BUBBLE_FRACTION) { this.done = true; this.lastFiredAt = Date.now(); return 'bubbling'; }
    return null;
  }

  // resetOneShot: called on phase transition so bubbling can re-fire
  resetOneShot(): void { this.done = false; this.lastFiredAt = null; }
  reset(): void { this.done = false; this.lastFiredAt = null; }
}

// Time-based decay: reset done after 60s so crust re-development is caught
const EDGE_DECAY_MS = 60_000;

class EdgeDetector {
  private prevMean: number | null = null;
  private done = false;
  private lastFiredAt: number | null = null;

  tick(pixels: Uint8ClampedArray, width: number, height: number): CookingSignal | null {
    if (this.done) return null;

    const edge: number[] = [];
    for (let x = 0; x < width; x++) {
      const ti = (0 * width + x) * 4;
      const bi = ((height - 1) * width + x) * 4;
      edge.push(luminance(pixels[ti], pixels[ti + 1], pixels[ti + 2]));
      edge.push(luminance(pixels[bi], pixels[bi + 1], pixels[bi + 2]));
    }
    for (let y = 0; y < height; y++) {
      const li = (y * width) * 4;
      const ri = (y * width + width - 1) * 4;
      edge.push(luminance(pixels[li], pixels[li + 1], pixels[li + 2]));
      edge.push(luminance(pixels[ri], pixels[ri + 1], pixels[ri + 2]));
    }

    if (edge.length === 0) return null;
    const mean = edge.reduce((a, b) => a + b, 0) / edge.length;
    if (this.prevMean !== null && this.prevMean - mean > EDGE_DELTA_THRESHOLD) {
      this.done = true;
      this.lastFiredAt = Date.now();
      return 'edge_crust';
    }
    // Decay: reset if 60s passed (crust can deepen or re-form)
    if (this.done && this.lastFiredAt !== null && Date.now() - this.lastFiredAt >= EDGE_DECAY_MS) {
      this.done = false;
      this.lastFiredAt = null;
    }
    this.prevMean = mean;
    return null;
  }

  // ARCH-K: reset() makes done=false so edge crust can fire in a new session
  resetOneShot(): void { this.done = false; this.lastFiredAt = null; }
  reset(): void { this.prevMean = null; this.done = false; this.lastFiredAt = null; }
}

// SmokeDetector — detects cooking smoke before it becomes a fire hazard.
// Smoke has two distinct visual signatures:
//   1. Rapid luminance drop — the frame darkens as smoke obscures the scene
//   2. Low colour saturation — smoke is grey/brown, desaturating the image
// Both must be present together to distinguish smoke from normal steam or
// a user simply covering the camera. Fires 'smoke_detected' once per session.
// Cooldown is managed by ReflexEngine — this detector just signals.
class SmokeDetector {
  private lumHistory: number[]  = [];
  private satHistory: number[]  = [];
  private done = false;

  private avgLuminance(pixels: Uint8ClampedArray): number {
    let sum = 0;
    let count = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      // Skip very dark pixels (< 20) — likely borders/shadows, not scene
      const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (lum > 20) { sum += lum; count++; }
    }
    return count > 0 ? sum / count : 0;
  }

  private avgSaturation(pixels: Uint8ClampedArray): number {
    let satSum = 0;
    let count  = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const r = pixels[i] / 255, g = pixels[i + 1] / 255, b = pixels[i + 2] / 255;
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const lum = (max + min) / 2;
      // Only consider non-dark pixels
      if (lum > 0.08) {
        const sat = max === min ? 0 : (max - min) / (1 - Math.abs(2 * lum - 1));
        satSum += sat;
        count++;
      }
    }
    return count > 0 ? satSum / count : 0;
  }

  tick(pixels: Uint8ClampedArray): CookingSignal | null {
    if (this.done) return null;

    const lum = this.avgLuminance(pixels);
    const sat = this.avgSaturation(pixels);

    this.lumHistory.push(lum);
    this.satHistory.push(sat);

    // Need at least 6 samples (~5s at 900ms interval) before judging
    if (this.lumHistory.length < 6) return null;
    if (this.lumHistory.length > 15) {
      this.lumHistory.shift();
      this.satHistory.shift();
    }

    const recentLum  = this.lumHistory.slice(-3).reduce((a, b) => a + b, 0) / 3;
    const earlierLum = this.lumHistory.slice(0, 3).reduce((a, b) => a + b, 0) / 3;
    const recentSat  = this.satHistory.slice(-3).reduce((a, b) => a + b, 0) / 3;

    // Smoke: luminance dropped >15% AND saturation is below 0.25 (grey/brown haze)
    // The combined condition avoids false positives from the user simply
    // moving away or covering the camera (which drops lum but not sat uniformly).
    const lumDropped    = earlierLum > 30 && recentLum < earlierLum * 0.85;
    const colourGreyed  = recentSat < 0.25;

    if (lumDropped && colourGreyed) {
      this.done = true;
      return 'smoke_detected';
    }

    return null;
  }

  reset(): void {
    this.lumHistory = [];
    this.satHistory = [];
    this.done = false;
  }
}

class SteamDetector {
  private prevUpper: Uint8ClampedArray | null = null;
  private done = false;

  tick(pixels: Uint8ClampedArray, width: number, height: number): CookingSignal | null {
    if (this.done) return null;

    const upperEnd = Math.floor(height / 3);
    const upper    = pixels.slice(0, upperEnd * width * 4);

    if (!this.prevUpper) { this.prevUpper = upper.slice(); return null; }

    const total = upperEnd * width;
    if (total === 0) return null;

    let soft = 0;
    for (let i = 0; i < upper.length; i += 4) {
      const diff =
        (Math.abs(upper[i]     - this.prevUpper[i])     +
         Math.abs(upper[i + 1] - this.prevUpper[i + 1]) +
         Math.abs(upper[i + 2] - this.prevUpper[i + 2])) / 3;
      if (diff > STEAM_SOFT_MOTION_MIN && diff < STEAM_SOFT_MOTION_MAX) soft++;
    }
    this.prevUpper = upper.slice();

    if (soft / total > STEAM_FRACTION) { this.done = true; return 'steam_detected'; }
    return null;
  }

  reset(): void { this.prevUpper = null; this.done = false; }
}


class HueShiftDetector {
  // Detects browning / caramelisation / Maillard reaction by measuring the
  // shift in the average red-to-green ratio across the centre of the frame.
  // Warmer/browner food shifts the ratio upward over time. A sustained shift
  // beyond the threshold fires 'colour_change' once per cooking session.
  private history: number[] = [];
  private done = false;

  private avgRGRatio(pixels: Uint8ClampedArray, width: number, height: number): number {
    // Sample the centre 50% of the frame only (top/bottom edges are background)
    const rowStart = Math.floor(height * 0.25);
    const rowEnd   = Math.floor(height * 0.75);
    let total = 0;
    let ratio = 0;
    for (let y = rowStart; y < rowEnd; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        const r = pixels[i], g = pixels[i + 1];
        const denom = r + g;
        if (denom > 30) { ratio += r / denom; total++; }
      }
    }
    return total > 0 ? ratio / total : 0.5;
  }

  tick(pixels: Uint8ClampedArray, width: number, height: number): CookingSignal | null {
    if (this.done) return null;
    const ratio = this.avgRGRatio(pixels, width, height);
    this.history.push(ratio);
    // Need at least 10 samples (≈10 seconds at 1fps) before judging
    if (this.history.length < 10) return null;
    // Keep only the last 30 samples
    if (this.history.length > 30) this.history.shift();
    const first5 = this.history.slice(0, 5).reduce((a, b) => a + b, 0) / 5;
    const last5  = this.history.slice(-5).reduce((a, b) => a + b, 0) / 5;
    // A shift of >0.04 in red-dominance indicates meaningful browning
    if (last5 - first5 > 0.04) {
      this.done = true;
      return 'colour_change';
    }
    return null;
  }

  reset(): void { this.history = []; this.done = false; }
}

// ─── FrameAnalyser ────────────────────────────────────────────────────────────

export class FrameAnalyser {
  private static instance: FrameAnalyser | null = null;

  private cameraRef: React.RefObject<Camera> | null = null;
  private intervalId: ReturnType<typeof setInterval> | null = null;
  private active = false;

  private lum   = new LuminanceDetector();
  private mot   = new MotionDetector();
  private shim  = new ShimmerDetector();
  private bub   = new BubbleDetector();
  private edge  = new EdgeDetector();
  private steam = new SteamDetector();
  private smoke = new SmokeDetector();
  private hue   = new HueShiftDetector();

  private prevPixels: Uint8ClampedArray | null = null;
  private entryWatchMode = false;

  private consecutiveShakeTicks = 0;
  private isShaking              = false;
  private onUnstable: (() => void) | null = null;
  private onStable:   (() => void) | null = null;

  // BUG-103: mutex prevents concurrent takeSnapshot() calls
  private snapshotInProgress = false;

  // ARCH-O: fires once when the first valid frame is decoded
  private warmupComplete = false;
  private onWarmup: (() => void) | null = null;

  // BUG-104: motion callback — wired to PresenceDetector in cooking-session
  private onMotion: (() => void) | null = null;

  private constructor() {}

  static getInstance(): FrameAnalyser {
    if (!FrameAnalyser.instance) FrameAnalyser.instance = new FrameAnalyser();
    return FrameAnalyser.instance;
  }

  // ── Public API ─────────────────────────────────────────────────────────────

  setVideoRef(ref: React.RefObject<any>): void {
    this.cameraRef = ref as React.RefObject<Camera>;
  }

  setStabilityCallbacks(onUnstable: () => void, onStable: () => void): void {
    this.onUnstable = onUnstable;
    this.onStable   = onStable;
  }

  // ARCH-O: cooking-session wires this to show "I can see your pan" message
  setWarmupCallback(fn: () => void): void {
    this.onWarmup = fn;
  }

  // BUG-104: cooking-session wires this to PresenceDetector.onFrameMotion()
  // so that cooking motion keeps the user 'active' without voice commands
  setMotionCallback(fn: () => void): void {
    this.onMotion = fn;
  }

  start(): void {
    if (this.active) return;
    this.active = true;
    this.resetDetectors();
    this.intervalId = setInterval(() => {
      this.analyseFrame().catch(err =>
        console.warn('[FrameAnalyser] tick error:', err)
      );
    }, ANALYSIS_INTERVAL_MS);
    console.log('[FrameAnalyser] started');
  }

  stop(): void {
    this.active = false;
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    // BUG-92 support: clear ref so stale camera ref can't fire after stop
    this.snapshotInProgress = false;
    console.log('[FrameAnalyser] stopped');
  }

  // ARCH-K: called at the start of each cooking session so one-shot detectors
  // (ShimmerDetector.done, EdgeDetector.done) reset and can fire again.
  // Also resets the warmup flag so the warmup message fires for the new session.
  resetForSession(): void {
    this.resetDetectors();
    this.warmupComplete = false;
    CookingStateFusionEngine.getInstance().resetForSession();
  }

  setEntryWatchMode(active: boolean): void {
    this.entryWatchMode = active;
  }

  resetEntryWatch(): void {
    this.entryWatchMode = false;
  }

  // ── Frame capture ──────────────────────────────────────────────────────────

  async captureFrame(): Promise<string | null> {
    // BUG-103: if analysis is in progress, skip concurrent capture
    if (this.snapshotInProgress) return null;
    return this.takeSnapshotBase64(SNAPSHOT_QUALITY);
  }

  async captureIngredientFrame(): Promise<string | null> {
    if (this.snapshotInProgress) return null;
    return this.takeSnapshotBase64(SNAPSHOT_QUALITY); // LATENCY-FIX: was 80 — GPT detail:low resamples anyway
  }

  private async takeSnapshotBase64(quality: number): Promise<string | null> {
    const camera = this.cameraRef?.current;
    if (!camera) return null;

    try {
      this.snapshotInProgress = true;
      const snapshot = await (camera as any).takeSnapshot({
        quality,
        skipMetadata: true,
      });

      const uri = snapshot.path.startsWith('file://')
        ? snapshot.path
        : `file://${snapshot.path}`;

      const base64 = await FileSystem.readAsStringAsync(uri, {
        encoding: FileSystem.EncodingType.Base64,
      });

      // LATENCY-FIX: delete after returning — fire-and-forget is fine here
      // but explicit catch prevents unhandled rejection noise
      void FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
      return base64;
    } catch (err) {
      console.warn('[FrameAnalyser] capture failed:', err);
      return null;
    } finally {
      this.snapshotInProgress = false;
    }
  }

  // ── Analysis tick ──────────────────────────────────────────────────────────

  private async analyseFrame(): Promise<void> {
    if (!this.active) return;
    // BUG-103: skip tick if a capture is already in progress
    if (this.snapshotInProgress) return;

    const base64 = await this.captureFrame();
    if (!base64) return;

    // BUG-101: Buffer.from() is faster than atob() for large JPEG files in RN.
    // atob() processes character by character synchronously — at 1-2MB that's
    // 1M+ iterations blocking the JS thread. Buffer.from uses native decode.
    let bytes: Uint8Array;
    try {
      const buf = Buffer.from(base64, 'base64');
      bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    } catch {
      // Fallback for environments without Buffer (web)
      const binaryStr = atob(base64);
      bytes = new Uint8Array(binaryStr.length);
      for (let i = 0; i < binaryStr.length; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
      }
    }

    let decoded: { width: number; height: number; data: Buffer };
    try {
      decoded = jpeg.decode(bytes, { useTArray: true, formatAsRGBA: true });
    } catch (decodeErr) {
      console.warn('[FrameAnalyser] jpeg decode failed:', decodeErr);
      return;
    }

    const pixels = this.sampleCentreRegion(
      decoded.data as unknown as Uint8ClampedArray,
      decoded.width,
      decoded.height,
    );

    // ARCH-O: first successful decode fires the warmup callback
    if (!this.warmupComplete) {
      this.warmupComplete = true;
      this.onWarmup?.();
      console.log('[FrameAnalyser] warmup complete — first frame decoded');
    }

    const width  = ANALYSIS_WIDTH;
    const height = ANALYSIS_HEIGHT;
    const total  = width * height;

    // ── Camera shake guard ─────────────────────────────────────────────────
    if (this.prevPixels) {
      let majorChanges = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        const totalDiff =
          Math.abs(pixels[i]     - this.prevPixels[i])     +
          Math.abs(pixels[i + 1] - this.prevPixels[i + 1]) +
          Math.abs(pixels[i + 2] - this.prevPixels[i + 2]);
        if (totalDiff > CAMERA_SHAKE_PIXEL_DIFF) majorChanges++;
      }

      if (majorChanges / total > CAMERA_SHAKE_FRACTION) {
        this.prevPixels = pixels;
        this.consecutiveShakeTicks++;

        if (!this.isShaking && this.consecutiveShakeTicks >= CAMERA_SHAKE_NOTIFY_TICKS) {
          this.isShaking = true;
          this.onUnstable?.();
          console.log('[FrameAnalyser] camera shake detected');
        }
        return;
      }
    }

    if (this.isShaking) {
      this.isShaking = false;
      this.consecutiveShakeTicks = 0;
      this.onStable?.();
      console.log('[FrameAnalyser] camera stable');
    } else {
      this.consecutiveShakeTicks = 0;
    }

    // ── Run detectors ──────────────────────────────────────────────────────
    const tickSignals = new Set<CookingSignal>();

    const lumSignal   = this.lum.tick(pixels, total);
    const motSignal   = this.mot.tick(pixels, total);
    const hueSignal   = this.hue.tick(pixels, ANALYSIS_WIDTH, ANALYSIS_HEIGHT);
    const shimSignal  = this.shim.tick(pixels, width, height);
    const bubSignal   = this.bub.tick(pixels, this.prevPixels, total);
    const edgeSignal  = this.edge.tick(pixels, width, height);
    const steamSignal = this.steam.tick(pixels, width, height);
    // SmokeDetector — fires 'smoke_detected' when rapid luminance drop + low
    // saturation detected together, which is the visual signature of cooking smoke.
    const smokeSignal = this.smoke.tick(pixels);

    if (lumSignal)   tickSignals.add(lumSignal);
    if (motSignal)   tickSignals.add(motSignal);
    if (shimSignal)  tickSignals.add(shimSignal);
    if (bubSignal)   tickSignals.add(bubSignal);
    if (edgeSignal)  tickSignals.add(edgeSignal);
    if (steamSignal) tickSignals.add(steamSignal);
    if (hueSignal)   tickSignals.add(hueSignal);
    if (smokeSignal) tickSignals.add(smokeSignal);

    // BUG-104: fire motion callback so PresenceDetector knows user is at the stove
    if (motSignal === 'motion_started' || motSignal === 'motion_stopped') {
      this.onMotion?.();
    }

    this.prevPixels = pixels;

    // BUG-98: pass frameData directly to tick() so it's atomically bundled
    // with the signals. setLastFrame() + tick() was a race condition.
    const frameData = tickSignals.size > 0 ? base64 : null;
    CookingStateFusionEngine.getInstance().tick(tickSignals, frameData ?? undefined);
  }

  // ── Centre region sampling ─────────────────────────────────────────────────

  private sampleCentreRegion(
    data: Uint8ClampedArray,
    srcWidth: number,
    srcHeight: number,
  ): Uint8ClampedArray {
    const outWidth  = ANALYSIS_WIDTH;
    const outHeight = ANALYSIS_HEIGHT;
    const out       = new Uint8ClampedArray(outWidth * outHeight * 4);

    // BUG-99: if source is smaller than target, pad with zeros rather than
    // returning the raw data with mismatched length.
    // All downstream detectors assume exactly ANALYSIS_WIDTH × HEIGHT × 4 bytes.
    if (srcWidth <= outWidth && srcHeight <= outHeight) {
      // Copy source into top-left of output, rest stays zero (black)
      for (let y = 0; y < srcHeight; y++) {
        for (let x = 0; x < srcWidth; x++) {
          const srcIdx = (y * srcWidth + x) * 4;
          const dstIdx = (y * outWidth  + x) * 4;
          out[dstIdx]     = data[srcIdx];
          out[dstIdx + 1] = data[srcIdx + 1];
          out[dstIdx + 2] = data[srcIdx + 2];
          out[dstIdx + 3] = data[srcIdx + 3];
        }
      }
      return out;
    }

    const startX = Math.floor((srcWidth  - outWidth)  / 2);
    const startY = Math.floor((srcHeight - outHeight) / 2);

    for (let y = 0; y < outHeight; y++) {
      for (let x = 0; x < outWidth; x++) {
        const srcIdx = ((startY + y) * srcWidth + (startX + x)) * 4;
        const dstIdx = (y * outWidth + x) * 4;
        out[dstIdx]     = data[srcIdx];
        out[dstIdx + 1] = data[srcIdx + 1];
        out[dstIdx + 2] = data[srcIdx + 2];
        out[dstIdx + 3] = data[srcIdx + 3];
      }
    }

    return out;
  }

  // ── Reset ──────────────────────────────────────────────────────────────────

  // Called by TriggerEngine on cooking phase transitions so one-shot detectors
  // (BubbleDetector, EdgeDetector) can re-fire in the new phase context.
  // ShimmerDetector and SteamDetector are intentionally NOT reset here — shimmer
  // fires once at session start (oil heating), steam once during simmering.
  // Resetting them on phase transitions would cause spurious repeated signals.
  resetOneShots(): void {
    this.bub.resetOneShot();
    this.edge.resetOneShot();
    console.log('[FrameAnalyser] one-shot detectors reset for phase transition');
  }

  private resetDetectors(): void {
    this.lum.reset();
    this.mot.reset();
    this.shim.reset();  // ARCH-K: done=false, can fire in next session
    this.bub.reset();
    this.edge.reset();  // ARCH-K: done=false, can fire in next session
    this.steam.reset();
    this.smoke.reset();
    this.hue.reset();
    this.prevPixels            = null;
    this.entryWatchMode        = false;
    this.consecutiveShakeTicks = 0;
    this.isShaking             = false;
    this.snapshotInProgress    = false;
  }
}