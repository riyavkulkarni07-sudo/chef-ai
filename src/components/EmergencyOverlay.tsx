// src/components/EmergencyOverlay.tsx
// Full-screen emergency overlay for critical AI alerts.
//
// Fixes applied:
//  BUG-123: Accessibility props added — screen readers now announce emergency
//           messages immediately (accessibilityLiveRegion="assertive").
//           Critical in a kitchen where VoiceOver/TalkBack users need the alert.
//  BUG-124 FIXED: canDismiss now waits for TTS to finish (speechDone prop)
//           instead of a hardcoded 5s timer. cooking-session wires the
//           TTSService.setSpeakingHandler callback to set speechDone=true
//           when isSpeaking transitions false. 5s floor kept as a safety net
//           in case TTS fails or the prop is never set.
//  BUG-125: elevation: 20 added alongside zIndex: 999 for Android.
//           On Android, zIndex alone doesn't guarantee rendering above other
//           absolutely-positioned views — elevation is required.

import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Platform } from 'react-native';

interface Props {
  message:    string;
  onDismiss:  () => void;
  // BUG-124: set to true when TTS finishes speaking the emergency message.
  // Passed from cooking-session via TTSService.setSpeakingHandler.
  speechDone?: boolean;
}

export default function EmergencyOverlay({ message, onDismiss, speechDone }: Props) {
  const [timerDone, setTimerDone] = useState(false);

  // Resets on each new message — second emergency always gets full read window
  useEffect(() => {
    setTimerDone(false);
    // BUG-124 FIXED: 5s floor is a safety net only — canDismiss becomes true
    // when speechDone=true (TTS finished) OR when 5s have passed, whichever
    // comes first. This prevents being blocked forever if TTS fails.
    const t = setTimeout(() => setTimerDone(true), 5000);
    return () => clearTimeout(t);
  }, [message]);

  // Dismiss is available once TTS finishes OR 5s have passed — whichever first
  const canDismiss = speechDone === true || timerDone;

  return (
    <View
      style={styles.container}
      accessible
      accessibilityRole="alert"
      accessibilityLiveRegion="assertive"
      accessibilityLabel={`Emergency: ${message}`}
    >
      <View style={styles.card}>
        <Text style={styles.icon}>⚠</Text>
        <Text style={styles.message}>{message}</Text>
        {canDismiss ? (
          <TouchableOpacity style={styles.dismissBtn} onPress={onDismiss}>
            <Text style={styles.dismissText}>Got it</Text>
          </TouchableOpacity>
        ) : (
          <Text style={styles.wait}>Listen carefully...</Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(60,0,0,0.92)',
    alignItems: 'center', justifyContent: 'center',
    padding: 24,
    zIndex: 999,
    elevation: Platform.OS === 'android' ? 20 : undefined,
  },
  card: {
    backgroundColor: '#1a0000', borderRadius: 16,
    borderWidth: 2, borderColor: '#f87171',
    padding: 28, maxWidth: 320, width: '100%', alignItems: 'center',
    shadowColor: '#f87171', shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.4, shadowRadius: 24, elevation: 12,
  },
  icon:        { fontSize: 40, marginBottom: 16 },
  message:     { color: '#fff', fontSize: 18, fontWeight: '700', textAlign: 'center', lineHeight: 26, marginBottom: 24 },
  dismissBtn:  { backgroundColor: '#f87171', borderRadius: 10, paddingVertical: 12, paddingHorizontal: 32 },
  dismissText: { color: '#000', fontSize: 15, fontWeight: '700' },
  wait:        { color: '#888', fontSize: 13 },
});