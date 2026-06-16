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
import { sessionLogger } from './SessionLogger';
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

// Fog detection: when variance across the entire frame drops below this for
// sustained ticks, the lens is likely fogged from steam.
const FOG_VARIANCE_THRESHOLD    = 60;
const FOG_SUSTAINED_TICKS       = 6;   // ~5.4s at 900ms intervals

// ─── Utility ──────────────────────────────────────────────────────────────────

function luminance(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

// ─── Detectors ────────────────────────────────────────────────────────────────

class LuminanceDetector {
  private history: number[] = [];
  // INTENSITY-1 (merge): last dark-pixel fraction, exposed as 0-1 intensity.
  private lastFraction = 0;

  // BUG-100: was returning 'darkening' which is not in CookingSignal.
  // Now returns 'dark_region' which IS in the union and maps to 'risk' phase.
  tick(pixels: Uint8ClampedArray, total: number): CookingSignal | null {
    let dark = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (luminance(pixels[i], pixels[i + 1], pixels[i + 2]) < 35) dark++;
    }
    const fraction = dark / total;
    this.lastFraction = fraction;  // INTENSITY-1 (merge)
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

  // INTENSITY-1 (merge): dark-pixel fraction is already 0-1; clamp for safety.
  intensity(): number { return Math.max(0, Math.min(1, this.lastFraction)); }

  // FEATURE #6: classify the rate of darkening from the existing 4-frame history.
  // Returns 'rapid' (sharp jump in dark-pixel fraction), 'rising' (gradual climb),
  // or 'stable'. This powers "the edges are darkening faster than before" wording
  // and feeds CookingStateEngine.burn_risk. Read-only — does not affect signals.
  getDarkeningTrend(): 'stable' | 'rising' | 'rapid' {
    if (this.history.length < 2) return 'stable';
    const last = this.history[this.history.length - 1];
    const prev = this.history[this.history.length - 2];
    const delta = last - prev;
    // Compare against the oldest sample in the window for a slower trend too.
    const oldest = this.history[0];
    const slowDelta = last - oldest;
    if (delta > 0.10) return 'rapid';
    if (delta > 0.03 || slowDelta > 0.06) return 'rising';
    return 'stable';
  }

  reset(): void { this.history = []; }
}

class MotionDetector {
  private prev: Uint8ClampedArray | null = null;
  private wasActive = false;
  // INTENSITY-1 (merge): last changed-pixel fraction, normalized for 0-1 intensity.
  private lastFraction = 0;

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

    const fraction = changed / total;
    this.lastFraction = fraction;  // INTENSITY-1 (merge)
    const active = fraction > MOTION_FRACTION_ACTIVE;
    if (active && !this.wasActive)  { this.wasActive = true;  return 'motion_started'; }
    if (!active && this.wasActive)  { this.wasActive = false; return 'motion_stopped'; }
    return null;
  }

  // INTENSITY-1 (merge): scale changed-fraction so the active threshold (~0.06)
  // maps to a meaningful mid-range intensity; clamp to [0,1].
  intensity(): number {
    return Math.max(0, Math.min(1, this.lastFraction / (MOTION_FRACTION_ACTIVE * 4)));
  }

  reset(): void { this.prev = null; this.wasActive = false; }
}

class ShimmerDetector {
  private done = false;
  // INTENSITY-1 (merge): last centre-region luminance variance, normalized.
  private lastVariance = 0;

  tick(pixels: Uint8ClampedArray, width: number, height: number): CookingSignal | null {
    // INTENSITY-1 (merge): compute variance every tick (cheap on the centre
    // crop) so intensity stays live even after the one-shot signal has fired.
    // This does NOT change the signal behaviour — the `done` guard below still
    // suppresses repeat 'oil_shimmer' emissions exactly as before.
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
    this.lastVariance = variance;  // INTENSITY-1 (merge)

    if (this.done) return null;
    if (variance > SHIMMER_VARIANCE) { this.done = true; return 'oil_shimmer'; }
    return null;
  }

  // INTENSITY-1 (merge): normalize variance against the shimmer threshold.
  intensity(): number {
    return Math.max(0, Math.min(1, this.lastVariance / (SHIMMER_VARIANCE * 2)));
  }

  // ARCH-K: reset() makes done=false so shimmer can fire again in a new session
  reset(): void { this.done = false; this.lastVariance = 0; }
}

// Time-based decay: reset done after 60s so bubble resumption is caught
const BUBBLE_DECAY_MS = 60_000;

class BubbleDetector {
  private done = false;
  private lastFiredAt: number | null = null;
  // INTENSITY-1 (merge): last small-diff fraction (bubble activity level).
  private lastFraction = 0;

  tick(pixels: Uint8ClampedArray, prev: Uint8ClampedArray | null, total: number): CookingSignal | null {
    // Decay: if bubbling fired 60s+ ago and subsided, allow re-detection
    if (this.done && this.lastFiredAt !== null && Date.now() - this.lastFiredAt >= BUBBLE_DECAY_MS) {
      this.done = false;
      this.lastFiredAt = null;
    }
    if (!prev) return null;

    // INTENSITY-1 (merge): compute the small-diff fraction every tick we have a
    // prev frame, so bubble intensity/trend stay live even while `done` latched.
    // The `done` guard below still suppresses repeat 'bubbling' emissions.
    let small = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const diff =
        (Math.abs(pixels[i]     - prev[i])     +
         Math.abs(pixels[i + 1] - prev[i + 1]) +
         Math.abs(pixels[i + 2] - prev[i + 2])) / 3;
      if (diff > BUBBLE_SMALL_DIFF_MIN && diff < BUBBLE_SMALL_DIFF_MAX) small++;
    }
    const fraction = small / total;
    this.lastFraction = fraction;  // INTENSITY-1 (merge)

    if (this.done) return null;
    if (fraction > BUBBLE_FRACTION) { this.done = true; this.lastFiredAt = Date.now(); return 'bubbling'; }
    return null;
  }

  // INTENSITY-1 (merge): normalize bubble fraction against its detection
  // threshold. This is the signal that powers "the simmer is getting stronger".
  intensity(): number {
    return Math.max(0, Math.min(1, this.lastFraction / (BUBBLE_FRACTION * 3)));
  }

  // resetOneShot: called on phase transition so bubbling can re-fire
  resetOneShot(): void { this.done = false; this.lastFiredAt = null; }
  reset(): void { this.done = false; this.lastFiredAt = null; this.lastFraction = 0; }
}

// Time-based decay: reset done after 60s so crust re-development is caught
const EDGE_DECAY_MS = 60_000;

class EdgeDetector {
  private prevMean: number | null = null;
  private done = false;
  private lastFiredAt: number | null = null;
  // INTENSITY-1 (merge): last edge-luminance drop magnitude (crust strength).
  private lastDrop = 0;

  tick(pixels: Uint8ClampedArray, width: number, height: number): CookingSignal | null {
    // BUG-1 FIX: decay check must run BEFORE the `done` early-return, otherwise
    // it is unreachable and `done` never resets (crust re-development never
    // re-fires). Mirrors BubbleDetector, which places its decay before the guard.
    if (this.done && this.lastFiredAt !== null && Date.now() - this.lastFiredAt >= EDGE_DECAY_MS) {
      this.done = false;
      this.lastFiredAt = null;
    }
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
    // INTENSITY-1 (merge): track the drop magnitude (0 when brightening).
    if (this.prevMean !== null) {
      this.lastDrop = Math.max(0, this.prevMean - mean);
    }
    if (this.prevMean !== null && this.prevMean - mean > EDGE_DELTA_THRESHOLD) {
      this.done = true;
      this.lastFiredAt = Date.now();
      this.prevMean = mean;
      return 'edge_crust';
    }
    this.prevMean = mean;
    return null;
  }

  // INTENSITY-1 (merge): normalize the drop against the crust threshold.
  intensity(): number {
    return Math.max(0, Math.min(1, this.lastDrop / (EDGE_DELTA_THRESHOLD * 1.5)));
  }

  // ARCH-K: reset() makes done=false so edge crust can fire in a new session
  resetOneShot(): void { this.done = false; this.lastFiredAt = null; }
  reset(): void { this.prevMean = null; this.done = false; this.lastFiredAt = null; this.lastDrop = 0; }
}

// P2-3: time-based decay so steam re-arms after it has genuinely subsided.
// Mirrors BUBBLE_DECAY_MS / EDGE_DECAY_MS. Steam is a re-occurring event (lid
// on/off, adding cold ingredients) — previously it fired once per session and
// never again. NOTE: SteamDetector is deliberately NOT added to resetOneShots()
// (phase transitions) — that path is intentionally one-shot to avoid spurious
// repeats; this gentler 60s decay re-arm is the only re-arm for steam.
const STEAM_DECAY_MS = 60_000;

class SteamDetector {
  private prevUpper: Uint8ClampedArray | null = null;
  private done = false;
  private lastFiredAt: number | null = null;
  // INTENSITY-1 (merge): last soft-motion fraction in the upper third.
  private lastFraction = 0;

  tick(pixels: Uint8ClampedArray, width: number, height: number): CookingSignal | null {
    // P2-3: decay — if steam fired 60s+ ago and has since subsided, re-arm so a
    // fresh burst of steam is caught again. Runs before the prevUpper guard,
    // mirroring BubbleDetector's decay placement.
    if (this.done && this.lastFiredAt !== null && Date.now() - this.lastFiredAt >= STEAM_DECAY_MS) {
      this.done = false;
      this.lastFiredAt = null;
    }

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
    this.lastFraction = soft / total;  // INTENSITY-1 (merge)

    if (this.done) return null;
    if (this.lastFraction > STEAM_FRACTION) { this.done = true; this.lastFiredAt = Date.now(); return 'steam_detected'; }
    return null;
  }

  // INTENSITY-1 (merge): normalize soft-motion fraction against the threshold.
  // This powers "the steam is rapidly increasing" trend reasoning.
  intensity(): number {
    return Math.max(0, Math.min(1, this.lastFraction / (STEAM_FRACTION * 4)));
  }

  reset(): void { this.prevUpper = null; this.done = false; this.lastFiredAt = null; this.lastFraction = 0; }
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
  // INTENSITY-1 (merge): last composite smoke intensity (0-1).
  private lastIntensity = 0;

  private avgLuminance(pixels: Uint8ClampedArray): number {
    let sum = 0;
    let count = 0;
    for (let i = 0; i < pixels.length; i += 4) {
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
      if (lum > 0.08) {
        const sat = max === min ? 0 : (max - min) / (1 - Math.abs(2 * lum - 1));
        satSum += sat;
        count++;
      }
    }
    return count > 0 ? satSum / count : 0;
  }

  tick(pixels: Uint8ClampedArray): CookingSignal | null {
    const lum = this.avgLuminance(pixels);
    const sat = this.avgSaturation(pixels);

    this.lumHistory.push(lum);
    this.satHistory.push(sat);

    if (this.lumHistory.length < 6) return null;
    if (this.lumHistory.length > 15) {
      this.lumHistory.shift();
      this.satHistory.shift();
    }

    const recentLum  = this.lumHistory.slice(-3).reduce((a, b) => a + b, 0) / 3;
    const earlierLum = this.lumHistory.slice(0, 3).reduce((a, b) => a + b, 0) / 3;
    const recentSat  = this.satHistory.slice(-3).reduce((a, b) => a + b, 0) / 3;

    const lumDropped    = earlierLum > 30 && recentLum < earlierLum * 0.85;
    const colourGreyed  = recentSat < 0.25;

    // INTENSITY-1 (merge): composite smoke intensity — how far luminance has
    // dropped relative to the 15% trigger, combined with how grey the frame is.
    // Stays live each tick so smoke trend can be reasoned about even after the
    // one-shot 'smoke_detected' has fired.
    const dropRatio = earlierLum > 0 ? Math.max(0, (earlierLum - recentLum) / earlierLum) : 0;
    const dropScore = Math.min(1, dropRatio / 0.15);            // 1.0 at the 15% trigger
    const greyScore = Math.max(0, Math.min(1, (0.40 - recentSat) / 0.40));
    this.lastIntensity = Math.max(0, Math.min(1, (dropScore * 0.6) + (greyScore * 0.4)));

    if (this.done) return null;
    if (lumDropped && colourGreyed) {
      this.done = true;
      return 'smoke_detected';
    }

    return null;
  }

  // INTENSITY-1 (merge): composite smoke intensity (0-1).
  intensity(): number { return this.lastIntensity; }

  reset(): void {
    this.lumHistory = [];
    this.satHistory = [];
    this.done = false;
    this.lastIntensity = 0;
  }
}

class HueShiftDetector {
  // Detects browning / caramelisation / Maillard reaction by measuring the
  // shift in the average red-to-green ratio across the centre of the frame.
  // Warmer/browner food shifts the ratio upward over time. A sustained shift
  // beyond the threshold fires 'colour_change' once per cooking session.
  private history: number[] = [];
  private done = false;
  // INTENSITY-1 (merge): last browning shift magnitude (red-ratio rise).
  private lastShift = 0;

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
    const ratio = this.avgRGRatio(pixels, width, height);
    this.history.push(ratio);
    // Need at least 10 samples (≈10 seconds at 1fps) before judging
    if (this.history.length < 10) return null;
    // Keep only the last 30 samples
    if (this.history.length > 30) this.history.shift();
    const first5 = this.history.slice(0, 5).reduce((a, b) => a + b, 0) / 5;
    const last5  = this.history.slice(-5).reduce((a, b) => a + b, 0) / 5;
    // INTENSITY-1 (merge): browning shift magnitude, live each tick.
    this.lastShift = Math.max(0, last5 - first5);
    if (this.done) return null;
    // A shift of >0.04 in red-dominance indicates meaningful browning
    if (last5 - first5 > 0.04) {
      this.done = true;
      return 'colour_change';
    }
    return null;
  }

  // INTENSITY-1 (merge): normalize browning shift against the trigger threshold.
  intensity(): number {
    return Math.max(0, Math.min(1, this.lastShift / 0.08));
  }

  reset(): void { this.history = []; this.done = false; this.lastShift = 0; }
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

  // BUG-104: motion callback — drives user-momentum suppression in cooking-session
  private onMotion: (() => void) | null = null;

  // Fog detection — sustained low-variance frames = fogged lens
  private onFog: ((isFoggy: boolean) => void) | null = null;
  private consecutiveFogTicks = 0;
  private isFoggy             = false;

  // Dim detection — sustained dark_region without rapid_darkening = bad lighting
  private onDim: ((isDim: boolean) => void) | null = null;
  private consecutiveDimTicks = 0;
  private isDim               = false;

  // BUG-2 FIX: smoke callback — SmokeDetector fires 'smoke_detected' but nothing
  // was ever wired to the dedicated smoke reflex. This callback lets cooking-session
  // route the smoke signal straight to ReflexEngine.onSmokeDetected() the same way
  // fog/dim are routed. The signal still also flows into the risk pipeline as before.
  private onSmoke: (() => void) | null = null;

  // FEATURE #6: darkening-rate callback. Fires every tick with the current
  // darkening trend so CookingStateEngine can update burn_risk + wording.
  private onDarkening: ((trend: 'stable' | 'rising' | 'rapid') => void) | null = null;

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

  // BUG-104: cooking-session wires this to the user-momentum signal
  // so that cooking motion keeps the user 'active' without voice commands
  setMotionCallback(fn: () => void): void {
    this.onMotion = fn;
  }

  // Fog detection: fires true when lens appears fogged, false when cleared
  setFogCallback(fn: (isFoggy: boolean) => void): void {
    this.onFog = fn;
  }

  // Dim detection: fires true when kitchen is too dark, false when adequate
  setDimCallback(fn: (isDim: boolean) => void): void {
    this.onDim = fn;
  }

  // BUG-2 FIX: smoke detection — fires (no args) when SmokeDetector reports
  // smoke this tick. cooking-session wires this to ReflexEngine.onSmokeDetected().
  setSmokeCallback(fn: () => void): void {
    this.onSmoke = fn;
  }

  // FEATURE #6: darkening-rate — fires each tick with the current trend.
  // cooking-session wires this to CookingStateEngine.onDarkeningRate().
  setDarkeningCallback(fn: (trend: 'stable' | 'rising' | 'rapid') => void): void {
    this.onDarkening = fn;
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

      // BUG-103 / P1-1: takeSnapshot() is the fast path, but it throws on some
      // Android devices (snapshot unsupported). Previously that threw straight
      // to the outer catch and returned null on EVERY tick — capture, the
      // detectors, and the ingredient watch all went permanently dead. Now we
      // fall back to takePhoto() so capture keeps working. Everything after this
      // (file read, delete, base64) is unchanged and shared by both paths.
      let path: string | null = null;
      try {
        const snapshot = await (camera as any).takeSnapshot({
          quality,
          skipMetadata: true,
        });
        path = snapshot?.path ?? null;
      } catch (snapErr) {
        console.warn('[FrameAnalyser] takeSnapshot failed, falling back to takePhoto:', snapErr);
        try {
          const photo = await (camera as any).takePhoto({
            qualityPrioritization: 'speed',
            flash: 'off',
            enableShutterSound: false,
          });
          path = photo?.path ?? null;
        } catch (photoErr) {
          console.warn('[FrameAnalyser] takePhoto fallback also failed:', photoErr);
          return null;
        }
      }

      if (!path) return null;

      const uri = path.startsWith('file://')
        ? path
        : `file://${path}`;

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

    let decoded: { width: number; height: number; data: Uint8Array };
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
    const smokeSignal = this.smoke.tick(pixels);

    if (lumSignal)   tickSignals.add(lumSignal);
    if (motSignal)   tickSignals.add(motSignal);
    if (shimSignal)  tickSignals.add(shimSignal);
    if (bubSignal)   tickSignals.add(bubSignal);
    if (edgeSignal)  tickSignals.add(edgeSignal);
    if (steamSignal) tickSignals.add(steamSignal);
    // P1-2: smoke is intentionally SUPPRESSED. The detector still runs, but its
    // signal is NOT added to tickSignals (so it never reaches fusion → never
    // affects phase/risk → never reaches the model) and never fires the reflex
    // (so it is never spoken). The camera heuristic (darker + less saturated)
    // isn't reliable enough to claim "something is burning". We log suppressed
    // fires for diagnostics only — useful when reviewing a session trace.
    if (hueSignal)   tickSignals.add(hueSignal);

    // P0-3/instrumentation: record what the detectors saw this tick (only when
    // something fired — keeps the cooking loop and trace volume light).
    if (tickSignals.size > 0) {
      sessionLogger.log('detector', { signals: Array.from(tickSignals) });
    }

    // P1-2: smoke suppressed — diagnostics only, no propagation, no speech.
    if (smokeSignal === 'smoke_detected') {
      sessionLogger.log('smoke_suppressed', { intensity: this.smoke.intensity() });
    }

    // FEATURE #6: report the current darkening trend every tick so burn_risk
    // and the AI's wording stay current ("darkening rapidly" vs "dark").
    if (this.onDarkening) {
      this.onDarkening(this.lum.getDarkeningTrend());
    }

    // BUG-104: fire motion callback so we know the user is actively at the stove
    if (motSignal === 'motion_started' || motSignal === 'motion_stopped') {
      this.onMotion?.();
    }

    // ── Fog detection (lens fogged from steam) ─────────────────────────────
    // Compute full-frame luminance variance. A fogged lens produces very
    // uniform, low-contrast images — variance drops far below normal scenes.
    if (this.onFog) {
      let sumLum = 0;
      let sumLum2 = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        const l = luminance(pixels[i], pixels[i + 1], pixels[i + 2]);
        sumLum  += l;
        sumLum2 += l * l;
      }
      const meanLum    = sumLum / total;
      const varianceLum = (sumLum2 / total) - (meanLum * meanLum);

      if (varianceLum < FOG_VARIANCE_THRESHOLD) {
        this.consecutiveFogTicks++;
        if (!this.isFoggy && this.consecutiveFogTicks >= FOG_SUSTAINED_TICKS) {
          this.isFoggy = true;
          this.onFog(true);
          console.log('[FrameAnalyser] lens fog detected (variance:', varianceLum.toFixed(1), ')');
        }
      } else {
        if (this.isFoggy) {
          this.isFoggy = false;
          this.consecutiveFogTicks = 0;
          this.onFog(false);
          console.log('[FrameAnalyser] lens fog cleared');
        } else {
          this.consecutiveFogTicks = 0;
        }
      }
    }

    // ── Dim detection (kitchen too dark) ────────────────────────────────────
    // dark_region fires when 50%+ pixels are very dark. If it sustains for
    // 10+ ticks WITHOUT rapid_darkening (which means burning, not lighting),
    // the kitchen is genuinely too dim and the user should add light.
    if (this.onDim) {
      // BUG-19 FIX: the second clause (lumSignal !== 'rapid_darkening') was
      // always true when the first clause held, since lumSignal is a single
      // value. dark_region and rapid_darkening are mutually exclusive returns
      // from LuminanceDetector, so checking dark_region alone is sufficient.
      if (lumSignal === 'dark_region') {
        this.consecutiveDimTicks++;
        if (!this.isDim && this.consecutiveDimTicks >= 10) {
          this.isDim = true;
          this.onDim(true);
          console.log('[FrameAnalyser] dim environment detected');
        }
      } else {
        if (this.isDim) {
          this.isDim = false;
          this.consecutiveDimTicks = 0;
          this.onDim(false);
          console.log('[FrameAnalyser] lighting adequate');
        } else {
          this.consecutiveDimTicks = 0;
        }
      }
    }

    this.prevPixels = pixels;

    // INTENSITY-1 (merge): assemble per-detector intensity readings (0-1) and
    // pass them to the fusion engine as the 3rd arg. The fusion engine builds
    // trend (rapidly_increasing/…) + delta_5s from these across its rolling
    // buffer, and exposes them as signal_readings for the LLM payload. Keys are
    // stable, human-readable names the prompt references. This is the contextual
    // signal layer ("steam rapidly_increasing → reduce heat") that lets Solis
    // reason about trajectory rather than just the current phase.
    const intensities = new Map<string, number>();
    intensities.set('darkening', this.lum.intensity());
    intensities.set('motion',    this.mot.intensity());
    intensities.set('oil_shimmer', this.shim.intensity());
    intensities.set('bubbling',  this.bub.intensity());
    intensities.set('crust',     this.edge.intensity());
    intensities.set('steam',     this.steam.intensity());
    // P1-2: smoke intentionally omitted — it must not reach the model's
    // signal_readings (see suppression note in tick()).
    intensities.set('browning',  this.hue.intensity());

    // BUG-98: pass frameData directly to tick() so it's atomically bundled
    // with the signals. setLastFrame() + tick() was a race condition.
    const frameData = tickSignals.size > 0 ? base64 : null;
    CookingStateFusionEngine.getInstance().tick(tickSignals, frameData ?? undefined, intensities);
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
    this.consecutiveFogTicks   = 0;
    this.isFoggy               = false;
    this.consecutiveDimTicks   = 0;
    this.isDim                 = false;
  }
}