// src/components/VariantCard.tsx
// Tappable variant card for dish-variants.tsx.
//
// Fixes applied:
//  BUG-140: difficulty typed as union not string — DIFFICULTY_COLOUR is now
//           fully type-safe. Any unlisted difficulty value is caught at compile time.
//  BUG-141: tagline?.trim() check before rendering — whitespace-only taglines
//           no longer produce dead whitespace with marginBottom: 10.

import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import type { DishVariant } from '../types';

interface Props {
  variant:  DishVariant;
  selected: boolean;
  onPress:  () => void;
}

// BUG-140: keyed to the union type from DishVariant — any new difficulty value
// added to the type will produce a TypeScript error here until it's handled.
const DIFFICULTY_COLOUR: Record<DishVariant['difficulty'], string> = {
  easy:   '#34d399',
  medium: '#fbbf24',
  hard:   '#f87171',
};

export default function VariantCard({ variant, selected, onPress }: Props) {
  return (
    <TouchableOpacity
      style={[styles.card, selected && styles.cardSelected]}
      onPress={onPress}
      activeOpacity={0.82}
    >
      <View style={styles.top}>
        <View style={styles.left}>
          <Text style={[styles.label, selected && styles.labelSelected]} numberOfLines={1}>
            {variant.label}
          </Text>
          <Text style={styles.region}>{variant.region}</Text>
        </View>
        {selected && (
          <View style={styles.checkBadge}>
            <Text style={styles.checkIcon}>✓</Text>
          </View>
        )}
      </View>
      {/* BUG-141: trim before rendering — whitespace-only taglines produce dead space */}
      {variant.tagline?.trim() ? (
        <Text style={styles.tagline} numberOfLines={2}>{variant.tagline.trim()}</Text>
      ) : null}
      <View style={styles.meta}>
        <View style={styles.metaItem}>
          <Text style={styles.metaIcon}>⏱</Text>
          <Text style={styles.metaText}>{variant.time} min</Text>
        </View>
        <View style={styles.metaItem}>
          {/* BUG-140: DIFFICULTY_COLOUR is fully typed — no ?? '#888' needed */}
          <View style={[styles.difficultyDot, { backgroundColor: DIFFICULTY_COLOUR[variant.difficulty] }]} />
          <Text style={styles.metaText}>{variant.difficulty}</Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card:         { backgroundColor: '#141414', borderRadius: 12, borderWidth: 1, borderColor: '#222', padding: 16, marginBottom: 10 },
  cardSelected: { borderColor: '#f97316', backgroundColor: '#1a0f00' },
  top:          { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 6 },
  left:         { flex: 1 },
  label:        { fontSize: 16, fontWeight: '700', color: '#ddd', marginBottom: 2 },
  labelSelected:{ color: '#fff' },
  region:       { fontSize: 12, color: '#666' },
  checkBadge:   { width: 24, height: 24, borderRadius: 12, backgroundColor: '#f97316', alignItems: 'center', justifyContent: 'center', marginLeft: 8 },
  checkIcon:    { color: '#fff', fontSize: 13, fontWeight: '700' },
  tagline:      { fontSize: 13, color: '#888', lineHeight: 19, marginBottom: 10 },
  meta:         { flexDirection: 'row', gap: 16 },
  metaItem:     { flexDirection: 'row', alignItems: 'center', gap: 5 },
  metaIcon:     { fontSize: 12 },
  metaText:     { color: '#888', fontSize: 12 },
  difficultyDot:{ width: 7, height: 7, borderRadius: 3.5 },
});