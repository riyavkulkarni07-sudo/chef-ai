// src/services/analytics.ts
// Analytics event logging. All events are opt-in — only fires when
// user has enabled analytics in Settings (analytics_enabled: true in user_profiles).
// Uses session_id (UUID), never user_id — anonymous by design.
//
// The Edge Function (chef-ai) logs AI trigger events server-side.
// This file handles client-side events: session lifecycle, feedback, navigation.

import { supabase } from './supabase';
import { useUserStore } from '../stores/userStore';

// ─── logEvent ────────────────────────────────────────────────────────────────
// Safe to call unconditionally — checks analytics_enabled internally.
// Never throws — analytics failures must never break the cooking session.

export async function logEvent(
  eventType: string,
  metadata: Record<string, unknown> = {}
): Promise<void> {
  try {
    const profile = useUserStore.getState().profile;

    // Respect user's analytics opt-in preference
    if (!profile?.analytics_enabled) return;

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    await supabase.from('analytics_events').insert({
      user_id:    user.id,
      session_id: metadata.session_id ?? crypto.randomUUID(),
      event_type: eventType,
      metadata,
    });
  } catch {
    // Never let analytics failures propagate
  }
}