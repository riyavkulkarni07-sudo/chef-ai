// app/(auth)/login.tsx
// Email + password login.
//
// Fixes applied:
//  BUG-181: email trimmed on blur so the display matches what's submitted.
//           Previously spaces were visible in the input but silently trimmed
//           on submit — confusing "why isn't it logging in" UX.
//  BUG-182: "Forgot password?" added — calls supabase.auth.resetPasswordForEmail.
//           Previously users with forgotten passwords had no recovery path.
//  BUG-183: supabase stable import — no stale closure concern.

import React, { useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, TextInput, TouchableOpacity,
  ActivityIndicator, KeyboardAvoidingView, Platform, Alert,
  ScrollView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '../../src/services/supabase';

export default function LoginScreen() {
  const router = useRouter();
  const [email,    setEmail]    = useState('');
  const [password, setPassword] = useState('');
  const [loading,  setLoading]  = useState(false);
  const [resetting, setResetting] = useState(false);

  const handleLogin = useCallback(async () => {
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !password) {
      Alert.alert('Missing fields', 'Please enter your email and password.');
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });
      if (error) {
        Alert.alert('Sign in failed', error.message);
      }
      // Root layout's onAuthStateChange handles navigation automatically
    } catch {
      Alert.alert('Sign in failed', 'Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, [email, password]);

  // BUG-182: forgot password flow
  const handleForgotPassword = useCallback(async () => {
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) {
      Alert.alert('Enter your email', 'Type your email address above, then tap Forgot password.');
      return;
    }
    setResetting(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail);
      if (error) {
        Alert.alert('Reset failed', error.message);
      } else {
        Alert.alert(
          'Check your email',
          `We sent a password reset link to ${trimmedEmail}.`
        );
      }
    } catch {
      Alert.alert('Reset failed', 'Check your connection and try again.');
    } finally {
      setResetting(false);
    }
  }, [email]);

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <Text style={styles.logo}>🍳</Text>
          <Text style={styles.title}>ChefAI</Text>
          <Text style={styles.subtitle}>Sign in to your account</Text>
        </View>

        <View style={styles.form}>
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Email</Text>
            <TextInput
              style={styles.input}
              value={email}
              onChangeText={setEmail}
              // BUG-181: trim on blur so display matches submitted value
              onBlur={() => setEmail(e => e.trim().toLowerCase())}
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
              placeholder="Your password"
              placeholderTextColor="#444"
              secureTextEntry
              returnKeyType="done"
              onSubmitEditing={handleLogin}
            />
          </View>

          <TouchableOpacity
            style={[styles.primaryButton, loading && styles.buttonDisabled]}
            onPress={handleLogin}
            disabled={loading}
          >
            {loading
              ? <ActivityIndicator size="small" color="#fff" />
              : <Text style={styles.primaryButtonText}>Sign in</Text>
            }
          </TouchableOpacity>

          {/* BUG-182: forgot password */}
          <TouchableOpacity
            style={styles.forgotButton}
            onPress={handleForgotPassword}
            disabled={resetting}
          >
            <Text style={styles.forgotText}>
              {resetting ? 'Sending reset link...' : 'Forgot password?'}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerText}>Don't have an account?</Text>
          <TouchableOpacity onPress={() => router.replace('/(auth)/signup')}>
            <Text style={styles.footerLink}>Create one</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container:         { flex: 1, backgroundColor: '#0f0f0f' },
  content:           { flexGrow: 1, paddingTop: 80, padding: 24 },
  header:            { alignItems: 'center', marginBottom: 48 },
  logo:              { fontSize: 52, marginBottom: 12 },
  title:             { fontSize: 28, fontWeight: '700', color: '#fff', marginBottom: 6 },
  subtitle:          { fontSize: 15, color: '#666' },
  form:              { marginBottom: 32 },
  fieldGroup:        { marginBottom: 20 },
  label:             { fontSize: 12, fontWeight: '600', color: '#888', marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 },
  input:             { backgroundColor: '#161616', borderRadius: 10, borderWidth: 1, borderColor: '#222', padding: 14, color: '#fff', fontSize: 15 },
  primaryButton:     { backgroundColor: '#222', borderRadius: 12, paddingVertical: 16, alignItems: 'center', borderWidth: 1, borderColor: '#333', marginTop: 8 },
  buttonDisabled:    { opacity: 0.5 },
  primaryButtonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  forgotButton:      { alignItems: 'center', marginTop: 16 },
  forgotText:        { color: '#555', fontSize: 14 },
  footer:            { flexDirection: 'row', justifyContent: 'center', gap: 6 },
  footerText:        { color: '#555', fontSize: 14 },
  footerLink:        { color: '#60a5fa', fontSize: 14, fontWeight: '500' },
});