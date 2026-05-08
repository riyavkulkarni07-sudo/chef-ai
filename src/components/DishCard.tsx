// src/components/DishCard.tsx
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import type { Dish } from '../types';

interface Props {
  dish: Dish;
  onPress: () => void;
}

export default function DishCard({ dish, onPress }: Props) {
  const minTime = Math.min(...dish.variants.map(v => v.time));
  const maxTime = Math.max(...dish.variants.map(v => v.time));
  const timeRange = minTime === maxTime ? `${minTime}m` : `${minTime}–${maxTime}m`;

  return (
    <TouchableOpacity style={styles.card} onPress={onPress} activeOpacity={0.75}>
      <Text style={styles.name}>{dish.name}</Text>
      <View style={styles.meta}>
        <Text style={styles.variants}>{dish.variants.length} styles</Text>
        <Text style={styles.dot}>·</Text>
        <Text style={styles.time}>{timeRange}</Text>
      </View>
      <View style={styles.tags}>
        {dish.category.slice(0, 2).map(c => (
          <View key={c} style={styles.tag}>
            <Text style={styles.tagText}>{c}</Text>
          </View>
        ))}
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card:     { backgroundColor: '#161616', borderRadius: 12, borderWidth: 1, borderColor: '#222', padding: 16, marginBottom: 10 },
  name:     { fontSize: 15, fontWeight: '600', color: '#fff', marginBottom: 6 },
  meta:     { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  variants: { fontSize: 12, color: '#60a5fa' },
  dot:      { color: '#444', fontSize: 12 },
  time:     { fontSize: 12, color: '#666' },
  tags:     { flexDirection: 'row', gap: 6 },
  tag:      { backgroundColor: '#1e1e1e', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  tagText:  { fontSize: 11, color: '#888' },
});