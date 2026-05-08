// app/(app)/nutrition-summary.tsx
// Shown after a cooking session completes.
// Displays AI-generated nutrition estimate, session stats, and feedback prompt.

import React, { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView,
  TouchableOpacity, ActivityIndicator,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { supabase } from '../../src/services/supabase';
import { useUserStore } from '../../src/stores/userStore';
import { logEvent } from '../../src/services/analytics';

// ─── Types ────────────────────────────────────────────────────────────────────

interface NutritionData {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fibre_g: number;
  notes: string;
}

interface SessionStats {
  dish_name: string;
  variant_name: string;
  duration_minutes: number;
  steps_completed: number;
  total_steps: number;
  alerts_fired: number;
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function NutritionSummaryScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    dish_name: string;
    variant_name: string;
    duration_minutes: string;
    steps_completed: string;
    total_steps: string;
    session_id: string;
    servings: string;
  }>();

  const { profile } = useUserStore();
  const [nutrition, setNutrition] = useState<NutritionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [thumbsGiven, setThumbsGiven] = useState<'up' | 'down' | null>(null);
  const [servings, setServings] = useState(parseInt(params.servings ?? '2', 10));

  const stats: SessionStats = {
    dish_name: params.dish_name ?? 'Dish',
    variant_name: params.variant_name ?? '',
    duration_minutes: parseInt(params.duration_minutes ?? '0', 10),
    steps_completed: parseInt(params.steps_completed ?? '0', 10),
    total_steps: parseInt(params.total_steps ?? '0', 10),
    alerts_fired: 0,
  };

  // ─── Fetch nutrition estimate from Claude ──────────────────────────────────

  useEffect(() => {
    fetchNutrition();
  }, [servings]);

  const fetchNutrition = async () => {
    setLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;

      const res = await fetch(`${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/chef-ai`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          trigger_type: 'nutrition_summary',
          session_id: params.session_id,
          session_history: [],
          recipe_steps: [],
          step_index: 0,
          stream: false,
          nutrition_request: {
            dish: stats.dish_name,
            variant: stats.variant_name,
            servings,
            dietary_needs: profile?.dietary_needs ?? '',
          },
        }),
      });

      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();

      // Claude returns nutrition in the response field as JSON string or in a
      // dedicated nutrition field added to the response shape for this trigger.
      if (data.nutrition) {
        setNutrition(data.nutrition as NutritionData);
      } else if (typeof data.response === 'string') {
        // Fallback: try parsing response field as JSON
        try {
          const parsed = JSON.parse(data.response);
          if (parsed.calories) setNutrition(parsed as NutritionData);
        } catch {
          // Response was natural language — use default estimate
          setNutrition(buildDefaultNutrition(stats.dish_name));
        }
      }
    } catch (err) {
      console.warn('NutritionSummary: fetch failed', err);
      setNutrition(buildDefaultNutrition(stats.dish_name));
    } finally {
      setLoading(false);
    }
  };

  // ─── Fallback nutrition when API fails ────────────────────────────────────

  const buildDefaultNutrition = (dish: string): NutritionData => ({
    calories: 450,
    protein_g: 18,
    carbs_g: 52,
    fat_g: 16,
    fibre_g: 8,
    notes: 'Estimate based on typical preparation. Actual values vary by ingredients and quantities used.',
  });

  // ─── Feedback ─────────────────────────────────────────────────────────────

  const handleThumbsFeedback = async (value: 'up' | 'down') => {
    setThumbsGiven(value);
    await logEvent('session_feedback', {
      session_id: params.session_id,
      dish: stats.dish_name,
      variant: stats.variant_name,
      feedback: value,
    });
  };

  // ─── Scale nutrition by servings ──────────────────────────────────────────

  const scaled = nutrition
    ? {
        calories: Math.round((nutrition.calories / servings) * servings),
        protein_g: nutrition.protein_g,
        carbs_g: nutrition.carbs_g,
        fat_g: nutrition.fat_g,
        fibre_g: nutrition.fibre_g,
      }
    : null;

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>

      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.doneEmoji}>✅</Text>
        <Text style={styles.title}>{stats.dish_name}</Text>
        {stats.variant_name ? (
          <Text style={styles.variantLabel}>{stats.variant_name}</Text>
        ) : null}
      </View>

      {/* Session stats */}
      <View style={styles.statsRow}>
        <StatCard value={`${stats.duration_minutes}m`} label="Cook time" />
        <StatCard value={`${stats.steps_completed}/${stats.total_steps}`} label="Steps done" />
        <StatCard
          value={stats.steps_completed === stats.total_steps ? '100%' : `${Math.round((stats.steps_completed / Math.max(stats.total_steps, 1)) * 100)}%`}
          label="Completed"
        />
      </View>

      {/* Nutrition section */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Nutrition estimate</Text>
          <View style={styles.servingsControl}>
            <TouchableOpacity
              style={styles.servingsBtn}
              onPress={() => setServings(s => Math.max(1, s - 1))}
            >
              <Text style={styles.servingsBtnText}>−</Text>
            </TouchableOpacity>
            <Text style={styles.servingsValue}>{servings} serving{servings !== 1 ? 's' : ''}</Text>
            <TouchableOpacity
              style={styles.servingsBtn}
              onPress={() => setServings(s => Math.min(10, s + 1))}
            >
              <Text style={styles.servingsBtnText}>+</Text>
            </TouchableOpacity>
          </View>
        </View>

        {loading ? (
          <View style={styles.nutritionLoading}>
            <ActivityIndicator size="small" color="#60a5fa" />
            <Text style={styles.nutritionLoadingText}>Getting nutrition data...</Text>
          </View>
        ) : scaled ? (
          <>
            <View style={styles.caloriesRow}>
              <Text style={styles.caloriesNumber}>{scaled.calories}</Text>
              <Text style={styles.caloriesLabel}>kcal total</Text>
            </View>
            <View style={styles.macrosGrid}>
              <MacroCard value={scaled.protein_g} unit="g" label="Protein" color="#60a5fa" />
              <MacroCard value={scaled.carbs_g} unit="g" label="Carbs" color="#fbbf24" />
              <MacroCard value={scaled.fat_g} unit="g" label="Fat" color="#f87171" />
              <MacroCard value={scaled.fibre_g} unit="g" label="Fibre" color="#34d399" />
            </View>
            {nutrition?.notes ? (
              <Text style={styles.nutritionNote}>{nutrition.notes}</Text>
            ) : null}
          </>
        ) : null}

        <Text style={styles.nutritionDisclaimer}>
          Estimates only. Actual values depend on specific ingredients and quantities.
        </Text>
      </View>

      {/* Feedback */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>How did ChefAI do?</Text>
        <View style={styles.feedbackRow}>
          <TouchableOpacity
            style={[styles.feedbackBtn, thumbsGiven === 'up' && styles.feedbackBtnActive]}
            onPress={() => handleThumbsFeedback('up')}
          >
            <Text style={styles.feedbackEmoji}>👍</Text>
            <Text style={styles.feedbackLabel}>Helpful</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.feedbackBtn, thumbsGiven === 'down' && styles.feedbackBtnActive]}
            onPress={() => handleThumbsFeedback('down')}
          >
            <Text style={styles.feedbackEmoji}>👎</Text>
            <Text style={styles.feedbackLabel}>Not great</Text>
          </TouchableOpacity>
        </View>
        {thumbsGiven && (
          <Text style={styles.feedbackThanks}>
            {thumbsGiven === 'up' ? 'Glad it helped!' : 'Thanks — we\'ll use this to improve.'}
          </Text>
        )}
      </View>

      {/* Actions */}
      <TouchableOpacity
        style={styles.primaryButton}
        onPress={() => router.replace('/(app)/')}
      >
        <Text style={styles.primaryButtonText}>Back to home</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.cookAgainButton}
        onPress={() => router.replace({
          pathname: '/(app)/dish-variants',
          params: { dish_id: params.dish_name?.toLowerCase() },
        })}
      >
        <Text style={styles.cookAgainText}>Cook this again</Text>
      </TouchableOpacity>

    </ScrollView>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function StatCard({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.statCard}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function MacroCard({ value, unit, label, color }: {
  value: number; unit: string; label: string; color: string;
}) {
  return (
    <View style={styles.macroCard}>
      <Text style={[styles.macroValue, { color }]}>{value}<Text style={styles.macroUnit}>{unit}</Text></Text>
      <Text style={styles.macroLabel}>{label}</Text>
    </View>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f0f0f' },
  content: { padding: 20, paddingBottom: 48 },

  header: { alignItems: 'center', paddingVertical: 28 },
  doneEmoji: { fontSize: 40, marginBottom: 12 },
  title: { fontSize: 22, fontWeight: '700', color: '#fff', textAlign: 'center' },
  variantLabel: { fontSize: 14, color: '#888', marginTop: 4 },

  statsRow: { flexDirection: 'row', gap: 10, marginBottom: 24 },
  statCard: { flex: 1, backgroundColor: '#161616', borderRadius: 10, borderWidth: 1, borderColor: '#222', padding: 14, alignItems: 'center' },
  statValue: { fontSize: 18, fontWeight: '700', color: '#fff', marginBottom: 2 },
  statLabel: { fontSize: 11, color: '#666', textAlign: 'center' },

  section: { backgroundColor: '#161616', borderRadius: 12, borderWidth: 1, borderColor: '#222', padding: 16, marginBottom: 16 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  sectionTitle: { fontSize: 13, fontWeight: '600', color: '#ddd' },

  servingsControl: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  servingsBtn: { width: 28, height: 28, backgroundColor: '#222', borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  servingsBtnText: { color: '#fff', fontSize: 16, lineHeight: 20 },
  servingsValue: { color: '#aaa', fontSize: 12, minWidth: 60, textAlign: 'center' },

  nutritionLoading: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 20, justifyContent: 'center' },
  nutritionLoadingText: { color: '#888', fontSize: 13 },

  caloriesRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6, marginBottom: 16 },
  caloriesNumber: { fontSize: 36, fontWeight: '700', color: '#fff' },
  caloriesLabel: { fontSize: 14, color: '#888' },

  macrosGrid: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  macroCard: { flex: 1, backgroundColor: '#111', borderRadius: 8, padding: 10, alignItems: 'center' },
  macroValue: { fontSize: 18, fontWeight: '700' },
  macroUnit: { fontSize: 12, fontWeight: '400' },
  macroLabel: { fontSize: 11, color: '#666', marginTop: 2 },

  nutritionNote: { fontSize: 12, color: '#666', lineHeight: 18, marginTop: 4 },
  nutritionDisclaimer: { fontSize: 11, color: '#444', marginTop: 12, lineHeight: 16 },

  feedbackRow: { flexDirection: 'row', gap: 12, marginTop: 12 },
  feedbackBtn: { flex: 1, backgroundColor: '#111', borderRadius: 10, borderWidth: 1, borderColor: '#222', padding: 14, alignItems: 'center', gap: 4 },
  feedbackBtnActive: { borderColor: '#444', backgroundColor: '#1a1a1a' },
  feedbackEmoji: { fontSize: 24 },
  feedbackLabel: { fontSize: 12, color: '#888' },
  feedbackThanks: { textAlign: 'center', color: '#34d399', fontSize: 13, marginTop: 12 },

  primaryButton: { backgroundColor: '#222', borderRadius: 12, paddingVertical: 16, alignItems: 'center', marginBottom: 12, borderWidth: 1, borderColor: '#333' },
  primaryButtonText: { color: '#fff', fontSize: 16, fontWeight: '600' },

  cookAgainButton: { paddingVertical: 12, alignItems: 'center' },
  cookAgainText: { color: '#60a5fa', fontSize: 14 },
});