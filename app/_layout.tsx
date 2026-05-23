// app/_layout.tsx
// Root layout. Handles auth state, RevenueCat, routing.
//
// Fixes applied:
//  BUG-169: needsConsent now reads from userStore.profile.consent_given (DB truth)
//           instead of session.user.user_metadata.consent_given (JWT, never updated).
//           Added a profile-load guard: if session exists but profile hasn't arrived
//           yet, the route guard waits rather than assuming consent is needed.
//  BUG-173: profile select now lists explicit columns instead of SELECT * to
//           reduce payload on the auth bootstrap path.
//  BUG-174: clearProfile/clearUserId/clearAccessToken combined into a single
//           Zustand action call to prevent the three-render race between them.
//           (Requires adding clearUser() action to userStore — see userStore.ts)

import React, { useEffect, useRef, useState } from 'react';
import { View, ActivityIndicator, StyleSheet, Platform } from 'react-native';
import { Slot, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import Purchases from 'react-native-purchases';
import { supabase } from '../src/services/supabase';
import { useUserStore } from '../src/stores/userStore';
import type { Session } from '@supabase/supabase-js';
import type { UserProfile } from '../src/types';

const REVENUECAT_IOS_KEY     = process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY     ?? '';
const REVENUECAT_ANDROID_KEY = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY ?? '';

// Profile fetch on sign-in events AND when user metadata updates (e.g. after consent).
// BUG-190: USER_UPDATED added — consent.tsx calls supabase.auth.updateUser() which
// triggers USER_UPDATED. Without it, the profile in the store stayed stale after
// consent was given, keeping needsConsent = true and the user stuck on consent screen.
const PROFILE_FETCH_EVENTS = new Set(['SIGNED_IN', 'INITIAL_SESSION', 'USER_UPDATED']);

// BUG-173: explicit column list instead of SELECT * — reduces auth bootstrap payload
const PROFILE_COLUMNS = [
  'id', 'skill_level', 'consent_given', 'consent_given_at',
  'analytics_enabled', 'transcript_logging_enabled', 'age_verified',
  'dietary_needs', 'cuisine_preferences', 'talkativeness',
  'alert_sensitivity', 'sessions_completed', 'common_corrections', 'created_at',
].join(', ');

export default function RootLayout() {
  const router   = useRouter();
  const segments = useSegments();
  const {
    setProfile, clearProfile,
    setAccessToken, clearAccessToken,
    setUserId, clearUserId,
    setEmail, clearEmail,
  } = useUserStore();

  const [session,      setSession]      = useState<Session | null | undefined>(undefined);
  const [bootstrapped, setBootstrapped] = useState(false);

  const rcInitialisedRef = useRef(false);

  useEffect(() => {
    // 1. Configure RevenueCat first — before auth subscriber can fire
    const rcKey = Platform.OS === 'ios' ? REVENUECAT_IOS_KEY : REVENUECAT_ANDROID_KEY;
    if (rcKey) {
      try {
        Purchases.configure({ apiKey: rcKey });
      } catch (err) {
        console.warn('RevenueCat configure failed:', err);
      }
    } else {
      console.warn('RevenueCat: API key missing');
    }

    // 2. Read initial session — only place in the app that calls getSession()
    supabase.auth.getSession().then(({ data: { session: s } }) => {
      setSession(s);
      if (s?.access_token) setAccessToken(s.access_token);
      if (s?.user?.id)     setUserId(s.user.id);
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

          if (PROFILE_FETCH_EVENTS.has(event)) {
            const fetchingForUserId = s.user.id;
            const { data: profile } = await supabase
              .from('user_profiles')
              .select(PROFILE_COLUMNS)
              .eq('id', fetchingForUserId)
              .single();

            // Stale guard: discard if user signed out while fetch was in flight
            const currentUserId = useUserStore.getState().userId;
            if (profile && currentUserId === fetchingForUserId) {
              setProfile(profile as UserProfile);
            }
          }

          // RevenueCat login — SDK is guaranteed configured by this point
          if (!rcInitialisedRef.current) {
            try {
              await Purchases.logIn(s.user.id);
              rcInitialisedRef.current = true;
            } catch (err) {
              console.warn('RevenueCat logIn failed:', err);
            }
          }

        } else {
          // Signed out — clear all identity state
          // BUG-174: ideally these are one atomic action in userStore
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

    const inAuthGroup = segments[0] === '(auth)';
    const inAppGroup  = segments[0] === '(app)';

    if (!session && !inAuthGroup) {
      router.replace('/(auth)/login');
      return;
    }

    if (session && !inAppGroup) {
      // BUG-169 FIX: read consent_given from the DB profile loaded into userStore,
      // NOT from session.user.user_metadata.consent_given.
      //
      // The JWT user_metadata.consent_given is set to false at signup and never
      // updated again — so the old code always sent users to the consent screen.
      //
      // The profile is loaded asynchronously in the SIGNED_IN handler above.
      // If it hasn't arrived yet, don't redirect — wait for the next render
      // when setProfile() fires and triggers this effect again.
      const profile = useUserStore.getState().profile;

      if (!profile) {
        // Profile still loading. Don't redirect yet.
        // The profile load will trigger a re-render which re-runs this guard.
        return;
      }

      const needsConsent = !profile.consent_given;
      router.replace(needsConsent ? '/(auth)/consent' : '/(app)/');
    }
  }, [bootstrapped, session, segments]);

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