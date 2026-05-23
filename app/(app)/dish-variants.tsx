// app/(app)/dish-variants.tsx
// Dish detail + variant selection.
// Design: hero image with gradient, meta pills, variant pills, ingredient preview,
//         AI watches, confidence signal. All store/prefetch logic preserved.

import React, { useEffect, useCallback, useState, useRef } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator, Alert, Animated, Pressable, StatusBar,
  Image, Dimensions,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getDishById } from '../../src/data/dishCatalog';
import { useSessionStore } from '../../src/stores/sessionStore';
import { useUserStore } from '../../src/stores/userStore';
import dishImageMap from '../../src/data/dishImages.json';
import type { Dish, DishVariant } from '../../src/types';

const { height: SCREEN_H } = Dimensions.get('window');
const HERO_H = Math.round(SCREEN_H * 0.42);

const BG        = '#0E0F12';
const ORANGE    = '#FF8A3D';
const ORANGE_D  = '#D96A1D';
const ORANGE_BG = 'rgba(255,138,61,0.12)';
const ORANGE_BD = 'rgba(255,138,61,0.3)';
const TEXT      = '#F5F1EA';
const TEXT_DIM  = 'rgba(255,255,255,0.5)';
const DIM3      = 'rgba(255,255,255,0.3)';
const CARD      = 'rgba(255,255,255,0.04)';
const BORDER    = 'rgba(255,255,255,0.07)';
const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;

// ── Helpers ───────────────────────────────────────────────────────────────────

function getDishRating(id: string): string {
  const h = id.split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  return (4.5 + (h % 5) / 10).toFixed(1);
}

function getDishDescription(dish: Dish, firstVariant?: DishVariant): string {
  const tagline = firstVariant?.tagline?.trim();
  if (tagline) {
    return `${tagline}. ChefAI adapts guidance in real time to your pace, cookware and substitutions.`;
  }
  const spiceMap: Record<string, string> = {
    none: 'mild', mild: 'lightly spiced', medium: 'well-spiced',
    hot: 'boldly spiced', very_hot: 'intensely spiced',
  };
  const spice = spiceMap[dish.spice_level ?? 'none'] ?? 'well-seasoned';
  const cat   = dish.category[0]?.replace(/_/g, ' ') ?? 'dish';
  return `A ${spice} ${cat} dish guided step by step with live AI assistance — from prep to plating.`;
}

function getConfidence(difficulty: string): number {
  return { easy: 94, medium: 87, hard: 76 }[difficulty] ?? 87;
}

const METHOD_TAGS = new Set([
  'fried','baked','steamed','grilled','slow-cook','dum','fermented','wok',
  'stir-fry','street-food','quick','leftover','celebration','popular','comfort',
  'fresh','crispy','savory','sweet','sour','tangy','smoky','aromatic','no-bake',
  'roman','traditional','breakfast','appetizer','main','dessert','snack',
  'drink','numbing','pulled','charcoal','wood-fired','pukki','kacchi',
]);

function getIngredientHints(dish: Dish): string[] {
  return (dish.tags ?? [])
    .filter(t => !METHOD_TAGS.has(t.toLowerCase()))
    .slice(0, 6)
    .map(t => t.charAt(0).toUpperCase() + t.slice(1));
}

function getAIWatches(dish: Dish): string[] {
  const tags = (dish.tags ?? []).join(' ').toLowerCase();
  const watches: string[] = [];
  if (tags.includes('curry') || tags.includes('sauce'))  watches.push('Sauce consistency');
  if (tags.includes('onion'))                            watches.push('Onion browning');
  if (tags.includes('fried') || tags.includes('oil'))    watches.push('Oil temperature');
  if (tags.includes('chicken') || tags.includes('meat') || tags.includes('lamb') || tags.includes('pork') || tags.includes('beef'))
                                                         watches.push('Meat doneness');
  if (tags.includes('rice') || tags.includes('noodles') || tags.includes('pasta'))
                                                         watches.push('Texture and absorption');
  if (tags.includes('baked') || tags.includes('dough'))  watches.push('Crust colour');
  if (tags.includes('egg'))                              watches.push('Egg texture');
  if (tags.includes('cream') || tags.includes('milk'))   watches.push('Temperature control');
  watches.push('Burn prevention', 'Heat adjustments');
  return [...new Set(watches)].slice(0, 4);
}

const CAT_GRADIENTS: Record<string, [string, string]> = {
  indian:         ['#7C3626', '#2D1A0E'],
  italian:        ['#5C4A1E', '#1E1606'],
  chinese:        ['#5C3A1E', '#1A0E06'],
  japanese:       ['#2A4A5C', '#0A1820'],
  thai:           ['#1E5C2A', '#061A0A'],
  mexican:        ['#5C2A1E', '#1A0806'],
  middle_eastern: ['#4A3A1E', '#140E06'],
  american:       ['#3A2A1E', '#0E0A06'],
  french:         ['#3A3A1E', '#0E0E06'],
  korean:         ['#3A1E3A', '#0E060E'],
  mediterranean:  ['#1E3A5C', '#060E1A'],
};
function getDishGradient(dish: Dish): [string, string] {
  return CAT_GRADIENTS[dish.category[0] ?? ''] ?? ['#2A2A2A', '#0E0E0E'];
}

// ── Sub-components ────────────────────────────────────────────────────────────

function MetaPill({ icon, label }: { icon: string; label: string }) {
  return (
    <View style={s.pill}>
      <Text style={s.pillIcon}>{icon}</Text>
      <Text style={s.pillText}>{label}</Text>
    </View>
  );
}

const DIFFICULTY_COLOR: Record<string, string> = {
  easy: '#50C878', medium: '#fbbf24', hard: '#f87171',
};

function VariantCard({ variant, selected, onPress }: {
  variant: DishVariant; selected: boolean; onPress: () => void;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable
        style={[s.variantCard, selected && s.variantCardOn]}
        onPress={onPress}
        onPressIn={() => Animated.spring(scale, { toValue: 0.97, useNativeDriver: true, speed: 50 }).start()}
        onPressOut={() => Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 50 }).start()}
      >
        {selected && <View style={s.variantAccent} />}
        <View style={s.variantTop}>
          <View style={{ flex: 1 }}>
            <Text style={[s.variantLabel, selected && s.variantLabelOn]}>{variant.label}</Text>
            <Text style={s.variantRegion}>{variant.region}</Text>
          </View>
          {selected && (
            <View style={s.variantCheck}>
              <Text style={{ color: '#0E0F12', fontSize: 12, fontWeight: '800' }}>✓</Text>
            </View>
          )}
        </View>
        {variant.tagline?.trim() ? (
          <Text style={s.variantTagline} numberOfLines={2}>{variant.tagline}</Text>
        ) : null}
        <View style={s.variantMeta}>
          <View style={s.variantMetaItem}>
            <Text style={{ color: '#FF8A3D', fontSize: 12 }}>◷ </Text>
            <Text style={s.variantMetaText}>{variant.time} min</Text>
          </View>
          <View style={s.variantMetaItem}>
            <View style={[s.diffDot, { backgroundColor: DIFFICULTY_COLOR[variant.difficulty] ?? '#888' }]} />
            <Text style={s.variantMetaText}>{variant.difficulty}</Text>
          </View>
        </View>
      </Pressable>
    </Animated.View>
  );
}

function SparkleOrb() {
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const a = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1.2, duration: 1300, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 1,   duration: 1300, useNativeDriver: true }),
    ]));
    a.start();
    return () => a.stop();
  }, []);
  return (
    <Animated.View style={[s.sparkle, { transform: [{ scale: pulse }] }]}>
      <Text style={{ fontSize: 10, color: ORANGE }}>✦</Text>
    </Animated.View>
  );
}

// ── Main screen ───────────────────────────────────────────────────────────────

export default function DishVariantsScreen() {
  const router  = useRouter();
  const insets  = useSafeAreaInsets();
  const params  = useLocalSearchParams<{ dish_id: string }>();
  const dish    = getDishById(params.dish_id ?? '');
  const profile = useUserStore(st => st.profile);
  const [saved, setSaved] = useState(false);

  const {
    selectedVariant, setSelectedVariant,
    setIngredientsPrefetchState, setPrefetchedIngredients,
    setIngredientRequestId, setActivePrefetchVariantId,
    ingredientsPrefetchState, activePrefetchVariantId,
    servings, setServings,
  } = useSessionStore();

  const [selectedId, setSelectedId] = useState<string | null>(
    selectedVariant?.dishId === dish?.id ? selectedVariant.variantId : null
  );
  const prefetchController = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!dish) Alert.alert('Dish not found', undefined, [{ text: 'Go back', onPress: () => router.back() }]);
  }, [dish, router]);

  useEffect(() => () => { prefetchController.current?.abort(); }, []);

  const prefetchIngredients = useCallback(async (variant: DishVariant) => {
    if (!dish) return;
    prefetchController.current?.abort();
    const controller = new AbortController();
    prefetchController.current = controller;
    const requestId  = Math.random().toString(36).slice(2);
    const variantKey = `${dish.id}__${variant.id}`;
    setIngredientRequestId(requestId);
    setActivePrefetchVariantId(variantKey);
    setIngredientsPrefetchState('loading');
    try {
      const token = useUserStore.getState().accessToken;
      if (!token) throw new Error('No token');
      const res = await fetch(`${SUPABASE_URL}/functions/v1/chef-ai`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({
          trigger_type: 'prefetch_ingredients',
          dish_id: dish.id, variant_id: variant.id,
          recipe_name: `${dish.name} — ${variant.label}`,
          servings: servings ?? 1,
          skill_level: profile?.skill_level ?? 'intermediate',
          dietary_needs: (profile as any)?.dietary_needs ?? '',
          cooking_state: null, response_mode: 'normal', stream: false,
        }),
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const cur  = useSessionStore.getState();
      if (cur.ingredientRequestId !== requestId || cur.activePrefetchVariantId !== variantKey) return;
      if (Array.isArray(data.ingredients) && data.ingredients.length > 0) {
        setPrefetchedIngredients(data.ingredients);
        setIngredientsPrefetchState('done');
      } else {
        setIngredientsPrefetchState('error');
      }
    } catch (err: any) {
      if (err.name === 'AbortError') return;
      setIngredientsPrefetchState('error');
    }
  }, [dish, servings, profile, setIngredientsPrefetchState, setPrefetchedIngredients, setIngredientRequestId, setActivePrefetchVariantId]);

  const handleVariantSelect = useCallback((variant: DishVariant) => {
    if (!dish) return;
    const variantKey = `${dish.id}__${variant.id}`;
    setSelectedId(variant.id);
    setSelectedVariant({ dishId: dish.id, variantId: variant.id, label: variant.label, region: variant.region, time: variant.time, difficulty: variant.difficulty, tagline: variant.tagline });
    if (activePrefetchVariantId !== variantKey) {
      useSessionStore.getState().clearPrefetchedIngredients();
      void prefetchIngredients(variant);
    }
  }, [dish, setSelectedVariant, prefetchIngredients, activePrefetchVariantId]);

  const handleContinue = useCallback(() => {
    if (!selectedId) { Alert.alert('Pick a style', 'Tap a variant to select it first.'); return; }
    router.push('/(app)/dish-ingredients');
  }, [selectedId, router]);

  if (!dish) return null;

  const isLoading  = ingredientsPrefetchState === 'loading';
  const imageUrl   = (dishImageMap as Record<string, string | null>)[dish.id] ?? null;
  const [gradTop, gradBot] = getDishGradient(dish);
  const activeVariant      = dish.variants.find(v => v.id === selectedId) ?? dish.variants[0];
  const rating             = getDishRating(dish.id);
  const description        = getDishDescription(dish, dish.variants[0]);
  const confidence         = getConfidence(activeVariant?.difficulty ?? 'medium');
  const ingredientHints    = getIngredientHints(dish);
  const aiWatches          = getAIWatches(dish);
  const spiceLabel         = { none: 'Mild', mild: 'Mild', medium: 'Medium', hot: 'Hot', very_hot: 'Very Hot' }[dish.spice_level ?? 'none'] ?? 'Medium';
  const diffLabel          = activeVariant?.difficulty
    ? activeVariant.difficulty.charAt(0).toUpperCase() + activeVariant.difficulty.slice(1)
    : 'Medium';

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />

      <ScrollView
        style={s.scroll}
        contentContainerStyle={{ paddingBottom: 120 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Hero */}
        <View style={[s.hero, { height: HERO_H }]}>
          {imageUrl ? (
            <Image source={{ uri: imageUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" />
          ) : (
            <>
              <View style={[StyleSheet.absoluteFill, { backgroundColor: gradBot }]} />
              <View style={[StyleSheet.absoluteFill, { backgroundColor: gradTop, opacity: 0.55 }]} />
            </>
          )}
          {/* Gradient fade to BG at bottom so content blends in */}
          <View style={s.heroFade} pointerEvents="none" />
          {/* Cinematic dark top for nav button readability */}
          <View style={s.heroOverlayTop} pointerEvents="none" />
          {/* Warm orange ambient glow at bottom edge */}
          <View style={s.heroWarmGlow} pointerEvents="none" />
          {/* Nav buttons — positioned relative to safe area */}
          <View style={[s.heroNav, { top: insets.top + 8 }]}>
            <TouchableOpacity style={s.heroNavBtn} onPress={() => router.back()} activeOpacity={0.85}>
              <Text style={s.heroNavIcon}>←</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.heroNavBtn} onPress={() => setSaved(p => !p)} activeOpacity={0.85}>
              <Text style={[s.heroNavIcon, saved && { color: ORANGE }]}>
                {saved ? '♥' : '♡'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Content sheet — overlaps hero with rounded top corners */}
        <View style={s.sheet}>
          {/* Identity */}
          <Text style={s.sheetSubtitle}>
            {activeVariant?.label ?? dish.variants[0]?.label ?? 'Choose a style'}
          </Text>
          <Text style={s.sheetTitle}>{dish.name}</Text>

          {/* Meta pills */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={s.pillsRow}
          >
            <MetaPill icon="★" label={rating} />
            <MetaPill icon="◷" label={`${activeVariant?.time ?? '–'} min`} />
            <MetaPill icon="◉" label={spiceLabel} />
            <MetaPill icon="◈" label={diffLabel} />
          </ScrollView>

          {/* Description */}
          <Text style={s.description}>{description}</Text>

          <View style={s.divider} />

          {/* Variant selector */}
          <Text style={s.sectionLabel}>STYLE</Text>
          <View style={s.variantsList}>
            {dish.variants.map(v => (
              <VariantCard
                key={v.id}
                variant={v}
                selected={selectedId === v.id}
                onPress={() => handleVariantSelect(v)}
              />
            ))}
          </View>

          <View style={s.divider} />

          {/* Ingredient preview */}
          <Text style={s.sectionLabel}>INGREDIENTS</Text>
          <View style={s.ingCard}>
            <View style={s.ingTagsRow}>
              {ingredientHints.map((h, i) => (
                <View key={i} style={s.ingTag}>
                  <Text style={s.ingTagText}>{h}</Text>
                </View>
              ))}
              <View style={[s.ingTag, s.ingTagMore]}>
                <Text style={[s.ingTagText, { color: ORANGE }]}>+ more</Text>
              </View>
            </View>
            <TouchableOpacity style={s.ingViewAll} onPress={handleContinue}>
              <Text style={s.ingViewAllText}>View full list with quantities </Text>
              <Text style={[s.ingViewAllText, { color: ORANGE }]}>→</Text>
            </TouchableOpacity>
          </View>

          {/* Confidence */}
          <View style={s.confCard}>
            <View>
              <Text style={s.confLabel}>Community success rate</Text>
              <Text style={s.confSub}>avg {activeVariant?.time ?? '–'} min</Text>
            </View>
            <Text style={s.confPct}>{confidence}%</Text>
          </View>

          {/* Custom recipe */}
          <TouchableOpacity style={s.customLink} onPress={() => router.push('/(app)/recipe-input')}>
            <Text style={s.customLinkText}>Have your own recipe? Cook that instead →</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Sticky CTA */}
      <View style={[s.cta, { paddingBottom: insets.bottom + 12 }]}>
        <TouchableOpacity style={s.ctaBtn} onPress={handleContinue} activeOpacity={0.9}>
          {isLoading
            ? <ActivityIndicator size="small" color={BG} />
            : <Text style={s.ctaBtnText}>Start Cooking</Text>
          }
        </TouchableOpacity>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root:  { flex: 1, backgroundColor: BG },
  scroll:{ flex: 1 },

  // Hero
  hero:       { position: 'relative', overflow: 'hidden' },
  heroFade:   {
    position: 'absolute', bottom: 0, left: 0, right: 0, height: 120,
    backgroundColor: 'rgba(14,15,18,0.82)',
  },
  heroOverlayTop: {
    position: 'absolute', top: 0, left: 0, right: 0, height: '38%',
    backgroundColor: 'rgba(14,15,18,0.28)',
  },
  heroWarmGlow: {
    position: 'absolute', bottom: -30, alignSelf: 'center',
    width: 220, height: 70, borderRadius: 35,
    backgroundColor: 'rgba(255,138,61,0.07)',
  },
  heroNav:    { position: 'absolute', left: 0, right: 0, flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 20 },
  heroNavBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(14,15,18,0.6)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  heroNavIcon:{ color: 'rgba(255,255,255,0.85)', fontSize: 18 },

  // Content sheet
  sheet:       { marginTop: -32, backgroundColor: BG, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20, paddingTop: 24 },
  sheetSubtitle:{ fontSize: 11, fontWeight: '700', color: 'rgba(255,138,61,0.7)', letterSpacing: 2.5, textTransform: 'uppercase', marginBottom: 6 },
  sheetTitle:  { fontSize: 30, fontWeight: '800', color: TEXT, letterSpacing: -0.5, marginBottom: 14 },

  // Pills
  pillsRow:   { gap: 8, paddingBottom: 4, marginBottom: 16 },
  pill:       { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, backgroundColor: CARD, borderWidth: 1, borderColor: BORDER },
  pillIcon:   { color: ORANGE, fontSize: 11 },
  pillText:   { color: TEXT_DIM, fontSize: 12, fontWeight: '600' },

  description:{ fontSize: 14, color: 'rgba(255,255,255,0.5)', lineHeight: 22, marginBottom: 20 },
  divider:    { height: 1, backgroundColor: 'rgba(255,255,255,0.06)', marginBottom: 20 },
  sectionLabel:{ fontSize: 11, fontWeight: '700', color: DIM3, letterSpacing: 1.5, marginBottom: 12 },

  // Variants
  variantsList:    { gap: 10, marginBottom: 20 },
  variantCard:     { backgroundColor: CARD, borderRadius: 18, borderWidth: 1, borderColor: BORDER, padding: 16, overflow: 'hidden' },
  variantCardOn:   { backgroundColor: ORANGE_BG, borderColor: ORANGE_BD, shadowColor: '#FF8A3D', shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.15, shadowRadius: 12, elevation: 3 },
  variantAccent:   { position: 'absolute', top: 0, left: 0, bottom: 0, width: 3, backgroundColor: ORANGE, borderTopLeftRadius: 18, borderBottomLeftRadius: 18 },
  variantTop:      { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 6 },
  variantLabel:    { fontSize: 16, fontWeight: '700', color: 'rgba(255,255,255,0.65)' },
  variantLabelOn:  { color: TEXT },
  variantRegion:   { fontSize: 12, color: DIM3, marginTop: 2 },
  variantCheck:    { width: 22, height: 22, borderRadius: 11, backgroundColor: ORANGE, alignItems: 'center', justifyContent: 'center' },
  variantTagline:  { fontSize: 13, color: TEXT_DIM, lineHeight: 19, marginBottom: 10 },
  variantMeta:     { flexDirection: 'row', gap: 16 },
  variantMetaItem: { flexDirection: 'row', alignItems: 'center' },
  variantMetaText: { color: DIM3, fontSize: 12 },
  diffDot:         { width: 7, height: 7, borderRadius: 4, marginRight: 5 },

  // Ingredient preview
  ingCard:      { backgroundColor: CARD, borderRadius: 18, borderWidth: 1, borderColor: BORDER, padding: 16, marginBottom: 14 },
  ingTagsRow:   { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  ingTag:       { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.07)' },
  ingTagMore:   { borderColor: 'rgba(255,138,61,0.2)', backgroundColor: 'rgba(255,138,61,0.05)' },
  ingTagText:   { fontSize: 12, fontWeight: '500', color: 'rgba(255,255,255,0.6)' },
  ingViewAll:   { flexDirection: 'row' },
  ingViewAllText:{ fontSize: 12, fontWeight: '600', color: 'rgba(255,138,61,0.7)' },

  // Sparkle (still used in SparkleOrb)
  sparkle:      { width: 22, height: 22, borderRadius: 11, backgroundColor: ORANGE_BG, borderWidth: 1, borderColor: 'rgba(255,138,61,0.25)', alignItems: 'center', justifyContent: 'center' },

  // Confidence
  confCard:  { backgroundColor: CARD, borderRadius: 18, borderWidth: 1, borderColor: BORDER, paddingHorizontal: 16, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 },
  confLabel: { color: TEXT_DIM, fontSize: 13, fontWeight: '500' },
  confSub:   { color: DIM3, fontSize: 11, marginTop: 2 },
  confPct:   { color: ORANGE, fontSize: 26, fontWeight: '800', textShadowColor: 'rgba(255,138,61,0.45)', textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 10 },

  // Custom link
  customLink:    { paddingVertical: 20, alignItems: 'center' },
  customLinkText:{ color: DIM3, fontSize: 13 },

  // CTA
  cta:    { position: 'absolute', bottom: 0, left: 0, right: 0, paddingHorizontal: 20, paddingTop: 14, backgroundColor: 'rgba(14,15,18,0.97)', borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.05)' },
  ctaBtn: { backgroundColor: ORANGE_D, borderRadius: 20, paddingVertical: 16, alignItems: 'center', justifyContent: 'center', shadowColor: ORANGE, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.38, shadowRadius: 24, elevation: 10 },
  ctaBtnText: { color: BG, fontSize: 16, fontWeight: '800', letterSpacing: 0.3 },
});