// src/utils/deleteAccount.ts
// Shared account deletion utility used by paywall.tsx and settings.tsx.
//
// Fixes applied:
//  BUG-56: SUPABASE_URL null check before fetch. Without it, the URL becomes
//          "undefined/functions/v1/delete-account" — a valid URL that returns
//          404, which the user sees as "Deletion failed" with no useful context.
//  BUG-57: HTTP 401 now shows "Please sign in again" instead of the generic
//          "Deletion failed" message. An expired token is the most common cause.
//  BUG-58: res.json() failure now logs the raw response text for debugging.
//          An HTML error page from a proxy/CDN was being swallowed as {}.
//  BUG-59: supabase.auth.signOut() is now awaited with a 3s timeout before
//          calling onSuccess. Previously the UI navigated away while auth state
//          was still 'signed in', causing a race with onAuthStateChange.

import { Alert } from 'react-native';
import { useUserStore } from '../stores/userStore';
import { supabase } from '../services/supabase';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;

export function confirmAndDeleteAccount(
  onSuccess?: () => void,
): void {
  Alert.alert(
    'Delete all my data',
    'This permanently deletes your account, profile, cooking history, and subscription. This cannot be undone.',
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text:  'Delete everything',
        style: 'destructive',
        onPress: () => void executeDeleteAccount(onSuccess),
      },
    ]
  );
}

async function executeDeleteAccount(onSuccess?: () => void): Promise<void> {
  // BUG-56: check SUPABASE_URL before building the URL
  if (!SUPABASE_URL) {
    Alert.alert('Configuration error', 'App is not configured correctly. Please contact support@chefai.app.');
    return;
  }

  const token = useUserStore.getState().accessToken;
  if (!token) {
    Alert.alert('Error', 'Please sign in again before deleting your account.');
    return;
  }

  try {
    const res = await fetch(
      `${SUPABASE_URL}/functions/v1/delete-account`,
      {
        method:  'POST',
        headers: { Authorization: `Bearer ${token}` },
      }
    );

    // BUG-57: 401 = expired token, not a generic failure
    if (res.status === 401) {
      Alert.alert('Session expired', 'Please sign out and sign back in, then try again.');
      return;
    }

    // BUG-58: try to parse JSON, but log raw text on failure
    let data: any = {};
    try {
      data = await res.json();
    } catch {
      const rawText = await res.text().catch(() => '');
      console.error('[deleteAccount] non-JSON response:', res.status, rawText.slice(0, 200));
      // data stays {} — will fall through to the generic error below
    }

    if (res.ok && data.success) {
      // BUG-59: await signOut with a timeout before calling onSuccess.
      // The old code called onSuccess immediately, potentially navigating away
      // while auth state was still 'signed in', causing a double-nav race.
      const signOutPromise = supabase.auth.signOut();
      const timeout        = new Promise(r => setTimeout(r, 3000)); // 3s max
      await Promise.race([signOutPromise, timeout]);

      onSuccess?.();
      // Note: if no onSuccess is provided, root layout's onAuthStateChange
      // will fire SIGNED_OUT and navigate to login automatically.
    } else {
      console.error('[deleteAccount] edge function error:', data);
      Alert.alert(
        'Deletion failed',
        data.message ?? 'Could not delete your account. Please email support@chefai.app.',
      );
    }
  } catch (err: any) {
    const isNetworkError =
      err.message?.includes('Network request failed') ||
      err.message?.includes('fetch');

    if (isNetworkError) {
      Alert.alert(
        'No connection',
        'Check your internet connection and try again. Your data has not been deleted.',
      );
    } else {
      console.error('[deleteAccount] unexpected error:', err);
      Alert.alert(
        'Something went wrong',
        'Please email support@chefai.app to request data deletion. We process all requests within 30 days.',
      );
    }
  }
}