// src/components/StandbyOverlay.tsx
// Shown when user has been away for 60+ seconds.
// Subtle — no pressure, no timer countdown.

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import type { RecipeStep } from '../types';

interface Props {
  currentStep: RecipeStep | null;
}

export default function StandbyOverlay({ currentStep }: Props) {
  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.title}>Step waiting for you</Text>
        {currentStep ? (
          <Text style={styles.stepText} numberOfLines={3}>
            {currentStep.text}
          </Text>
        ) : null}
        <Text style={styles.hint}>Walk back when you're ready</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.82)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    backgroundColor: '#161616',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#2a2a2a',
    padding: 24,
    maxWidth: 320,
    width: '100%',
    alignItems: 'center',
  },
  title: {
    color: '#aaa',
    fontSize: 13,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 12,
  },
  stepText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '500',
    textAlign: 'center',
    lineHeight: 24,
    marginBottom: 16,
  },
  hint: {
    color: '#555',
    fontSize: 13,
  },
});