// app/(app)/index.tsx
// Home screen — matches the video design exactly.
// Design tokens: #0E0F12 bg, #FF8A3D orange, #F5F1EA text, glass cards

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  TextInput, Animated, Pressable, StatusBar,
  KeyboardAvoidingView, Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'react-native';
import { useUserStore } from '../../src/stores/userStore';
import dishImages from '../../src/data/dishImages.json';
import { useSessionStore } from '../../src/stores/sessionStore';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { USER_NAME_KEY } from '../onboarding-paywall';

// ── Design tokens ─────────────────────────────────────────────────────────────
const BG         = '#0E0F12';
const CARD       = 'rgba(255,255,255,0.04)';
const BORDER     = 'rgba(255,255,255,0.07)';
const ORANGE     = '#FF8A3D';
const ORANGE_D   = '#D96A1D';
const TEXT       = '#F5F1EA';
const TEXT_DIM   = 'rgba(255,255,255,0.5)';
const TEXT_DIMMER= 'rgba(255,255,255,0.3)';
const ORANGE_BG  = 'rgba(255,138,61,0.12)';
const ORANGE_BD  = 'rgba(255,138,61,0.25)';

import { ALL_DISHES } from '../../src/data/dishCatalog';
import type { Dish } from '../../src/types';

// ── Category display labels ────────────────────────────────────────────────────
const CAT_LABEL: Record<string, string> = {
  indian: 'Indian', japanese: 'Japanese', italian: 'Italian', chinese: 'Chinese',
  thai: 'Thai', mexican: 'Mexican', middle_eastern: 'Middle Eastern',
  american: 'American', french: 'French', korean: 'Korean', mediterranean: 'Mediterranean',
};

// ── Category background colors (fallback when no image) ───────────────────────
const CAT_COLOR: Record<string, string> = {
  indian: '#2a1200', japanese: '#0a1a22', italian: '#161008', chinese: '#1a0e06',
  thai: '#0a1a0a', mexican: '#1a0806', middle_eastern: '#140e06',
  american: '#0e0a06', french: '#0e0e06', korean: '#0e060e', mediterranean: '#060e1a',
};

// ── Cal estimate by spice/category ────────────────────────────────────────────
const CAL_MAP: Record<string, number> = {
  indian: 480, japanese: 420, italian: 380, chinese: 400,
  thai: 350, mexican: 460, middle_eastern: 390, american: 520,
  french: 440, korean: 430, mediterranean: 360,
};

// ── Build a shaped dish entry from a real Dish ─────────────────────────────────
function shapeDish(dish: Dish) {
  const variant  = dish.variants[0];
  const cat      = dish.category[0] ?? 'indian';
  const timeNum  = variant?.time ?? 30;
  const cal      = CAL_MAP[cat] ?? 400;
  // Fastest variant — used by the "Quick Meals" filter so a dish with a 30-min
  // quick variant isn't hidden just because variants[0] is the slow version.
  const minTime  = dish.variants.length
    ? Math.min(...dish.variants.map(v => v.time ?? timeNum))
    : timeNum;
  return {
    id:      dish.id,
    dishId:  dish.id,
    label:   dish.name,
    time:    `${timeNum} min`,
    minTime,
    cal:     `${cal} cal`,
    cuisine: CAT_LABEL[cat] ?? cat,
    color:   CAT_COLOR[cat] ?? '#1a1a1a',
    // keep original dish ref for filter logic
    _dish:   dish,
  };
}

type ShapedDish = ReturnType<typeof shapeDish>;

// ── Seeded shuffle — deterministic per day, changes every day ─────────────────
function seededShuffle<T>(arr: T[], seed: number): T[] {
  const result = [...arr];
  let s = seed;
  for (let i = result.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) & 0xffffffff;
    const j = Math.abs(s) % (i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// ── Today's daily-shuffled catalog (deterministic per day) ────────────────────
// Shaped once at module load. Personalisation (dietary + cuisine) and the 8-item
// slice happen per-user inside the component so they can react to the profile.
const TODAY_SEED = Math.floor(Date.now() / 86_400_000);
const DAILY_SHUFFLED: ShapedDish[] = seededShuffle(ALL_DISHES, TODAY_SEED).map(shapeDish);

// ── Personalisation ───────────────────────────────────────────────────────────
const PROTEIN_KEYWORDS = [
  'chicken', 'turkey', 'duck', 'lamb', 'mutton', 'beef', 'steak', 'pork',
  'fish', 'salmon', 'tuna', 'prawn', 'shrimp', 'paneer', 'tofu', 'egg',
  'lentil', 'dal', 'chickpea', 'bean', 'tempeh',
];

function dishHasProtein(d: ShapedDish): boolean {
  const hay = [d.label, ...(d._dish.tags ?? [])].join(' ').toLowerCase();
  return PROTEIN_KEYWORDS.some(k => hay.includes(k));
}

function wantsVegetarian(dietaryNeeds: string | undefined): boolean {
  if (!dietaryNeeds) return false;
  return /\b(vegetarian|vegan)\b/i.test(dietaryNeeds);
}

// Filter + reorder the daily list for this user's profile, then take 8.
function personaliseFeatured(
  list: ShapedDish[],
  dietaryNeeds: string | undefined,
  cuisinePrefs: string[] | undefined,
): ShapedDish[] {
  let pool = list;

  // Hide non-vegetarian dishes from vegetarian/vegan users.
  const isVeg = wantsVegetarian(dietaryNeeds);
  if (isVeg) {
    pool = pool.filter(d => d._dish.is_vegetarian === true);
  }

  let result = pool;

  // Bias preferred cuisines to the front (stable — keeps daily-shuffle order within each group).
  if (cuisinePrefs && cuisinePrefs.length > 0) {
    const prefs = cuisinePrefs.map(c => c.toLowerCase());
    const preferred = result.filter(d => d._dish.category.some(c => prefs.includes(c.toLowerCase())));
    const rest      = result.filter(d => !d._dish.category.some(c => prefs.includes(c.toLowerCase())));
    result = [...preferred, ...rest];
  }

  // Fallback: if filtering left too few, top up from the dietary-safe pool
  // (not the raw list, which would re-introduce non-vegetarian dishes).
  if (result.length < 8) {
    const extra = pool.filter(d => !result.includes(d));
    result = [...result, ...extra];
  }

  return result.slice(0, 8);
}

const FILTERS = ['Quick Meals', 'Comfort Food', 'High Protein', 'Crispy Cravings', 'Indian Dhaba', 'Date Night', 'Beginner Friendly'];

// ── Sparkle indicator ─────────────────────────────────────────────────────────
function SparkleOrb() {
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.2, duration: 1200, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1,   duration: 1200, useNativeDriver: true }),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [pulse]);
  return (
    <Animated.View style={[styles.sparkleOrb, { transform: [{ scale: pulse }] }]}>
      <Text style={{ fontSize: 10 }}>✦</Text>
    </Animated.View>
  );
}

// ── Search bar ────────────────────────────────────────────────────────────────
function SearchBar({ onPress }: { onPress: () => void }) {
  const [focused, setFocused] = useState(false);
  return (
    <TouchableOpacity
      style={[styles.searchBar, focused && styles.searchBarFocused]}
      onPress={onPress}
      activeOpacity={0.85}
    >
      <Text style={styles.searchIcon}>⊕</Text>
      <Text style={styles.searchPlaceholder}>Search any dish, cuisine, ingredient…</Text>
      <View style={styles.searchFilter}>
        <Text style={{ color: TEXT_DIMMER, fontSize: 13 }}>⊞</Text>
      </View>
    </TouchableOpacity>
  );
}

// ── Chef's Choice hero card ───────────────────────────────────────────────────
function ChefsChoice({ dish, onPress }: { dish: ShapedDish; onPress: () => void }) {
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const imageUrl  = (dishImages as Record<string, string | null>)[dish.id] ?? null;

  const onPressIn  = () => Animated.spring(scaleAnim, { toValue: 0.985, useNativeDriver: true, speed: 50 }).start();
  const onPressOut = () => Animated.spring(scaleAnim, { toValue: 1,     useNativeDriver: true, speed: 50 }).start();

  return (
    <View style={styles.section}>
      {/* Label */}
      <View style={styles.chefsChoiceLabel}>
        <SparkleOrb />
        <Text style={styles.chefsChoiceLabelText}>CHEF'S CHOICE</Text>
      </View>

      {/* Card */}
      <Animated.View style={{ transform: [{ scale: scaleAnim }] }}>
        <Pressable
          style={styles.heroCard}
          onPress={onPress}
          onPressIn={onPressIn}
          onPressOut={onPressOut}
        >
          {/* Background image or colour fallback */}
          {imageUrl ? (
            <Image source={{ uri: imageUrl }} style={styles.heroCardImage} resizeMode="cover" />
          ) : (
            <View style={[styles.heroCardImage, { backgroundColor: dish.color }]} />
          )}
          <View style={styles.heroCardOverlay} />
          <View style={styles.heroCardGradBottom} />
          <View style={styles.heroCardWarmGlow} />

          <View style={styles.heroCardContent}>
            <Text style={styles.heroCardTitle}>{dish.label}</Text>
            <Text style={styles.heroCardSub}>Today's chef-recommended dish.</Text>
            <View style={styles.heroCardMeta}>
              <View style={styles.heroPillOrange}>
                <Text style={styles.heroPillOrangeText}>{dish.time}</Text>
              </View>
              <View style={styles.heroPillGlass}>
                <Text style={styles.heroPillGlassText}>{dish.cal}</Text>
              </View>
            </View>
          </View>
        </Pressable>
      </Animated.View>
    </View>
  );
}

// ── Recipe card ───────────────────────────────────────────────────────────────
function RecipeCard({ dish, onPress, index }: { dish: ShapedDish; onPress: () => void; index: number }) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(20)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 500, delay: 300 + index * 100, useNativeDriver: true }),
      Animated.timing(translateY, { toValue: 0, duration: 500, delay: 300 + index * 100, useNativeDriver: true }),
    ]).start();
  }, [index]); // FIX-M4: index in deps so animation re-runs when filter changes card order

  const scale = useRef(new Animated.Value(1)).current;

  return (
    <Animated.View style={{ opacity, transform: [{ translateY }, { scale }] }}>
      <Pressable
        style={[styles.recipeCard, { backgroundColor: dish.color }]}
        onPress={onPress}
        onPressIn={() => Animated.spring(scale, { toValue: 0.98, useNativeDriver: true, speed: 50 }).start()}
        onPressOut={() => Animated.spring(scale, { toValue: 1,   useNativeDriver: true, speed: 50 }).start()}
      >
        {/* Background image or colour fallback */}
        {(() => {
          const url = (dishImages as Record<string, string | null>)[dish.id] ?? null;
          return url ? (
            <Image source={{ uri: url }} style={StyleSheet.absoluteFillObject} resizeMode="cover" />
          ) : null;
        })()}
        {/* Overlay */}
        <View style={styles.recipeCardOverlay} />
        <View style={styles.recipeCardGradBottom} />

        {/* Cuisine badge */}
        <View style={styles.cuisineBadge}>
          <Text style={styles.cuisineBadgeText}>{dish.cuisine}</Text>
        </View>

        {/* Content */}
        <View style={styles.recipeCardBottom}>
          <Text style={styles.recipeCardTitle}>{dish.label}</Text>
          <View style={styles.recipeCardMeta}>
            <View style={styles.recipeCardMetaItem}>
              <Text style={{ color: ORANGE, fontSize: 11 }}>⏱ </Text>
              <Text style={styles.recipeMetaText}>{dish.time}</Text>
            </View>
            <View style={styles.recipeCardMetaItem}>
              <Text style={{ color: ORANGE, fontSize: 11 }}>🔥 </Text>
              <Text style={styles.recipeMetaText}>{dish.cal}</Text>
            </View>
          </View>
        </View>
      </Pressable>
    </Animated.View>
  );
}

// ── Active session banner ─────────────────────────────────────────────────────
function ActiveSessionBanner({ onPress }: { onPress: () => void }) {
  const stepCount   = useSessionStore(s => s.recipeSteps.length);
  const stepIndex   = useSessionStore(s => s.currentStepIndex);
  const variant     = useSessionStore(s => s.selectedVariant);
  const isInSession = useSessionStore(s => s.isInSession);

  if (!isInSession || stepCount === 0) return null;
  const pct = (stepIndex + 1) / stepCount;

  return (
    <TouchableOpacity style={styles.sessionBanner} onPress={onPress} activeOpacity={0.9}>
      <View style={styles.sessionBannerRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.sessionBannerTitle} numberOfLines={1}>{variant?.label ?? 'Cooking session'}</Text>
          <Text style={styles.sessionBannerSub}>Step {stepIndex + 1} of {stepCount}</Text>
        </View>
        <View style={styles.sessionResumeBtn}>
          <Text style={styles.sessionResumeText}>Resume</Text>
        </View>
      </View>
      <View style={styles.sessionProgress}>
        <View style={[styles.sessionProgressFill, { width: `${pct * 100}%` as any }]} />
      </View>
    </TouchableOpacity>
  );
}

// ── Main screen ───────────────────────────────────────────────────────────────
export default function HomeScreen() {
  const router  = useRouter();
  const insets  = useSafeAreaInsets();
  const profile = useUserStore(s => s.profile);
  const email   = useUserStore(s => s.email);

  const [activeFilter, setActiveFilter] = useState<string | null>(null);

  // Real first name (captured at signup, cached on every sign-in by _layout).
  // Falls back to the email-derived name below if it isn't available.
  const [firstName, setFirstName] = useState<string | null>(null);
  useEffect(() => {
    AsyncStorage.getItem(USER_NAME_KEY)
      .then(name => { if (name && name.trim()) setFirstName(name.trim()); })
      .catch(() => {});
  }, []);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  // Prefer the real first name; otherwise derive a friendly name from the email.
  const emailName = (() => {
    const prefix = (email ?? '').split('@')[0];
    return prefix ? prefix.charAt(0).toUpperCase() + prefix.slice(1) : 'Chef';
  })();
  const displayName  = firstName ?? emailName;
  const avatarLetter = displayName.charAt(0)?.toUpperCase() ?? 'C';

  // Personalised featured list — reacts to the user's dietary + cuisine prefs.
  const featured = useMemo(
    () => personaliseFeatured(DAILY_SHUFFLED, profile?.dietary_needs, profile?.cuisine_preferences),
    [profile?.dietary_needs, profile?.cuisine_preferences],
  );

  const filteredDishes = featured.filter(d => {
    if (!activeFilter)                        return true;
    const tags = (d._dish.tags ?? []).map(t => t.toLowerCase());
    const cats = d._dish.category;
    if (activeFilter === 'Quick Meals')       return d.minTime <= 25;
    if (activeFilter === 'High Protein')      return dishHasProtein(d);
    if (activeFilter === 'Indian Dhaba')      return cats.includes('indian');
    if (activeFilter === 'Beginner Friendly') return d._dish.variants.some(v => v.difficulty === 'easy');
    if (activeFilter === 'Comfort Food')      return ['indian', 'italian', 'american'].some(c => cats.includes(c)) || ['creamy', 'cheese', 'comfort'].some(t => tags.includes(t));
    if (activeFilter === 'Crispy Cravings')   return ['fried', 'crispy', 'tempura', 'dim-sum'].some(t => tags.includes(t));
    if (activeFilter === 'Date Night')        return d._dish.sub_category === 'fine_dining' || ['celebration', 'creamy'].some(t => tags.includes(t)) || ['french', 'italian', 'japanese'].some(c => cats.includes(c));
    return true;
  });

  const handleDishPress = useCallback((dish: ShapedDish) => {
    router.push({ pathname: '/(app)/dish-variants', params: { dish_id: dish.dishId } });
  }, [router]);

  return (
    <View style={[styles.root, { paddingTop: 0 }]}>
      <StatusBar barStyle="light-content" backgroundColor={BG} />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* ── Header ── */}
        <View style={styles.header}>
          <View>
            <Text style={styles.greeting}>{greeting}, {displayName}.</Text>
            <Text style={styles.greetingSub}>Ready to cook something amazing?</Text>
          </View>
          <View style={styles.avatarWrap}>
            <View style={styles.avatarGlow} />
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{avatarLetter}</Text>
            </View>
          </View>
        </View>

        {/* ── Search ── */}
        <SearchBar onPress={() => router.push('/(app)/dish-search')} />

        {/* ── Active Session Banner ── */}
        <ActiveSessionBanner onPress={() => router.push('/(app)/cooking-session')} />

        {/* ── Chef's Choice ── */}
        {(() => {
            if (featured.length === 0) return null;
            const dayIndex = Math.floor(Date.now() / 86_400_000) % featured.length;
            const todaysDish = featured[dayIndex];
            return <ChefsChoice dish={todaysDish} onPress={() => handleDishPress(todaysDish)} />;
          })()}

        {/* ── Discovery chips ── */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>What are you craving?</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
            {FILTERS.map(f => (
              <TouchableOpacity
                key={f}
                style={[styles.chip, activeFilter === f && styles.chipActive]}
                onPress={() => setActiveFilter(prev => prev === f ? null : f)}
                activeOpacity={0.8}
              >
                <Text style={[styles.chipText, activeFilter === f && styles.chipTextActive]}>{f}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {/* ── Featured ── */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Featured for You</Text>
            <TouchableOpacity onPress={() => router.push({ pathname: '/(app)/dish-search', params: { hideSearch: '1' } })}>
              <Text style={styles.seeAll}>See all</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.recipeList}>
            {filteredDishes.map((dish, i) => (
              <RecipeCard
                key={dish.id}
                dish={dish}
                index={i}
                onPress={() => handleDishPress(dish)}
              />
            ))}
          </View>
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root:          { flex: 1, backgroundColor: BG },
  scroll:        { flex: 1 },
  scrollContent: { paddingBottom: 32 },

  // Header
  header:       { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12 },
  greeting:     { fontSize: 24, fontWeight: '700', color: TEXT, letterSpacing: -0.5 },
  greetingSub:  { fontSize: 13, color: TEXT_DIM, marginTop: 3, fontWeight: '500' },
  avatarWrap:   { position: 'relative' },
  avatarGlow:   { position: 'absolute', top: -4, bottom: -4, left: -4, right: -4, borderRadius: 28, backgroundColor: ORANGE, opacity: 0.25 },
  avatar:       { width: 44, height: 44, borderRadius: 22, backgroundColor: ORANGE_BG, borderWidth: 1.5, borderColor: ORANGE_BD, alignItems: 'center', justifyContent: 'center' },
  avatarText:   { color: ORANGE, fontWeight: '700', fontSize: 16 },

  // Search
  searchBar:       { flexDirection: 'row', alignItems: 'center', marginHorizontal: 20, marginBottom: 8, backgroundColor: CARD, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 13, gap: 10 },
  searchBarFocused:{ backgroundColor: 'rgba(255,255,255,0.06)' },
  searchIcon:      { fontSize: 16, color: TEXT_DIMMER },
  searchPlaceholder:{ flex: 1, color: TEXT_DIMMER, fontSize: 14, fontWeight: '400' },
  searchFilter:    { width: 28, height: 28, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.05)', alignItems: 'center', justifyContent: 'center' },

  // Session banner
  sessionBanner:     { marginHorizontal: 20, marginBottom: 8, backgroundColor: 'rgba(255,138,61,0.07)', borderRadius: 16, borderWidth: 1, borderColor: ORANGE_BD, padding: 14 },
  sessionBannerRow:  { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  sessionBannerTitle:{ color: TEXT, fontSize: 14, fontWeight: '600' },
  sessionBannerSub:  { color: TEXT_DIMMER, fontSize: 12, marginTop: 2 },
  sessionResumeBtn:  { backgroundColor: ORANGE_BG, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 6, borderWidth: 1, borderColor: ORANGE_BD },
  sessionResumeText: { color: ORANGE, fontSize: 12, fontWeight: '600' },
  sessionProgress:   { height: 2, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 1 },
  sessionProgressFill: { height: 2, backgroundColor: ORANGE, borderRadius: 1, shadowColor: ORANGE, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.7, shadowRadius: 6, elevation: 2 },

  // Section
  section:      { paddingHorizontal: 20, marginTop: 4 },
  sectionHeader:{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: TEXT, letterSpacing: -0.3, marginBottom: 14 },
  seeAll:       { fontSize: 12, fontWeight: '600', color: 'rgba(255,138,61,0.7)' },

  // Chef's Choice
  chefsChoiceLabel:    { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  chefsChoiceLabelText:{ fontSize: 13, fontWeight: '700', color: 'rgba(255,138,61,0.75)', letterSpacing: 2.5, textTransform: 'uppercase' },
  sparkleOrb:          { width: 20, height: 20, borderRadius: 10, backgroundColor: ORANGE_BG, borderWidth: 1, borderColor: ORANGE_BD, alignItems: 'center', justifyContent: 'center' },
  heroCard:            { borderRadius: 24, overflow: 'hidden', minHeight: 190 },
  heroCardImage:       { ...StyleSheet.absoluteFillObject, borderRadius: 24 },
  heroCardBg:          { ...StyleSheet.absoluteFillObject, backgroundColor: '#3a1800' },
  heroCardOverlay:     { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(14,15,18,0.25)' },
  heroCardGradBottom:  { position: 'absolute', bottom: 0, left: 0, right: 0, height: 70, backgroundColor: 'rgba(14,15,18,0.55)' },
  heroCardWarmGlow:    { position: 'absolute', top: -20, left: -20, width: 150, height: 150, borderRadius: 75, backgroundColor: 'rgba(255,138,61,0.08)' },
  heroCardContent:     { position: 'absolute', bottom: 0, left: 0, right: 0, padding: 12 },
  heroCardTitle:       { fontSize: 18, fontWeight: '800', color: TEXT, letterSpacing: -0.5, marginBottom: 2 },
  heroCardSub:         { fontSize: 11, color: TEXT_DIM, lineHeight: 16, marginBottom: 6 },
  heroCardMeta:        { flexDirection: 'row', gap: 8 },
  heroPillOrange:      { backgroundColor: 'rgba(255,138,61,0.18)', borderWidth: 1, borderColor: 'rgba(255,138,61,0.25)', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 5 },
  heroPillOrangeText:  { color: ORANGE, fontSize: 12, fontWeight: '600' },
  heroPillGlass:       { backgroundColor: 'rgba(255,255,255,0.07)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.09)', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 5 },
  heroPillGlassText:   { color: TEXT_DIM, fontSize: 12, fontWeight: '600' },

  // Discovery chips
  chipsRow: { gap: 8, paddingBottom: 4 },
  chip:     { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 999, backgroundColor: CARD, borderWidth: 1, borderColor: BORDER },
  chipActive:    { backgroundColor: ORANGE_BG, borderColor: ORANGE_BD, shadowColor: ORANGE, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.18, shadowRadius: 8, elevation: 2 },
  chipText:      { color: TEXT_DIMMER, fontSize: 13, fontWeight: '500' },
  chipTextActive:{ color: ORANGE },

  // Recipe cards
  recipeList: { gap: 14 },
  recipeCard: { borderRadius: 20, overflow: 'hidden', height: 220 },
  recipeCardOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(14,15,18,0.32)' },
  recipeCardGradBottom: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 65, backgroundColor: 'rgba(14,15,18,0.55)' },
  cuisineBadge:     { position: 'absolute', top: 14, left: 14, backgroundColor: 'rgba(255,255,255,0.09)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.09)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 },
  cuisineBadgeText: { color: 'rgba(255,255,255,0.7)', fontSize: 11, fontWeight: '600' },
  recipeCardBottom: { position: 'absolute', bottom: 0, left: 0, right: 0, padding: 10, paddingHorizontal: 14 },
  recipeCardTitle:  { fontSize: 17, fontWeight: '800', color: TEXT, letterSpacing: -0.3, marginBottom: 4 },
  recipeCardMeta:   { flexDirection: 'row', gap: 12 },
  recipeCardMetaItem:{ flexDirection: 'row', alignItems: 'center' },
  recipeMetaText:   { color: TEXT_DIM, fontSize: 12, fontWeight: '500' },
});