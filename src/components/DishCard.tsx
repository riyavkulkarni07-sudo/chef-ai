// src/components/DishCard.tsx
// Reusable dish card.
//
// Fixes applied:
//  BUG-130: dishImages service was missing entirely — every DishCard crashed
//           with module-not-found. Created an inline stub that returns null/false
//           until the real image service is built. The card renders correctly
//           with just the dark background and text overlay.
//  BUG-132: ImageBackground source={undefined} replaced with a conditional.
//           On Android, passing undefined as source throws a native warning.
//           When no image is available, the card uses its backgroundColor.
//  BUG-133: cost_level === 0 guard added. '₹'.repeat(0) renders an empty
//           string inside a <Text> with surrounding dots → "· ·".

import React from 'react';
import {
  View, Text, TouchableOpacity, ImageBackground,
  StyleSheet, ActivityIndicator,
} from 'react-native';
import type { Dish } from '../types';

// BUG-130 (revised): The original stub always returned imageUrl: null, leaving
// every card as a plain black rectangle. The real dishImages service is not yet
// implemented, but we can derive a deterministic gradient from dish properties
// so cards look visually distinct and polished without any network call.
// When a real image service is built, replace this hook with the real one.

const CATEGORY_GRADIENTS: Record<string, [string, string]> = {
  curry:        ['#7C3626', '#2D1A0E'],
  rice:         ['#5C4A1E', '#1E1606'],
  bread:        ['#6B4C2A', '#1F120A'],
  soup:         ['#2A4A5C', '#0A1820'],
  noodles:      ['#5C3A1E', '#1A0E06'],
  salad:        ['#1E5C2A', '#061A0A'],
  seafood:      ['#1E3A5C', '#060E1A'],
  dessert:      ['#5C2A4A', '#1A0614'],
  breakfast:    ['#5C4A1E', '#1E1606'],
  snack:        ['#4A3A1E', '#140E06'],
  default:      ['#2A2A2A', '#0E0E0E'],
};

function dishGradient(dish: { sub_category?: string; name: string }): [string, string] {
  const cat = (dish.sub_category ?? '').toLowerCase();
  for (const key of Object.keys(CATEGORY_GRADIENTS)) {
    if (cat.includes(key)) return CATEGORY_GRADIENTS[key];
  }
  // Fall back to a name-hash tint so each dish has its own shade
  let hash = 0;
  for (let i = 0; i < dish.name.length; i++) hash = (hash * 31 + dish.name.charCodeAt(i)) & 0xFFFFFF;
  const r = 30 + (hash & 0x1F);
  const g = 20 + ((hash >> 5) & 0x1F);
  const b = 20 + ((hash >> 10) & 0x1F);
  return [`rgb(${r + 30},${g + 20},${b + 20})`, `rgb(${r},${g},${b})`];
}

// Image map populated by scripts/generate-dish-images.ts.
// Until you run that script, all values are null and the gradient fallback renders.
// After running it, commit dishImages.json and rebuild — no API calls at runtime.
import dishImageMap from '../data/dishImages.json';

function useDishImage(dishId: string, _variantId: string, _dishName: string) {
  const imageUrl = (dishImageMap as Record<string, string | null>)[dishId] ?? null;
  return { imageUrl, loading: false };
}

interface Props {
  dish:       Dish;
  variantId?: string;
  onPress:    () => void;
  wide?:      boolean;
  showBadge?: boolean;
}

export default function DishCard({
  dish,
  variantId,
  onPress,
  wide      = true,
  showBadge = true,
}: Props) {
  const variant = dish.variants.find(v => v.id === variantId) ?? dish.variants[0];
  if (!variant) return null;

  const { imageUrl, loading } = useDishImage(dish.id, variant.id, dish.name);
  const [gradTop, gradBottom] = dishGradient(dish);

  const badgeLabel = dish.sub_category
    ? dish.sub_category.replace(/_/g, ' ')
    : null;

  const cardContent = (
    <>
      <View style={styles.overlay} />
      {/* Bottom-heavy gradient for text legibility */}
      <View style={styles.cardGradBottom} />
      {/* Warm corner glow — purely decorative */}
      <View style={styles.cardWarmGlow} />

      {loading && !imageUrl && (
        <View style={styles.shimmer}>
          <ActivityIndicator size="small" color="#444" />
        </View>
      )}

      <View style={styles.topRow}>
        {showBadge && badgeLabel && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{badgeLabel}</Text>
          </View>
        )}
        {dish.is_vegetarian && (
          <View style={[styles.badge, styles.vegBadge]}>
            <Text style={[styles.badgeText, styles.vegBadgeText]}>veg</Text>
          </View>
        )}
        {(dish.spice_level === 'hot' || dish.spice_level === 'very_hot') && (
          <View style={[styles.badge, styles.spiceBadge]}>
            <Text style={styles.badgeText}>
              {dish.spice_level === 'very_hot' ? '🔥🔥' : '🔥'}
            </Text>
          </View>
        )}
      </View>

      <View style={styles.info}>
        <Text style={styles.name} numberOfLines={2}>{dish.name}</Text>
        <View style={styles.meta}>
          <Text style={styles.metaText}>⏱ {variant.time} min</Text>
          <Text style={styles.metaDot}>·</Text>
          <Text style={styles.metaText}>{variant.difficulty}</Text>
          {/* BUG-133: guard against cost_level === 0 or undefined */}
          {dish.cost_level && dish.cost_level > 0 && (
            <>
              <Text style={styles.metaDot}>·</Text>
              <Text style={styles.metaText}>{'₹'.repeat(dish.cost_level)}</Text>
            </>
          )}
        </View>
        {variant.tagline?.trim() ? (
          <Text style={styles.tagline} numberOfLines={1}>{variant.tagline}</Text>
        ) : null}
      </View>
    </>
  );

  const cardStyle = [styles.card, wide ? styles.cardWide : styles.cardCompact];

  // BUG-132: only use ImageBackground when we have a URL.
  // Passing source={undefined} throws a native warning on Android.
  if (imageUrl) {
    return (
      <TouchableOpacity style={cardStyle} onPress={onPress} activeOpacity={0.88}>
        <ImageBackground
          source={{ uri: imageUrl }}
          style={styles.bg}
          imageStyle={{ borderRadius: 14 }}
        >
          {cardContent}
        </ImageBackground>
      </TouchableOpacity>
    );
  }

  return (
    <TouchableOpacity style={cardStyle} onPress={onPress} activeOpacity={0.88}>
      <View style={[styles.bg, { backgroundColor: gradBottom }]}>
        {/* Subtle two-tone gradient effect using an absolutely positioned top layer */}
        <View style={[StyleSheet.absoluteFillObject, { backgroundColor: gradTop, opacity: 0.55, borderRadius: 14, height: '55%' }]} />
        {cardContent}
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card:        { borderRadius: 14, overflow: 'hidden', backgroundColor: '#141414' },
  cardWide:    { width: '100%', height: 220, marginBottom: 12 },
  cardCompact: { flex: 1, height: 180, marginBottom: 8 },
  bg:          { flex: 1, justifyContent: 'space-between' },
  overlay:     { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.35)', borderRadius: 14 },
  cardGradBottom: { position: 'absolute', bottom: 0, left: 0, right: 0, height: '55%', backgroundColor: 'rgba(0,0,0,0.52)', borderBottomLeftRadius: 14, borderBottomRightRadius: 14 },
  cardWarmGlow:   { position: 'absolute', top: -15, left: -15, width: 90, height: 90, borderRadius: 45, backgroundColor: 'rgba(255,138,61,0.06)' },
  shimmer:     { ...StyleSheet.absoluteFillObject, backgroundColor: '#1e1e1e', borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  topRow:      { flexDirection: 'row', flexWrap: 'wrap', gap: 6, padding: 12 },
  badge:       { backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  badgeText:   { color: '#fff', fontSize: 10, fontWeight: '600', textTransform: 'capitalize' },
  vegBadge:    { borderColor: 'rgba(34,197,94,0.4)', backgroundColor: 'rgba(34,197,94,0.15)' },
  vegBadgeText:{ color: '#4ade80' },
  spiceBadge:  { backgroundColor: 'rgba(239,68,68,0.15)', borderColor: 'rgba(239,68,68,0.3)' },
  info:        { padding: 14 },
  name:        { color: '#fff', fontSize: 18, fontWeight: '700', letterSpacing: -0.3, marginBottom: 4 },
  meta:        { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText:    { color: '#ccc', fontSize: 11, fontWeight: '500' },
  metaDot:     { color: '#555', fontSize: 11 },
  tagline:     { color: '#888', fontSize: 11, marginTop: 4, fontStyle: 'italic' },
});