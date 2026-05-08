// app/(auth)/_layout.tsx
// Layout for all auth screens: login, signup, consent.
// Simple stack with no visible header — each screen has its own UI.

import { Stack } from 'expo-router';

export default function AuthLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: '#0f0f0f' },
        animation: 'slide_from_right',
      }}
    />
  );
}