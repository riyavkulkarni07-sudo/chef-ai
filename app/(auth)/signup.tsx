// app/(auth)/signup.tsx
// Email + password signup with age gate (must be 13+).
// On success: root layout routes to /(auth)/consent automatically.
//
// IMPORTANT: Disable email confirmation in Supabase dashboard:
//   Auth → Providers → Email → Confirm email → OFF
// Without this, new users will not be signed in immediately on mobile.

import React, { useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, TextInput, TouchableOpacity,
  ActivityIndicator, KeyboardAvoidingView, Platform, Alert,
  ScrollView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '../../src/services/supabase';

export default function SignupScreen() {
  const router = useRouter();
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm]   = useState('');
  const [birthYear, setBirthYear] = useState('');
  const [loading, setLoading]   = useState(false);

  // ── Validation ──────────────────────────────────────────────────────────────

  const validate = useCallback((): string | null => {
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) return 'Email is required.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) return 'Enter a valid email address.';
    if (password.length < 8) return 'Password must be at least 8 characters.';
    if (password !== confirm) return 'Passwords do not match.';

    const year = parseInt(birthYear, 10);
    if (!birthYear || isNaN(year)) return 'Enter your birth year (e.g. 2005).';
    const currentYear = new Date().getFullYear();
    const age = currentYear - year;
    if (age < 13) return 'You must be at least 13 years old to use ChefAI.';
    if (age > 120) return 'Enter a valid birth year.';

    return null;
  }, [email, password, confirm, birthYear]);

  // ── Submit ──────────────────────────────────────────────────────────────────

  const handleSignup = useCallback(async () => {
    const validationError = validate();
    if (validationError) {
      Alert.alert('Invalid details', validationError);
      return;
    }

    const trimmedEmail = email.trim().toLowerCase();
    const currentYear  = new Date().getFullYear();
    const age          = currentYear - parseInt(birthYear, 10);

    setLoading(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          // Store age_verified in user_metadata so it's immediately available
          data: {
            age_verified: age >= 13,
            consent_given: false,
          },
        },
      });

      if (error) {
        Alert.alert('Sign up failed', error.message);
        return;
      }

      if (!data.session) {
        // Email confirmation is enabled — tell user to check email.
        // This should not happen if you've disabled email confirmation in Supabase.
        Alert.alert(
          'Check your email',
          'We sent you a confirmation link. Click it to activate your account.',
          [{ text: 'OK', onPress: () => router.replace('/(auth)/login') }]
        );
        return;
      }

      // Session created — root layout's onAuthStateChange fires automatically.
      // It loads the profile and routes to /(auth)/consent (consent_given = false).

    } catch {
      Alert.alert('Sign up failed', 'Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, [email, password, confirm, birthYear, validate, router]);

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.logo}>🍳</Text>
          <Text style={styles.title}>Create account</Text>
          <Text style={styles.subtitle}>Start cooking smarter</Text>
        </View>

        {/* Form */}
        <View style={styles.form}>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Email</Text>
            <TextInput
              style={styles.input}
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              placeholderTextColor="#444"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="next"
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Password</Text>
            <TextInput
              style={styles.input}
              value={password}
              onChangeText={setPassword}
              placeholder="At least 8 characters"
              placeholderTextColor="#444"
              secureTextEntry
              returnKeyType="next"
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Confirm password</Text>
            <TextInput
              style={styles.input}
              value={confirm}
              onChangeText={setConfirm}
              placeholder="Same password again"
              placeholderTextColor="#444"
              secureTextEntry
              returnKeyType="next"
            />
          </View>

          {/* Age gate — no date picker needed, just birth year */}
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Birth year</Text>
            <TextInput
              style={styles.input}
              value={birthYear}
              onChangeText={setBirthYear}
              placeholder="e.g. 2000"
              placeholderTextColor="#444"
              keyboardType="number-pad"
              maxLength={4}
              returnKeyType="done"
              onSubmitEditing={handleSignup}
            />
            <Text style={styles.ageNote}>You must be 13 or older to use ChefAI.</Text>
          </View>

          <TouchableOpacity
            style={[styles.primaryButton, loading && styles.buttonDisabled]}
            onPress={handleSignup}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Text style={styles.primaryButtonText}>Create account</Text>
            )}
          </TouchableOpacity>
        </View>

        {/* Footer */}
        <View style={styles.footer}>
          <Text style={styles.footerText}>Already have an account?</Text>
          <TouchableOpacity onPress={() => router.replace('/(auth)/login')}>
            <Text style={styles.footerLink}>Sign in</Text>
          </TouchableOpacity>
        </View>

      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f0f0f' },
  content:   { flexGrow: 1, justifyContent: 'center', padding: 24 },

  header:   { alignItems: 'center', marginBottom: 36 },
  logo:     { fontSize: 44, marginBottom: 10 },
  title:    { fontSize: 26, fontWeight: '700', color: '#fff', marginBottom: 4 },
  subtitle: { fontSize: 14, color: '#666' },

  form:       { marginBottom: 28 },
  fieldGroup: { marginBottom: 18 },
  label:      { fontSize: 11, fontWeight: '600', color: '#888', marginBottom: 7, textTransform: 'uppercase', letterSpacing: 0.5 },
  input:      { backgroundColor: '#161616', borderRadius: 10, borderWidth: 1, borderColor: '#222', padding: 14, color: '#fff', fontSize: 15 },
  ageNote:    { fontSize: 12, color: '#555', marginTop: 6 },

  primaryButton:     { backgroundColor: '#222', borderRadius: 12, paddingVertical: 16, alignItems: 'center', borderWidth: 1, borderColor: '#333', marginTop: 8 },
  buttonDisabled:    { opacity: 0.5 },
  primaryButtonText: { color: '#fff', fontSize: 16, fontWeight: '600' },

  footer:     { flexDirection: 'row', justifyContent: 'center', gap: 6 },
  footerText: { color: '#555', fontSize: 14 },
  footerLink: { color: '#60a5fa', fontSize: 14, fontWeight: '500' },
});