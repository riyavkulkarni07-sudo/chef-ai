// src/components/StepProgress.tsx
// Horizontal step progress dots shown at top of cooking session.
// Props must match exactly what cooking-session.tsx passes:
//   steps: RecipeStep[]
//   currentIndex: number

import React from 'react';
import { View, StyleSheet } from 'react-native';
import type { RecipeStep } from '../types';

interface Props {
  steps: RecipeStep[];
  currentIndex: number;
}

export default function StepProgress({ steps, currentIndex }: Props) {
  if (!steps || steps.length === 0) return null;

  return (
    <View style={styles.container}>
      {steps.map((step, i) => (
        <View
          key={i}
          style={[
            styles.dot,
            i < currentIndex  && styles.dotDone,
            i === currentIndex && styles.dotCurrent,
            step.is_high_risk  && i === currentIndex && styles.dotHighRisk,
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  dotDone: {
    backgroundColor: 'rgba(255,255,255,0.5)',
  },
  dotCurrent: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#fff',
  },
  dotHighRisk: {
    backgroundColor: '#f87171',
  },
});