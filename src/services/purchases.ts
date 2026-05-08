// src/services/purchases.ts
// RevenueCat helper utilities.
// Core SDK init is in app/_layout.tsx — this file has utility functions
// used by screens that need subscription info.

import Purchases from 'react-native-purchases';
import { useSessionStore } from '../stores/sessionStore';
import { supabase } from './supabase';
import type { SubscriptionState } from '../stores/sessionStore';

// ─── refreshSubscription ──────────────────────────────────────────────────────
// Refreshes subscription state from DB into sessionStore.
// Called after purchase, restore, or app foreground.

export async function refreshSubscription(): Promise<void> {
  try {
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
      useSessionStore.getState().setSubscription(sub as SubscriptionState);
    }
  } catch {
    // Non-fatal — subscription state may be stale but app continues
  }
}

// ─── hasActiveSubscription ────────────────────────────────────────────────────
// Checks RevenueCat customer info for active entitlements.
// Use as a secondary check when DB is stale.

export async function hasActiveSubscription(): Promise<boolean> {
  try {
    const info = await Purchases.getCustomerInfo();
    return Object.keys(info.entitlements.active).length > 0;
  } catch {
    return false;
  }
}

// ─── getSessionsRemaining ─────────────────────────────────────────────────────
// Returns sessions remaining from the store. Returns 0 if no subscription.

export function getSessionsRemaining(): number {
  const sub = useSessionStore.getState().subscription;
  if (!sub || !sub.is_active) return 0;
  return Math.max(0, sub.sessions_limit - sub.sessions_used);
}