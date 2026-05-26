// app/(app)/_layout.tsx
// Layout for all authenticated screens.
//
// Fixes applied:
//  BUG-175: loadSubscription now delegates to refreshSubscription() from
//           purchases.ts instead of duplicating the query with the wrong
//           is_active:true filter. One canonical subscription fetch function.
//  BUG-176: AppState listener now actually does something — re-fetches
//           subscription when app comes to foreground. Catches the case where
//           a user buys on another device or the subscription expires while
//           the app is backgrounded.
//  BUG-177: loadSubscription wrapped in useCallback so the useEffect
//           dependency array is satisfied without the ESLint warning.

import React, { useEffect, useRef, useCallback } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { Stack } from 'expo-router';
import { refreshSubscription } from '../../src/services/purchases';

export default function AppLayout() {
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);

  // BUG-175 + BUG-177: single canonical subscription refresh, wrapped in useCallback
  const loadSubscription = useCallback(async () => {
    await refreshSubscription();
  }, []);

  // Load subscription on mount
  useEffect(() => {
    void loadSubscription();
  }, [loadSubscription]);

  // BUG-176: AppState listener now refreshes subscription on foreground.
  // Previously it tracked state but never read appStateRef.current anywhere.
  // Now when the app comes back to foreground, we re-fetch subscription data
  // so session counts reflect purchases made on other devices or plan expirations.
  useEffect(() => {
    const appStateSub = AppState.addEventListener(
      'change',
      (nextState: AppStateStatus) => {
        const prev = appStateRef.current;
        appStateRef.current = nextState;

        // Foreground transition — data may be stale after backgrounding
        if (prev.match(/inactive|background/) && nextState === 'active') {
          void loadSubscription();
        }
      }
    );
    return () => appStateSub.remove();
  }, [loadSubscription]);

  return (
    <Stack
      screenOptions={{
        headerStyle:      { backgroundColor: '#0f0f0f' },
        headerTintColor:  '#fff',
        headerTitleStyle: { fontSize: 14, fontWeight: '600' },
        headerShadowVisible: false,
        contentStyle:     { backgroundColor: '#0f0f0f' },
        animation:        'slide_from_right',
      }}
    >
      <Stack.Screen name="index"             options={{ title: 'Solis',           headerShown: true }} />
      <Stack.Screen name="dish-search"       options={{ title: 'Find a dish',       headerShown: true }} />
      <Stack.Screen name="dish-variants"     options={{ title: 'Choose a style',    headerShown: true }} />
      <Stack.Screen name="recipe-input"      options={{ title: 'Your recipe',       headerShown: true }} />
      {/* BUG-178: removed redundant animation prop — screenOptions default covers it */}
      <Stack.Screen name="dish-ingredients"  options={{ title: "What you'll need",  headerShown: true }} />
      <Stack.Screen
        name="cooking-session"
        options={{
          title:          'Cooking',
          headerShown:    false,
          gestureEnabled: false,
          animation:      'fade',
        }}
      />
      <Stack.Screen
        name="camera-setup"
        options={{
          title:          'Camera Setup',
          headerShown:    false,
          gestureEnabled: false,
          animation:      'fade',
        }}
      />
      <Stack.Screen name="nutrition-summary" options={{ title: 'Session complete',  headerShown: true }} />
      <Stack.Screen name="paywall"           options={{ title: 'Solis Plans',      headerShown: true, presentation: 'modal' }} />
      <Stack.Screen name="settings"          options={{ title: 'Settings',          headerShown: true }} />
      <Stack.Screen name="profile"           options={{ title: 'Profile',           headerShown: true }} />
    </Stack>
  );
}