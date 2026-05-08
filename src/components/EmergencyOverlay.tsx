// src/components/EmergencyOverlay.tsx
// Full-screen emergency alert. Shown when oil_risk: emergency or emergency: true.
// High contrast, dismissible after 3 seconds.

import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';

interface Props {
  message: string;
  onDismiss: () => void;
}

export default function EmergencyOverlay({ message, onDismiss }: Props) {
  const [canDismiss, setCanDismiss] = useState(false);

  // Force user to read for at least 3 seconds before dismissing
  useEffect(() => {
    const t = setTimeout(() => setCanDismiss(true), 3000);
    return () => clearTimeout(t);
  }, []);

  return (
    <View style={styles.container}>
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
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    zIndex: 999,
  },
  card: {
    backgroundColor: '#1a0000',
    borderRadius: 16,
    borderWidth: 2,
    borderColor: '#f87171',
    padding: 28,
    maxWidth: 320,
    width: '100%',
    alignItems: 'center',
  },
  icon: {
    fontSize: 40,
    marginBottom: 16,
  },
  message: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 26,
    marginBottom: 24,
  },
  dismissBtn: {
    backgroundColor: '#f87171',
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 32,
  },
  dismissText: {
    color: '#000',
    fontSize: 15,
    fontWeight: '700',
  },
  wait: {
    color: '#888',
    fontSize: 13,
  },
});