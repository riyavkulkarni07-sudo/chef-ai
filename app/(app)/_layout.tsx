// app/(app)/_layout.tsx
// Layout for all authenticated screens.
// Handles: subscription check on mount, AppState camera/mic cleanup,
// and the navigation stack for all app screens.

import React, { useEffect, useRef } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { Stack } from 'expo-router';
import { useSessionStore } from '../../src/stores/sessionStore';
import { supabase } from '../../src/services/supabase';

export default function AppLayout() {
  const appState = useRef<AppStateStatus>(AppState.currentState);
  const { setSubscription } = useSessionStore();

  // ─── Load subscription on mount ────────────────────────────────────────────

  useEffect(() => {
    loadSubscription();
  }, []);

  const loadSubscription = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const { data: sub } = await supabase
      .from('subscriptions')
      .select('sessions_used, sessions_limit, is_active, plan, period_end')
      .eq('user_id', user.id)
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .limit(1)
      .single();

    if (sub) {
      setSubscription(sub);
      // Check if period has expired — is_active should be false but may lag
      // behind RevenueCat webhook. If period_end is in the past, treat as inactive.
      if (sub.period_end && new Date(sub.period_end) < new Date()) {
        setSubscription({ ...sub, is_active: false });
      }
    }
  };

  // ─── AppState listener — stop camera/mic when app backgrounds ──────────────
  // Engines handle their own cleanup via AppState listeners, but this is a
  // safety net at the layout level.

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (appState.current === 'active' && nextState.match(/inactive|background/)) {
        // App going to background — engines handle their own cleanup.
        // Nothing to do here unless we need layout-level coordination.
      }
      appState.current = nextState;
    });

    return () => subscription.remove();
  }, []);

  // ─── Stack navigator ───────────────────────────────────────────────────────

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: '#0f0f0f' },
        headerTintColor: '#fff',
        headerTitleStyle: { fontSize: 14, fontWeight: '600' },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: '#0f0f0f' },
        animation: 'slide_from_right',
      }}
    >
      <Stack.Screen
        name="index"
        options={{ title: 'ChefAI', headerShown: true }}
      />
      <Stack.Screen
        name="dish-search"
        options={{ title: 'Find a dish', headerShown: true }}
      />
      <Stack.Screen
        name="dish-variants"
        options={{ title: 'Choose a style', headerShown: true }}
      />
      <Stack.Screen
        name="recipe-input"
        options={{ title: 'Your recipe', headerShown: true }}
      />
      <Stack.Screen
        name="dish-ingredients"
        options={{
          title: "What you'll need",
          headerShown: true,
          animation: 'slide_from_right',
        }}
      />
      <Stack.Screen
        name="cooking-session"
        options={{
          title: 'Cooking',
          headerShown: false, // full-screen camera view — no header
          gestureEnabled: false, // prevent accidental swipe-back during session
          animation: 'fade',
        }}
      />
      <Stack.Screen
        name="nutrition-summary"
        options={{ title: 'Session complete', headerShown: true }}
      />
      <Stack.Screen
        name="paywall"
        options={{
          title: 'ChefAI Plans',
          headerShown: true,
          presentation: 'modal',
        }}
      />
      <Stack.Screen
        name="settings"
        options={{ title: 'Settings', headerShown: true }}
      />
    </Stack>
  );
}