// app/(app)/recipe-input.tsx
// Allows users to enter a custom recipe (URL or paste text).
// Claude parses it into structured steps at session_start.
// The parsed steps are stored in the recipes table and used like any other session.

import React, { useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, TextInput, TouchableOpacity,
  ScrollView, ActivityIndicator, Alert, KeyboardAvoidingView, Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '../../src/services/supabase';
import { useUserStore } from '../../src/stores/userStore';
import { useSessionStore } from '../../src/stores/sessionStore';

// ─── Types ────────────────────────────────────────────────────────────────────

type InputMode = 'url' | 'text';

// ─── Component ────────────────────────────────────────────────────────────────

export default function RecipeInputScreen() {
  const router = useRouter();
  const { profile } = useUserStore();

  const [mode, setMode] = useState<InputMode>('text');
  const [url, setUrl] = useState('');
  const [recipeText, setRecipeText] = useState('');
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);

  // ─── Validation ─────────────────────────────────────────────────────────────

  const isValid = useCallback((): boolean => {
    if (!title.trim()) return false;
    if (mode === 'url') return url.trim().startsWith('http');
    if (mode === 'text') return recipeText.trim().length > 20;
    return false;
  }, [mode, url, recipeText, title]);

  // ─── Save recipe and start session ──────────────────────────────────────────

  const handleStartCooking = useCallback(async () => {
    if (!isValid()) {
      Alert.alert(
        'Missing info',
        mode === 'url'
          ? 'Enter a valid recipe URL and a title.'
          : 'Enter your recipe text (at least a few lines) and a title.'
      );
      return;
    }

    setSaving(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Not authenticated');

      // Save recipe to DB — steps are empty here, Claude fills them at session_start
      const { data: recipe, error } = await supabase
        .from('recipes')
        .insert({
          user_id: user.id,
          title: title.trim(),
          steps: [], // Claude generates these at session_start from source_url or raw_text
          source_url: mode === 'url' ? url.trim() : null,
        })
        .select('id')
        .single();

      if (error || !recipe) throw error ?? new Error('Failed to save recipe');

      // Store custom recipe context in session store so cooking-session.tsx
      // can inject it into the session_start payload
      useSessionStore.getState().setCustomRecipe({
        recipe_id: recipe.id,
        title: title.trim(),
        source_url: mode === 'url' ? url.trim() : null,
        raw_text: mode === 'text' ? recipeText.trim() : null,
      });

      // Navigate to cooking session — session_start will include the recipe context
      router.push('/(app)/cooking-session');

    } catch (err: any) {
      console.error('RecipeInput: save failed', err);
      Alert.alert('Could not save recipe', err.message ?? 'Please try again.');
    } finally {
      setSaving(false);
    }
  }, [isValid, mode, url, recipeText, title, router]);

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">

        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.title}>Your own recipe</Text>
          <Text style={styles.subtitle}>
            Paste a recipe URL or type it out. ChefAI will guide you through it step by step, watching as you cook.
          </Text>
        </View>

        {/* Recipe title */}
        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>Recipe name</Text>
          <TextInput
            style={styles.textInput}
            value={title}
            onChangeText={setTitle}
            placeholder="e.g. Grandma's Butter Chicken"
            placeholderTextColor="#444"
            returnKeyType="next"
            maxLength={80}
          />
        </View>

        {/* Mode toggle */}
        <View style={styles.modeToggle}>
          <TouchableOpacity
            style={[styles.modeBtn, mode === 'text' && styles.modeBtnActive]}
            onPress={() => setMode('text')}
          >
            <Text style={[styles.modeBtnText, mode === 'text' && styles.modeBtnTextActive]}>
              Type / paste
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.modeBtn, mode === 'url' && styles.modeBtnActive]}
            onPress={() => setMode('url')}
          >
            <Text style={[styles.modeBtnText, mode === 'url' && styles.modeBtnTextActive]}>
              From URL
            </Text>
          </TouchableOpacity>
        </View>

        {/* Input area */}
        {mode === 'url' ? (
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Recipe URL</Text>
            <TextInput
              style={styles.textInput}
              value={url}
              onChangeText={setUrl}
              placeholder="https://..."
              placeholderTextColor="#444"
              keyboardType="url"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="done"
            />
            <Text style={styles.fieldHint}>
              Works with most recipe sites. ChefAI will read the steps from the page.
            </Text>
          </View>
        ) : (
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Recipe text</Text>
            <TextInput
              style={[styles.textInput, styles.textArea]}
              value={recipeText}
              onChangeText={setRecipeText}
              placeholder={'Paste your recipe here — ingredients, steps, anything.\n\nExample:\n1 cup basmati rice\n2 cups water\n\n1. Rinse the rice...\n2. Boil the water...'}
              placeholderTextColor="#444"
              multiline
              numberOfLines={12}
              textAlignVertical="top"
              returnKeyType="default"
            />
            <Text style={styles.charCount}>{recipeText.length} characters</Text>
          </View>
        )}

        {/* How it works */}
        <View style={styles.infoBox}>
          <Text style={styles.infoTitle}>How this works</Text>
          <Text style={styles.infoText}>
            When you start cooking, ChefAI reads your recipe and breaks it into steps. It then watches the food through your camera and guides you through each one — same as with any built-in dish.
          </Text>
        </View>

        {/* Warning for URL mode */}
        {mode === 'url' && (
          <View style={styles.warnBox}>
            <Text style={styles.warnText}>
              ChefAI will interpret the recipe steps — complex or ambiguous recipes may need some clarification during cooking.
            </Text>
          </View>
        )}

        {/* Action buttons */}
        <TouchableOpacity
          style={[styles.startButton, !isValid() && styles.startButtonDisabled]}
          onPress={handleStartCooking}
          disabled={!isValid() || saving}
        >
          {saving ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={styles.startButtonText}>Start cooking →</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity style={styles.cancelButton} onPress={() => router.back()}>
          <Text style={styles.cancelText}>Cancel</Text>
        </TouchableOpacity>

      </ScrollView>
    </KeyboardAvoidingView>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f0f0f' },
  content: { padding: 20, paddingBottom: 48 },

  header: { paddingVertical: 24 },
  title: { fontSize: 22, fontWeight: '700', color: '#fff', marginBottom: 8 },
  subtitle: { fontSize: 14, color: '#888', lineHeight: 22 },

  fieldGroup: { marginBottom: 20 },
  fieldLabel: { fontSize: 12, fontWeight: '600', color: '#888', marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 },
  textInput: {
    backgroundColor: '#161616',
    borderWidth: 1,
    borderColor: '#222',
    borderRadius: 10,
    padding: 14,
    color: '#fff',
    fontSize: 14,
    lineHeight: 20,
  },
  textArea: { minHeight: 200, lineHeight: 22 },
  charCount: { fontSize: 11, color: '#444', marginTop: 6, textAlign: 'right' },
  fieldHint: { fontSize: 12, color: '#555', marginTop: 8, lineHeight: 18 },

  modeToggle: { flexDirection: 'row', gap: 8, marginBottom: 20, backgroundColor: '#161616', borderRadius: 10, padding: 4 },
  modeBtn: { flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: 'center' },
  modeBtnActive: { backgroundColor: '#222' },
  modeBtnText: { fontSize: 13, color: '#666', fontWeight: '500' },
  modeBtnTextActive: { color: '#fff' },

  infoBox: { backgroundColor: '#001a2d', borderWidth: 1, borderColor: '#0a3050', borderRadius: 10, padding: 14, marginBottom: 16 },
  infoTitle: { fontSize: 12, fontWeight: '600', color: '#60a5fa', marginBottom: 6 },
  infoText: { fontSize: 12, color: '#60a5fa', lineHeight: 18 },

  warnBox: { backgroundColor: '#1a1200', borderWidth: 1, borderColor: '#3a2800', borderRadius: 10, padding: 14, marginBottom: 16 },
  warnText: { fontSize: 12, color: '#fbbf24', lineHeight: 18 },

  startButton: { backgroundColor: '#222', borderRadius: 12, paddingVertical: 16, alignItems: 'center', borderWidth: 1, borderColor: '#333', marginBottom: 12 },
  startButtonDisabled: { opacity: 0.4 },
  startButtonText: { color: '#fff', fontSize: 16, fontWeight: '600' },

  cancelButton: { paddingVertical: 12, alignItems: 'center' },
  cancelText: { color: '#555', fontSize: 14 },
});