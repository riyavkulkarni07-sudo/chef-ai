// src/components/VariantCard.tsx
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import type { DishVariant } from '../types';

interface Props {
  variant: DishVariant;
  onPress: () => void;
  badge?: string;   // e.g. "Cook again" or "Ready for this?"
  dimmed?: boolean; // for hard variants when user is beginner
}

const DOTS = { easy: 1, medium: 2, hard: 3 };
const COLORS = { easy: '#34d399', medium: '#fbbf24', hard: '#f87171' };

export default function VariantCard({ variant, onPress, badge, dimmed }: Props) {
  const dots = DOTS[variant.difficulty];
  const color = COLORS[variant.difficulty];

  return (
    <TouchableOpacity
      style={[styles.card, dimmed && styles.cardDimmed]}
      onPress={onPress}
      activeOpacity={0.75}
    >
      {badge ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge}</Text>
        </View>
      ) : null}

      <View style={styles.row}>
        <View style={styles.info}>
          <Text style={[styles.label, dimmed && styles.labelDimmed]}>{variant.label}</Text>
          <Text style={styles.region}>{variant.region}</Text>
        </View>
        <View style={styles.meta}>
          <View style={styles.dots}>
            {[1,2,3].map(i => (
              <View
                key={i}
                style={[styles.dot, { backgroundColor: i <= dots ? color : '#2a2a2a' }]}
              />
            ))}
          </View>
          <Text style={styles.time}>{variant.time}m</Text>
        </View>
      </View>

      <Text style={[styles.tagline, dimmed && styles.taglineDimmed]} numberOfLines={1}>
        {variant.tagline}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card:         { backgroundColor: '#161616', borderRadius: 12, borderWidth: 1, borderColor: '#222', padding: 16, marginBottom: 10 },
  cardDimmed:   { opacity: 0.5 },
  badge:        { backgroundColor: '#1e1e1e', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3, alignSelf: 'flex-start', marginBottom: 10 },
  badgeText:    { fontSize: 11, color: '#a78bfa', fontWeight: '600' },
  row:          { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 },
  info:         { flex: 1 },
  label:        { fontSize: 15, fontWeight: '600', color: '#fff', marginBottom: 2 },
  labelDimmed:  { color: '#aaa' },
  region:       { fontSize: 12, color: '#666' },
  meta:         { alignItems: 'flex-end', gap: 4 },
  dots:         { flexDirection: 'row', gap: 3 },
  dot:          { width: 6, height: 6, borderRadius: 3 },
  time:         { fontSize: 11, color: '#666' },
  tagline:      { fontSize: 12, color: '#666', lineHeight: 18 },
  taglineDimmed:{ color: '#444' },
});