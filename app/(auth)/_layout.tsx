// app/(auth)/_layout.tsx
// Layout for auth screens (login, signup, consent).
//
// Fix applied:
//  BUG-179: StatusBar removed from here. It was also rendered in root _layout.tsx,
//           causing two competing StatusBar components. Expo's StatusBar uses a
//           stack internally so the last one wins, but two instances caused
//           flickering on navigation between auth and app groups.
//           The single StatusBar in root _layout.tsx covers the whole app.

import { Stack } from 'expo-router';

export default function AuthLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown:  false,
        contentStyle: { backgroundColor: '#0f0f0f' },
        animation:    'slide_from_right',
      }}
    />
  );
}