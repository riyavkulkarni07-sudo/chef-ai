// app/_layout.tsx
// Root layout. Handles:
//   - Supabase auth state → routes to (auth) or (app)
//   - RevenueCat initialisation with Supabase user ID
//   - Global token refresh → propagated to all services
//   - Expo Router stack setup

import React, { useEffect, useRef, useState } from 'react';
import { View, ActivityIndicator, StyleSheet, Platform } from 'react-native';
import { Slot, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import Purchases from 'react-native-purchases';
import { supabase } from '../src/services/supabase';
import { useUserStore } from '../src/stores/userStore';
import type { Session } from '@supabase/supabase-js';

// ─── Constants ────────────────────────────────────────────────────────────────

const REVENUECAT_IOS_KEY = process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY ?? '';
const REVENUECAT_ANDROID_KEY = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY ?? '';

// ─── Root layout ─────────────────────────────────────────────────────────────

export default function RootLayout() {
  const router = useRouter();
  const segments = useSegments();
  const { setProfile, clearProfile } = useUserStore();
  const [session, setSession] = useState<Session | null | undefined>(undefined); // undefined = loading
  // useRef — not useState — so the onAuthStateChange closure always sees the
  // current value without going stale after token refreshes.
  const rcInitialisedRef = useRef(false);

  // ─── Initialise RevenueCat once ──────────────────────────────────────────

  useEffect(() => {
    try {
      Purchases.configure({
        apiKey: Platform.OS === 'ios' ? REVENUECAT_IOS_KEY : REVENUECAT_ANDROID_KEY,
        // appUserID set after auth — see below
      });
    } catch (err) {
      console.warn('RevenueCat configure failed:', err);
    }
  }, []);

  // ─── Auth state listener ─────────────────────────────────────────────────

  useEffect(() => {
    // Get initial session
    supabase.auth.getSession().then(({ data: { session: s } }) => {
      setSession(s);
    });

    // Listen for changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, s) => {
        setSession(s);

        if (s?.user) {
          // Load profile
          const { data: profile } = await supabase
            .from('user_profiles')
            .select('*')
            .eq('id', s.user.id)
            .single();
          if (profile) setProfile(profile);

          // Link RevenueCat to this user — critical for webhook matching
          // Must use the Supabase UUID as the RevenueCat app_user_id
          if (!rcInitialisedRef.current) {
            try {
              await Purchases.logIn(s.user.id);
              rcInitialisedRef.current = true;
            } catch (err) {
              console.warn('RevenueCat logIn failed:', err);
            }
          }
        } else {
          clearProfile();
          // Log out of RevenueCat too — prevents session bleed between accounts
          try {
            await Purchases.logOut();
          } catch { /* ignore — user may not have been logged in */ }
          rcInitialisedRef.current = false;
        }
      }
    );

    return () => subscription.unsubscribe();
  }, []);

  // ─── Route guard ─────────────────────────────────────────────────────────

  useEffect(() => {
    if (session === undefined) return; // still loading

    const inAuthGroup = segments[0] === '(auth)';
    const inAppGroup = segments[0] === '(app)';

    if (!session && !inAuthGroup) {
      // Not signed in — go to login
      router.replace('/(auth)/login');
    } else if (session && !inAppGroup) {
      // Signed in — go to app
      // Check consent first
      const needsConsent = !session.user.user_metadata?.consent_given;
      if (needsConsent) {
        router.replace('/(auth)/consent');
      } else {
        router.replace('/(app)/');
      }
    }
  }, [session, segments]);

  // ─── Loading state ───────────────────────────────────────────────────────

  if (session === undefined) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color="#fff" />
      </View>
    );
  }

  return (
    <>
      <StatusBar style="light" />
      <Slot />
    </>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    backgroundColor: '#0f0f0f',
    alignItems: 'center',
    justifyContent: 'center',
  },
});