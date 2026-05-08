// src/engine/FrameAnalyser.ts
// Two-layer on-device vision analysis.
// Layer 1 (on-device): luminance rate-of-change → fires pre-baked audio instantly
// Layer 2 (API): full frame sent to Claude for precise guidance
//
// Bug fixes applied:
//  - atob() replaced with Buffer.from() — atob() doesn't exist in React Native
//    (previously silently caught and returned [] — all detection was dead)
//  - Android snapshot path prefixed with file:// — vision camera omits scheme
//    (previously manipulateAsync silently failed on Android)
//  - ImageManipulator temp files deleted after extracting base64
//    (previously accumulated ~900 file pairs per long session)
//  - resetEntryWatch() method added — called by TimerEngine.clearAll()
//    so FrameAnalyser polling rate returns to normal between steps
//  - Multi-frame confirmation added for colour_change triggers:
//    speakImmediate (Layer 1 audio) fires on frame 1 — instant user feedback.
//    enqueue (API call) fires only on frame 2 consecutive — eliminates false
//    positives from shadows, steam, phone tilt. motion stays at 1 frame.

import * as ImageManipulator from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system';
import * as jpeg from 'jpeg-js';
import { Platform } from 'react-native';
import type { Camera } from 'react-native-vision-camera';
import { TriggerEngine } from './TriggerEngine';
import type { TTSService } from '../services/tts';
import type { PresenceDetector } from './PresenceDetector';

const THUMB_W = 64, THUMB_H = 36;   // analysis thumbnail
const API_W = 480, API_H = 270;     // frame sent to Anthropic
const CROP_W = 0.6;                 // keep middle 60% horizontally
const CROP_H = 0.6;                 // keep top 60% vertically

export class FrameAnalyser {
  private lastFrameData: number[] | null = null;
  private isSettling = false;
  private luminanceHistory: number[] = [];
  private readonly HISTORY_SIZE = 5;
  private hasWarnedThisStep = false;
  private pollingInterval = 3000;
  // Multi-frame confirmation counters.
  // speakImmediate fires on frame 1 (instant audio).
  // enqueue fires on frame 2+ (prevents false-positive AI calls).
  private trendConsecutiveCount = 0;
  private lastConfirmedTrend = 'stable';
  private entryWatchMode = false;
  private analyseInterval: ReturnType<typeof setInterval> | null = null;
  private camera: Camera | null = null;
  private ttsService: TTSService | null = null;
  private triggerEngine: TriggerEngine | null = null;
  private presenceDetector: PresenceDetector | null = null;

  init(
    camera: Camera,
    tts: TTSService,
    trigger: TriggerEngine,
    presence?: PresenceDetector
  ): void {
    this.camera = camera;
    this.ttsService = tts;
    this.triggerEngine = trigger;
    this.presenceDetector = presence ?? null;
    this.startPolling();
  }

  stop(): void {
    if (this.analyseInterval) clearInterval(this.analyseInterval);
    this.analyseInterval = null;
    this.reset();
  }

  reset(): void {
    this.lastFrameData = null;
    this.luminanceHistory = [];
    this.hasWarnedThisStep = false;
    this.isSettling = false;
    this.trendConsecutiveCount = 0;
    this.lastConfirmedTrend = 'stable';
  }

  resetStepWarning(): void {
    this.hasWarnedThisStep = false;
    // Reset confirmation counter between steps — trend from previous step
    // must not carry over and trigger immediately on the next step.
    this.trendConsecutiveCount = 0;
    this.lastConfirmedTrend = 'stable';
  }

  // Called by TimerEngine.clearAll() so polling rate returns to normal
  resetEntryWatch(): void {
    this.entryWatchMode = false;
    this.pollingInterval = 3000;
    this.startPolling();
  }

  setEntryWatchMode(active: boolean): void {
    this.entryWatchMode = active;
    this.pollingInterval = active ? 2000 : 3000;
    this.startPolling();
  }

  async captureFrame(): Promise<string | null> {
    if (!this.camera) return null;
    try {
      const snap = await (this.camera as any).takeSnapshot({
        quality: 60,
        skipMetadata: true,
      });
      const p = await this.processFrame(snap);
      return this.calculateSharpness(p.pixels, THUMB_W) < 50 ? null : p.base64;
    } catch {
      return null;
    }
  }

  // ── Private ────────────────────────────────────────────────────────────────

  private startPolling(): void {
    if (this.analyseInterval) clearInterval(this.analyseInterval);
    this.analyseInterval = setInterval(
      () => this.analyse(),
      this.pollingInterval
    );
  }

  private adjustPollingRate(trend: string): void {
    const next =
      trend === 'stable'   ? 3000 :
      trend === 'darkening'? 2000 : 1000;
    if (next !== this.pollingInterval) {
      this.pollingInterval = next;
      this.startPolling();
    }
  }

  private calculateRateOfChange(): { trend: string; rate: number } {
    if (this.luminanceHistory.length < 3) return { trend: 'stable', rate: 0 };
    const r = this.luminanceHistory.slice(-3);
    const rate = (r[0] - r[2]) / 2;
    if (rate < 2)  return { trend: 'stable',         rate };
    if (rate < 5)  return { trend: 'darkening',       rate };
    if (rate < 10) return { trend: 'darkening_fast',  rate };
    return               { trend: 'critical',          rate };
  }

  private async analyse(): Promise<void> {
    if (this.isSettling || !this.camera) return;

    let snapshot: any;
    try {
      snapshot = await (this.camera as any).takeSnapshot({
        quality: 60,
        skipMetadata: true,
      });
    } catch { return; }

    let processed: { pixels: number[]; base64: string };
    try {
      processed = await this.processFrame(snapshot);
    } catch { return; }

    if (this.calculateSharpness(processed.pixels, THUMB_W) < 100) return;
    if (!this.lastFrameData) {
      this.lastFrameData = processed.pixels;
      return;
    }

    const diff = this.pixelDiff(processed.pixels, this.lastFrameData);

    // Inform PresenceDetector of motion BEFORE settling cooldown check —
    // even large diffs (camera bumped) register user presence
    this.presenceDetector?.onFrameMotion(diff);

    if (diff > 60) {
      this.startSettlingCooldown();
      return;
    }

    const avg =
      processed.pixels.reduce((a, b) => a + b, 0) / processed.pixels.length;
    this.luminanceHistory.push(avg);
    if (this.luminanceHistory.length > this.HISTORY_SIZE) {
      this.luminanceHistory.shift();
    }

    const { trend } = this.calculateRateOfChange();
    this.adjustPollingRate(trend);
    this.lastFrameData = processed.pixels;

    // ── Multi-frame confirmation ─────────────────────────────────────────────
    // Track how many consecutive frames show the same concerning trend.
    // This eliminates false positives from shadows, steam bursts, phone tilt.
    //
    // Layer 1 (speakImmediate): fires on frame 1 — instant pre-baked audio.
    // Layer 2 (enqueue → API):  fires on frame 2 — confirmed before paying API cost.
    //
    // critical and darkening_fast use the same 2-frame rule.
    // motion stays at 1 frame — it's informational and cheap.

    const isConcerningTrend =
      trend === 'darkening_fast' ||
      trend === 'critical'       ||
      trend === 'darkening';

    if (isConcerningTrend && trend === this.lastConfirmedTrend) {
      this.trendConsecutiveCount++;
    } else if (isConcerningTrend) {
      // New concerning trend — start count at 1
      this.trendConsecutiveCount = 1;
      this.lastConfirmedTrend = trend;

      // Frame 1: Layer 1 audio fires immediately — zero AI cost, zero latency.
      // Gives the user instant feedback while we wait for frame 2 confirmation.
      if (trend === 'darkening_fast' && !this.hasWarnedThisStep) {
        this.ttsService?.speakImmediate('Keep an eye on those.');
      } else if (trend === 'critical') {
        this.ttsService?.speakImmediate('Stir now — heat down.');
      }
    } else {
      // Trend broke — reset. A single stable frame clears the counter.
      this.trendConsecutiveCount = 0;
      this.lastConfirmedTrend = 'stable';
    }

    // Frame 2+: enqueue the AI call only after consecutive confirmation.
    if (isConcerningTrend && this.trendConsecutiveCount >= 2) {
      if ((trend === 'darkening_fast') && !this.hasWarnedThisStep) {
        this.hasWarnedThisStep = true;
        this.triggerEngine?.enqueue({
          type: 'colour_change',
          frame: processed.base64,
          priority: 'camera',
          urgency: 'high',
        });
      } else if (trend === 'critical') {
        // Reset count after firing so it can re-trigger if food keeps burning
        this.trendConsecutiveCount = 0;
        this.triggerEngine?.enqueue({
          type: 'colour_change',
          frame: processed.base64,
          priority: 'emergency',
        });
      } else if (trend === 'darkening' && !this.hasWarnedThisStep) {
        this.triggerEngine?.enqueue({
          type: 'colour_change',
          frame: processed.base64,
          priority: 'camera',
        });
      }
      return;
    }

    // Colour change trends handled above — skip to motion check
    if (isConcerningTrend) return;

    if (diff > 18) {
      this.triggerEngine?.enqueue({
        type: 'motion',
        frame: processed.base64,
        priority: 'camera',
      });
    } else if (trend === 'darkening') {
      this.triggerEngine?.enqueue({
        type: 'colour_change',
        frame: processed.base64,
        priority: 'camera',
      });
    }
  }

  // ── processFrame ──────────────────────────────────────────────────────────
  // Crops + resizes snapshot to two sizes: API frame and luminance thumbnail.
  // Deletes temp files immediately after extracting base64.

  private async processFrame(snapshot: any): Promise<{
    pixels: number[];
    base64: string;
  }> {
    const rawPath: string = snapshot.path;

    // Android: vision camera returns absolute path without file:// scheme.
    // expo-image-manipulator requires a URI with scheme on Android.
    const path =
      Platform.OS === 'android' && !rawPath.startsWith('file://')
        ? 'file://' + rawPath
        : rawPath;

    const fw: number = snapshot.width;
    const fh: number = snapshot.height;
    const cropW = Math.floor(fw * CROP_W);
    const cropH = Math.floor(fh * CROP_H);
    const cropX = Math.floor((fw - cropW) / 2);

    const crop = [{
      crop: { originX: cropX, originY: 0, width: cropW, height: cropH },
    }];

    const [apiResult, thumbResult] = await Promise.all([
      ImageManipulator.manipulateAsync(
        path,
        [...crop, { resize: { width: API_W, height: API_H } }],
        { compress: 0.6, format: ImageManipulator.SaveFormat.JPEG, base64: true }
      ),
      ImageManipulator.manipulateAsync(
        path,
        [...crop, { resize: { width: THUMB_W, height: THUMB_H } }],
        { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG, base64: true }
      ),
    ]);

    // Delete temp files immediately — prevents accumulation over long sessions
    FileSystem.deleteAsync(apiResult.uri,   { idempotent: true }).catch(() => {});
    FileSystem.deleteAsync(thumbResult.uri, { idempotent: true }).catch(() => {});

    return {
      pixels: this.decodeJpegToLuminance(thumbResult.base64 ?? ''),
      base64: apiResult.base64 ?? '',
    };
  }

  // ── decodeJpegToLuminance ─────────────────────────────────────────────────
  // Converts base64 JPEG → flat BT.601 luminance array for on-device analysis.
  // Uses Buffer.from — NOT atob() which doesn't exist in React Native.

  private decodeJpegToLuminance(b64: string): number[] {
    if (!b64) return [];
    try {
      const bytes = Buffer.from(b64, 'base64');
      const { data } = jpeg.decode(bytes, {
        useTArray: true,
        formatAsRGBA: true,
      });
      const lum: number[] = [];
      for (let i = 0; i < data.length; i += 4) {
        lum.push(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
      }
      return lum;
    } catch {
      return [];
    }
  }

  private calculateSharpness(pixels: number[], w: number): number {
    if (pixels.length < w * 3) return 0;
    let sum = 0, sumSq = 0, n = 0;
    for (let i = 1; i < pixels.length - 1; i++) {
      const l = Math.abs(pixels[i - 1] - 2 * pixels[i] + pixels[i + 1]);
      sum += l; sumSq += l * l; n++;
    }
    const m = sum / n;
    return sumSq / n - m * m;
  }

  private pixelDiff(a: number[], b: number[]): number {
    if (!a.length || !b.length || a.length !== b.length) return 0;
    let t = 0;
    for (let i = 0; i < a.length; i++) t += Math.abs(a[i] - b[i]);
    return t / a.length;
  }

  // Single timeout only — previous version had a redundant second timeout
  private startSettlingCooldown(): void {
    this.isSettling = true;
    this.luminanceHistory = [];
    setTimeout(() => {
      this.isSettling = false;
      this.lastFrameData = null;
    }, 2000);
  }
}