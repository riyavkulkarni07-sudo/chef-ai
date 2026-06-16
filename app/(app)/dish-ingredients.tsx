// app/(app)/dish-ingredients.tsx
// Ingredient confirmation — "Before we start cooking"
// Design: purple for missing, orange for substituted, dish-specific cookware defaults,
//         substitution sheet shows AI-suggested substitutes from prefetch.

import React, { useState, useCallback, useRef, useEffect } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  Animated, Modal, Pressable, ActivityIndicator,
  StatusBar, TextInput,
} from 'react-native';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSessionStore } from '../../src/stores/sessionStore';
import { useUserStore } from '../../src/stores/userStore';
import { getDishById } from '../../src/data/dishCatalog';
import type { Dish } from '../../src/types';

const BG       = '#0E0F12';
const CARD     = 'rgba(255,255,255,0.03)';
const BORDER   = 'rgba(255,255,255,0.07)';
const ORANGE   = '#FF8A3D';
const ORANGE_D = '#D96A1D';
const ORANGE_BG= 'rgba(255,138,61,0.12)';
const ORANGE_BD= 'rgba(255,138,61,0.3)';
const TEXT     = '#F5F1EA';
const TEXT_DIM = 'rgba(255,255,255,0.5)';
const DIM3     = 'rgba(255,255,255,0.3)';
const GREEN    = '#50C878';
const PURPLE   = '#A050FF';
const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;

const ALL_EQUIPMENT = ['Gas stove', 'Electric stove', 'Induction', 'Cast iron pan', 'Nonstick pan', 'Wok'];

// COOKWARE: the primary vessel the user is cooking in. Single-select. This is
// distinct from the multi-select "cooking setup" equipment above — it's the one
// piece the AI uses for its wok/kadai/tawa/saucepan-specific guidance rules.
const COOKWARE_OPTIONS = ['Frying pan', 'Nonstick pan', 'Cast iron', 'Wok', 'Kadai', 'Saucepan', 'Tawa / griddle', 'Pot', 'Baking dish'];

// COOKWARE: pick a sensible default from the dish so the picker starts pre-selected.
// Short labels (matches COOKWARE_OPTIONS), unlike inferCookware()'s verbose sentence.
function inferCookwareLabel(dish: Dish | undefined): string {
  if (!dish) return 'Frying pan';
  const hay = `${dish.name} ${(dish.tags ?? []).join(' ')} ${dish.category.join(' ')} ${dish.sub_category ?? ''}`.toLowerCase();
  if (/dosa|crepe|pancake|roti|tortilla|quesadilla|flatbread|okonomiyaki/.test(hay)) return 'Tawa / griddle';
  if (/bake|roast|pizza|gratin|casserole|lasagna|enchilada|cake|bread|pie|ribs/.test(hay)) return 'Baking dish';
  if (/wok|stir-fry|chinese|thai/.test(hay)) return 'Wok';
  if (/curry|masala|gravy|indian|dal|biryani|kadai|karahi/.test(hay)) return 'Kadai';
  if (/soup|stew|boil|pasta|stock|broth|rice/.test(hay)) return /pasta|rice/.test(hay) ? 'Saucepan' : 'Pot';
  if (/steak|sear|grill|bbq|charcoal|cast iron/.test(hay)) return 'Cast iron';
  return 'Frying pan';
}

// Derive sensible equipment defaults from dish properties
function getEquipmentDefaults(dish: Dish | undefined): Set<string> {
  const defaults = new Set<string>(['Gas stove']);
  if (!dish) { defaults.add('Nonstick pan'); return defaults; }
  const tags = (dish.tags ?? []).join(' ').toLowerCase();
  const cats = dish.category.join(' ').toLowerCase();
  if (tags.includes('wok') || cats.includes('chinese') || cats.includes('thai') || tags.includes('stir-fry')) {
    defaults.add('Wok');
  } else if (tags.includes('cast iron') || tags.includes('bbq') || tags.includes('grilled') || tags.includes('charcoal')) {
    defaults.add('Cast iron pan');
  } else {
    defaults.add('Nonstick pan');
  }
  return defaults;
}

// Derive AI notes from dish + equipment
function getAINotes(dish: Dish | undefined, equipment: Set<string>): string[] {
  const notes: string[] = ['Guidance adapts to your cookware and substitutions.'];
  const tags = (dish?.tags ?? []).join(' ').toLowerCase();
  if (tags.includes('curry') || tags.includes('sauce')) {
    notes.push('Sauce consistency is monitored — Solis will tell you when to reduce or add liquid.');
  }
  if (equipment.has('Induction')) {
    notes.push('Induction heats evenly — timing cues will be adjusted accordingly.');
  } else if (equipment.has('Gas stove')) {
    notes.push('Gas stove? Solis watches for hot spots and adjusts flame guidance.');
  }
  if (equipment.has('Cast iron pan')) {
    notes.push('Cast iron retains heat longer — Solis will factor that into timing.');
  }
  return notes.slice(0, 3);
}

type IngStatus = 'have' | 'missing' | 'substituted';

interface IngredientRow {
  name: string;
  quantity: string;
  essential: boolean;
  substitutes: string[];
  status: IngStatus;
  substituteChosen?: string;
}

function SparkleOrb() {
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const a = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1.15, duration: 1250, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 1,    duration: 1250, useNativeDriver: true }),
    ]));
    a.start();
    return () => a.stop();
  }, []);
  return (
    <Animated.View style={[styles.sparkle, { transform: [{ scale: pulse }] }]}>
      <Text style={{ fontSize: 11, color: ORANGE }}>✦</Text>
    </Animated.View>
  );
}

function StatusMark({ status }: { status: IngStatus }) {
  const color = status === 'have' ? GREEN : status === 'substituted' ? ORANGE : PURPLE;
  const bg    = status === 'have' ? 'rgba(80,200,120,0.15)' : status === 'substituted' ? ORANGE_BG : 'rgba(160,80,255,0.12)';
  const icon  = status === 'have' ? '✓' : status === 'substituted' ? '⇄' : '!';
  return (
    <View style={[styles.statusMark, { backgroundColor: bg }]}>
      <Text style={{ color, fontSize: 11, fontWeight: '700' }}>{icon}</Text>
    </View>
  );
}

export default function DishIngredientsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const {
    selectedVariant, customRecipe, prefetchedIngredients,
    ingredientsPrefetchState, servings, setServings, setSubstitutionNote,
    setIngredientsPrefetchState, clearPrefetchedIngredients,
    setSelectedCookware,
  } = useSessionStore();
  const profile = useUserStore(s => s.profile);

  const dish = selectedVariant ? getDishById(selectedVariant.dishId) : undefined;

  // Start equipment defaults from dish properties
  const [equipment, setEquipment] = useState<Set<string>>(() => getEquipmentDefaults(dish));

  // COOKWARE: single-select primary cookware, defaulted from the dish. Pushing
  // the default into the store on mount means the AI always gets a value even
  // if the user doesn't change it.
  const [cookware, setCookware] = useState<string>(() => inferCookwareLabel(dish));
  useEffect(() => {
    const def = inferCookwareLabel(dish);
    setCookware(def);
    setSelectedCookware(def);
  }, [dish?.id]);
  const chooseCookware = (item: string) => {
    setCookware(item);
    setSelectedCookware(item);
  };

  // All ingredients start as 'have' — user marks what they're missing
  const [ingredients, setIngredients] = useState<IngredientRow[]>([]);

  // Reset equipment defaults when dish changes (user navigated to different dish)
  useEffect(() => {
    setEquipment(getEquipmentDefaults(dish));
  }, [dish?.id]);

  // Keep ingredients in sync with prefetched data
  useEffect(() => {
    if (!prefetchedIngredients || prefetchedIngredients.length === 0) return;
    setIngredients(
      prefetchedIngredients.map((ing: any) => ({
        name:              ing.name ?? '',
        quantity:          ing.quantity ?? '',
        essential:         ing.essential ?? true,
        substitutes:       Array.isArray(ing.substitutes) ? ing.substitutes : [],
        status:            'have' as IngStatus,
        substituteChosen:  undefined,
      }))
    );
  }, [prefetchedIngredients]);

  const [starting, setStarting] = useState(false);

  // Substitution sheet state
  const [subSheetFor, setSubSheetFor] = useState<IngredientRow | null>(null);
  const [customSubText, setCustomSubText] = useState('');
  const sheetY = useRef(new Animated.Value(900)).current;

  useFocusEffect(useCallback(() => { setStarting(false); }, []));


  // WARMUP: fire lightweight pings to chef-ai, tts, and stt edge functions
  // when this screen mounts. The user takes 15-30s reading ingredients —
  // more than enough to warm all three Deno functions before cooking starts.
  // This eliminates cold-start latency (400-900ms) on the first real call.
  useEffect(() => {
    const token = useUserStore.getState().accessToken;
    if (!token || !SUPABASE_URL) return;

    const warmup = async () => {
      // Ping chef-ai with a minimal no-op payload
      fetch(`${SUPABASE_URL}/functions/v1/chef-ai`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body:    JSON.stringify({ trigger_type: 'warmup', stream: false }),
      }).catch(() => {}); // fire and forget — we don't care about the response

      // Ping tts with a silent warmup (empty string — edge fn should return early)
      fetch(`${SUPABASE_URL}/functions/v1/tts`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body:    JSON.stringify({ text: '', warmup: true }),
      }).catch(() => {});

      // Ping stt with a warmup flag
      fetch(`${SUPABASE_URL}/functions/v1/stt`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body:    JSON.stringify({ warmup: true }),
      }).catch(() => {});

      console.log('[dish-ingredients] warmup pings sent to chef-ai, tts, stt');
    };

    void warmup();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // only runs once on mount

  // Auto-retry prefetch if idle on focus
  useFocusEffect(useCallback(() => {
    if (selectedVariant && !customRecipe && ingredientsPrefetchState === 'idle') {
      void retryPrefetch();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedVariant?.variantId, ingredientsPrefetchState]));

  const retryPrefetch = useCallback(async () => {
    if (!selectedVariant) return;
    const token = useUserStore.getState().accessToken;
    if (!token || !SUPABASE_URL) return;
    clearPrefetchedIngredients();
    setIngredients([]);
    setIngredientsPrefetchState('loading');
    try {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/chef-ai`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({
          trigger_type: 'prefetch_ingredients',
          dish_id: selectedVariant!.dishId,
          variant_id: selectedVariant!.variantId,
          recipe_name: selectedVariant!.label,
          servings: servings ?? 1,
          skill_level: profile?.skill_level ?? 'intermediate',
          dietary_needs: profile?.dietary_needs ?? '',
          cooking_state: null, response_mode: 'normal', stream: false,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (Array.isArray(data.ingredients) && data.ingredients.length > 0) {
        useSessionStore.getState().setPrefetchedIngredients(data.ingredients);
        setIngredientsPrefetchState('done');
      } else {
        setIngredientsPrefetchState('error');
      }
    } catch {
      setIngredientsPrefetchState('error');
    }
  }, [selectedVariant, servings, profile, clearPrefetchedIngredients, setIngredientsPrefetchState]);

  const scaleQty = useCallback((qty: string): string => {
    const srv = servings ?? 1;
    if (srv === 1) return qty;
    const match = qty.match(/^([\d.]+)\s*(.*)/);
    if (match) {
      const scaled = Math.round(parseFloat(match[1]) * srv * 10) / 10;
      return `${scaled}${match[2] ? ' ' + match[2] : ''}`;
    }
    return qty;
  }, [servings]);

  const toggleIngredient = (name: string) => {
    setIngredients(prev => prev.map(ing =>
      ing.name === name
        ? { ...ing, status: ing.status === 'have' ? 'missing' : 'have', substituteChosen: undefined }
        : ing
    ));
  };

  const openSubSheet = (ing: IngredientRow) => {
    setSubSheetFor(ing);
    setCustomSubText('');
    Animated.spring(sheetY, { toValue: 0, useNativeDriver: true, speed: 18, bounciness: 4 }).start();
  };

  const closeSubSheet = () => {
    Animated.timing(sheetY, { toValue: 900, duration: 260, useNativeDriver: true }).start(() => setSubSheetFor(null));
  };

  const applySubstitute = (substitute: string) => {
    if (!subSheetFor) return;
    setIngredients(prev => prev.map(ing =>
      ing.name === subSheetFor.name
        ? { ...ing, status: 'substituted', substituteChosen: substitute }
        : ing
    ));
    setSubstitutionNote(`${subSheetFor.name} substituted with ${substitute}`);
    closeSubSheet();
  };

  const isLoading  = ingredientsPrefetchState === 'loading';
  const isError    = ingredientsPrefetchState === 'error';
  const isCustom   = !!customRecipe && !selectedVariant;
  const title      = selectedVariant?.label ?? customRecipe?.title ?? 'Your recipe';
  const subtitle   = selectedVariant?.region ? `${title} · ${selectedVariant.region}` : title;
  const aiNotes    = getAINotes(dish, equipment);

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <StatusBar barStyle="light-content" backgroundColor={BG} />

      {/* Substitution sheet */}
      {subSheetFor && (
        <Pressable style={styles.sheetBackdrop} onPress={closeSubSheet}>
          <Animated.View style={[styles.sheet, { transform: [{ translateY: sheetY }] }]}>
            <Pressable onPress={() => {}}>
              <View style={styles.sheetHandle} />
              <View style={styles.sheetHeader}>
                <View>
                  <Text style={styles.sheetEyebrow}>No {subSheetFor.name}?</Text>
                  <Text style={styles.sheetTitle}>We can still make it work.</Text>
                </View>
                <TouchableOpacity style={styles.sheetCloseBtn} onPress={closeSubSheet}>
                  <Text style={{ color: DIM3, fontSize: 16 }}>✕</Text>
                </TouchableOpacity>
              </View>

              {/* AI-suggested substitutes */}
              {subSheetFor.substitutes.length > 0 ? (
                <>
                  <Text style={styles.sheetSectionLabel}>SUGGESTED</Text>
                  {subSheetFor.substitutes.map((sub, i) => (
                    <TouchableOpacity
                      key={i}
                      style={styles.subOption}
                      onPress={() => applySubstitute(sub)}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.subOptionText}>{sub}</Text>
                      <Text style={{ color: ORANGE, fontSize: 14 }}>→</Text>
                    </TouchableOpacity>
                  ))}
                  <View style={styles.sheetDivider} />
                </>
              ) : null}

              {/* Custom substitute */}
              <Text style={styles.sheetSectionLabel}>ENTER YOUR OWN</Text>
              <TextInput
                style={styles.sheetInput}
                value={customSubText}
                onChangeText={setCustomSubText}
                placeholder={`What do you have instead of ${subSheetFor.name}?`}
                placeholderTextColor="rgba(255,255,255,0.25)"
              />
              <TouchableOpacity
                style={[styles.sheetConfirmBtn, !customSubText.trim() && styles.sheetConfirmBtnOff]}
                onPress={() => customSubText.trim() && applySubstitute(customSubText.trim())}
                disabled={!customSubText.trim()}
              >
                <Text style={styles.sheetConfirmText}>Use this substitute</Text>
              </TouchableOpacity>
            </Pressable>
          </Animated.View>
        </Pressable>
      )}

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 100 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <Text style={styles.backIcon}>←</Text>
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Before we start cooking</Text>
            <Text style={styles.headerSub}>{subtitle}</Text>
          </View>
        </View>

        {/* Servings */}
        <View style={styles.card}>
          <View style={styles.servingsRow}>
            <View>
              <Text style={styles.cardLabel}>Servings</Text>
              <Text style={styles.cardSub}>Quantities adjust automatically</Text>
            </View>
            <View style={styles.servingsControl}>
              <TouchableOpacity style={styles.servingsBtn} onPress={() => setServings(Math.max(1, (servings ?? 1) - 1))}>
                <Text style={styles.servingsBtnText}>−</Text>
              </TouchableOpacity>
              <Text style={styles.servingsNum}>{servings ?? 1}</Text>
              <TouchableOpacity style={styles.servingsBtn} onPress={() => setServings(Math.min(10, (servings ?? 1) + 1))}>
                <Text style={styles.servingsBtnText}>+</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* Ingredients */}
        <Text style={styles.sectionLabel}>INGREDIENTS</Text>

        {isLoading && (
          <View style={styles.loadingRow}>
            <ActivityIndicator size="small" color={ORANGE} />
            <Text style={styles.loadingText}>Preparing your list…</Text>
          </View>
        )}

        {ingredientsPrefetchState === 'idle' && !isLoading && !isCustom && (
          <View style={styles.loadingRow}>
            <ActivityIndicator size="small" color={ORANGE} />
            <Text style={styles.loadingText}>Loading ingredients…</Text>
          </View>
        )}

        {isError && !isLoading && (
          <View style={[styles.card, styles.errorCard]}>
            <Text style={styles.errorTitle}>Could not load ingredients</Text>
            <Text style={styles.errorSub}>
              Solis may be warming up. You can still cook — or tap to retry.
            </Text>
            <TouchableOpacity style={styles.retryBtn} onPress={retryPrefetch} activeOpacity={0.85}>
              <Text style={styles.retryBtnText}>Retry</Text>
            </TouchableOpacity>
          </View>
        )}

        {isCustom && !isLoading && (
          <View style={[styles.card, styles.customCard]}>
            <Text style={styles.customCardText}>
              Your recipe is ready. Solis will guide you through each step in real time.
            </Text>
          </View>
        )}

        {ingredients.length > 0 && !isLoading && (
          <View style={styles.ingList}>
            {ingredients.map(ing => (
              <TouchableOpacity
                key={ing.name}
                style={[
                  styles.ingRow,
                  ing.status === 'have'        && styles.ingRowHave,
                  ing.status === 'missing'     && styles.ingRowMissing,
                  ing.status === 'substituted' && styles.ingRowSub,
                ]}
                onPress={() => {
                  if (ing.status === 'substituted') return; // tap sub button to change
                  toggleIngredient(ing.name);
                }}
                activeOpacity={0.8}
              >
                <StatusMark status={ing.status} />
                <View style={{ flex: 1 }}>
                  <Text style={[
                    styles.ingName,
                    ing.status === 'have'        && { color: TEXT },
                    ing.status === 'substituted' && { color: ORANGE },
                    ing.status === 'missing'     && { color: 'rgba(160,80,255,0.9)' },
                  ]}>
                    {ing.status === 'substituted' ? ing.substituteChosen : ing.name}
                  </Text>
                  {ing.status === 'substituted' && (
                    <Text style={styles.ingSubNote}>instead of {ing.name}</Text>
                  )}
                  {ing.status === 'missing' && !ing.essential && (
                    <Text style={styles.ingMissingNote}>
                      No {ing.name.toLowerCase()}? We'll adapt.
                    </Text>
                  )}
                </View>
                <Text style={styles.ingQty}>{scaleQty(ing.quantity)}</Text>
                {ing.status === 'missing' && (
                  <TouchableOpacity
                    style={styles.subBtn}
                    onPress={() => openSubSheet(ing)}
                  >
                    <Text style={styles.subBtnText}>Sub →</Text>
                  </TouchableOpacity>
                )}
              </TouchableOpacity>
            ))}
          </View>
        )}

        {/* COOKWARE: what are you cooking in? (single-select, drives AI guidance) */}
        <Text style={[styles.sectionLabel, { marginTop: 24 }]}>WHAT ARE YOU COOKING IN?</Text>
        <View style={styles.equipGrid}>
          {COOKWARE_OPTIONS.map(item => (
            <TouchableOpacity
              key={item}
              style={[styles.equipChip, cookware === item && styles.equipChipOn]}
              onPress={() => chooseCookware(item)}
              activeOpacity={0.8}
            >
              <Text style={[styles.equipChipText, cookware === item && styles.equipChipTextOn]}>
                {item}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Equipment */}
        <Text style={[styles.sectionLabel, { marginTop: 24 }]}>COOKING SETUP</Text>
        <View style={styles.equipGrid}>
          {ALL_EQUIPMENT.map(item => (
            <TouchableOpacity
              key={item}
              style={[styles.equipChip, equipment.has(item) && styles.equipChipOn]}
              onPress={() => {
                setEquipment(prev => {
                  const next = new Set(prev);
                  next.has(item) ? next.delete(item) : next.add(item);
                  return next;
                });
              }}
              activeOpacity={0.8}
            >
              <Text style={[styles.equipChipText, equipment.has(item) && styles.equipChipTextOn]}>
                {item}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* AI notes */}
        <View style={[styles.card, styles.aiCard, { marginTop: 20 }]}>
          <View style={styles.aiCardHeader}>
            <SparkleOrb />
            <Text style={styles.aiCardTitle}>Solis will adjust for your setup</Text>
          </View>
          {aiNotes.map((note, i) => (
            <View key={i} style={styles.aiNoteRow}>
              <View style={styles.aiNoteDot} />
              <Text style={styles.aiNoteText}>{note}</Text>
            </View>
          ))}
        </View>
      </ScrollView>

      {/* CTA */}
      <View style={[styles.ctaWrap, { paddingBottom: insets.bottom + 12 }]}>
        <TouchableOpacity
          style={[styles.ctaBtn, starting && styles.ctaBtnOff]}
          onPress={async () => {
            setStarting(true);
            // FEATURE #2: on the very first session, route through the one-time
            // camera-framing guidance; afterwards (flag set) go straight in.
            // Best-effort — any storage error just falls through to cooking.
            try {
              const seen = await AsyncStorage.getItem('chefai_camera_setup_seen');
              if (!seen) { router.push('/(app)/camera-setup'); return; }
            } catch { /* ignore — fall through */ }
            router.push('/(app)/cooking-session');
          }}
          disabled={starting}
          activeOpacity={0.9}
        >
          {starting
            ? <ActivityIndicator size="small" color={BG} />
            : <Text style={styles.ctaBtnText}>Ready to Cook</Text>
          }
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root:   { flex: 1, backgroundColor: BG },
  scroll: { paddingHorizontal: 20, paddingTop: 4 },

  header:      { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingTop: 16, paddingBottom: 20 },
  backBtn:     { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: BORDER, alignItems: 'center', justifyContent: 'center' },
  backIcon:    { color: TEXT_DIM, fontSize: 18 },
  headerTitle: { fontSize: 20, fontWeight: '700', color: TEXT },
  headerSub:   { fontSize: 12, color: DIM3, marginTop: 3 },

  card:        { backgroundColor: CARD, borderRadius: 20, borderWidth: 1, borderColor: BORDER, padding: 16, marginBottom: 10, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.18, shadowRadius: 8, elevation: 2 },
  errorCard:   { borderColor: 'rgba(255,80,60,0.2)', backgroundColor: 'rgba(255,80,60,0.05)', alignItems: 'center', paddingVertical: 24 },
  errorTitle:  { color: TEXT, fontSize: 14, fontWeight: '600', marginBottom: 6 },
  errorSub:    { color: TEXT_DIM, fontSize: 12, textAlign: 'center', lineHeight: 18, marginBottom: 16 },
  retryBtn:    { backgroundColor: '#D96A1D', borderRadius: 14, paddingHorizontal: 20, paddingVertical: 10 },
  retryBtnText:{ color: BG, fontSize: 13, fontWeight: '700' },
  customCard:  { backgroundColor: 'rgba(52,211,153,0.05)', borderColor: 'rgba(52,211,153,0.15)' },
  customCardText:{ color: 'rgba(52,211,153,0.9)', fontSize: 13, lineHeight: 20 },

  servingsRow:    { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardLabel:      { color: TEXT, fontSize: 14, fontWeight: '600' },
  cardSub:        { color: DIM3, fontSize: 12, marginTop: 2 },
  servingsControl:{ flexDirection: 'row', alignItems: 'center', gap: 16 },
  servingsBtn:    { width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: BORDER, alignItems: 'center', justifyContent: 'center' },
  servingsBtnText:{ color: TEXT_DIM, fontSize: 18, lineHeight: 22 },
  servingsNum:    { color: ORANGE, fontSize: 24, fontWeight: '700', minWidth: 28, textAlign: 'center' },

  sectionLabel: { fontSize: 11, fontWeight: '700', color: DIM3, letterSpacing: 1.5, marginBottom: 10 },

  loadingRow:  { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 20 },
  loadingText: { color: TEXT_DIM, fontSize: 13 },

  ingList:      { gap: 6 },
  ingRow:       { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: CARD, borderRadius: 16, borderWidth: 1, borderColor: BORDER, paddingHorizontal: 14, paddingVertical: 12 },
  ingRowHave:   { borderColor: 'rgba(80,200,120,0.12)' },
  ingRowMissing:{ backgroundColor: 'rgba(160,80,255,0.05)', borderColor: 'rgba(160,80,255,0.2)' },
  ingRowSub:    { backgroundColor: ORANGE_BG, borderColor: 'transparent' },
  statusMark:   { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  ingName:      { fontSize: 14, fontWeight: '600', color: 'rgba(255,255,255,0.5)' },
  ingSubNote:   { fontSize: 11, color: TEXT_DIM, marginTop: 2 },
  ingMissingNote:{ fontSize: 11, color: 'rgba(160,80,255,0.65)', marginTop: 2 },
  ingQty:       { color: DIM3, fontSize: 12 },
  subBtn:       { backgroundColor: ORANGE_BG, borderWidth: 1, borderColor: ORANGE_BD, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 5 },
  subBtnText:   { color: ORANGE, fontSize: 11, fontWeight: '600' },

  equipGrid:       { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  equipChip:       { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: CARD, borderWidth: 1, borderColor: BORDER },
  equipChipOn:     { backgroundColor: ORANGE_BG, borderColor: ORANGE_BD },
  equipChipText:   { color: DIM3, fontSize: 13, fontWeight: '500' },
  equipChipTextOn: { color: ORANGE },

  aiCard:       { backgroundColor: 'rgba(255,138,61,0.05)', borderColor: 'transparent' },
  aiCardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  aiCardTitle:  { color: ORANGE, fontSize: 14, fontWeight: '700' },
  sparkle:      { width: 22, height: 22, borderRadius: 11, backgroundColor: ORANGE_BG, borderWidth: 1, borderColor: 'rgba(255,138,61,0.25)', alignItems: 'center', justifyContent: 'center' },
  aiNoteRow:    { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 8 },
  aiNoteDot:    { width: 5, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,138,61,0.5)', marginTop: 6, flexShrink: 0 },
  aiNoteText:   { color: TEXT_DIM, fontSize: 12, lineHeight: 18, flex: 1 },

  ctaWrap:      { position: 'absolute', bottom: 0, left: 0, right: 0, paddingHorizontal: 20, paddingTop: 12, backgroundColor: 'rgba(14,15,18,0.97)' },
  ctaBtn:       { backgroundColor: ORANGE_D, borderRadius: 20, paddingVertical: 16, alignItems: 'center', shadowColor: ORANGE, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.42, shadowRadius: 24, elevation: 10 },
  ctaBtnOff:    { opacity: 0.6 },
  ctaBtnText:   { color: BG, fontSize: 16, fontWeight: '800', letterSpacing: 0.3 },

  // Substitution sheet
  sheetBackdrop:  { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.65)', zIndex: 50, justifyContent: 'flex-end' },
  sheet:          { borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: 'rgba(18,20,26,0.99)', borderWidth: 1, borderColor: BORDER, borderBottomWidth: 0, padding: 20, paddingBottom: 36 },
  sheetHandle:    { width: 40, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.12)', alignSelf: 'center', marginBottom: 20 },
  sheetHeader:    { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 20 },
  sheetEyebrow:   { fontSize: 11, fontWeight: '700', color: 'rgba(255,138,61,0.7)', letterSpacing: 1.5, textTransform: 'uppercase', marginBottom: 4 },
  sheetTitle:     { fontSize: 18, fontWeight: '700', color: TEXT },
  sheetCloseBtn:  { width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.05)', alignItems: 'center', justifyContent: 'center' },
  sheetSectionLabel: { fontSize: 11, fontWeight: '700', color: DIM3, letterSpacing: 1.5, marginBottom: 10 },
  subOption:      { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: CARD, borderRadius: 16, borderWidth: 1, borderColor: BORDER, paddingHorizontal: 14, paddingVertical: 14, marginBottom: 8 },
  subOptionText:  { color: TEXT, fontSize: 14, fontWeight: '500' },
  sheetDivider:   { height: 1, backgroundColor: 'rgba(255,255,255,0.06)', marginVertical: 16 },
  sheetInput:     { backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 14, borderWidth: 1, borderColor: BORDER, color: TEXT, fontSize: 14, padding: 14, marginBottom: 14 },
  sheetConfirmBtn:    { backgroundColor: ORANGE_D, borderRadius: 16, paddingVertical: 14, alignItems: 'center' },
  sheetConfirmBtnOff: { opacity: 0.35 },
  sheetConfirmText:   { color: BG, fontSize: 15, fontWeight: '700' },
});