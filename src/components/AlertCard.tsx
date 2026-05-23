// src/components/AlertCard.tsx
// Inline alert card for warn-level AI responses during cooking.
//
// Fixes applied:
//  BUG-119: opacity Animated.Value wrapped in useRef so it's created once
//           and survives re-renders. Previously a new Value was created on
//           every render — any parent re-render (cooking state update, step
//           advance) reset the animation to 0, making the card flicker
//           invisible mid-fade.
//  BUG-121: ESLint exhaustive-deps: opacity is stable via useRef, omission documented.

import React, { useEffect, useState, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Animated } from 'react-native';

interface Props {
  message:   string;
  level:     'warn' | 'alert';
  onDismiss?: () => void;
}

export default function AlertCard({ message, level, onDismiss }: Props) {
  // BUG-119: useRef — created once, stable across re-renders
  const opacity  = useRef(new Animated.Value(0)).current;
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    // Fade in
    Animated.timing(opacity, {
      toValue: 1, duration: 250, useNativeDriver: true,
    }).start();

    // Auto-dismiss after 6s
    const t = setTimeout(() => {
      Animated.timing(opacity, {
        toValue: 0, duration: 300, useNativeDriver: true,
      }).start(() => {
        setVisible(false);
        onDismiss?.();
      });
    }, 6000);

    return () => clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  // opacity is stable (useRef), message triggers re-run correctly
  }, [message]);

  if (!visible) return null;

  const isAlert = level === 'alert';

  return (
    <Animated.View style={[
      styles.container,
      isAlert && styles.containerAlert,
      { opacity },
    ]}>
      <Text style={[styles.icon, isAlert && styles.iconAlert]}>
        {isAlert ? '⚠' : 'ℹ'}
      </Text>
      <Text style={[styles.message, isAlert && styles.messageAlert]} numberOfLines={3}>
        {message}
      </Text>
      <TouchableOpacity onPress={() => { setVisible(false); onDismiss?.(); }}>
        <Text style={styles.dismiss}>✕</Text>
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 10,
    backgroundColor: 'rgba(30,20,0,0.9)', borderRadius: 10,
    borderWidth: 1, borderColor: 'rgba(251,191,36,0.3)',
    paddingHorizontal: 12, paddingVertical: 10, marginTop: 10,
    shadowColor: '#fbbf24', shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.1, shadowRadius: 12, elevation: 2,
  },
  containerAlert: {
    backgroundColor: 'rgba(40,10,0,0.9)',
    borderColor: 'rgba(249,115,22,0.4)',
    shadowColor: '#f97316',
  },
  icon:        { fontSize: 16, color: '#fbbf24', marginTop: 1 },
  iconAlert:   { color: '#f97316' },
  message:     { flex: 1, color: '#fef3c7', fontSize: 13, lineHeight: 19 },
  messageAlert:{ color: '#fed7aa' },
  dismiss:     { color: '#888', fontSize: 14, paddingLeft: 4 },
});