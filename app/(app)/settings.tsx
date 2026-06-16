// app/(app)/settings.tsx
// User settings.
//
// Fixes applied:
//  BUG-235: useEffect dep array stays as [] (mount-only sync from profile)
//           BUT a hasUserEdited ref prevents overwriting in-progress edits
//           if profile reloads while the user is typing. Safe in both directions.
//  BUG-236: Progress bar width calculation guarded against sessions_limit === 0.
//  BUG-237: confirmAndDeleteAccount called with router.replace as onSuccess
//           so navigation is deterministic and doesn't race with onAuthStateChange.

import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  TextInput, Switch, Alert, ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system';
import { sessionLogger } from '../../src/engine/SessionLogger';
import { supabase } from '../../src/services/supabase';
import { useUserStore } from '../../src/stores/userStore';
import { useSessionStore } from '../../src/stores/sessionStore';
import type { UserProfile } from '../../src/types';
import { confirmAndDeleteAccount } from '../../src/utils/deleteAccount';

const CUISINE_OPTIONS = [
  'Indian', 'Italian', 'Chinese', 'Japanese', 'Mexican',
  'Thai', 'French', 'Mediterranean', 'Korean', 'American',
];

export default function SettingsScreen() {
  const router = useRouter();
  const { profile, setProfile, userId } = useUserStore();
  const subscription = useSessionStore(s => s.subscription);

  const [skillLevel,        setSkillLevel]        = useState<UserProfile['skill_level']>(profile?.skill_level ?? 'beginner');
  const [talkativeness,     setTalkativeness]     = useState<UserProfile['talkativeness']>(profile?.talkativeness ?? 'balanced');
  const [alertSensitivity,  setAlertSensitivity]  = useState<UserProfile['alert_sensitivity']>(profile?.alert_sensitivity ?? 'normal');
  const [dietaryNeeds,      setDietaryNeeds]      = useState(profile?.dietary_needs ?? '');
  const [cuisines,          setCuisines]          = useState<string[]>(profile?.cuisine_preferences ?? []);
  const [transcriptLogging, setTranscriptLogging] = useState(profile?.transcript_logging_enabled ?? false);
  const [analyticsEnabled,  setAnalyticsEnabled]  = useState(profile?.analytics_enabled ?? false);
  const [saving,            setSaving]            = useState(false);

  // BUG-235: track whether user has edited anything
  // If they have, profile reloads don't overwrite their in-progress changes
  const hasUserEdited = useRef(false);

  useEffect(() => {
    // Mount-only sync from profile
    // BUG-235: skip if user has already started editing
    if (!profile || hasUserEdited.current) return;
    setSkillLevel(profile.skill_level);
    setTalkativeness(profile.talkativeness);
    setAlertSensitivity(profile.alert_sensitivity);
    setDietaryNeeds(profile.dietary_needs ?? '');
    setCuisines(profile.cuisine_preferences ?? []);
    setTranscriptLogging(profile.transcript_logging_enabled);
    setAnalyticsEnabled(profile.analytics_enabled);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // mount-only intentional

  // Mark edited on any field change
  const markEdited = useCallback(() => { hasUserEdited.current = true; }, []);

  const toggleCuisine = useCallback((cuisine: string) => {
    markEdited();
    setCuisines(prev =>
      prev.includes(cuisine) ? prev.filter(c => c !== cuisine) : [...prev, cuisine]
    );
  }, [markEdited]);

  const handleSave = useCallback(async () => {
    const storedUserId = userId ?? useUserStore.getState().userId;
    if (!storedUserId) return;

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
        .from('profiles')
        .update(updates)
        .eq('id', storedUserId);

      if (error) throw error;

      if (profile) {
        setProfile({ ...profile, ...updates } as UserProfile);
      }

      // Reset the edit guard after successful save
      hasUserEdited.current = false;
      Alert.alert('Saved', 'Your settings have been updated.');
    } catch (err: any) {
      Alert.alert('Save failed', err.message ?? 'Please try again.');
    } finally {
      setSaving(false);
    }
  }, [
    skillLevel, talkativeness, alertSensitivity, dietaryNeeds,
    cuisines, transcriptLogging, analyticsEnabled, profile, setProfile, userId,
  ]);

  const handleSignOut = useCallback(async () => {
    await supabase.auth.signOut();
  }, []);

  // Diagnostics: one-tap export of the most recent session trace (what the
  // detectors saw / what the AI said). Flushes the in-memory trace to a JSON
  // file and opens the share sheet so it can be emailed/saved without a cable.
  // Falls back to the newest existing trace file if nothing is in memory.
  const handleShareTrace = useCallback(async () => {
    try {
      let path = await sessionLogger.flushToFile();
      if (!path) {
        const dir = (FileSystem as any).documentDirectory;
        if (dir) {
          const names  = await FileSystem.readDirectoryAsync(dir);
          const tsOf   = (n: string) => { const m = n.match(/-(\d+)\.json$/); return m ? Number(m[1]) : 0; };
          const traces = names
            .filter(n => n.startsWith('solis-trace-') && n.endsWith('.json'))
            .sort((a, b) => tsOf(a) - tsOf(b));
          if (traces.length) path = `${dir}${traces[traces.length - 1]}`;
        }
      }
      if (!path) {
        Alert.alert('No diagnostics yet', 'Cook a session first, then come back here to share its trace.');
        return;
      }
      if (!(await Sharing.isAvailableAsync())) {
        Alert.alert('Sharing unavailable', `Trace saved on device at:\n${path}`);
        return;
      }
      await Sharing.shareAsync(path, { mimeType: 'application/json', dialogTitle: 'Share Solis session trace' });
    } catch (err) {
      Alert.alert('Could not share diagnostics', String(err));
    }
  }, []);

  const sessionsLeft = subscription
    ? subscription.sessions_limit - subscription.sessions_used
    : 0;

  // BUG-236: guard against sessions_limit === 0
  const progressPct = subscription && subscription.sessions_limit > 0
    ? Math.min(100, (subscription.sessions_used / subscription.sessions_limit) * 100)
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
              <Text style={styles.subSessions}>{sessionsLeft} sessions left</Text>
            </View>
            <View style={styles.progressBar}>
              {/* BUG-236: progressPct safely computed above */}
              <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
            </View>
            {subscription.plan === 'normal' && (
              <TouchableOpacity style={styles.upgradeButton} onPress={() => router.push('/(app)/paywall')}>
                <Text style={styles.upgradeButtonText}>Upgrade to Pro — ₹499/month</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          <TouchableOpacity style={styles.subscribeCard} onPress={() => router.push('/(app)/paywall')}>
            <Text style={styles.subscribeCardText}>Subscribe to start cooking →</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Solis voice */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Solis voice</Text>
        <Text style={styles.sectionHint}>How much should Solis talk during cooking?</Text>
        <View style={styles.optionGroup}>
          {(['quiet', 'balanced', 'chatty'] as const).map(level => (
            <TouchableOpacity
              key={level}
              style={[styles.option, talkativeness === level && styles.optionActive]}
              onPress={() => { markEdited(); setTalkativeness(level); }}
            >
              <Text style={[styles.optionText, talkativeness === level && styles.optionTextActive]}>
                {level.charAt(0).toUpperCase() + level.slice(1)}
              </Text>
              <Text style={styles.optionHint}>
                {level === 'quiet' ? 'Essentials only' : level === 'balanced' ? 'Natural chef voice' : 'Full guidance + personality'}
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
              onPress={() => { markEdited(); setSkillLevel(level); }}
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
        <Text style={styles.sectionHint}>How quickly Solis warns you about potential issues</Text>
        <View style={styles.optionGroup}>
          {(['low', 'normal', 'high'] as const).map(level => (
            <TouchableOpacity
              key={level}
              style={[styles.option, alertSensitivity === level && styles.optionActive]}
              onPress={() => { markEdited(); setAlertSensitivity(level); }}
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
          onChangeText={(t) => { markEdited(); setDietaryNeeds(t); }}
          placeholder="None"
          placeholderTextColor="#444"
          returnKeyType="done"
        />
      </View>

      {/* Cuisine preferences */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Cuisine preferences</Text>
        <Text style={styles.sectionHint}>Solis tailors guidance to your favourites</Text>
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
            onValueChange={(v) => { markEdited(); setTranscriptLogging(v); }}
            trackColor={{ false: '#2a2a2a', true: '#4f46e5' }}
          />
        </View>
        <View style={styles.toggleRow}>
          <View style={styles.toggleInfo}>
            <Text style={styles.toggleLabel}>Anonymous analytics</Text>
            <Text style={styles.toggleHint}>Helps us improve Solis. Session ID only — never your account.</Text>
          </View>
          <Switch
            value={analyticsEnabled}
            onValueChange={(v) => { markEdited(); setAnalyticsEnabled(v); }}
            trackColor={{ false: '#2a2a2a', true: '#4f46e5' }}
          />
        </View>
      </View>

      {/* Diagnostics — for testing/debugging the cooking session */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Diagnostics</Text>
        <Text style={styles.sectionHint}>Share a trace of your last cooking session (what the detectors saw and what Solis said). Helps debug accuracy.</Text>
        <TouchableOpacity style={styles.diagButton} onPress={handleShareTrace}>
          <Text style={styles.diagButtonText}>Share last session trace</Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity
        style={[styles.saveButton, saving && styles.buttonDisabled]}
        onPress={handleSave}
        disabled={saving}
      >
        {saving
          ? <ActivityIndicator size="small" color="#fff" />
          : <Text style={styles.saveButtonText}>Save changes</Text>
        }
      </TouchableOpacity>

      <TouchableOpacity style={styles.signOutButton} onPress={handleSignOut}>
        <Text style={styles.signOutText}>Sign out</Text>
      </TouchableOpacity>

      {/* BUG-237: onSuccess navigates explicitly — doesn't race with onAuthStateChange */}
      <TouchableOpacity
        style={styles.deleteButton}
        onPress={() => confirmAndDeleteAccount(() => router.replace('/(auth)/login'))}
      >
        <Text style={styles.deleteButtonText}>Delete all my data</Text>
      </TouchableOpacity>

      <Text style={styles.version}>Solis v1.0.0</Text>

    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container:    { flex: 1, backgroundColor: '#0f0f0f' },
  content:      { padding: 20, paddingBottom: 60 },
  section:      { marginBottom: 28 },
  sectionTitle: { fontSize: 12, fontWeight: '600', color: '#888', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 },
  sectionHint:  { fontSize: 12, color: '#555', marginBottom: 12, lineHeight: 18 },
  subCard:      { backgroundColor: '#161616', borderRadius: 12, borderWidth: 1, borderColor: '#222', padding: 16 },
  subRow:       { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  subPlan:      { color: '#fff', fontSize: 15, fontWeight: '600' },
  subSessions:  { color: '#60a5fa', fontSize: 13 },
  progressBar:  { height: 4, backgroundColor: '#2a2a2a', borderRadius: 2, marginBottom: 14 },
  progressFill: { height: 4, backgroundColor: '#4f46e5', borderRadius: 2 },
  upgradeButton:     { backgroundColor: '#1e1a3a', borderRadius: 8, paddingVertical: 10, alignItems: 'center', borderWidth: 1, borderColor: '#3d348b' },
  upgradeButtonText: { color: '#a78bfa', fontSize: 13, fontWeight: '600' },
  subscribeCard:     { backgroundColor: '#0d2a1a', borderRadius: 12, borderWidth: 1, borderColor: '#0a3020', padding: 16, alignItems: 'center' },
  subscribeCardText: { color: '#34d399', fontSize: 14 },
  optionGroup:  { gap: 8 },
  option:       { backgroundColor: '#161616', borderRadius: 10, borderWidth: 1, borderColor: '#222', padding: 14 },
  optionActive: { borderColor: '#4f46e5', backgroundColor: '#1a1635' },
  optionText:   { color: '#888', fontSize: 14, fontWeight: '500', marginBottom: 2 },
  optionTextActive: { color: '#a78bfa' },
  optionHint:   { color: '#555', fontSize: 12 },
  textInput:    { backgroundColor: '#161616', borderRadius: 10, borderWidth: 1, borderColor: '#222', padding: 14, color: '#fff', fontSize: 14 },
  cuisineGrid:  { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cuisineChip:  { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: '#161616', borderWidth: 1, borderColor: '#222' },
  cuisineChipActive: { backgroundColor: '#1e1a3a', borderColor: '#4f46e5' },
  cuisineChipText: { color: '#666', fontSize: 13 },
  cuisineChipTextActive: { color: '#a78bfa' },
  toggleRow:    { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#1a1a1a' },
  toggleInfo:   { flex: 1, marginRight: 16 },
  toggleLabel:  { color: '#ddd', fontSize: 14, marginBottom: 3 },
  toggleHint:   { color: '#555', fontSize: 12, lineHeight: 17 },
  saveButton:     { backgroundColor: '#222', borderRadius: 12, paddingVertical: 16, alignItems: 'center', borderWidth: 1, borderColor: '#333', marginBottom: 12 },
  saveButtonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  buttonDisabled: { opacity: 0.5 },
  signOutButton:  { paddingVertical: 14, alignItems: 'center', marginBottom: 8 },
  signOutText:    { color: '#60a5fa', fontSize: 15 },
  diagButton:     { backgroundColor: '#1a1a1a', borderRadius: 10, paddingVertical: 13, alignItems: 'center', borderWidth: 1, borderColor: '#2a2a2a', marginTop: 8 },
  diagButtonText: { color: '#9ca3af', fontSize: 14, fontWeight: '500' },
  deleteButton:   { paddingVertical: 14, alignItems: 'center' },
  deleteButtonText: { color: '#f87171', fontSize: 14 },
  version:        { textAlign: 'center', color: '#333', fontSize: 12, marginTop: 24 },
});