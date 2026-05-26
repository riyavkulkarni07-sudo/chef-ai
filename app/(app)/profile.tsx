// app/(app)/profile.tsx
// Profile screen — Identity & Stats, Cooking Preferences, AI Behaviour, Account.
//
// sessions_completed: incremented by handleRecipeComplete in cooking-session.tsx
// via the increment_sessions_completed() SQL function. Displayed live from the
// local profile store — updates immediately after a session completes.
//
// Save flow: updates profiles table (matches settings.tsx pattern).
// Does NOT touch subscription, cooking_history, or any engine state.

import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  Alert, ActivityIndicator, Platform, Modal, TextInput,
} from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '../../src/services/supabase';
import { useUserStore } from '../../src/stores/userStore';
import { useSessionStore } from '../../src/stores/sessionStore';
import { confirmAndDeleteAccount } from '../../src/utils/deleteAccount';
import type { UserProfile } from '../../src/types';

// ─── Constants ────────────────────────────────────────────────────────────────

const BG      = '#0E0F12';
const SURFACE = '#13151A';
const BORDER  = '#1E2028';
const ORANGE  = '#FF8A3D';
const ORANGE_DIM = 'rgba(255,138,61,0.12)';
const WHITE   = '#F5F1EA';
const DIM     = 'rgba(245,241,234,0.45)';
const MUTED   = 'rgba(245,241,234,0.18)';

// ─── Sub-components ───────────────────────────────────────────────────────────

function SectionHeader({ label }: { label: string }) {
  return (
    <Text style={styles.sectionHeader}>{label}</Text>
  );
}

function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  labels,
  hints,
}: {
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  labels?: Partial<Record<T, string>>;
  hints?: Partial<Record<T, string>>;
}) {
  return (
    <View style={styles.segmentRow}>
      {options.map((opt) => {
        const active = value === opt;
        return (
          <TouchableOpacity
            key={opt}
            style={[styles.segment, active && styles.segmentActive]}
            onPress={() => onChange(opt)}
            activeOpacity={0.7}
          >
            <Text style={[styles.segmentLabel, active && styles.segmentLabelActive]}>
              {labels?.[opt] ?? opt.charAt(0).toUpperCase() + opt.slice(1)}
            </Text>
            {hints?.[opt] ? (
              <Text style={[styles.segmentHint, active && styles.segmentHintActive]}>
                {hints[opt]}
              </Text>
            ) : null}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

function StatPill({ value, label }: { value: string | number; label: string }) {
  return (
    <View style={styles.statPill}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function Row({
  label,
  value,
  onPress,
  destructive,
}: {
  label: string;
  value?: string;
  onPress: () => void;
  destructive?: boolean;
}) {
  return (
    <TouchableOpacity style={styles.row} onPress={onPress} activeOpacity={0.7}>
      <Text style={[styles.rowLabel, destructive && styles.rowLabelDestructive]}>
        {label}
      </Text>
      {value ? <Text style={styles.rowValue}>{value}</Text> : (
        <Text style={styles.rowChevron}>›</Text>
      )}
    </TouchableOpacity>
  );
}

// ─── Main screen ──────────────────────────────────────────────────────────────

export default function ProfileScreen() {
  const router       = useRouter();
  const { profile, setProfile, userId } = useUserStore();
  const subscription = useSessionStore(s => s.subscription);

  // Local editable state — mirrors settings.tsx pattern exactly
  const [skillLevel,       setSkillLevel]       = useState<UserProfile['skill_level']>(profile?.skill_level ?? 'intermediate');
  const [dietaryNeeds,     setDietaryNeeds]     = useState(profile?.dietary_needs ?? '');
  const [talkativeness,    setTalkativeness]    = useState<UserProfile['talkativeness']>(profile?.talkativeness ?? 'balanced');
  const [alertSensitivity, setAlertSensitivity] = useState<UserProfile['alert_sensitivity']>(profile?.alert_sensitivity ?? 'normal');
  const [saving,           setSaving]           = useState(false);
  const [dietaryModal,     setDietaryModal]     = useState(false);
  const [dietaryDraft,     setDietaryDraft]     = useState('');

  const hasUserEdited = useRef(false);
  const markEdited    = useCallback(() => { hasUserEdited.current = true; }, []);

  // Mount-only sync — same guard as settings.tsx BUG-235
  useEffect(() => {
    if (!profile || hasUserEdited.current) return;
    setSkillLevel(profile.skill_level ?? 'intermediate');
    setDietaryNeeds(profile.dietary_needs ?? '');
    setTalkativeness(profile.talkativeness ?? 'balanced');
    setAlertSensitivity(profile.alert_sensitivity ?? 'normal');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSave = useCallback(async () => {
    const uid = userId ?? useUserStore.getState().userId;
    if (!uid) return;
    setSaving(true);
    try {
      const updates: Partial<UserProfile> = {
        skill_level:       skillLevel,
        dietary_needs:     dietaryNeeds.trim(),
        talkativeness,
        alert_sensitivity: alertSensitivity,
      };
      const { error } = await supabase
        .from('profiles')
        .update(updates)
        .eq('id', uid);
      if (error) throw error;
      if (profile) setProfile({ ...profile, ...updates } as UserProfile);
      hasUserEdited.current = false;
      Alert.alert('Saved', 'Your profile has been updated.');
    } catch (err: any) {
      Alert.alert('Save failed', err.message ?? 'Please try again.');
    } finally {
      setSaving(false);
    }
  }, [skillLevel, dietaryNeeds, talkativeness, alertSensitivity, profile, setProfile, userId]);

  const handleSignOut = useCallback(() => {
    Alert.alert('Sign out', 'Are you sure?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => supabase.auth.signOut() },
    ]);
  }, []);

  // ── Derived stats ────────────────────────────────────────────────────────────
  const sessionsCooked   = profile?.sessions_completed ?? 0;
  const sessionsUsed     = subscription?.sessions_used    ?? 0;
  const sessionsLimit    = subscription?.sessions_limit   ?? 0;
  const sessionsLeft     = Math.max(0, sessionsLimit - sessionsUsed);
  const plan             = subscription?.plan === 'pro' ? 'Pro' : 'Free';

  // Initial letter for avatar
  const initials = (profile as any)?.display_name
    ? (profile as any).display_name.trim().charAt(0).toUpperCase()
    : userId?.charAt(0).toUpperCase() ?? '?';

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >

      {/* ── Identity ─────────────────────────────────────────────────────── */}
      <View style={styles.identitySection}>
        <View style={styles.avatar}>
          <Text style={styles.avatarLetter}>{initials}</Text>
        </View>
        <Text style={styles.planBadge}>{plan} plan</Text>
      </View>

      {/* ── Stats ─────────────────────────────────────────────────────────── */}
      <View style={styles.statsRow}>
        <StatPill value={sessionsCooked} label="dishes cooked" />
        <View style={styles.statDivider} />
        <StatPill value={sessionsLeft}   label="sessions left" />
        <View style={styles.statDivider} />
        <StatPill value={sessionsLimit}  label="monthly limit" />
      </View>

      {/* ── Cooking Preferences ───────────────────────────────────────────── */}
      <View style={styles.card}>
        <SectionHeader label="Cooking Preferences" />

        <Text style={styles.fieldLabel}>Skill level</Text>
        <Text style={styles.fieldHint}>Affects recipe complexity and how much the AI explains.</Text>
        <SegmentedControl
          options={['beginner', 'intermediate', 'advanced'] as const}
          value={skillLevel}
          onChange={(v) => { markEdited(); setSkillLevel(v); }}
          labels={{ beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' }}
        />

        <View style={styles.divider} />

        <Text style={styles.fieldLabel}>Dietary needs</Text>
        <Text style={styles.fieldHint}>e.g. vegetarian, gluten-free, no dairy</Text>
        <TouchableOpacity
          style={styles.dietaryField}
          activeOpacity={0.7}
          onPress={() => {
            if (Platform.OS === 'ios') {
              // iOS supports Alert.prompt natively
              Alert.prompt(
                'Dietary needs',
                'e.g. vegetarian, gluten-free, no dairy',
                (text) => { markEdited(); setDietaryNeeds(text ?? ''); },
                'plain-text',
                dietaryNeeds,
              );
            } else {
              // Android: show a modal with a TextInput instead
              setDietaryDraft(dietaryNeeds);
              setDietaryModal(true);
            }
          }}
        >
          <Text style={dietaryNeeds ? styles.dietaryText : styles.dietaryPlaceholder}>
            {dietaryNeeds || 'None'}
          </Text>
          <Text style={styles.editChip}>edit</Text>
        </TouchableOpacity>

        {/* Android dietary modal — Alert.prompt doesn't exist on Android */}
        <Modal
          visible={dietaryModal}
          transparent
          animationType="fade"
          onRequestClose={() => setDietaryModal(false)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>Dietary needs</Text>
              <Text style={styles.modalHint}>e.g. vegetarian, gluten-free, no dairy</Text>
              <TextInput
                style={styles.modalInput}
                value={dietaryDraft}
                onChangeText={setDietaryDraft}
                placeholder="None"
                placeholderTextColor={MUTED}
                autoFocus
                returnKeyType="done"
                onSubmitEditing={() => {
                  markEdited();
                  setDietaryNeeds(dietaryDraft);
                  setDietaryModal(false);
                }}
              />
              <View style={styles.modalButtons}>
                <TouchableOpacity
                  style={styles.modalCancel}
                  onPress={() => setDietaryModal(false)}
                >
                  <Text style={styles.modalCancelText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.modalSave}
                  onPress={() => {
                    markEdited();
                    setDietaryNeeds(dietaryDraft);
                    setDietaryModal(false);
                  }}
                >
                  <Text style={styles.modalSaveText}>Save</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      </View>

      {/* ── AI Behaviour ─────────────────────────────────────────────────── */}
      <View style={styles.card}>
        <SectionHeader label="AI Behaviour" />

        <Text style={styles.fieldLabel}>Talkativeness</Text>
        <Text style={styles.fieldHint}>How often Solis speaks during cooking.</Text>
        <SegmentedControl
          options={['quiet', 'balanced', 'chatty'] as const}
          value={talkativeness}
          onChange={(v) => { markEdited(); setTalkativeness(v); }}
          hints={{
            quiet:    'Essentials only',
            balanced: 'Natural guidance',
            chatty:   'Full commentary',
          }}
        />

        <View style={styles.divider} />

        <Text style={styles.fieldLabel}>Alert sensitivity</Text>
        <Text style={styles.fieldHint}>How quickly Solis warns you about heat or timing.</Text>
        <SegmentedControl
          options={['low', 'normal', 'high'] as const}
          value={alertSensitivity}
          onChange={(v) => { markEdited(); setAlertSensitivity(v); }}
          hints={{
            low:    'Less frequent',
            normal: 'Balanced',
            high:   'Warn early',
          }}
        />
      </View>

      {/* ── Save button ───────────────────────────────────────────────────── */}
      <TouchableOpacity
        style={[styles.saveButton, saving && styles.saveButtonDisabled]}
        onPress={handleSave}
        disabled={saving}
        activeOpacity={0.8}
      >
        {saving
          ? <ActivityIndicator size="small" color={ORANGE} />
          : <Text style={styles.saveButtonText}>Save changes</Text>
        }
      </TouchableOpacity>

      {/* ── Account ──────────────────────────────────────────────────────── */}
      <View style={styles.card}>
        <SectionHeader label="Account" />
        <Row
          label="Sign out"
          onPress={handleSignOut}
        />
        <Row
          label="Delete account"
          onPress={() => confirmAndDeleteAccount(() => router.replace('/(auth)/login' as any))}
          destructive
        />
      </View>

      <Text style={styles.version}>Solis v1.0.0</Text>

    </ScrollView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: BG },
  content:   { padding: 20, paddingBottom: 60 },

  // Identity
  identitySection: {
    alignItems:    'center',
    paddingTop:    8,
    paddingBottom: 24,
  },
  avatar: {
    width:           72,
    height:          72,
    borderRadius:    36,
    backgroundColor: ORANGE_DIM,
    borderWidth:     1.5,
    borderColor:     ORANGE,
    alignItems:      'center',
    justifyContent:  'center',
    marginBottom:    12,
  },
  avatarLetter: {
    fontSize:   28,
    fontWeight: '600',
    color:      ORANGE,
    letterSpacing: 1,
  },
  planBadge: {
    fontSize:        12,
    fontWeight:      '600',
    color:           ORANGE,
    backgroundColor: ORANGE_DIM,
    paddingHorizontal: 12,
    paddingVertical:   4,
    borderRadius:    20,
    letterSpacing:   0.5,
    textTransform:   'uppercase',
  },

  // Stats
  statsRow: {
    flexDirection:   'row',
    backgroundColor: SURFACE,
    borderRadius:    16,
    borderWidth:     1,
    borderColor:     BORDER,
    paddingVertical: 20,
    marginBottom:    16,
  },
  statPill: {
    flex:       1,
    alignItems: 'center',
  },
  statValue: {
    fontSize:   24,
    fontWeight: '700',
    color:      WHITE,
    letterSpacing: -0.5,
    marginBottom: 4,
  },
  statLabel: {
    fontSize: 11,
    color:    DIM,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  statDivider: {
    width:           1,
    backgroundColor: BORDER,
    marginVertical:  6,
  },

  // Cards
  card: {
    backgroundColor: SURFACE,
    borderRadius:    16,
    borderWidth:     1,
    borderColor:     BORDER,
    padding:         20,
    marginBottom:    16,
  },
  sectionHeader: {
    fontSize:      11,
    fontWeight:    '700',
    color:         ORANGE,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom:  18,
  },
  divider: {
    height:          1,
    backgroundColor: BORDER,
    marginVertical:  20,
  },

  // Fields
  fieldLabel: {
    fontSize:     14,
    fontWeight:   '600',
    color:        WHITE,
    marginBottom: 4,
  },
  fieldHint: {
    fontSize:     12,
    color:        DIM,
    marginBottom: 14,
    lineHeight:   17,
  },

  // Segmented control
  segmentRow: {
    flexDirection: 'row',
    gap:           8,
  },
  segment: {
    flex:            1,
    backgroundColor: BG,
    borderRadius:    10,
    borderWidth:     1,
    borderColor:     BORDER,
    padding:         12,
    alignItems:      'center',
  },
  segmentActive: {
    backgroundColor: ORANGE_DIM,
    borderColor:     ORANGE,
  },
  segmentLabel: {
    fontSize:     13,
    fontWeight:   '500',
    color:        MUTED,
    marginBottom: 2,
  },
  segmentLabelActive: {
    color: ORANGE,
  },
  segmentHint: {
    fontSize: 10,
    color:    MUTED,
    textAlign: 'center',
  },
  segmentHintActive: {
    color: 'rgba(255,138,61,0.6)',
  },

  // Dietary field
  dietaryField: {
    flexDirection:  'row',
    alignItems:     'center',
    justifyContent: 'space-between',
    backgroundColor: BG,
    borderRadius:    10,
    borderWidth:     1,
    borderColor:     BORDER,
    paddingHorizontal: 14,
    paddingVertical:   13,
  },
  dietaryText: {
    fontSize: 14,
    color:    WHITE,
    flex:     1,
  },
  dietaryPlaceholder: {
    fontSize: 14,
    color:    MUTED,
    flex:     1,
  },
  editChip: {
    fontSize:          11,
    color:             ORANGE,
    fontWeight:        '600',
    backgroundColor:   ORANGE_DIM,
    paddingHorizontal: 8,
    paddingVertical:   3,
    borderRadius:      6,
    textTransform:     'uppercase',
    letterSpacing:     0.5,
  },

  // Save button
  saveButton: {
    backgroundColor: ORANGE,
    borderRadius:    14,
    paddingVertical: 16,
    alignItems:      'center',
    marginBottom:    16,
  },
  saveButtonDisabled: {
    opacity: 0.5,
  },
  saveButtonText: {
    fontSize:    15,
    fontWeight:  '700',
    color:       '#0E0F12',
    letterSpacing: 0.3,
  },

  // Account rows
  row: {
    flexDirection:  'row',
    alignItems:     'center',
    justifyContent: 'space-between',
    paddingVertical: 15,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  rowLabel: {
    fontSize:   14,
    color:      WHITE,
    fontWeight: '500',
  },
  rowLabelDestructive: {
    color: '#F87171',
  },
  rowValue: {
    fontSize: 14,
    color:    DIM,
  },
  rowChevron: {
    fontSize: 18,
    color:    MUTED,
    lineHeight: 20,
  },

  version: {
    textAlign:  'center',
    color:      MUTED,
    fontSize:   12,
    marginTop:  8,
    letterSpacing: 0.3,
  },

  // Android dietary modal
  modalOverlay: {
    flex:            1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent:  'center',
    alignItems:      'center',
    padding:         24,
  },
  modalCard: {
    backgroundColor: SURFACE,
    borderRadius:    20,
    borderWidth:     1,
    borderColor:     BORDER,
    padding:         24,
    width:           '100%',
  },
  modalTitle: {
    fontSize:     16,
    fontWeight:   '700',
    color:        WHITE,
    marginBottom: 6,
  },
  modalHint: {
    fontSize:     13,
    color:        DIM,
    marginBottom: 16,
  },
  modalInput: {
    backgroundColor: BG,
    borderRadius:    10,
    borderWidth:     1,
    borderColor:     BORDER,
    paddingHorizontal: 14,
    paddingVertical:   12,
    color:           WHITE,
    fontSize:        14,
    marginBottom:    20,
  },
  modalButtons: {
    flexDirection:  'row',
    justifyContent: 'flex-end',
    gap:            12,
  },
  modalCancel: {
    paddingVertical:   10,
    paddingHorizontal: 16,
  },
  modalCancelText: {
    color:    DIM,
    fontSize: 14,
    fontWeight: '500',
  },
  modalSave: {
    backgroundColor: ORANGE,
    borderRadius:    10,
    paddingVertical:   10,
    paddingHorizontal: 20,
  },
  modalSaveText: {
    color:      '#0E0F12',
    fontSize:   14,
    fontWeight: '700',
  },
});