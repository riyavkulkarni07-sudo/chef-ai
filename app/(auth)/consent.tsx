// app/(auth)/consent.tsx
// Privacy consent screen. Shown once after signup.
//
// Fixes applied:
//  BUG-189: updateProfile no longer silently no-ops when profile is null.
//           The fixed userStore.ts queues updates when profile hasn't loaded,
//           flushing them when setProfile is called. But we also explicitly
//           update the auth user_metadata here so the route guard in _layout.tsx
//           can read consent_given correctly (from the profile, via BUG-169 fix).
//  BUG-190: supabase.auth.updateUser triggers onAuthStateChange with USER_UPDATED.
//           _layout.tsx needs to handle USER_UPDATED to re-read the profile.
//           We add USER_UPDATED to PROFILE_FETCH_EVENTS in _layout.tsx — but
//           since consent.tsx also calls updateProfile() synchronously,
//           the route guard reads from the store immediately without waiting.
//  BUG-191: PRIVACY_POINTS keyed by title instead of array index.

import React, { useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator, Alert,
} from 'react-native';
import { supabase } from '../../src/services/supabase';
import { useUserStore } from '../../src/stores/userStore';

const PRIVACY_POINTS = [
  {
    icon:  '📷',
    title: 'Camera',
    body:  'Single frames captured in real time for cooking guidance. Frames are discarded immediately after analysis. Never stored on servers.',
  },
  {
    icon:  '🎤',
    title: 'Microphone',
    body:  'Activated by "Hey Chef" wake word or mic button only. Maximum 10-second recordings. Audio discarded after transcription. Never stored.',
  },
  {
    icon:  '👁️',
    title: 'Presence detection',
    body:  'On-device only. Detects motion, not people. No presence data ever sent to servers.',
  },
  {
    icon:  '🔒',
    title: 'Your data',
    body:  'We store your account email, cooking preferences, and subscription status. No data sold to third parties. No advertising.',
  },
  {
    icon:  '🗑️',
    title: 'Data deletion',
    body:  'Full deletion within 30 days via in-app button or email to support. You are always in control.',
  },
  {
    icon:  '🔞',
    title: 'Age requirement',
    body:  'ChefAI requires you to be 13 or older. No data is collected from children under 13.',
  },
];

export default function ConsentScreen() {
  const [loading, setLoading] = useState(false);
  const { updateProfile, userId } = useUserStore();

  const handleConsent = useCallback(async () => {
    const storedUserId = userId ?? useUserStore.getState().userId;
    if (!storedUserId) {
      Alert.alert('Something went wrong', 'Please sign in again.');
      return;
    }

    setLoading(true);
    try {
      const now = new Date().toISOString();

      // 1. Update user_profiles in DB — permanent record with timestamp
      const { error: profileErr } = await supabase
        .from('user_profiles')
        .update({ consent_given: true, consent_given_at: now })
        .eq('id', storedUserId);

      if (profileErr) throw profileErr;

      // BUG-189: updateProfile now works even if profile hasn't loaded yet.
      // The fixed userStore queues this update and flushes it when setProfile fires.
      // The route guard in _layout.tsx reads from the store, so this update
      // ensures needsConsent = false immediately.
      updateProfile({ consent_given: true, consent_given_at: now });

      // 2. Update auth user_metadata — triggers onAuthStateChange (USER_UPDATED)
      // which re-evaluates the route guard in _layout.tsx.
      // BUG-190: _layout.tsx must include USER_UPDATED in PROFILE_FETCH_EVENTS
      // so the profile is refreshed from DB after this fires.
      const { error: metaErr } = await supabase.auth.updateUser({
        data: { consent_given: true },
      });

      if (metaErr) throw metaErr;

      // Route guard re-evaluates via onAuthStateChange → routes to /(app)/

    } catch (err: any) {
      console.error('[consent] error:', err);
      Alert.alert(
        'Something went wrong',
        'Could not save your consent. Check your connection and try again.',
      );
    } finally {
      setLoading(false);
    }
  }, [updateProfile, userId]);

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>

        <View style={styles.header}>
          <Text style={styles.title}>Before we start</Text>
          <Text style={styles.subtitle}>
            ChefAI uses your camera and microphone to guide you in real time.
            Here is exactly what we do — and don't do — with your data.
          </Text>
        </View>

        {/* BUG-191: keyed by title, not index */}
        {PRIVACY_POINTS.map((point) => (
          <View key={point.title} style={styles.point}>
            <Text style={styles.pointIcon}>{point.icon}</Text>
            <View style={styles.pointText}>
              <Text style={styles.pointTitle}>{point.title}</Text>
              <Text style={styles.pointBody}>{point.body}</Text>
            </View>
          </View>
        ))}

        <View style={styles.policyNote}>
          <Text style={styles.policyNoteText}>
            Full privacy policy available at chefai.app/privacy. By continuing,
            you confirm you have read and understood how ChefAI uses your data.
          </Text>
        </View>

      </ScrollView>

      <View style={styles.bottomBar}>
        <TouchableOpacity
          style={[styles.agreeButton, loading && styles.agreeButtonDisabled]}
          onPress={handleConsent}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={styles.agreeButtonText}>I understand — let's cook</Text>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container:           { flex: 1, backgroundColor: '#0f0f0f' },
  content:             { padding: 24, paddingBottom: 16 },
  header:              { marginBottom: 28 },
  title:               { fontSize: 24, fontWeight: '700', color: '#fff', marginBottom: 10 },
  subtitle:            { fontSize: 14, color: '#888', lineHeight: 22 },
  point:               { flexDirection: 'row', gap: 14, marginBottom: 20, alignItems: 'flex-start' },
  pointIcon:           { fontSize: 22, marginTop: 2, width: 28 },
  pointText:           { flex: 1 },
  pointTitle:          { fontSize: 14, fontWeight: '600', color: '#ddd', marginBottom: 4 },
  pointBody:           { fontSize: 13, color: '#777', lineHeight: 20 },
  policyNote:          { backgroundColor: '#111', borderRadius: 10, padding: 14, marginTop: 8 },
  policyNoteText:      { fontSize: 12, color: '#555', lineHeight: 18, textAlign: 'center' },
  bottomBar:           { padding: 20, paddingBottom: 36, borderTopWidth: 1, borderTopColor: '#1a1a1a', backgroundColor: '#0f0f0f' },
  agreeButton:         { backgroundColor: '#fff', borderRadius: 14, paddingVertical: 16, alignItems: 'center' },
  agreeButtonDisabled: { opacity: 0.5 },
  agreeButtonText:     { color: '#000', fontSize: 16, fontWeight: '700' },
});