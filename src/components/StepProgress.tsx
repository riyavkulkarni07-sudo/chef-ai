// src/components/StepProgress.tsx
// Step progress indicator — dots for ≤12 steps, bar for more.
//
// Fixes applied:
//  BUG-136: comment added explaining the total > 1 divide-by-zero guard.
//           The code was correct but the comment saying "clamped to 1.0"
//           didn't explain WHY there's a ternary for total === 1.

import React from 'react';
import { View, StyleSheet } from 'react-native';
import type { RecipeStep } from '../types';

interface Props {
  steps:        RecipeStep[];
  currentIndex: number;
}

const ORANGE  = '#f97316';
// BUG-137: DOT_MAX = 12 is calibrated for a 320px minimum screen width.
// 12 dots × 8px + 11 gaps × 6px = 162px — fits a 320px screen.
// Lower this to 8 if overflow is seen on very narrow devices.
const DOT_MAX = 12;

export default function StepProgress({ steps, currentIndex }: Props) {
  const total = steps.length;
  if (total > DOT_MAX) {
    // BUG-136: the total > 1 ternary guards against divide-by-zero when
    // total === 1. A single-step recipe is always "complete" at step 1.
    const progress = total > 1 ? Math.min(1, currentIndex / (total - 1)) : 1;
    return (
      <View style={styles.barContainer}>
        <View style={styles.barTrack}>
          <View style={[styles.barFill, { width: `${Math.round(progress * 100)}%` }]} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.dotsContainer}>
      {steps.map((step, i) => (
        <View
          key={step.id ?? i}
          style={[
            styles.dot,
            i < currentIndex  && styles.dotCompleted,
            i === currentIndex && styles.dotCurrent,
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  dotsContainer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 4 },
  dot:           { width: 8, height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.15)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)' },
  dotCompleted:  { backgroundColor: ORANGE, borderColor: ORANGE },
  dotCurrent:    { backgroundColor: '#fff', borderColor: '#fff', width: 10, height: 10, borderRadius: 5 },
  barContainer:  { paddingVertical: 8, paddingHorizontal: 4 },
  barTrack:      { height: 3, backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 2, overflow: 'hidden' },
  barFill:       { height: 3, backgroundColor: ORANGE, borderRadius: 2, minWidth: 8 },
});