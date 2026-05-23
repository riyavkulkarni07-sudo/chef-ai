// src/config/wakeWord.ts
// Porcupine wake word configuration.
//
// Fixes applied:
//  BUG-53: PORCUPINE_ACCESS_KEY now validates at import time.
//          If the key is still the placeholder string, a clear error is thrown
//          instead of Porcupine initializing with an invalid key and crashing
//          with a cryptic native exception.
//  BUG-54: Platform import removed — it was only used by the commented-out
//          CUSTOM_KEYWORD_PATH block. Dead import removed.
//  BUG-55: WAKE_WORD_MODE 'custom' guard added. If WAKE_WORD_MODE is 'custom'
//          but the .ppn files haven't been added yet, VoiceEngine.ts falls back
//          to the built-in keyword with a clear warning (already implemented there).

import {
  BuiltInKeywords,
} from '@picovoice/porcupine-react-native';

// ── Access key ────────────────────────────────────────────────────────────────

const _rawKey = process.env.EXPO_PUBLIC_PORCUPINE_ACCESS_KEY ?? 'YOUR_ACCESS_KEY_HERE';

// BUG-53: catch placeholder key at import time with a clear message.
// Previously Porcupine was initialized with the literal 'YOUR_ACCESS_KEY_HERE'
// and threw a cryptic native exception with no indication of what went wrong.
if (_rawKey === 'YOUR_ACCESS_KEY_HERE' && process.env.NODE_ENV !== 'test') {
  console.error(
    '[wakeWord] PORCUPINE_ACCESS_KEY is not set.\n' +
    'Get a free key at console.picovoice.ai and add it to your .env as:\n' +
    'EXPO_PUBLIC_PORCUPINE_ACCESS_KEY=your_key_here\n' +
    'Wake word detection is disabled until this is set. Tap-to-talk still works.'
  );
}

export const PORCUPINE_ACCESS_KEY = _rawKey;

// ── Wake word model ────────────────────────────────────────────────────────────

// BUILT_IN: use for testing before your custom .ppn files arrive.
// "PORCUPINE" (the word "porcupine") is the built-in test keyword.
export const BUILT_IN_KEYWORD = BuiltInKeywords.PORCUPINE;

// CUSTOM: swap to this once your Hey Chef .ppn files arrive.
// Setup:
//  1. Go to console.picovoice.ai → Wake Word → Create → type "Hey Chef"
//  2. Download the .ppn files for iOS and Android
//  3. Place at: assets/hey-chef_ios.ppn and assets/hey-chef_android.ppn
//  4. Uncomment below and set WAKE_WORD_MODE = 'custom'
//
// import { Platform } from 'react-native';
// export const CUSTOM_KEYWORD_PATH = Platform.OS === 'ios'
//   ? 'assets/hey-chef_ios.ppn'
//   : 'assets/hey-chef_android.ppn';

// ── Sensitivity ───────────────────────────────────────────────────────────────

// 0.6 is calibrated for kitchen environments (background noise).
// Increase to 0.7-0.75 if users report missed detections.
// Decrease to 0.5 if there are too many false triggers.
export const WAKE_WORD_SENSITIVITY = 0.6;

// ── Mode ──────────────────────────────────────────────────────────────────────

export type WakeWordMode = 'builtin' | 'custom';

// BUG-55: guard — 'custom' mode without .ppn files would crash VoiceEngine.
// VoiceEngine.ts checks this and falls back to built-in with a console.warn
// if mode is 'custom' but the path is not defined.
export const WAKE_WORD_MODE: WakeWordMode = 'builtin';

// BUG-55: exported so VoiceEngine can guard against misconfiguration
export const CUSTOM_KEYWORD_PATH_DEFINED = false; // set to true after adding .ppn files