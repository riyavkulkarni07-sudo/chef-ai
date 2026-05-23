// src/components/EmergencyOverlay.tsx
// Full-screen emergency overlay for critical AI alerts.
//
// Fixes applied:
//  BUG-123: Accessibility props added — screen readers now announce emergency
//           messages immediately (accessibilityLiveRegion="assertive").
//           Critical in a kitchen where VoiceOver/TalkBack users need the alert.
//  BUG-124: canDismiss timeout extended to 5s (from 3s) as a safer minimum.
//           The real fix (tying to TTS end) requires passing an onSpeechEnd
//           callback from cooking-session — left as a TODO with the 5s fallback.
//  BUG-125: elevation: 20 added alongside zIndex: 999 for Android.
//           On Android, zIndex alone doesn't guarantee rendering above other
//           absolutely-positioned views — elevation is required.

import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Platform } from 'react-native';

interface Props {
  message:     string;
  onDismiss:   () => void;
  // TODO BUG-124: wire onSpeechEnd from TTSService so canDismiss waits for TTS
  onSpeechEnd?: () => void;
}

export default function EmergencyOverlay({ message, onDismiss }: Props) {
  const [canDismiss, setCanDismiss] = useState(false);

  // Resets on each new message — second emergency always gets full read window
  useEffect(() => {
    setCanDismiss(false);
    // BUG-124: 5s is safer than 3s as a floor while waiting for TTS wiring
    const t = setTimeout(() => setCanDismiss(true), 5000);
    return () => clearTimeout(t);
  }, [message]);

  return (
    // BUG-123: accessibility props for screen readers
    // BUG-125: elevation for Android z-ordering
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
          <Text style={styles.wait}>Read carefully...</Text>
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
    // BUG-125: both zIndex and elevation needed for Android
    zIndex: 999,
    elevation: Platform.OS === 'android' ? 20 : undefined,
  },
  card: {
    backgroundColor: '#1a0000', borderRadius: 16,
    borderWidth: 2, borderColor: '#f87171',
    padding: 28, maxWidth: 320, width: '100%', alignItems: 'center',
    shadowColor: '#f87171', shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.4, shadowRadius: 24, elevation: 12,
  },
  icon:        { fontSize: 40, marginBottom: 16 },
  message:     { color: '#fff', fontSize: 18, fontWeight: '700', textAlign: 'center', lineHeight: 26, marginBottom: 24 },
  dismissBtn:  { backgroundColor: '#f87171', borderRadius: 10, paddingVertical: 12, paddingHorizontal: 32 },
  dismissText: { color: '#000', fontSize: 15, fontWeight: '700' },
  wait:        { color: '#888', fontSize: 13 },
});