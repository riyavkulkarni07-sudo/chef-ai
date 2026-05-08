// app/(app)/dish-variants.tsx
// Variant picker for a dish. Sets selectedVariant in sessionStore then
// navigates to cooking-session.

import React, { useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { getDishById } from '../../src/data/dishCatalog';
import { useSessionStore } from '../../src/stores/sessionStore';
import { useUserStore } from '../../src/stores/userStore';
import VariantCard from '../../src/components/VariantCard';
import type { DishVariant } from '../../src/types';

export default function DishVariantsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ dish_id: string }>();
  const dish = getDishById(params.dish_id ?? '');
  const { profile } = useUserStore();
  const subscription = useSessionStore(s => s.subscription);
  const [showAll, setShowAll] = useState(false);
  // Servings — stored in sessionStore so cooking-session and nutrition-summary read it
  const [servings, setServingsLocal] = useState(1);

  if (!dish) {
    return (
      <View style={styles.center}>
        <Text style={styles.notFound}>Dish not found</Text>
        <TouchableOpacity onPress={() => router.back()}>
          <Text style={styles.back}>Go back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const handleVariantPress = (variant: DishVariant) => {
    // Check subscription before starting
    const hasAccess = subscription?.is_active &&
      (subscription.sessions_used < subscription.sessions_limit);

    if (!hasAccess) {
      Alert.alert(
        'Sessions used up',
        'You\'ve used all your sessions this month.',
        [
          { text: 'See plans', onPress: () => router.push('/(app)/paywall') },
          { text: 'Cancel', style: 'cancel' },
        ]
      );
      return;
    }

    // Set selected variant in store — cooking-session reads from here
    useSessionStore.getState().setSelectedVariant({
      dishId:     dish.id,
      variantId:  variant.id,
      label:      variant.label,
      region:     variant.region,
      time:       variant.time,
      difficulty: variant.difficulty,
      tagline:    variant.tagline,
    });

    // Store how many people we're cooking for
    useSessionStore.getState().setServings(servings);

    // Clear any leftover custom recipe or substitution from a previous session
    useSessionStore.getState().clearCustomRecipe();
    useSessionStore.getState().setSubstitutionNote(null);

    // Go to ingredient preview — user checks what they need before starting
    router.push('/(app)/dish-ingredients');
  };

  // Sort: beginner sees easy first
  const skillLevel = profile?.skill_level ?? 'beginner';
  const sortedVariants = [...dish.variants].sort((a, b) => {
    if (skillLevel === 'beginner') {
      const order = { easy: 0, medium: 1, hard: 2 };
      return order[a.difficulty] - order[b.difficulty];
    }
    return 0; // preserve catalog order for intermediate/advanced
  });

  const SHOW_COUNT = 5;
  const displayedVariants = showAll
    ? sortedVariants
    : sortedVariants.slice(0, SHOW_COUNT);
  const hasMore = sortedVariants.length > SHOW_COUNT;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Dish header */}
      <View style={styles.header}>
        <Text style={styles.dishName}>{dish.name}</Text>
        <Text style={styles.variantCount}>{dish.variants.length} styles</Text>
      </View>

      {/* Servings picker */}
      <View style={styles.servingsSection}>
        <Text style={styles.servingsLabel}>Cooking for how many people?</Text>
        <View style={styles.servingsRow}>
          {[1, 2, 3, 4].map(n => (
            <TouchableOpacity
              key={n}
              style={[styles.servingsChip, servings === n && styles.servingsChipActive]}
              onPress={() => setServingsLocal(n)}
            >
              <Text style={[
                styles.servingsChipText,
                servings === n && styles.servingsChipTextActive,
              ]}>
                {n}
              </Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity
            style={[styles.servingsChip, servings >= 5 && styles.servingsChipActive]}
            onPress={() => setServingsLocal(5)}
          >
            <Text style={[
              styles.servingsChipText,
              servings >= 5 && styles.servingsChipTextActive,
            ]}>
              4+
            </Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.servingsHint}>
          {servings === 1
            ? 'Ingredients scaled for 1 person'
            : `Ingredients scaled for ${servings} people`}
        </Text>
      </View>

      {/* Variants */}
      {displayedVariants.map(variant => {
        const isDimmed = skillLevel === 'beginner' && variant.difficulty === 'hard';
        return (
          <VariantCard
            key={variant.id}
            variant={variant}
            onPress={() => handleVariantPress(variant)}
            dimmed={isDimmed}
            badge={isDimmed ? 'For when you\'re ready' : undefined}
          />
        );
      })}

      {hasMore && !showAll && (
        <TouchableOpacity style={styles.showMore} onPress={() => setShowAll(true)}>
          <Text style={styles.showMoreText}>
            + {sortedVariants.length - SHOW_COUNT} more styles
          </Text>
        </TouchableOpacity>
      )}

    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f0f0f' },
  content:   { padding: 20, paddingBottom: 48 },
  center:    { flex: 1, backgroundColor: '#0f0f0f', alignItems: 'center', justifyContent: 'center' },
  notFound:  { color: '#666', fontSize: 16, marginBottom: 12 },
  back:      { color: '#60a5fa', fontSize: 14 },
  header:    { marginBottom: 20 },
  dishName:  { fontSize: 24, fontWeight: '700', color: '#fff', marginBottom: 4 },
  variantCount: { fontSize: 13, color: '#666' },
  showMore:  { paddingVertical: 14, alignItems: 'center' },
  showMoreText: { color: '#60a5fa', fontSize: 14 },

  servingsSection:        { marginBottom: 20 },
  servingsLabel:          { fontSize: 12, fontWeight: '600', color: '#888', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10 },
  servingsRow:            { flexDirection: 'row', gap: 8, marginBottom: 8 },
  servingsChip:           { width: 52, height: 44, borderRadius: 10, backgroundColor: '#161616', borderWidth: 1, borderColor: '#222', alignItems: 'center', justifyContent: 'center' },
  servingsChipActive:     { backgroundColor: '#1e1a3a', borderColor: '#4f46e5' },
  servingsChipText:       { color: '#666', fontSize: 16, fontWeight: '600' },
  servingsChipTextActive: { color: '#a78bfa' },
  servingsHint:           { fontSize: 12, color: '#555' },
});