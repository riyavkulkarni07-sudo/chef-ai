// app/(app)/recipe-input.tsx
// Custom recipe input.
//
// Fixes applied:
//  BUG-212: looksLikeUrl bare domain pattern now matches domains without
//           a trailing slash (e.g. "allrecipes.com" with no path).
//           The old pattern required a /, ? or whitespace after the TLD.
//  BUG-214: after setCustomRecipe, navigates to dish-ingredients which now
//           shows a proper "Your recipe is ready" card for custom recipes
//           instead of the error card (fixed in dish-ingredients.tsx).

import React, { useState, useCallback, useRef } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, Platform, ScrollView, Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSessionStore } from '../../src/stores/sessionStore';
import { useUserStore } from '../../src/stores/userStore';

const ORANGE = '#f97316';
const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;

function isYouTubeUrl(text: string): boolean {
  const t = text.trim().toLowerCase();
  return (
    t.includes('youtube.com/watch') ||
    t.includes('youtu.be/') ||
    t.includes('youtube.com/shorts/') ||
    t.includes('youtube.com/embed/')
  );
}

// BUG-212: also matches bare domains without trailing path
function looksLikeUrl(text: string): boolean {
  const t = text.trim();
  if (t.startsWith('http://') || t.startsWith('https://') || t.startsWith('www.')) {
    return true;
  }
  // BUG-212: optional trailing char — matches "allrecipes.com" with no slash
  const barePattern = /^[a-z0-9-]+\.[a-z]{2,}([/?\s]|$)/i;
  return barePattern.test(t);
}

export default function RecipeInputScreen() {
  const router  = useRouter();
  const insets  = useSafeAreaInsets();
  const profile = useUserStore(s => s.profile);

  const [input,   setInput]   = useState('');
  const [mode,    setMode]    = useState<'url' | 'text'>('url');
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<TextInput>(null);

  const handleChangeText = useCallback((text: string) => {
    setInput(text);
    if (text.length > 10) {
      setMode(looksLikeUrl(text) ? 'url' : 'text');
    }
  }, []);

  const handleSubmit = useCallback(async () => {
    const trimmed = input.trim();
    if (!trimmed) {
      Alert.alert('Nothing entered', 'Paste a recipe URL or recipe text to continue.');
      return;
    }

    setLoading(true);

    try {
      if (mode === 'url') {
        try {
          const url = trimmed.startsWith('www.') || !trimmed.startsWith('http')
            ? `https://${trimmed}`
            : trimmed;
          new URL(url);

          // YouTube URL — fetch transcript via edge function first
          if (isYouTubeUrl(url)) {
            const token = useUserStore.getState().accessToken;
            if (!token || !SUPABASE_URL) {
              Alert.alert('Not signed in', 'Please sign in to use YouTube import.');
              return;
            }
            const res = await fetch(`${SUPABASE_URL}/functions/v1/chef-ai`, {
              method: 'POST',
              headers: {
                'Content-Type':  'application/json',
                'Authorization': `Bearer ${token}`,
              },
              body: JSON.stringify({ trigger_type: 'fetch_youtube_transcript', url }),
            });
            const data = await res.json();
            if (!res.ok || data.error) {
              Alert.alert(
                'Could not read video',
                data.error ?? 'This video may not have captions. Try a video with subtitles enabled.',
              );
              return;
            }
            // Extract a title from the first line of transcript (best effort)
            const firstSentence = (data.transcript as string).split(/[.!?]/)[0].trim();
            const title = firstSentence.length > 0 && firstSentence.length < 80
              ? firstSentence
              : 'YouTube recipe';
            useSessionStore.getState().setCustomRecipe({
              recipe_id:  data.video_id ?? '',
              title,
              source_url: url,
              raw_text:   data.transcript,
            });
          } else {
            // Regular recipe site URL — store URL only, Claude will use recipe_name context
            useSessionStore.getState().setCustomRecipe({
              recipe_id:  '',
              title:      'Custom recipe',
              source_url: url,
              raw_text:   null,
            });
          }
        } catch (err: any) {
          if (err?.message?.includes('fetch')) throw err; // re-throw network errors
          Alert.alert(
            'Invalid URL',
            "That doesn't look like a valid URL. Paste the full link, or switch to text mode.",
          );
          return;
        }
      } else {
        if (trimmed.length < 50) {
          Alert.alert('Recipe too short', 'Paste the full recipe text including ingredients and steps.');
          return;
        }
        const firstLine = trimmed.split('\n')[0].trim();
        const title = firstLine.length > 0 && firstLine.length < 80 ? firstLine : 'Custom recipe';
        useSessionStore.getState().setCustomRecipe({
          recipe_id:  '',
          title,
          source_url: null,
          raw_text:   trimmed,
        });
      }

      useSessionStore.getState().setSelectedVariant(null);
      useSessionStore.getState().clearPrefetchedIngredients();

      // BUG-214: dish-ingredients now shows "Your recipe is ready" for custom recipes
      router.push('/(app)/dish-ingredients');

    } finally {
      setLoading(false);
    }
  }, [input, mode, router]);

  const canSubmit = input.trim().length > 0 && !loading;

  return (
    <KeyboardAvoidingView
      style={[styles.root, { paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <TouchableOpacity style={styles.back} onPress={() => router.back()}>
          <Text style={styles.backText}>← Back</Text>
        </TouchableOpacity>

        <Text style={styles.title}>Your own recipe</Text>
        <Text style={styles.subtitle}>
          Paste a YouTube link, any recipe site URL, or paste the recipe text directly.
        </Text>

        <View style={styles.modeRow}>
          <TouchableOpacity
            style={[styles.modeChip, mode === 'url' && styles.modeChipActive]}
            onPress={() => setMode('url')}
          >
            <Text style={[styles.modeChipText, mode === 'url' && styles.modeChipTextActive]}>URL</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.modeChip, mode === 'text' && styles.modeChipActive]}
            onPress={() => setMode('text')}
          >
            <Text style={[styles.modeChipText, mode === 'text' && styles.modeChipTextActive]}>Paste text</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.inputContainer}>
          <TextInput
            ref={inputRef}
            style={[styles.input, mode === 'text' && styles.inputMultiline]}
            value={input}
            onChangeText={handleChangeText}
            placeholder={
              mode === 'url'
                ? 'https://www.example.com/recipe/...'
                : 'Paste your recipe here — ingredients and steps...'
            }
            placeholderTextColor="#555"
            multiline={mode === 'text'}
            numberOfLines={mode === 'text' ? 10 : 1}
            keyboardType={mode === 'url' ? 'url' : 'default'}
            autoCapitalize="none"
            autoCorrect={mode === 'text'}
            autoFocus
            returnKeyType={mode === 'url' ? 'go' : 'default'}
            onSubmitEditing={mode === 'url' ? handleSubmit : undefined}
          />
          {input.length > 0 && (
            <TouchableOpacity
              style={styles.clearBtn}
              onPress={() => { setInput(''); inputRef.current?.focus(); }}
            >
              <Text style={styles.clearBtnText}>✕</Text>
            </TouchableOpacity>
          )}
        </View>

        <Text style={styles.hint}>
          {mode === 'url'
            ? 'Paste a YouTube link to import from video, or any recipe site URL — BBC Good Food, AllRecipes, Serious Eats, and more.'
            : 'Include ingredient quantities and step-by-step instructions for best results.'
          }
        </Text>

        {profile?.skill_level && (
          <View style={styles.skillNote}>
            <Text style={styles.skillNoteText}>
              ChefAI will guide you at{' '}
              <Text style={{ color: ORANGE }}>{profile.skill_level}</Text>
              {' '}level. Change this in settings.
            </Text>
          </View>
        )}

        <TouchableOpacity
          style={[styles.submitBtn, !canSubmit && styles.submitBtnDisabled]}
          onPress={handleSubmit}
          disabled={!canSubmit}
          activeOpacity={0.85}
        >
          <Text style={styles.submitBtnText}>
            {loading ? 'Loading...' : 'Check ingredients →'}
          </Text>
        </TouchableOpacity>

        <Text style={styles.disclaimer}>
          ChefAI will analyse your recipe and guide you through it step by step.
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root:   { flex: 1, backgroundColor: '#0a0a0a' },
  scroll: { paddingHorizontal: 20, paddingBottom: 60 },
  back:     { paddingTop: 12, paddingBottom: 8 },
  backText: { color: '#666', fontSize: 14 },
  title:    { fontSize: 26, fontWeight: '700', color: '#fff', marginTop: 8, letterSpacing: -0.5 },
  subtitle: { fontSize: 14, color: '#666', marginTop: 6, lineHeight: 20 },
  modeRow:  { flexDirection: 'row', gap: 8, marginTop: 24, marginBottom: 16 },
  modeChip:           { paddingHorizontal: 18, paddingVertical: 8, borderRadius: 20, backgroundColor: '#181818', borderWidth: 1, borderColor: '#2a2a2a' },
  modeChipActive:     { backgroundColor: ORANGE, borderColor: ORANGE },
  modeChipText:       { color: '#888', fontSize: 13, fontWeight: '500' },
  modeChipTextActive: { color: '#fff' },
  inputContainer: { position: 'relative' },
  input:          { backgroundColor: '#141414', borderRadius: 12, borderWidth: 1, borderColor: '#2a2a2a', color: '#fff', fontSize: 14, paddingHorizontal: 16, paddingVertical: 14, paddingRight: 40 },
  inputMultiline: { minHeight: 180, textAlignVertical: 'top', paddingTop: 14 },
  clearBtn:       { position: 'absolute', right: 12, top: 14, width: 22, height: 22, alignItems: 'center', justifyContent: 'center' },
  clearBtnText:   { color: '#555', fontSize: 14 },
  hint:           { color: '#444', fontSize: 12, marginTop: 10, lineHeight: 18 },
  skillNote:      { marginTop: 20, backgroundColor: '#181818', borderRadius: 10, padding: 12, borderWidth: 1, borderColor: '#252525' },
  skillNoteText:  { color: '#666', fontSize: 13, lineHeight: 18 },
  submitBtn:         { backgroundColor: ORANGE, borderRadius: 28, paddingVertical: 16, alignItems: 'center', marginTop: 24 },
  submitBtnDisabled: { backgroundColor: '#2a2a2a' },
  submitBtnText:     { color: '#fff', fontSize: 16, fontWeight: '700' },
  disclaimer:        { color: '#3a3a3a', fontSize: 12, marginTop: 20, lineHeight: 18, textAlign: 'center' },
});