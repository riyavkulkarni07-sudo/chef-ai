// src/services/analytics.ts
// Analytics event logging. All events are opt-in — only fires when
// user has enabled analytics in Settings (analytics_enabled: true).
//
// ALIVE IMPACT: Analytics bugs are low-urgency but they pollute the DB with
// duplicate session_id values in the metadata column (bug 29), making it
// impossible to correlate events from a single cooking session. This breaks
// any future "what did the AI say vs what did the user do" analysis that
// could be used to improve the AI's responses.
//
// Fixes applied:
//  BUG-28: removed userId guard that silently dropped ALL events during
//          the 500ms-2s profile hydration window on cold start.
//          user_id was never inserted anyway (anonymous by design) so
//          checking userId existence was both wrong and harmful.
//  BUG-29: session_id stripped from metadata before insert so it doesn't
//          appear in both the dedicated session_id column AND inside the
//          metadata JSON blob. Analytics queries filtering on
//          metadata->>'session_id' were getting inconsistent results.
//  BUG-30: catch block now logs with console.warn so silent analytics
//          failures are visible in production logs.
//  BUG-31: store imports renamed from useUserStore/useSessionStore to
//          userStore/sessionStore (the Zustand store objects, not React hooks).
//          The use* prefix was misleading ESLint's react-hooks/rules-of-hooks.

import { supabase } from './supabase';
import { useUserStore as userStore } from '../stores/userStore';
import { useSessionStore as sessionStore } from '../stores/sessionStore';

export async function logEvent(
  eventType: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  try {
    // BUG-28: check analytics_enabled, not userId.
    // userId was never inserted (anonymous by design) so checking it
    // silently dropped all events during the profile hydration window.
    const profile = userStore.getState().profile;
    if (!profile?.analytics_enabled) return;

    // BUG-29: strip session_id from metadata before inserting.
    // session_id belongs in the dedicated column, not inside the JSON blob.
    // Keeping it in both caused analytics queries to return different counts
    // depending on whether they filtered on the column or the JSON field.
    const { session_id: metaSessionId, ...cleanMetadata } = metadata;

    const sessionId =
      metaSessionId as string ??
      sessionStore.getState().sessionId ??
      (typeof crypto !== 'undefined' ? crypto.randomUUID() : `${Date.now()}`);

    await supabase.from('analytics_events').insert({
      session_id: sessionId,
      event_type: eventType,
      metadata:   cleanMetadata,
    });

  } catch (err) {
    // BUG-30: analytics failures should be visible in prod logs.
    // The session is never affected, but silent drops mean we have no
    // idea how much data we're losing if Supabase has an outage.
    console.warn('[analytics] logEvent failed (non-fatal):', eventType, err);
  }
}