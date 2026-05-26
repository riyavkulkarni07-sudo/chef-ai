// app/(app)/nutrition-summary.tsx
// Completion screen shown after a cooking session ends.
// Design: hero image, completion card, session stats, nutrition macros,
//         feedback chips, save/cook-again actions.
// All existing nutrition fetch logic preserved.

import React, { useEffect, useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator, Image, Dimensions,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUserStore } from '../../src/stores/userStore';
import { useSessionStore } from '../../src/stores/sessionStore';
import { supabase } from '../../src/services/supabase';
import { logEvent } from '../../src/services/analytics';
import { getDishById } from '../../src/data/dishCatalog';
import dishImageMap from '../../src/data/dishImages.json';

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
const CARD      = 'rgba(255,255,255,0.06)';
const BORDER    = 'rgba(255,255,255,0.09)';
const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;

interface NutritionData {
  calories:  number;
  protein_g: number;
  carbs_g:   number;
  fat_g:     number;
  fibre_g:   number;
  notes:     string;
}

function buildDefaultNutrition(): NutritionData {
  return { calories: 450, protein_g: 18, carbs_g: 52, fat_g: 16, fibre_g: 8, notes: '' };
}

// Generate session observations from available session data
function buildObservations(substitutionNote: string | null, stepsComp: number, stepsTotal: number, durationMin: number): string[] {
  const obs: string[] = [];
  if (substitutionNote) {
    obs.push(`Adapted: ${substitutionNote}.`);
  }
  if (stepsTotal > 0 && stepsComp === stepsTotal) {
    obs.push('All steps completed in sequence — well done.');
  } else if (stepsComp > 0 && stepsTotal > 0) {
    obs.push(`Completed ${stepsComp} of ${stepsTotal} steps with AI guidance throughout.`);
  }
  if (durationMin > 0) {
    obs.push(`Total cook time: ${durationMin} minute${durationMin !== 1 ? 's' : ''}.`);
  }
  if (obs.length === 0) {
    obs.push('Session completed. Solis monitored heat, timing and consistency throughout.');
  }
  return obs.slice(0, 3);
}

const FEEDBACK_CHIPS = ['Turned Out Well', 'Too Spicy', 'Too Salty', 'Texture Off', 'Would Make Again'];

const CAT_GRADIENTS: Record<string, [string, string]> = {
  indian: ['#7C3626', '#2D1A0E'], italian: ['#5C4A1E', '#1E1606'],
  chinese: ['#5C3A1E', '#1A0E06'], japanese: ['#2A4A5C', '#0A1820'],
  thai: ['#1E5C2A', '#061A0A'], mexican: ['#5C2A1E', '#1A0806'],
  middle_eastern: ['#4A3A1E', '#140E06'], american: ['#3A2A1E', '#0E0A06'],
  french: ['#3A3A1E', '#0E0E06'], korean: ['#3A1E3A', '#0E060E'],
  mediterranean: ['#1E3A5C', '#060E1A'],
};

export default function NutritionSummaryScreen() {
  const router  = useRouter();
  const insets  = useSafeAreaInsets();
  const params  = useLocalSearchParams<{
    dish_name: string; dish_id: string; variant_name: string;
    duration_minutes: string; steps_completed: string; total_steps: string;
    session_id: string; servings: string;
  }>();

  const requestedServings = Math.max(1, parseInt(params.servings ?? '1', 10));
  const [servings,  setServings]  = useState(requestedServings);
  const [nutrition, setNutrition] = useState<NutritionData | null>(null);
  const [loading,   setLoading]   = useState(true);
  const [saved,     setSaved]     = useState(false);
  const [feedback,  setFeedback]  = useState<string | null>(null);

  const dishName    = params.dish_name    ?? 'Your dish';
  const variantName = params.variant_name ?? '';
  const durationMin = parseInt(params.duration_minutes ?? '0', 10);
  const stepsComp   = parseInt(params.steps_completed  ?? '0', 10);
  const stepsTotal  = parseInt(params.total_steps      ?? '0', 10);
  const sessionId   = params.session_id ?? useSessionStore.getState().sessionId ?? '';

  const substitutionNote = useSessionStore.getState().substitutionNote ?? null;
  const observations     = buildObservations(substitutionNote, stepsComp, stepsTotal, durationMin);

  // Dish image + gradient
  const dish         = getDishById(params.dish_id ?? '');
  const imageUrl     = (dishImageMap as Record<string, string | null>)[params.dish_id ?? ''] ?? null;
  const [gradTop, gradBot] = CAT_GRADIENTS[dish?.category[0] ?? ''] ?? ['#2A2A2A', '#0E0E0E'];

  const fetchNutrition = useCallback(async () => {
    setLoading(true);
    try {
      const token   = useUserStore.getState().accessToken;
      const dietary = useUserStore.getState().profile?.dietary_needs ?? '';
      if (!token || !SUPABASE_URL) { setNutrition(buildDefaultNutrition()); return; }

      // ── Cache key — must include dietary because a vegetarian gets different
      //   estimates to an omnivore cooking the same dish at the same servings.
      //   Normalise strings to lowercase/trimmed so "Vegetarian" === "vegetarian".
      const normDietary = dietary.trim().toLowerCase();
      const nutritionKey = [
        'nutrition',
        (dishName    ?? '').trim().toLowerCase().replace(/\s+/g, '_'),
        (variantName ?? '').trim().toLowerCase().replace(/\s+/g, '_'),
        String(requestedServings),
        normDietary || 'any',
      ].join('__');

      // ── Cache read ─────────────────────────────────────────────────────────
      const { data: cached, error: cacheErr } = await supabase
        .from('nutrition_cache')
        .select('nutrition')
        .eq('cache_key', nutritionKey)
        .maybeSingle();

      if (!cacheErr && cached?.nutrition) {
        setNutrition(cached.nutrition as NutritionData);
        return; // served from cache — no API call
      }

      // ── API call ───────────────────────────────────────────────────────────
      const res = await fetch(`${SUPABASE_URL}/functions/v1/chef-ai`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({
          trigger_type: 'nutrition_summary', session_id: sessionId,
          recipe_steps: [], step_index: 0, stream: false,
          nutrition_request: {
            dish:          dishName,
            variant:       variantName,
            servings:      requestedServings,
            dietary_needs: dietary,
          },
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data      = await res.json();
      const nutrition = data.nutrition ?? buildDefaultNutrition();
      setNutrition(nutrition);

      // ── Cache write — fire-and-forget, non-blocking ────────────────────────
      // Use upsert so re-runs don't create duplicate rows.
      supabase.from('nutrition_cache').upsert({
        cache_key: nutritionKey,
        nutrition,
      }, { onConflict: 'cache_key' }).then(({ error }) => {
        if (error) console.warn('[nutrition] cache write failed:', error.message);
      });

    } catch {
      setNutrition(buildDefaultNutrition());
    } finally {
      setLoading(false);
    }
  }, [sessionId, dishName, variantName, requestedServings]);

  useEffect(() => { fetchNutrition(); }, [fetchNutrition]);

  const handleFeedback = useCallback(async (chip: string) => {
    const next = feedback === chip ? null : chip;
    setFeedback(next);
    if (next) {
      await logEvent('session_feedback', { session_id: sessionId, dish: dishName, feedback: next });
    }
  }, [feedback, sessionId, dishName]);

  const safeDiv   = (val: number) => requestedServings > 0 ? val / requestedServings : val;
  const scaled    = nutrition ? {
    calories:  Math.max(0, Math.round(safeDiv(nutrition.calories)  * servings)),
    protein_g: Math.max(0, Math.round(safeDiv(nutrition.protein_g) * servings * 10) / 10),
    carbs_g:   Math.max(0, Math.round(safeDiv(nutrition.carbs_g)   * servings * 10) / 10),
    fat_g:     Math.max(0, Math.round(safeDiv(nutrition.fat_g)     * servings * 10) / 10),
    fibre_g:   Math.max(0, Math.round(safeDiv(nutrition.fibre_g)   * servings * 10) / 10),
  } : null;

  const completionLabel = stepsComp === stepsTotal && stepsTotal > 0
    ? 'Nicely Cooked'
    : stepsComp > 0
    ? 'Good Effort'
    : 'Session Done';

  return (
    <View style={s.root}>
      <ScrollView
        style={s.scroll}
        contentContainerStyle={{ paddingBottom: 160 }}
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
          <View style={s.heroFade} />
          {/* Variant label at bottom of hero */}
          {variantName ? (
            <View style={[s.heroLabel, { bottom: 56 }]}>
              <Text style={s.heroLabelText}>{variantName.toUpperCase()}</Text>
            </View>
          ) : null}
        </View>

        {/* Completion card — overlaps hero */}
        <View style={[s.sheet, { paddingTop: 24 }]}>
          <View style={[s.card, s.completionCard]}>
            <View style={s.eyebrowRow}>
              <Text style={s.eyebrowSpark}>✦</Text>
              <Text style={s.eyebrow}>{completionLabel.toUpperCase()}</Text>
            </View>
            <Text style={s.completionTitle}>{dishName}</Text>
            <Text style={s.completionMeta}>
              Completed in {durationMin > 0 ? `${durationMin} min` : '–'}
              {substitutionNote ? ' · Adapted for your kitchen' : ''}
            </Text>
          </View>

          {/* Session observations */}
          <View style={[s.card, s.observationsCard]}>
            <Text style={s.sectionLabel}>SESSION SUMMARY</Text>
            {observations.map((obs, i) => (
              <View key={i} style={s.obsRow}>
                <View style={s.obsDot} />
                <Text style={s.obsText}>{obs}</Text>
              </View>
            ))}
          </View>

          {/* Nutrition */}
          <View style={s.card}>
            <View style={s.nutritionHeader}>
              <Text style={s.sectionLabel}>NUTRITION ESTIMATE</Text>
              <View style={s.servingsControl}>
                <TouchableOpacity style={s.servBtn} onPress={() => setServings(p => Math.max(1, p - 1))}>
                  <Text style={s.servBtnText}>−</Text>
                </TouchableOpacity>
                <Text style={s.servCount}>{servings}</Text>
                <TouchableOpacity style={s.servBtn} onPress={() => setServings(p => Math.min(10, p + 1))}>
                  <Text style={s.servBtnText}>+</Text>
                </TouchableOpacity>
              </View>
            </View>

            {loading ? (
              <View style={s.nutritionLoading}>
                <ActivityIndicator size="small" color={ORANGE} />
                <Text style={s.nutritionLoadingText}>Calculating…</Text>
              </View>
            ) : scaled ? (
              <>
                <View style={s.caloriesRow}>
                  <Text style={s.caloriesNum}>{scaled.calories}</Text>
                  <Text style={s.caloriesUnit}>kcal</Text>
                </View>
                <View style={s.macroRow}>
                  <MacroChip value={scaled.protein_g} unit="g" label="Protein" color="#60a5fa" />
                  <MacroChip value={scaled.carbs_g}   unit="g" label="Carbs"   color="#fbbf24" />
                  <MacroChip value={scaled.fat_g}     unit="g" label="Fat"     color="#f87171" />
                  <MacroChip value={scaled.fibre_g}   unit="g" label="Fibre"   color="#34d399" />
                </View>
              </>
            ) : null}
            <Text style={s.nutritionDisclaimer}>
              Estimates only. Actual values vary by ingredients and preparation.
            </Text>
          </View>

          {/* Feedback */}
          <Text style={s.sectionLabel}>HOW DID IT TURN OUT?</Text>
          <View style={s.feedbackRow}>
            {FEEDBACK_CHIPS.map(chip => {
              const active = feedback === chip;
              return (
                <TouchableOpacity
                  key={chip}
                  style={[s.feedbackChip, active && s.feedbackChipOn]}
                  onPress={() => handleFeedback(chip)}
                  activeOpacity={0.8}
                >
                  <Text style={[s.feedbackChipText, active && s.feedbackChipTextOn]}>{chip}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </ScrollView>

      {/* Sticky actions */}
      <View style={[s.actions, { paddingBottom: insets.bottom + 12 }]}>
        {/* Save recipe */}
        <TouchableOpacity
          style={[s.saveBtn, saved && s.saveBtnSaved]}
          onPress={() => setSaved(p => !p)}
          activeOpacity={0.9}
        >
          <Text style={[s.saveBtnText, saved && { color: ORANGE }]}>
            {saved ? 'Saved to your recipes' : 'Save Recipe'}
          </Text>
        </TouchableOpacity>

        {/* Secondary actions */}
        <View style={s.secondaryRow}>
          <TouchableOpacity
            style={s.secondaryBtn}
            onPress={() => {
              if (params.dish_id) {
                router.replace({ pathname: '/(app)/dish-variants', params: { dish_id: params.dish_id } });
              }
            }}
          >
            <Text style={s.secondaryBtnText}>Cook Again</Text>
          </TouchableOpacity>
          <View style={s.secondaryDivider} />
          <TouchableOpacity
            style={s.secondaryBtn}
            onPress={() => router.replace('/(app)' as any)}
          >
            <Text style={s.secondaryBtnText}>Home</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

function MacroChip({ value, unit, label, color }: {
  value: number; unit: string; label: string; color: string;
}) {
  return (
    <View style={s.macroChip}>
      <Text style={[s.macroValue, { color }]}>
        {isNaN(value) ? '—' : value}
        <Text style={s.macroUnit}>{unit}</Text>
      </Text>
      <Text style={s.macroLabel}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  root:  { flex: 1, backgroundColor: BG },
  scroll:{ flex: 1 },

  // Hero
  hero:      { position: 'relative', overflow: 'hidden' },
  heroFade:  { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(14,15,18,0.4)' },
  heroLabel: { position: 'absolute', left: 20 },
  heroLabelText: { fontSize: 11, fontWeight: '700', color: 'rgba(255,255,255,0.3)', letterSpacing: 2.5 },

  // Sheet
  sheet: { marginTop: -32, backgroundColor: BG, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20 },

  // Cards
  card:            { backgroundColor: CARD, borderRadius: 20, borderWidth: 1, borderColor: BORDER, padding: 16, marginBottom: 14 },
  completionCard:  { borderColor: 'rgba(255,138,61,0.12)', backgroundColor: 'rgba(255,138,61,0.04)', boxShadow: '0 0 24px rgba(255,138,61,0.06)' } as any,
  observationsCard:{ borderColor: 'rgba(255,138,61,0.15)' },

  eyebrowRow:    { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  eyebrowSpark:  { color: ORANGE, fontSize: 13 },
  eyebrow:       { fontSize: 11, fontWeight: '700', color: 'rgba(255,138,61,0.75)', letterSpacing: 2.5 },
  completionTitle:{ fontSize: 24, fontWeight: '800', color: TEXT, letterSpacing: -0.3, marginBottom: 4 },
  completionMeta: { fontSize: 13, color: 'rgba(255,255,255,0.38)', fontWeight: '500' },

  sectionLabel:  { fontSize: 11, fontWeight: '700', color: 'rgba(255,138,61,0.7)', letterSpacing: 1.5, marginBottom: 12 },

  obsRow:  { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 8 },
  obsDot:  { width: 5, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,138,61,0.5)', marginTop: 6, flexShrink: 0 },
  obsText: { color: 'rgba(255,255,255,0.55)', fontSize: 13, lineHeight: 20, flex: 1 },

  // Nutrition
  nutritionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  servingsControl: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  servBtn:         { width: 26, height: 26, backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  servBtnText:     { color: TEXT, fontSize: 16, lineHeight: 20 },
  servCount:       { color: ORANGE, fontSize: 14, fontWeight: '700', minWidth: 20, textAlign: 'center' },
  nutritionLoading:    { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 16, justifyContent: 'center' },
  nutritionLoadingText:{ color: TEXT_DIM, fontSize: 13 },
  caloriesRow:     { flexDirection: 'row', alignItems: 'baseline', gap: 6, marginBottom: 14 },
  caloriesNum:     { fontSize: 38, fontWeight: '700', color: TEXT },
  caloriesUnit:    { fontSize: 14, color: TEXT_DIM },
  macroRow:        { flexDirection: 'row', gap: 8, marginBottom: 12 },
  macroChip:       { flex: 1, backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 10, padding: 10, alignItems: 'center' },
  macroValue:      { fontSize: 18, fontWeight: '700' },
  macroUnit:       { fontSize: 11, fontWeight: '400' },
  macroLabel:      { fontSize: 11, color: 'rgba(255,255,255,0.4)', marginTop: 2 },
  nutritionDisclaimer: { fontSize: 11, color: 'rgba(255,255,255,0.2)', lineHeight: 16 },

  // Feedback
  feedbackRow:       { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 20 },
  feedbackChip:      { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.04)', borderWidth: 1, borderColor: BORDER },
  feedbackChipOn:    { backgroundColor: ORANGE_BG, borderColor: ORANGE_BD },
  feedbackChipText:  { color: 'rgba(255,255,255,0.45)', fontSize: 13, fontWeight: '500' },
  feedbackChipTextOn:{ color: ORANGE },

  // Actions
  actions:      { position: 'absolute', bottom: 0, left: 0, right: 0, paddingHorizontal: 20, paddingTop: 16, backgroundColor: 'rgba(14,15,18,0.97)', borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.05)' },
  saveBtn:      { backgroundColor: ORANGE_D, borderRadius: 20, paddingVertical: 15, alignItems: 'center', justifyContent: 'center', marginBottom: 14, shadowColor: ORANGE, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.25, shadowRadius: 16, elevation: 6 },
  saveBtnSaved: { backgroundColor: ORANGE_BG, borderWidth: 1, borderColor: ORANGE_BD },
  saveBtnText:  { color: BG, fontSize: 15, fontWeight: '700' },
  secondaryRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 24 },
  secondaryBtn: { paddingVertical: 6 },
  secondaryBtnText: { color: 'rgba(255,255,255,0.38)', fontSize: 14, fontWeight: '500' },
  secondaryDivider: { width: 1, height: 14, backgroundColor: 'rgba(255,255,255,0.12)' },
});