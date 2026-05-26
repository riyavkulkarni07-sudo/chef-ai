// src/modules/WakeWordNative.ts
// TypeScript interface for the OpenWakeWord Android native module.
//
// The native module (WakeWordModule.kt) runs on a background thread,
// continuously listening to the microphone via AudioRecord. When the
// "Hey Chef" model scores above the confidence threshold it emits a
// WAKE_WORD_DETECTED event which VoiceEngine catches to start recording.
//
// Android only — iOS uses tap-to-talk exclusively.

import { NativeModules, NativeEventEmitter, Platform } from 'react-native';

// ── Constants ─────────────────────────────────────────────────────────────────

export const WAKE_WORD_EVENT    = 'WAKE_WORD_DETECTED';
export const WAKE_WORD_SENSITIVITY = 0.5;  // 0.0–1.0. Lower = more sensitive.

// ── Types ─────────────────────────────────────────────────────────────────────

interface WakeWordNativeModule {
  /** Start listening for the wake word. Requests RECORD_AUDIO if needed. */
  startListening(threshold: number): Promise<void>;
  /** Stop listening and release AudioRecord resources. */
  stopListening(): Promise<void>;
  /** Returns true if the module is currently active. */
  isListening(): Promise<boolean>;
}

// ── Module access ─────────────────────────────────────────────────────────────

const { WakeWordModule } = NativeModules;

// Graceful no-op on iOS — tap-to-talk works on all platforms
const noOp = {
  startListening: async () => {},
  stopListening:  async () => {},
  isListening:    async () => false,
};

export const WakeWord: WakeWordNativeModule =
  Platform.OS === 'android' && WakeWordModule
    ? WakeWordModule as WakeWordNativeModule
    : noOp;

// ── Event emitter ─────────────────────────────────────────────────────────────

let _emitter: NativeEventEmitter | null = null;

export function getWakeWordEmitter(): NativeEventEmitter | null {
  if (Platform.OS !== 'android' || !WakeWordModule) return null;
  if (!_emitter) _emitter = new NativeEventEmitter(WakeWordModule);
  return _emitter;
}

// ── Available check ───────────────────────────────────────────────────────────

export const isWakeWordAvailable =
  Platform.OS === 'android' && !!WakeWordModule;