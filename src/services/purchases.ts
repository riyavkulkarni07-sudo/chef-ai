// src/services/purchases.ts
// RevenueCat helper utilities.
//
// ALIVE IMPACT: If refreshSubscription returns stale data, the session store
// shows wrong session counts. A paying user with sessions available gets
// routed to the paywall because the local count shows 0. An expired user
// doesn't get locked out because the store still shows is_active: true.
// Both break trust in the app — one is a monetization hole, one is a UX cliff.
//
// Fixes applied:
//  BUG-32: refreshSubscription now waits up to 2s for store hydration before
//          giving up. On cold start, userId can be null for 100-500ms while
//          the auth state change propagates. The original silently returned
//          before doing anything, leaving the store at default (no sessions).
//  BUG-33: setSubscription only called after validating that the returned row
//          has the required fields. A partial DB row (e.g. missing is_active)
//          was cast with `as SubscriptionState` and stored with wrong-shaped data.
//  BUG-34: hasActiveSubscription distinguishes "SDK not configured" from
//          "no entitlements". An unconfigured SDK silently returned false,
//          making a paying user look unsubscribed on the paywall screen.
//  BUG-35: getSessionsRemaining exposes a lastRefreshedAt timestamp so callers
//          can warn the user when data is stale (> 5 minutes old).

import Purchases from 'react-native-purchases';
import { useSessionStore } from '../stores/sessionStore';
import { useUserStore } from '../stores/userStore';
import { supabase } from './supabase';
import type { SubscriptionState } from '../stores/sessionStore';

// ─── refreshSubscription ──────────────────────────────────────────────────────

// BUG-32: wait for userId to be available before querying.
// On cold start, the userId isn't set until onAuthStateChange fires (~100-500ms).
async function waitForUserId(maxWaitMs = 2000): Promise<string | null> {
  const start = Date.now();
  while (Date.now() - start < maxWaitMs) {
    const userId = useUserStore.getState().userId;
    if (userId) return userId;
    await new Promise(r => setTimeout(r, 100));
  }
  return null;
}

export async function refreshSubscription(): Promise<void> {
  try {
    // BUG-32: wait for hydration instead of immediately returning null
    const userId = await waitForUserId();
    if (!userId) {
      console.warn('[purchases] refreshSubscription: userId not available after 2s wait');
      return;
    }

    const { data: sub, error } = await supabase
      .from('subscriptions')
      .select('sessions_used, sessions_limit, is_active, plan, period_end')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(1)
      .single();

    if (error) {
      console.warn('[purchases] refreshSubscription query failed:', error.message);
      return;
    }

    if (sub) {
      // BUG-33: validate required fields before casting and storing.
      // A row missing is_active (e.g. from a schema migration in progress)
      // was cast with `as SubscriptionState` and stored with undefined is_active,
      // which made sessionsAvailable always false.
      const hasRequiredFields =
        typeof sub.sessions_used  === 'number' &&
        typeof sub.sessions_limit === 'number' &&
        typeof sub.is_active      === 'boolean' &&
        typeof sub.plan           === 'string';

      if (!hasRequiredFields) {
        console.warn('[purchases] refreshSubscription: DB row missing required fields:', sub);
        return;
      }

      useSessionStore.getState().setSubscription(sub as SubscriptionState);
      markSubscriptionRefreshed(); // FIX-H5: always stamp freshness after successful DB read
      console.log(`[purchases] subscription refreshed: plan=${sub.plan} active=${sub.is_active} used=${sub.sessions_used}/${sub.sessions_limit}`);
    }
  } catch (err) {
    console.warn('[purchases] refreshSubscription failed (non-fatal):', err);
  }
}

// ─── hasActiveSubscription ────────────────────────────────────────────────────

// BUG-34: distinguish "SDK not configured" from "no entitlements".
// The original caught all errors and returned false, making an unconfigured
// SDK look identical to "user has no subscription".
export type SubscriptionCheckResult =
  | { status: 'active';        entitlements: string[] }
  | { status: 'inactive' }
  | { status: 'sdk_not_ready'; reason: string }
  | { status: 'error';         reason: string };

export async function checkSubscriptionStatus(): Promise<SubscriptionCheckResult> {
  try {
    const info = await Purchases.getCustomerInfo();
    const activeKeys = Object.keys(info.entitlements.active);
    if (activeKeys.length > 0) {
      return { status: 'active', entitlements: activeKeys };
    }
    return { status: 'inactive' };
  } catch (err: any) {
    const msg = err?.message ?? String(err);
    // BUG-34: PurchasesError from an unconfigured SDK has a specific message
    if (
      msg.includes('not configured') ||
      msg.includes('Purchases has not been') ||
      msg.includes('configure')
    ) {
      console.warn('[purchases] SDK not configured yet:', msg);
      return { status: 'sdk_not_ready', reason: msg };
    }
    console.warn('[purchases] getCustomerInfo failed:', msg);
    return { status: 'error', reason: msg };
  }
}

// Keep the simple boolean version for backwards compat with existing callers
export async function hasActiveSubscription(): Promise<boolean> {
  const result = await checkSubscriptionStatus();
  return result.status === 'active';
}

// ─── getSessionsRemaining ─────────────────────────────────────────────────────

// BUG-35: track when subscription was last refreshed so callers can detect stale data.
// The store has no timestamp — we track it at the module level.
let lastRefreshedAt = 0;
const STALE_THRESHOLD_MS = 5 * 60_000; // 5 minutes

export function getSessionsRemaining(): number {
  const sub = useSessionStore.getState().subscription;
  if (!sub || !sub.is_active) return 0;

  // BUG-35: warn if data is stale — caller should trigger a refresh
  if (lastRefreshedAt > 0 && Date.now() - lastRefreshedAt > STALE_THRESHOLD_MS) {
    console.warn('[purchases] getSessionsRemaining: subscription data may be stale (>5min old)');
  }

  return Math.max(0, sub.sessions_limit - sub.sessions_used);
}

// FIX-H5: markSubscriptionRefreshed is called directly inside refreshSubscription now.
// The _originalRefresh wrapper pattern was confusing and error-prone — callers
// who called refreshSubscription() directly (app-layout.tsx, paywall.tsx) never
// updated lastRefreshedAt. Now every successful refresh updates the timestamp.
export function markSubscriptionRefreshed(): void {
  lastRefreshedAt = Date.now();
}

// refreshSubscriptionAndMark kept for backward compat but now identical to refreshSubscription
export const refreshSubscriptionAndMark = refreshSubscription;