// src/components/MicIndicator.tsx
// Mic recording indicator with audio level visualization.
//
// Fixes applied:
//  BUG-134: pulseRing centering fixed. The ring is 72px, the inner circle is
//           56px. To center a 72px element over a 56px element, offset by
//           (72-56)/2 = 8px. top:-8 was correct but left:-8 was wrong because
//           the container uses alignItems:'center' — horizontal centering is
//           already handled by the layout. left:-8 offset the ring 8px left.
//           Fix: use alignSelf:'center' with a negative marginTop instead.
//  BUG-135: Spring animations no longer stack. When audioLevel changes rapidly
//           (100ms polling), multiple springs were starting on the same Value
//           with no cancellation, causing jitter. Now stopAnimation() is called
//           before each new spring, and we only trigger when the delta > 0.05.

import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Animated } from 'react-native';

interface Props {
  audioLevel?: number;
}

export default function MicIndicator({ audioLevel = 0 }: Props) {
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const lastLevel = useRef(0);

  useEffect(() => {
    // Only animate when level changes meaningfully
    if (Math.abs(audioLevel - lastLevel.current) < 0.05) return;
    lastLevel.current = audioLevel;

    // BUG-135: stop any in-flight animation before starting a new one
    // Prevents stacking springs that cause jitter at 100ms polling rate
    pulseAnim.stopAnimation();

    Animated.spring(pulseAnim, {
      toValue:         1 + audioLevel * 0.5,
      friction:        6,
      tension:         120,
      useNativeDriver: true,
    }).start();
  }, [audioLevel, pulseAnim]);

  return (
    <View style={styles.container}>
      {/* BUG-134: alignSelf:'center' + negative marginTop instead of left:-8 */}
      <Animated.View
        style={[styles.pulseRing, { transform: [{ scale: pulseAnim }] }]}
      />
      <View style={styles.innerCircle}>
        <Text style={styles.micIcon}>🎙</Text>
      </View>
      <Text style={styles.label}>Listening...</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container:   {
    position: 'absolute', bottom: 180,
    alignSelf: 'center', alignItems: 'center',
  },
  pulseRing: {
    position: 'absolute',
    width: 72, height: 72, borderRadius: 36,
    backgroundColor: 'rgba(239,68,68,0.2)',
    alignSelf: 'center',
    marginTop: -8,
    shadowColor: '#ef4444', shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.3, shadowRadius: 8,
  },
  innerCircle: {
    width: 56, height: 56, borderRadius: 28,
    backgroundColor: 'rgba(239,68,68,0.85)',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: 'rgba(255,255,255,0.2)',
    shadowColor: '#ef4444', shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.5, shadowRadius: 16, elevation: 8,
  },
  micIcon: { fontSize: 24 },
  label:   { color: '#fff', fontSize: 11, fontWeight: '600', marginTop: 8, opacity: 0.8 },
});