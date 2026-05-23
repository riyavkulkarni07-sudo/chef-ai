// src/components/StandbyOverlay.tsx
// Shown when user has been away for 60+ seconds.
//
// Fixes applied:
//  BUG-126: awaySeconds initialised from standbyStartTime prop so the display
//           immediately shows the real elapsed time (60+ seconds) instead of
//           starting from "a moment". The overlay is only shown after 60s of
//           absence, so starting from 0 was always wrong.
//  BUG-127: stepElapsedMinutes is now reactive — derived inside the tick
//           interval so it updates every 30s alongside awaySeconds.
//  BUG-128: elapsed time derived from standbyStartTime prop (the actual moment
//           the user left) not from component mount time. Remounting the overlay
//           (parent re-render) no longer resets the counter.
//  BUG-129: numberOfLines removed from step text. A step truncated mid-sentence
//           at a critical instruction ("...temperature reaches 7" cut before
//           the unit) is worse than a longer card.

import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import type { RecipeStep } from '../types';

interface Props {
  currentStep:      RecipeStep | null;
  // BUG-128: actual timestamp when standby began (not component mount time)
  stepStartTime?:   number;
  standbyStartTime?: number;
}

export default function StandbyOverlay({ currentStep, stepStartTime, standbyStartTime }: Props) {
  // BUG-126 + BUG-128: initialise from standbyStartTime, not from Date.now()
  const getElapsed = () => {
    const start = standbyStartTime ?? Date.now();
    return Math.floor((Date.now() - start) / 1000);
  };

  const [awaySeconds, setAwaySeconds] = useState(getElapsed);

  // BUG-128: tick derives elapsed from the prop, not from a captured start time
  useEffect(() => {
    const interval = setInterval(() => {
      setAwaySeconds(getElapsed());
    }, 30_000);
    return () => clearInterval(interval);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [standbyStartTime]);

  const awayMinutes = Math.floor(awaySeconds / 60);
  const awayText = awayMinutes >= 1
    ? `${awayMinutes} minute${awayMinutes !== 1 ? 's' : ''}`
    : 'a moment';

  // BUG-127: stepElapsedMinutes derived reactively inside render
  // (awaySeconds re-renders every 30s, so this updates too)
  const stepElapsedMinutes = stepStartTime
    ? Math.floor((Date.now() - stepStartTime) / 60000)
    : null;

  return (
    <View style={styles.container}>
      <View style={styles.card}>

        <Text style={styles.awayLabel}>
          {`You've been away for ${awayText}`}
        </Text>

        <View style={styles.divider} />

        <Text style={styles.waitingLabel}>Still waiting on this step</Text>

        {currentStep ? (
          // BUG-129: numberOfLines removed — truncating step text mid-sentence
          // ("temperature reaches 7" cut before the unit) is dangerous
          <ScrollView style={styles.stepScroll} showsVerticalScrollIndicator={false}>
            <Text style={styles.stepText}>{currentStep.text}</Text>
          </ScrollView>
        ) : null}

        {currentStep?.is_high_risk && (
          <View style={styles.riskBadge}>
            <Text style={styles.riskText}>⚠ This step needs attention when you return</Text>
          </View>
        )}

        {stepElapsedMinutes !== null && stepElapsedMinutes > 0 && (
          <Text style={styles.stepElapsed}>
            {`Step started ${stepElapsedMinutes} min ago`}
          </Text>
        )}

        <View style={styles.divider} />

        <Text style={styles.hint}>
          Walk back to the kitchen — ChefAI will pick up where you left off.
        </Text>

        <Text style={styles.wakeHint}>
          Or say "Hey Chef" to check in hands-free.
        </Text>

      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.88)',
    alignItems: 'center', justifyContent: 'center',
    padding: 24,
  },
  card: {
    backgroundColor: '#161616', borderRadius: 16,
    borderWidth: 1, borderColor: '#2a2a2a',
    padding: 24, maxWidth: 340, width: '100%', alignItems: 'center',
    shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.6, shadowRadius: 20, elevation: 10,
  },
  awayLabel: {
    color: '#888', fontSize: 12, fontWeight: '500',
    textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 12,
  },
  divider: { width: '100%', height: 1, backgroundColor: '#222', marginVertical: 16 },
  waitingLabel: {
    color: '#666', fontSize: 11, fontWeight: '600',
    textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10,
  },
  // BUG-129: scrollable instead of fixed numberOfLines
  stepScroll:  { maxHeight: 120, width: '100%', marginBottom: 8 },
  stepText:    { color: '#fff', fontSize: 16, fontWeight: '500', textAlign: 'center', lineHeight: 24 },
  riskBadge:   { marginTop: 12, backgroundColor: '#2a0000', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderColor: '#5a0000' },
  riskText:    { color: '#f87171', fontSize: 12, fontWeight: '600', textAlign: 'center' },
  stepElapsed: { color: '#555', fontSize: 11, marginTop: 8 },
  hint:        { color: '#aaa', fontSize: 13, textAlign: 'center', lineHeight: 20 },
  wakeHint:    { color: '#555', fontSize: 12, marginTop: 8, textAlign: 'center' },
});