// app/_layout.tsx
// Root layout. Handles auth state, RevenueCat, routing.
//
// Fixes applied:
//  BUG-169: needsConsent reads from userStore.profile.consent_given (DB truth).
//  BUG-173: profile select lists explicit columns.
//  BUG-174: clearProfile/clearUserId/clearAccessToken race fix.
//  ONBOARDING: pre-auth onboarding gate (screens 1–4) before auth.
//  PREFS FLUSH: onboarding dietary prefs written to user_profiles.dietary_needs
//               after the first profile load post-login.
//  ONBOARDING5: post-consent paywall onboarding gate (screen 5).
//               Shown once after consent; sets ONBOARDING5_KEY when dismissed.
//  NAME CACHE: user_metadata.full_name cached to AsyncStorage on every SIGNED_IN
//              so onboarding-paywall can greet the user by name immediately.

import React, { useEffect, useRef, useState } from 'react';
import { View, ActivityIndicator, StyleSheet, Platform } from 'react-native';
import { Slot, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import Purchases from 'react-native-purchases';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../src/services/supabase';
import { useUserStore } from '../src/stores/userStore';
import { ONBOARDING_KEY, ONBOARDING_PREFS_KEY, buildDietaryString } from './onboarding';
import { ONBOARDING5_KEY, USER_NAME_KEY } from './onboarding-paywall';
import type { OnboardingPrefs } from './onboarding';
import type { Session } from '@supabase/supabase-js';
import type { UserProfile } from '../src/types';

const REVENUECAT_IOS_KEY     = process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY     ?? '';
const REVENUECAT_ANDROID_KEY = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY ?? '';

const PROFILE_FETCH_EVENTS = new Set(['SIGNED_IN', 'INITIAL_SESSION', 'USER_UPDATED']);

const PROFILE_COLUMNS = [
  'id', 'skill_level', 'consent_given', 'consent_given_at',
  'analytics_enabled', 'transcript_logging_enabled', 'age_verified',
  'dietary_needs', 'cuisine_preferences', 'talkativeness',
  'alert_sensitivity', 'sessions_completed', 'common_corrections', 'created_at',
].join(', ');

/**
 * Flushes pending onboarding dietary prefs (from screen 4) into
 * user_profiles.dietary_needs the first time the profile loads after login.
 * Never overwrites prefs the user set later via Settings.
 */
async function flushOnboardingPrefs(userId: string, currentDietaryNeeds: string): Promise<string | null> {
  try {
    const raw = await AsyncStorage.getItem(ONBOARDING_PREFS_KEY);
    if (!raw) return null;

    const alreadyHasPrefs = currentDietaryNeeds && currentDietaryNeeds !== 'any';
    if (alreadyHasPrefs) {
      await AsyncStorage.removeItem(ONBOARDING_PREFS_KEY);
      return null;
    }

    const prefs: OnboardingPrefs = JSON.parse(raw);
    const dietary_needs = buildDietaryString(prefs);
    if (!dietary_needs) {
      await AsyncStorage.removeItem(ONBOARDING_PREFS_KEY);
      return null;
    }

    const { error } = await supabase
      .from('user_profiles')
      .update({ dietary_needs })
      .eq('id', userId);

    if (error) {
      console.warn('[onboarding prefs] Supabase write failed:', error.message);
      return null;
    }

    await AsyncStorage.removeItem(ONBOARDING_PREFS_KEY);
    console.log('[onboarding prefs] flushed dietary_needs:', dietary_needs);
    return dietary_needs;
  } catch (err) {
    console.warn('[onboarding prefs] flush error:', err);
    return null;
  }
}

export default function RootLayout() {
  const router   = useRouter();
  const segments = useSegments();
  const {
    setProfile, clearProfile,
    setAccessToken, clearAccessToken,
    setUserId, clearUserId,
    setEmail, clearEmail,
    updateProfile,
  } = useUserStore();

  const [session,          setSession]          = useState<Session | null | undefined>(undefined);
  const [bootstrapped,     setBootstrapped]      = useState(false);
  const [onboardingDone,   setOnboardingDone]    = useState<boolean | undefined>(undefined);
  const [onboarding5Done,  setOnboarding5Done]   = useState<boolean | undefined>(undefined);

  const rcInitialisedRef = useRef(false);

  useEffect(() => {
    // 1. Configure RevenueCat
    const rcKey = Platform.OS === 'ios' ? REVENUECAT_IOS_KEY : REVENUECAT_ANDROID_KEY;
    if (rcKey) {
      try { Purchases.configure({ apiKey: rcKey }); }
      catch (err) { console.warn('RevenueCat configure failed:', err); }
    } else {
      console.warn('RevenueCat: API key missing');
    }

    // 2. Bootstrap: read session + both onboarding flags in parallel
    Promise.all([
      supabase.auth.getSession(),
      AsyncStorage.getItem(ONBOARDING_KEY),
      AsyncStorage.getItem(ONBOARDING5_KEY),
    ]).then(([{ data: { session: s } }, onboardingVal, onboarding5Val]) => {
      setSession(s);
      if (s?.access_token) setAccessToken(s.access_token);
      if (s?.user?.id)     setUserId(s.user.id);
      setOnboardingDone(onboardingVal   === '1');
      setOnboarding5Done(onboarding5Val === '1');
      setBootstrapped(true);
    });

    // 3. Auth state subscriber
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, s) => {
        setSession(s);

        if (s?.user) {
          if (s.access_token) setAccessToken(s.access_token);
          setUserId(s.user.id);
          if (s.user.email) setEmail(s.user.email);

          // NAME CACHE: store full_name from user_metadata so onboarding-paywall
          // can greet by name without waiting for a DB round-trip
          const fullName = s.user.user_metadata?.full_name as string | undefined;
          if (fullName) {
            AsyncStorage.setItem(USER_NAME_KEY, fullName).catch(() => {});
          }

          if (PROFILE_FETCH_EVENTS.has(event)) {
            const fetchingForUserId = s.user.id;
            const { data: profile } = await supabase
              .from('user_profiles')
              .select(PROFILE_COLUMNS)
              .eq('id', fetchingForUserId)
              .single();

            const currentUserId = useUserStore.getState().userId;
            if (profile && currentUserId === fetchingForUserId) {
              setProfile(profile as UserProfile);

              // PREFS FLUSH: push pending onboarding dietary prefs into DB
              const flushed = await flushOnboardingPrefs(
                fetchingForUserId,
                (profile as UserProfile).dietary_needs ?? '',
              );
              if (flushed) {
                updateProfile({ dietary_needs: flushed });
              }
            }
          }

          if (!rcInitialisedRef.current) {
            try {
              await Purchases.logIn(s.user.id);
              rcInitialisedRef.current = true;
            } catch (err) {
              console.warn('RevenueCat logIn failed:', err);
            }
          }

        } else {
          clearAccessToken();
          clearUserId();
          clearEmail();
          clearProfile();
          try { await Purchases.logOut(); } catch { /* ignore */ }
          rcInitialisedRef.current = false;
        }
      }
    );

    return () => subscription.unsubscribe();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Route guard ───────────────────────────────────────────────────────────

  useEffect(() => {
    if (!bootstrapped) return;

    const inAuthGroup        = segments[0] === '(auth)';
    const inAppGroup         = segments[0] === '(app)';
    const inOnboarding       = segments[0] === 'onboarding';
    const inOnboardingPaywall= segments[0] === 'onboarding-paywall';

    // GATE 1 — Pre-auth onboarding (screens 1–4)
    // Highest priority: show before auth on first install.
    if (!onboardingDone) {
      if (!inOnboarding) router.replace('/onboarding');
      return;
    }

    // GATE 2 — Auth
    if (!session && !inAuthGroup) {
      router.replace('/(auth)/login');
      return;
    }

    // GATE 3 — Post-auth routing (consent → paywall → app)
    // Skip if already on the paywall onboarding screen (don't interrupt it).
    if (session && !inAppGroup && !inOnboardingPaywall) {
      // BUG-169: read consent from DB profile, not JWT metadata
      const profile = useUserStore.getState().profile;

      if (!profile) {
        // Profile still loading — wait for setProfile() to re-trigger this effect
        return;
      }

      if (!profile.consent_given) {
        // Needs consent — stay in auth group; don't redirect if already there
        if (!inAuthGroup) router.replace('/(auth)/consent');
        return;
      }

      // GATE 4 — Post-consent paywall onboarding (screen 5)
      // Shown once after consent is given, before the main app.
      if (!onboarding5Done) {
        router.replace('/onboarding-paywall');
        return;
      }

      // All gates cleared → main app
      router.replace('/(app)/');
    }
  }, [bootstrapped, session, segments, onboardingDone, onboarding5Done]);

  if (!bootstrapped) {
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

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    backgroundColor: '#0f0f0f',
    alignItems: 'center',
    justifyContent: 'center',
  },
});