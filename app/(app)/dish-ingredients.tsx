// app/(app)/dish-ingredients.tsx
// Shown between dish-variants and cooking-session.
// Makes one pre_session API call — gets ingredient list scaled to servings.
// User reviews ingredients, marks missing ones, picks substitutes.
// Tapping "Start cooking" stores substitution notes and navigates to cooking-session.
//
// Session counter: NOT touched here. try_start_session fires inside cooking-session.
// Rate limit: applies (prevents abuse), but pre_session bypasses session counter.

import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator, Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '../../src/services/supabase';
import { useSessionStore } from '../../src/stores/sessionStore';
import { useUserStore } from '../../src/stores/userStore';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Ingredient {
  name: string;
  quantity: string;       // already scaled to servings by Claude
  essential: boolean;     // false = dish works with a substitute
  substitutes: string[];  // practical alternatives
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function DishIngredientsScreen() {
  const router = useRouter();
  const { profile } = useUserStore();
  const selectedVariant  = useSessionStore(s => s.selectedVariant);
  const servings         = useSessionStore(s => s.servings);

  const [ingredients, setIngredients]   = useState<Ingredient[]>([]);
  const [loading, setLoading]           = useState(true);
  const [loadError, setLoadError]       = useState(false);
  // Ingredient names the user has marked as "I don't have this"
  const [missingSet, setMissingSet]     = useState<Set<string>>(new Set());
  // Which ingredient's substitute list is expanded
  const [expandedSub, setExpandedSub]   = useState<string | null>(null);
  // Chosen substitutes: { "original name": "substitute text" }
  const [selectedSubs, setSelectedSubs] = useState<Record<string, string>>({});

  const abortRef = useRef<AbortController | null>(null);

  // ─── Load ingredients from Claude ─────────────────────────────────────────

  useEffect(() => {
    if (!selectedVariant) {
      // Should never happen — dish-variants always sets this first
      router.back();
      return;
    }
    fetchIngredients();
    return () => { abortRef.current?.abort(); };
  }, []);

  const fetchIngredients = useCallback(async () => {
    setLoading(true);
    setLoadError(false);

    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) { router.replace('/(auth)/login'); return; }

      abortRef.current = new AbortController();

      const res = await fetch(
        `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/chef-ai`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({
            trigger_type:     'pre_session',
            stream:           false,
            session_id:       null,
            session_history:  [],
            recipe_steps:     [],
            step_index:       0,
            pre_session_request: {
              dish:          selectedVariant!.label,
              variant:       selectedVariant!.variantId,
              region:        selectedVariant!.region,
              servings,
              dietary_needs: profile?.dietary_needs ?? '',
            },
          }),
          signal: abortRef.current.signal,
        }
      );

      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();

      if (Array.isArray(data.ingredients) && data.ingredients.length > 0) {
        setIngredients(data.ingredients as Ingredient[]);
      } else {
        // Claude returned no ingredients — skip straight to cooking
        console.warn('pre_session returned no ingredients — skipping to cooking-session');
        router.replace('/(app)/cooking-session');
      }
    } catch (err: any) {
      if (err.name === 'AbortError') return;
      console.warn('dish-ingredients fetch failed:', err);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [selectedVariant, servings, profile, router]);

  // ─── Toggle missing ────────────────────────────────────────────────────────

  const toggleMissing = useCallback((name: string) => {
    setMissingSet(prev => {
      const next = new Set(prev);
      if (next.has(name)) {
        next.delete(name);
        // Clear any chosen substitute when marking as "have it"
        setSelectedSubs(subs => { const { [name]: _, ...rest } = subs; return rest; });
        setExpandedSub(e => e === name ? null : e);
      } else {
        next.add(name);
        // Auto-expand substitutes when marking as missing
        setExpandedSub(name);
      }
      return next;
    });
  }, []);

  // ─── Choose substitute ─────────────────────────────────────────────────────

  const chooseSubstitute = useCallback((ingredientName: string, sub: string) => {
    setSelectedSubs(prev => ({ ...prev, [ingredientName]: sub }));
    setExpandedSub(null);
  }, []);

  // ─── Start cooking ─────────────────────────────────────────────────────────

  const handleStartCooking = useCallback(() => {
    // Essential ingredients missing with no substitute selected
    const blockers = ingredients.filter(ing =>
      ing.essential &&
      missingSet.has(ing.name) &&
      !selectedSubs[ing.name]
    );

    if (blockers.length > 0) {
      Alert.alert(
        'Missing key ingredients',
        `${blockers.map(b => b.name).join(', ')} ${blockers.length === 1 ? 'is' : 'are'} ` +
        `essential. ChefAI will still guide you, but the dish may turn out differently.`,
        [
          { text: 'Go back', style: 'cancel' },
          { text: 'Start anyway', onPress: navigateToSession },
        ]
      );
      return;
    }
    navigateToSession();
  }, [ingredients, missingSet, selectedSubs]);

  const navigateToSession = useCallback(() => {
    // Build substitution note — Claude reads this to adjust guidance
    const note = Object.entries(selectedSubs)
      .map(([orig, sub]) => `${orig} → ${sub}`)
      .join('; ');
    useSessionStore.getState().setSubstitutionNote(note || null);
    router.push('/(app)/cooking-session');
  }, [selectedSubs, router]);

  // ─── Computed ─────────────────────────────────────────────────────────────

  const missingCount          = missingSet.size;
  const essentialMissingCount = ingredients.filter(
    ing => ing.essential && missingSet.has(ing.name)
  ).length;

  // ─── States ───────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#fff" />
        <Text style={styles.loadingText}>
          Getting ingredients for {servings} {servings === 1 ? 'person' : 'people'}...
        </Text>
      </View>
    );
  }

  if (loadError) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorEmoji}>⚠</Text>
        <Text style={styles.errorTitle}>Could not load ingredients</Text>
        <Text style={styles.errorBody}>Check your connection and try again.</Text>
        <TouchableOpacity style={styles.retryBtn} onPress={fetchIngredients}>
          <Text style={styles.retryBtnText}>Try again</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.skipBtn}
          onPress={() => router.push('/(app)/cooking-session')}
        >
          <Text style={styles.skipBtnText}>Skip — start cooking</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >

        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.dishName}>{selectedVariant?.label}</Text>
          <Text style={styles.servingsNote}>
            For {servings} {servings === 1 ? 'person' : 'people'}
          </Text>
          <Text style={styles.instruction}>
            Tap anything you don't have — we'll find a replacement.
          </Text>
        </View>

        {/* Missing summary */}
        {missingCount > 0 && (
          <View style={[
            styles.summaryBanner,
            essentialMissingCount > 0 ? styles.bannerWarn : styles.bannerOk,
          ]}>
            <Text style={[
              styles.summaryText,
              essentialMissingCount > 0 ? styles.summaryTextWarn : styles.summaryTextOk,
            ]}>
              {missingCount} missing
              {essentialMissingCount > 0
                ? ` — ${essentialMissingCount} essential, pick a substitute below`
                : ' — all substitutable'}
            </Text>
          </View>
        )}

        {/* Ingredient list */}
        <View style={styles.list}>
          {ingredients.map((ing, i) => {
            const isMissing  = missingSet.has(ing.name);
            const isExpanded = expandedSub === ing.name;
            const chosenSub  = selectedSubs[ing.name];

            return (
              <View key={i}>

                {/* Main ingredient row */}
                <TouchableOpacity
                  style={[styles.row, isMissing && styles.rowMissing]}
                  onPress={() => toggleMissing(ing.name)}
                  activeOpacity={0.75}
                >
                  <View style={[
                    styles.dot,
                    isMissing ? styles.dotMissing : styles.dotHave,
                  ]} />

                  <View style={styles.rowInfo}>
                    <View style={styles.rowNameRow}>
                      <Text style={[
                        styles.ingName,
                        isMissing && styles.ingNameMissing,
                      ]}>
                        {chosenSub ?? ing.name}
                      </Text>
                      {chosenSub && (
                        <View style={styles.subBadge}>
                          <Text style={styles.subBadgeText}>sub</Text>
                        </View>
                      )}
                    </View>
                    <Text style={styles.ingQty}>{ing.quantity}</Text>
                  </View>

                  <View style={styles.rowRight}>
                    {!ing.essential && (
                      <Text style={styles.optTag}>Optional</Text>
                    )}
                    {isMissing && ing.substitutes.length > 0 && (
                      <Text style={styles.subHint}>
                        {isExpanded ? '▲' : '▼'} swap
                      </Text>
                    )}
                    <Text style={[
                      styles.check,
                      isMissing ? styles.checkMissing : styles.checkHave,
                    ]}>
                      {isMissing ? '✗' : '✓'}
                    </Text>
                  </View>
                </TouchableOpacity>

                {/* Substitutes panel */}
                {isMissing && isExpanded && ing.substitutes.length > 0 && (
                  <View style={styles.subsPanel}>
                    <Text style={styles.subsPanelTitle}>Use instead:</Text>
                    {ing.substitutes.map((sub, si) => (
                      <TouchableOpacity
                        key={si}
                        style={[
                          styles.subOption,
                          chosenSub === sub && styles.subOptionActive,
                        ]}
                        onPress={() => chooseSubstitute(ing.name, sub)}
                      >
                        <Text style={[
                          styles.subOptionText,
                          chosenSub === sub && styles.subOptionTextActive,
                        ]}>
                          {sub}
                        </Text>
                        {chosenSub === sub && (
                          <Text style={styles.subOptionCheck}>✓</Text>
                        )}
                      </TouchableOpacity>
                    ))}
                    <TouchableOpacity
                      style={styles.noSubOption}
                      onPress={() => {
                        setExpandedSub(null);
                        setSelectedSubs(prev => {
                          const { [ing.name]: _, ...rest } = prev;
                          return rest;
                        });
                      }}
                    >
                      <Text style={styles.noSubText}>I'll manage without it</Text>
                    </TouchableOpacity>
                  </View>
                )}

                {/* Essential with no substitutes */}
                {isMissing && ing.essential && ing.substitutes.length === 0 && (
                  <View style={styles.noSubsNote}>
                    <Text style={styles.noSubsNoteText}>
                      Essential — no direct substitute. ChefAI will guide you.
                    </Text>
                  </View>
                )}

              </View>
            );
          })}
        </View>

        <View style={{ height: 100 }} />
      </ScrollView>

      {/* Fixed bottom start button */}
      <View style={styles.startBar}>
        <TouchableOpacity style={styles.startBtn} onPress={handleStartCooking}>
          <Text style={styles.startBtnText}>
            {missingCount === 0
              ? "Got everything — let's cook →"
              : `Start with ${missingCount} substitution${missingCount !== 1 ? 's' : ''} →`}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f0f0f' },
  content:   { padding: 20 },

  center:       { flex: 1, backgroundColor: '#0f0f0f', alignItems: 'center', justifyContent: 'center', padding: 32 },
  loadingText:  { color: '#888', fontSize: 14, marginTop: 16, textAlign: 'center' },
  errorEmoji:   { fontSize: 36, marginBottom: 12 },
  errorTitle:   { color: '#fff', fontSize: 16, fontWeight: '600', marginBottom: 6 },
  errorBody:    { color: '#888', fontSize: 13, marginBottom: 24, textAlign: 'center' },
  retryBtn:     { backgroundColor: '#222', borderRadius: 10, paddingVertical: 12, paddingHorizontal: 28, marginBottom: 12, borderWidth: 1, borderColor: '#333' },
  retryBtnText: { color: '#fff', fontSize: 14, fontWeight: '500' },
  skipBtn:      { paddingVertical: 10 },
  skipBtnText:  { color: '#555', fontSize: 13 },

  header:       { marginBottom: 16 },
  dishName:     { fontSize: 20, fontWeight: '700', color: '#fff', marginBottom: 4 },
  servingsNote: { fontSize: 13, color: '#60a5fa', marginBottom: 6 },
  instruction:  { fontSize: 13, color: '#666', lineHeight: 20 },

  summaryBanner:    { borderRadius: 10, padding: 12, marginBottom: 16 },
  bannerWarn:       { backgroundColor: '#1a0e00', borderWidth: 1, borderColor: '#3a2200' },
  bannerOk:         { backgroundColor: '#0a1a0a', borderWidth: 1, borderColor: '#1a3a1a' },
  summaryText:      { fontSize: 13, fontWeight: '500' },
  summaryTextWarn:  { color: '#fbbf24' },
  summaryTextOk:    { color: '#34d399' },

  list: { gap: 2 },

  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: '#161616', borderRadius: 10, borderWidth: 1,
    borderColor: '#222', padding: 14, marginBottom: 2,
  },
  rowMissing: { borderColor: '#3a2200', backgroundColor: '#110d00' },

  dot:        { width: 8, height: 8, borderRadius: 4, flexShrink: 0 },
  dotHave:    { backgroundColor: '#34d399' },
  dotMissing: { backgroundColor: '#f87171' },

  rowInfo:    { flex: 1 },
  rowNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 },
  ingName:    { fontSize: 14, fontWeight: '500', color: '#fff' },
  ingNameMissing: { color: '#888' },
  ingQty:     { fontSize: 12, color: '#555' },

  subBadge:     { backgroundColor: '#2a1a4a', borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1 },
  subBadgeText: { fontSize: 10, color: '#a78bfa', fontWeight: '600' },

  rowRight: { alignItems: 'flex-end', gap: 2 },
  optTag:   { fontSize: 10, color: '#555', fontStyle: 'italic' },
  subHint:  { fontSize: 11, color: '#60a5fa' },
  check:    { fontSize: 14, fontWeight: '700' },
  checkHave:   { color: '#34d399' },
  checkMissing:{ color: '#f87171' },

  subsPanel:      { backgroundColor: '#0f0f0f', borderWidth: 1, borderColor: '#2a2a2a', borderRadius: 10, padding: 12, marginBottom: 2, gap: 6 },
  subsPanelTitle: { fontSize: 11, color: '#666', fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 },

  subOption:       { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#161616', borderRadius: 8, borderWidth: 1, borderColor: '#222', padding: 12 },
  subOptionActive: { borderColor: '#4f46e5', backgroundColor: '#1a1635' },
  subOptionText:   { color: '#aaa', fontSize: 13, flex: 1 },
  subOptionTextActive: { color: '#a78bfa' },
  subOptionCheck:  { color: '#a78bfa', fontSize: 14, fontWeight: '700' },

  noSubOption: { paddingVertical: 8, alignItems: 'center' },
  noSubText:   { color: '#555', fontSize: 12 },

  noSubsNote:     { backgroundColor: '#1a0000', borderWidth: 1, borderColor: '#3a0000', borderRadius: 8, padding: 10, marginBottom: 2 },
  noSubsNoteText: { color: '#f87171', fontSize: 12, lineHeight: 18 },

  startBar:    { padding: 16, paddingBottom: 36, borderTopWidth: 1, borderTopColor: '#1a1a1a', backgroundColor: '#0f0f0f' },
  startBtn:    { backgroundColor: '#fff', borderRadius: 14, paddingVertical: 16, alignItems: 'center' },
  startBtnText:{ color: '#000', fontSize: 15, fontWeight: '700' },
});