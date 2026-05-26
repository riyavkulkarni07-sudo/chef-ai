// src/config/wakeWord.ts
// OpenWakeWord configuration for "Hey Chef" wake word detection.
// Android only — iOS uses tap-to-talk exclusively.
//
// The native module (WakeWordModule.kt) runs three ONNX models in sequence:
//   1. melspectrogram.onnx  — audio → mel spectrogram
//   2. embedding_model.onnx — mel spectrogram → 96-dim embedding
//   3. hey_chef.onnx        — embedding → confidence score [0, 1]
//
// Models must be at: assets/models/*.onnx
// They are copied into the APK by plugins/withWakeWord.js during EAS Build.

// ── Confidence threshold ───────────────────────────────────────────────────────
// 0.5 = balanced. Increase to reduce false triggers, decrease to catch more.
// Kitchen environments are noisy — 0.5 is calibrated for that.
export const WAKE_WORD_SENSITIVITY = 0.5;

// ── Model paths ────────────────────────────────────────────────────────────────
// These paths are relative to assets/ — the plugin copies them to Android assets.
export const MODEL_PATHS = {
  melspectrogram:  'models/melspectrogram.onnx',
  embedding:       'models/embedding_model.onnx',
  wakeWord:        'models/hey_chef.onnx',
};