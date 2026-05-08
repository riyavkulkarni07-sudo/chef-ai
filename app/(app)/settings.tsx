// app/(app)/settings.tsx
// User settings. Reads profile from userStore, writes to user_profiles in DB.
// All writes go through a single Save button — no auto-save on keystroke.

import React, { useState, useCallback, useEffect } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  TextInput, Switch, Alert, ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '../../src/services/supabase';
import { useUserStore } from '../../src/stores/userStore';
import { useSessionStore } from '../../src/stores/sessionStore';
import { refreshSubscription } from '../../src/services/purchases';
import type { UserProfile } from '../../src/types';

// ─── Cuisine options ──────────────────────────────────────────────────────────

const CUISINE_OPTIONS = [
  'Indian', 'Italian', 'Chinese', 'Japanese', 'Mexican',
  'Thai', 'French', 'Mediterranean', 'Korean', 'American',
];

// ─── Component ────────────────────────────────────────────────────────────────

export default function SettingsScreen() {
  const router = useRouter();
  const { profile, setProfile } = useUserStore();
  const subscription = useSessionStore(s => s.subscription);

  // Local state mirrors profile — only written to DB on Save
  const [skillLevel,        setSkillLevel]        = useState<UserProfile['skill_level']>(profile?.skill_level ?? 'beginner');
  const [talkativeness,     setTalkativeness]     = useState<UserProfile['talkativeness']>(profile?.talkativeness ?? 'balanced');
  const [alertSensitivity,  setAlertSensitivity]  = useState<UserProfile['alert_sensitivity']>(profile?.alert_sensitivity ?? 'normal');
  const [dietaryNeeds,      setDietaryNeeds]      = useState(profile?.dietary_needs ?? '');
  const [cuisines,          setCuisines]          = useState<string[]>(profile?.cuisine_preferences ?? []);
  const [transcriptLogging, setTranscriptLogging] = useState(profile?.transcript_logging_enabled ?? false);
  const [analyticsEnabled,  setAnalyticsEnabled]  = useState(profile?.analytics_enabled ?? false);

  const [saving,   setSaving]   = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Keep local state in sync if profile loads after mount
  useEffect(() => {
    if (!profile) return;
    setSkillLevel(profile.skill_level);
    setTalkativeness(profile.talkativeness);
    setAlertSensitivity(profile.alert_sensitivity);
    setDietaryNeeds(profile.dietary_needs ?? '');
    setCuisines(profile.cuisine_preferences ?? []);
    setTranscriptLogging(profile.transcript_logging_enabled);
    setAnalyticsEnabled(profile.analytics_enabled);
  }, [profile]);

  // ── Toggle cuisine preference ─────────────────────────────────────────────

  const toggleCuisine = useCallback((cuisine: string) => {
    setCuisines(prev =>
      prev.includes(cuisine)
        ? prev.filter(c => c !== cuisine)
        : [...prev, cuisine]
    );
  }, []);

  // ── Save changes ──────────────────────────────────────────────────────────

  const handleSave = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    setSaving(true);
    try {
      const updates: Partial<UserProfile> = {
        skill_level:                skillLevel,
        talkativeness,
        alert_sensitivity:          alertSensitivity,
        dietary_needs:              dietaryNeeds.trim(),
        cuisine_preferences:        cuisines,
        transcript_logging_enabled: transcriptLogging,
        analytics_enabled:          analyticsEnabled,
      };

      const { error } = await supabase
        .from('user_profiles')
        .update(updates)
        .eq('id', user.id);

      if (error) throw error;

      // Update local store so rest of app reflects changes immediately
      setProfile({ ...profile!, ...updates } as UserProfile);

      Alert.alert('Saved', 'Your settings have been updated.');
    } catch (err: any) {
      Alert.alert('Save failed', err.message ?? 'Please try again.');
    } finally {
      setSaving(false);
    }
  }, [
    skillLevel, talkativeness, alertSensitivity, dietaryNeeds,
    cuisines, transcriptLogging, analyticsEnabled, profile, setProfile,
  ]);

  // ── Delete all data ───────────────────────────────────────────────────────

  const handleDeleteData = useCallback(() => {
    Alert.alert(
      'Delete all my data',
      'This permanently deletes your account, profile, recipes, and all cooking history. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete everything',
          style: 'destructive',
          onPress: async () => {
            setDeleting(true);
            try {
              const { data: { user } } = await supabase.auth.getUser();
              if (!user) return;

              // Cascade deletes handle all related data via FK ON DELETE CASCADE
              await supabase.auth.admin?.deleteUser(user.id);

              // Fall back: sign out and let them contact support
              await supabase.auth.signOut();
            } catch {
              Alert.alert(
                'Delete failed',
                'Please email support@chefai.app to request data deletion.'
              );
            } finally {
              setDeleting(false);
            }
          },
        },
      ]
    );
  }, []);

  // ── Sign out ──────────────────────────────────────────────────────────────

  const handleSignOut = useCallback(async () => {
    await supabase.auth.signOut();
    // Root layout's onAuthStateChange routes to login automatically
  }, []);

  // ── Helpers ───────────────────────────────────────────────────────────────

  const sessionsLeft = subscription
    ? subscription.sessions_limit - subscription.sessions_used
    : 0;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>

      {/* Subscription */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Subscription</Text>
        {subscription?.is_active ? (
          <View style={styles.subCard}>
            <View style={styles.subRow}>
              <Text style={styles.subPlan}>
                {subscription.plan === 'pro' ? 'Pro plan' : 'Normal plan'}
              </Text>
              <Text style={styles.subSessions}>
                {sessionsLeft} sessions left this month
              </Text>
            </View>
            <View style={styles.progressBar}>
              <View style={[
                styles.progressFill,
                { width: `${Math.min(100, (subscription.sessions_used / subscription.sessions_limit) * 100)}%` }
              ]} />
            </View>
            {subscription.plan === 'normal' && (
              <TouchableOpacity
                style={styles.upgradeButton}
                onPress={() => router.push('/(app)/paywall')}
              >
                <Text style={styles.upgradeButtonText}>
                  Upgrade to Pro — ₹499/month
                </Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          <TouchableOpacity
            style={styles.subscribeCard}
            onPress={() => router.push('/(app)/paywall')}
          >
            <Text style={styles.subscribeCardText}>Subscribe to start cooking →</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Talkativeness */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>ChefAI voice</Text>
        <Text style={styles.sectionHint}>How much should ChefAI talk during cooking?</Text>
        <View style={styles.optionGroup}>
          {(['quiet', 'balanced', 'chatty'] as const).map(level => (
            <TouchableOpacity
              key={level}
              style={[styles.option, talkativeness === level && styles.optionActive]}
              onPress={() => setTalkativeness(level)}
            >
              <Text style={[styles.optionText, talkativeness === level && styles.optionTextActive]}>
                {level.charAt(0).toUpperCase() + level.slice(1)}
              </Text>
              <Text style={styles.optionHint}>
                {level === 'quiet'    ? 'Essentials only' :
                 level === 'balanced' ? 'Natural chef voice' :
                                        'Full guidance + personality'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* Skill level */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Skill level</Text>
        <View style={styles.optionGroup}>
          {(['beginner', 'intermediate', 'advanced'] as const).map(level => (
            <TouchableOpacity
              key={level}
              style={[styles.option, skillLevel === level && styles.optionActive]}
              onPress={() => setSkillLevel(level)}
            >
              <Text style={[styles.optionText, skillLevel === level && styles.optionTextActive]}>
                {level.charAt(0).toUpperCase() + level.slice(1)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* Alert sensitivity */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Alert sensitivity</Text>
        <Text style={styles.sectionHint}>How quickly ChefAI warns you about potential issues</Text>
        <View style={styles.optionGroup}>
          {(['low', 'normal', 'high'] as const).map(level => (
            <TouchableOpacity
              key={level}
              style={[styles.option, alertSensitivity === level && styles.optionActive]}
              onPress={() => setAlertSensitivity(level)}
            >
              <Text style={[styles.optionText, alertSensitivity === level && styles.optionTextActive]}>
                {level.charAt(0).toUpperCase() + level.slice(1)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* Dietary needs */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Dietary needs</Text>
        <Text style={styles.sectionHint}>e.g. vegetarian, gluten-free, no dairy</Text>
        <TextInput
          style={styles.textInput}
          value={dietaryNeeds}
          onChangeText={setDietaryNeeds}
          placeholder="None"
          placeholderTextColor="#444"
          returnKeyType="done"
        />
      </View>

      {/* Cuisine preferences */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Cuisine preferences</Text>
        <Text style={styles.sectionHint}>ChefAI tailors guidance to your favourites</Text>
        <View style={styles.cuisineGrid}>
          {CUISINE_OPTIONS.map(cuisine => (
            <TouchableOpacity
              key={cuisine}
              style={[styles.cuisineChip, cuisines.includes(cuisine) && styles.cuisineChipActive]}
              onPress={() => toggleCuisine(cuisine)}
            >
              <Text style={[styles.cuisineChipText, cuisines.includes(cuisine) && styles.cuisineChipTextActive]}>
                {cuisine}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* Privacy */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Privacy</Text>

        <View style={styles.toggleRow}>
          <View style={styles.toggleInfo}>
            <Text style={styles.toggleLabel}>Voice transcript logging</Text>
            <Text style={styles.toggleHint}>Saves what you say to improve accuracy. Off by default.</Text>
          </View>
          <Switch
            value={transcriptLogging}
            onValueChange={setTranscriptLogging}
            trackColor={{ false: '#2a2a2a', true: '#4f46e5' }}
          />
        </View>

        <View style={styles.toggleRow}>
          <View style={styles.toggleInfo}>
            <Text style={styles.toggleLabel}>Anonymous analytics</Text>
            <Text style={styles.toggleHint}>Helps us improve ChefAI. Session ID only — never your account.</Text>
          </View>
          <Switch
            value={analyticsEnabled}
            onValueChange={setAnalyticsEnabled}
            trackColor={{ false: '#2a2a2a', true: '#4f46e5' }}
          />
        </View>
      </View>

      {/* Save */}
      <TouchableOpacity
        style={[styles.saveButton, saving && styles.buttonDisabled]}
        onPress={handleSave}
        disabled={saving}
      >
        {saving ? (
          <ActivityIndicator size="small" color="#fff" />
        ) : (
          <Text style={styles.saveButtonText}>Save changes</Text>
        )}
      </TouchableOpacity>

      {/* Sign out */}
      <TouchableOpacity style={styles.signOutButton} onPress={handleSignOut}>
        <Text style={styles.signOutText}>Sign out</Text>
      </TouchableOpacity>

      {/* Delete data */}
      <TouchableOpacity
        style={[styles.deleteButton, deleting && styles.buttonDisabled]}
        onPress={handleDeleteData}
        disabled={deleting}
      >
        <Text style={styles.deleteButtonText}>
          {deleting ? 'Deleting...' : 'Delete all my data'}
        </Text>
      </TouchableOpacity>

      <Text style={styles.version}>ChefAI v1.0.0</Text>

    </ScrollView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f0f0f' },
  content:   { padding: 20, paddingBottom: 60 },

  section:      { marginBottom: 28 },
  sectionTitle: { fontSize: 12, fontWeight: '600', color: '#888', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 },
  sectionHint:  { fontSize: 12, color: '#555', marginBottom: 12, lineHeight: 18 },

  // Subscription
  subCard:     { backgroundColor: '#161616', borderRadius: 12, borderWidth: 1, borderColor: '#222', padding: 16 },
  subRow:      { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  subPlan:     { color: '#fff', fontSize: 15, fontWeight: '600' },
  subSessions: { color: '#60a5fa', fontSize: 13 },
  progressBar: { height: 4, backgroundColor: '#2a2a2a', borderRadius: 2, marginBottom: 14 },
  progressFill:{ height: 4, backgroundColor: '#4f46e5', borderRadius: 2 },
  upgradeButton:     { backgroundColor: '#1e1a3a', borderRadius: 8, paddingVertical: 10, alignItems: 'center', borderWidth: 1, borderColor: '#3d348b' },
  upgradeButtonText: { color: '#a78bfa', fontSize: 13, fontWeight: '600' },
  subscribeCard:     { backgroundColor: '#0d2a1a', borderRadius: 12, borderWidth: 1, borderColor: '#0a3020', padding: 16, alignItems: 'center' },
  subscribeCardText: { color: '#34d399', fontSize: 14 },

  // Option groups (skill, talkativeness, alert)
  optionGroup: { gap: 8 },
  option:      { backgroundColor: '#161616', borderRadius: 10, borderWidth: 1, borderColor: '#222', padding: 14 },
  optionActive:{ borderColor: '#4f46e5', backgroundColor: '#1a1635' },
  optionText:  { color: '#888', fontSize: 14, fontWeight: '500', marginBottom: 2 },
  optionTextActive: { color: '#a78bfa' },
  optionHint:  { color: '#555', fontSize: 12 },

  textInput: { backgroundColor: '#161616', borderRadius: 10, borderWidth: 1, borderColor: '#222', padding: 14, color: '#fff', fontSize: 14 },

  // Cuisine grid
  cuisineGrid:         { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cuisineChip:         { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: '#161616', borderWidth: 1, borderColor: '#222' },
  cuisineChipActive:   { backgroundColor: '#1e1a3a', borderColor: '#4f46e5' },
  cuisineChipText:     { color: '#666', fontSize: 13 },
  cuisineChipTextActive: { color: '#a78bfa' },

  // Toggles
  toggleRow:  { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#1a1a1a' },
  toggleInfo: { flex: 1, marginRight: 16 },
  toggleLabel:{ color: '#ddd', fontSize: 14, marginBottom: 3 },
  toggleHint: { color: '#555', fontSize: 12, lineHeight: 17 },

  saveButton:     { backgroundColor: '#222', borderRadius: 12, paddingVertical: 16, alignItems: 'center', borderWidth: 1, borderColor: '#333', marginBottom: 12 },
  saveButtonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  buttonDisabled: { opacity: 0.5 },

  signOutButton: { paddingVertical: 14, alignItems: 'center', marginBottom: 8 },
  signOutText:   { color: '#60a5fa', fontSize: 15 },

  deleteButton:     { paddingVertical: 14, alignItems: 'center' },
  deleteButtonText: { color: '#f87171', fontSize: 14 },

  version: { textAlign: 'center', color: '#333', fontSize: 12, marginTop: 24 },
});