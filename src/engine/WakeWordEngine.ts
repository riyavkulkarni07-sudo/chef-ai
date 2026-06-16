// src/engine/WakeWordEngine.ts
//
// On-device "Hey Chef" wake-word detection using three ONNX models:
//
//   melspectrogram.onnx   — raw 16 kHz PCM → mel-spectrogram frames
//   embedding_model.onnx  — 76 mel frames  → 96-dim audio embedding
//   hey_chef.onnx         — 96-dim embed   → confidence score (0–1)
//
// Architecture: openWakeWord (github.com/dscripka/openWakeWord)
// Confirmed from model inspection:
//   • melspectrogram: input [1, 1280 samples] → output [1, 1, 5, 32]
//   • embedding:      input [1, 76, 32, 1]   → output [1, 1, 1, 96]
//   • hey_chef:       input [1, 16, 96]        → output [1, 1] (confidence)
//
// Pipeline per 80ms audio chunk:
//   1. decode base64 PCM from LiveAudioStream → Float32 [-1, 1]
//   2. accumulate until we have exactly 1280 samples
//   3. run melspectrogram → 5 new frames
//   4. shift 76-frame ring buffer, append 5 new frames
//   5. once mel buffer full: run embedding → append to 16-embedding ring buffer
//   6. once 16 embeddings buffered: run classifier on the [1, 16, 96] window
//   7. confidence ≥ 0.5 + 2s cooldown → fire onWakeWord callback
//
// Mic handoff (avoids conflict with VoiceEngine):
//   • Detection fires  → engine calls pause() (stops AudioRecord) FIRST,
//     then calls onWakeWord → cooking-session calls voiceEngine.startListening()
//   • VoiceEngine done → cooking-session calls wakeWordEngine.resume() so
//     AudioRecord restarts and detection continues.

import { Asset } from 'expo-asset';
import * as FileSystem from 'expo-file-system';
import { Platform, AppState } from 'react-native';

// ── Native module imports — may not be available in Expo Go or before a
//    dev-client rebuild. Gracefully degrade to no-op if missing.
let InferenceSession: any = null;
let Tensor: any = null;
let AudioRecord: any = null;
let NATIVE_AVAILABLE = false;

try {
  const onnx = require('onnxruntime-react-native');
  InferenceSession = onnx.InferenceSession;
  Tensor = onnx.Tensor;
  AudioRecord = require('react-native-live-audio-stream').default ?? require('react-native-live-audio-stream');
  NATIVE_AVAILABLE = true;
} catch (err) {
  console.warn('[WakeWordEngine] native modules not available — wake word disabled:', (err as any)?.message);
}

// ── Pipeline constants (derived from model inspection) ────────────────────────
const SAMPLE_RATE       = 16_000; // Hz — both models expect 16 kHz mono
const CHUNK_SAMPLES     = 1_280;  // 80 ms of audio at 16 kHz
const MEL_FRAMES        = 76;     // embedding context window
const MEL_BINS          = 32;     // frequency bins per frame
const FRAMES_PER_CHUNK  = 5;      // 1280 samples → 5 mel frames (confirmed)
const EMB_DIM           = 96;     // embedding model output dimension
const EMB_WINDOW        = 16;     // classifier looks at the last 16 embeddings
const THRESHOLD         = 0.5;    // confidence above which we trigger
const COOLDOWN_MS       = 2_000;  // min gap between successive detections
// BUG-FIX: bound on the serial inference backlog. ~32 chunks ≈ 2.5s of audio.
// In normal operation inference (~tens of ms) easily keeps up with 80ms chunks,
// so the queue stays near-empty; this only caps memory if the device stalls.
const MAX_QUEUED_CHUNKS = 32;

// ── Asset references — Metro bundles .onnx because metro.config.js adds the
//    extension. Only require if native modules are available.
let MEL_MODULE: number | null = null;
let EMB_MODULE: number | null = null;
let WW_MODULE: number | null = null;

if (NATIVE_AVAILABLE) {
  try {
    MEL_MODULE = require('../../assets/models/melspectrogram.onnx');
    EMB_MODULE = require('../../assets/models/embedding_model.onnx');
    WW_MODULE  = require('../../assets/models/hey_chef.onnx');
  } catch (err) {
    console.warn('[WakeWordEngine] ONNX model assets not found — wake word disabled');
    // Models missing is non-fatal; start() will bail out
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

// Load an asset and return its model bytes as a Uint8Array.
// Using raw bytes (rather than a file path) avoids file:// vs absolute-path
// differences between iOS and Android in onnxruntime-react-native.
async function loadModelBytes(assetModule: number): Promise<Uint8Array> {
  const [asset] = await Asset.loadAsync(assetModule);
  if (!asset.localUri) throw new Error(`[WakeWordEngine] asset not downloaded: ${asset.name}`);

  const b64 = await FileSystem.readAsStringAsync(asset.localUri, {
    encoding: FileSystem.EncodingType.Base64,
  });

  // atob is available globally in RN 0.73+ (Metro polyfill).
  const bin  = atob(b64);
  const buf  = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  return buf;
}

// ── WakeWordEngine ────────────────────────────────────────────────────────────

export class WakeWordEngine {
  // ONNX sessions — null until init() completes.
  // InferenceSession is a runtime value loaded from the optional native module
  // (see line ~35), not a TS type, so these are typed `any`.
  private melSession: any = null;
  private embSession: any = null;
  private wwSession:  any = null;

  // Mel frame ring buffer: flat [MEL_FRAMES * MEL_BINS] = [76*32 = 2432] floats.
  // Layout: frame-major, i.e. index = frame * MEL_BINS + bin.
  private melBuffer    = new Float32Array(MEL_FRAMES * MEL_BINS);
  private framesLoaded = 0; // frames currently in buffer (ramps up to MEL_FRAMES)

  // Embedding ring buffer: the hey_chef classifier expects a [1, 16, 96] window
  // (the last EMB_WINDOW embeddings), NOT a single embedding. Flat layout:
  // index = slot * EMB_DIM + dim, slot-major. Each new embedding is appended at
  // the end after shifting the older ones left by one slot.
  private embBuffer    = new Float32Array(EMB_WINDOW * EMB_DIM);
  private embsLoaded   = 0; // embeddings currently in buffer (ramps to EMB_WINDOW)

  // PCM accumulation — AudioRecord callbacks don't align to CHUNK_SAMPLES.
  private pcmBuffer = new Float32Array(0);

  // BUG-FIX: serial inference queue. openWakeWord requires CONTIGUOUS chunks in
  // order; the previous code fired processChunk() fire-and-forget and dropped any
  // chunk that arrived while inference was in flight, punching gaps in the
  // 76-frame ring buffer. Chunks now queue and are processed strictly in order.
  private chunkQueue: Float32Array[] = [];
  private isDraining = false;

  private isRunning    = false;
  private isPaused     = false;  // true while VoiceEngine holds the mic
  private isProcessing = false;  // true while ONNX inference is in-flight
  private lastTriggerMs = 0;

  private onWakeWordCb: (() => void) | null = null;
  private appStateSub:  ReturnType<typeof AppState.addEventListener> | null = null;

  // ── init ───────────────────────────────────────────────────────────────────
  // Loads all three ONNX models. Safe to call multiple times (no-op after first).
  async init(): Promise<void> {
    if (this.melSession) return;
    if (!NATIVE_AVAILABLE || !MEL_MODULE || !EMB_MODULE || !WW_MODULE) {
      console.warn('[WakeWordEngine] init skipped — native modules or models not available');
      return;
    }

    console.log('[WakeWordEngine] loading models…');
    const [melBytes, embBytes, wwBytes] = await Promise.all([
      loadModelBytes(MEL_MODULE),
      loadModelBytes(EMB_MODULE),
      loadModelBytes(WW_MODULE),
    ]);

    [this.melSession, this.embSession, this.wwSession] = await Promise.all([
      InferenceSession.create(melBytes),
      InferenceSession.create(embBytes),
      InferenceSession.create(wwBytes),
    ]);

    console.log('[WakeWordEngine] models ready');
  }

  // ── start ──────────────────────────────────────────────────────────────────
  // Begins streaming microphone audio and running wake-word inference.
  // onWakeWord is called when "Hey Chef" is detected — the engine pauses itself
  // (releases the mic) before calling it so VoiceEngine can record immediately.
  async start(onWakeWord: () => void): Promise<void> {
    if (this.isRunning) return;
    if (!NATIVE_AVAILABLE || !AudioRecord) {
      console.warn('[WakeWordEngine] start skipped — native modules not available');
      return;
    }
    if (!this.melSession) await this.init();
    if (!this.melSession) return; // init failed — bail out

    this.onWakeWordCb  = onWakeWord;
    this.isRunning     = true;
    this.isPaused      = false;
    this.framesLoaded  = 0;
    this.embsLoaded    = 0;   // clear the embedding window on a fresh start
    this.pcmBuffer     = new Float32Array(0);
    this.chunkQueue    = [];
    this.melBuffer.fill(0);
    this.lastTriggerMs = 0;

    // 16 kHz, mono, 16-bit signed PCM.
    // bufferSize: ~160 ms of audio (2560 bytes = 1280 samples × 2 bytes) — gives
    // the callback a comfortable amount of data without noticeable latency.
    // audioSource 6 = MIC on Android (avoids echo-cancellation from VOICE_COMM).
    AudioRecord.init({
      sampleRate:    SAMPLE_RATE,
      channels:      1,
      bitsPerSample: 16,
      audioSource:   6,   // Android only — ignored on iOS
      bufferSize:    2_560,
    });

    AudioRecord.on('data', (base64: string) => {
      if (!this.isRunning || this.isPaused) return;
      this.handleAudioData(base64);
    });

    AudioRecord.start();

    // Suspend when app goes to background (saves battery, avoids stale mic).
    this.appStateSub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        this.suspendForBackground();
      } else if (this.isRunning && !this.isPaused) {
        this.restoreFromBackground();
      }
    });

    console.log('[WakeWordEngine] started — listening for "Hey Chef"');
  }

  // ── pause ──────────────────────────────────────────────────────────────────
  // Stops AudioRecord so VoiceEngine can use the microphone.
  // Called automatically by the engine just before firing onWakeWord.
  // Also callable from cooking-session if needed.
  pause(): void {
    if (!this.isRunning || this.isPaused) return;
    this.isPaused = true;
    this.chunkQueue = [];  // drop any audio queued before the mic was released
    try { AudioRecord?.stop(); } catch {}
    console.log('[WakeWordEngine] paused — mic released for VoiceEngine');
  }

  // ── resume ─────────────────────────────────────────────────────────────────
  // Called by cooking-session.tsx when VoiceEngine finishes recording.
  resume(): void {
    if (!this.isRunning || !this.isPaused) return;
    this.isPaused  = false;
    this.pcmBuffer = new Float32Array(0); // discard stale PCM
    this.chunkQueue = [];                 // and any stale queued chunks
    try { AudioRecord?.start(); } catch {}
    console.log('[WakeWordEngine] resumed — listening again');
  }

  // ── stop ───────────────────────────────────────────────────────────────────
  async stop(): Promise<void> {
    if (!this.isRunning) return;
    this.isRunning = false;
    this.isPaused  = false;
    this.chunkQueue = [];

    try { AudioRecord?.stop(); } catch {}

    this.appStateSub?.remove();
    this.appStateSub  = null;
    this.onWakeWordCb = null;

    console.log('[WakeWordEngine] stopped');
  }

  // ── Private: background suspend/restore ───────────────────────────────────

  private suspendForBackground(): void {
    if (!this.isPaused) {
      try { AudioRecord?.stop(); } catch {}
    }
  }

  private restoreFromBackground(): void {
    if (!this.isPaused) {
      this.pcmBuffer = new Float32Array(0);
      this.chunkQueue = [];
      try { AudioRecord?.start(); } catch {}
    }
  }

  // ── Private: audio data handler ───────────────────────────────────────────

  private handleAudioData(base64: string): void {
    // Decode base64 → Int16 PCM → Float32 normalised [-1, 1]
    const bin   = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);

    // Int16 samples (little-endian, which is standard on all mobile platforms)
    const int16   = new Int16Array(bytes.buffer);
    const float32 = new Float32Array(int16.length);
    for (let i = 0; i < int16.length; i++) float32[i] = int16[i] / 32_768;

    // Append to accumulation buffer, then drain in CHUNK_SAMPLES blocks.
    const combined = new Float32Array(this.pcmBuffer.length + float32.length);
    combined.set(this.pcmBuffer);
    combined.set(float32, this.pcmBuffer.length);
    this.pcmBuffer = combined;

    while (this.pcmBuffer.length >= CHUNK_SAMPLES) {
      const chunk    = this.pcmBuffer.slice(0, CHUNK_SAMPLES);
      this.pcmBuffer = this.pcmBuffer.slice(CHUNK_SAMPLES);
      this.chunkQueue.push(chunk);
      // Bound the backlog. If we ever exceed it the device can't keep up; drop
      // the OLDEST chunk to stay closest to real-time (recent audio matters most
      // for wake-word). This is a safety cap, not the normal path.
      if (this.chunkQueue.length > MAX_QUEUED_CHUNKS) {
        this.chunkQueue.shift();
        console.warn('[WakeWordEngine] inference backlog — dropped oldest chunk');
      }
    }
    // Process the queue serially, in order. drainQueue self-guards re-entry.
    void this.drainQueue();
  }

  // Drains queued PCM chunks through the ONNX pipeline ONE AT A TIME, in order,
  // so the mel ring buffer stays contiguous. Only one drain loop runs at a time.
  private async drainQueue(): Promise<void> {
    if (this.isDraining) return;
    this.isDraining = true;
    try {
      while (this.chunkQueue.length > 0) {
        if (!this.isRunning || this.isPaused) break;  // abandon stale audio
        const chunk = this.chunkQueue.shift()!;
        await this.processChunk(chunk);
      }
    } finally {
      this.isDraining = false;
    }
  }

  // ── Private: full ONNX inference pipeline ─────────────────────────────────

  private async processChunk(chunk: Float32Array): Promise<void> {
    // Skip if inference is already running or any session is missing.
    if (this.isProcessing || !this.melSession || !this.embSession || !this.wwSession) return;
    this.isProcessing = true;

    try {
      // ── Step 1: mel spectrogram ──────────────────────────────────────────
      // Input:  [1, 1280]  (one batch, CHUNK_SAMPLES samples)
      // Output: [1, 1, 5, 32]  (batch, channel, FRAMES_PER_CHUNK, MEL_BINS)
      const melTensor = new Tensor('float32', chunk, [1, CHUNK_SAMPLES]);
      const melOut    = await this.melSession.run({ input: melTensor });
      // Data is in C-order: [frame=0..4][bin=0..31] → 160 values
      const melData   = melOut['output'].data as Float32Array;
      const newFrames = melData.slice(0, FRAMES_PER_CHUNK * MEL_BINS);

      // ── Step 2: update ring buffer ───────────────────────────────────────
      // Shift existing frames left by FRAMES_PER_CHUNK, append new frames at end.
      this.melBuffer.copyWithin(0, FRAMES_PER_CHUNK * MEL_BINS);
      this.melBuffer.set(newFrames, (MEL_FRAMES - FRAMES_PER_CHUNK) * MEL_BINS);
      this.framesLoaded = Math.min(this.framesLoaded + FRAMES_PER_CHUNK, MEL_FRAMES);

      // Don't classify until we have a full 76-frame context window (~1.2s of audio).
      if (this.framesLoaded < MEL_FRAMES) return;

      // ── Step 3: embedding ────────────────────────────────────────────────
      // Input:  [1, 76, 32, 1]  (batch, frames, bins, channel)
      // melBuffer layout [frame*32+bin] matches C-order for this shape. ✓
      // Output: [1, 1, 1, 96]
      const embTensor = new Tensor('float32', this.melBuffer, [1, MEL_FRAMES, MEL_BINS, 1]);
      const embOut    = await this.embSession.run({ input_1: embTensor });
      const embFlat   = (embOut['conv2d_19'].data as Float32Array).slice(0, EMB_DIM);

      // ── Step 3b: update embedding ring buffer ────────────────────────────
      // Shift older embeddings left by one slot, append the new one at the end.
      this.embBuffer.copyWithin(0, EMB_DIM);
      this.embBuffer.set(embFlat, (EMB_WINDOW - 1) * EMB_DIM);
      this.embsLoaded = Math.min(this.embsLoaded + 1, EMB_WINDOW);

      // Don't classify until we have a full window of 16 embeddings.
      if (this.embsLoaded < EMB_WINDOW) return;

      // ── Step 4: wake-word classifier ─────────────────────────────────────
      // Input:  [1, 16, 96]  (batch, window, embedding-dim)
      // Output: [1, 1]       (confidence)
      const wwTensor    = new Tensor('float32', this.embBuffer, [1, EMB_WINDOW, EMB_DIM]);
      const wwOut       = await this.wwSession.run({ embedding: wwTensor });
      const confidence  = (wwOut['confidence'].data as Float32Array)[0];

      // ── Step 5: threshold + cooldown ─────────────────────────────────────
      const now = Date.now();
      if (confidence >= THRESHOLD && now - this.lastTriggerMs >= COOLDOWN_MS) {
        this.lastTriggerMs = now;
        console.log(`[WakeWordEngine] "Hey Chef" detected — confidence: ${confidence.toFixed(3)}`);

        // Pause (release mic) BEFORE firing callback so VoiceEngine can start
        // recording immediately without a mic-contention error.
        // Use setTimeout(0) to avoid calling AudioRecord.stop() from inside the
        // native audio data callback, which can deadlock on some Android versions.
        const cb = this.onWakeWordCb;
        setTimeout(() => {
          this.pause();
          cb?.();
        }, 0);
      }
    } catch (err) {
      console.warn('[WakeWordEngine] inference error:', err);
    } finally {
      this.isProcessing = false;
    }
  }
}

// Singleton — one engine per app session.
export const wakeWordEngine = new WakeWordEngine();