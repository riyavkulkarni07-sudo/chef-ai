// src/stores/userStore.ts
// User identity and profile store.
//
// ALIVE IMPACT: The profile drives the AI's entire personality — skill level,
// talkativeness, dietary needs, alert sensitivity. If the profile load hangs
// (bug 67: no loading indicator), screens fall back to 'beginner'/'balanced'
// permanently without the user knowing. If updateProfile is a no-op when profile
// is null (bug 65), consent data is silently dropped and the user gets stuck on
// the consent screen forever.
//
// Fixes applied:
//  BUG-65: pendingUpdates queue. If updateProfile is called before the profile
//          loads (e.g. consent.tsx fires immediately after signup), updates are
//          queued and flushed when setProfile is called. Nothing is lost.
//  BUG-66: accessToken is in-memory and lost on OS kill. Documented contract:
//          callers that need a token on cold start must read from
//          supabase.auth.getSession() as a one-time fallback, not from this store.
//          The store is the fast path; getSession() is the cold-start safety net.
//  BUG-67: isProfileLoading and profileError added. Screens can now distinguish
//          "profile is loading" from "profile failed" from "user has no profile".

import { create } from 'zustand';
import type { UserProfile } from '../types';

interface UserState {
  // ── Identity — set synchronously from session object ─────────────────────
  // CONTRACT (BUG-66): These are set by onAuthStateChange in _layout.tsx.
  // They are NOT available on cold-start before that fires (~100-500ms).
  // Any service that needs userId/accessToken on cold start must use
  // supabase.auth.getSession() as a one-time fallback, then use the store
  // for all subsequent reads within the session.
  userId:      string | null;
  accessToken: string | null;
  email:       string | null;

  // ── Profile — loaded async from user_profiles table ──────────────────────
  // BUG-67: loading and error states so screens can show correct UI
  profile:        UserProfile | null;
  isProfileLoading: boolean;
  profileError:     string | null;

  // Onboarding flow flag — mirrors AsyncStorage(ONBOARDING_KEY) but is reactive
  // so the route guard in _layout.tsx re-evaluates the moment onboarding completes
  // (avoids the stale-flag redirect bounce).
  onboardingComplete: boolean;

  // ── Actions ───────────────────────────────────────────────────────────────
  setUserId:        (id: string)    => void;
  clearUserId:      ()              => void;
  setAccessToken:   (token: string) => void;
  clearAccessToken: ()              => void;
  setEmail:         (email: string | null) => void;
  clearEmail:       ()              => void;

  setProfile:     (profile: UserProfile) => void;
  setProfileLoading: (loading: boolean)  => void;
  setProfileError:   (error: string | null) => void;

  setOnboardingComplete: (complete: boolean) => void;

  // BUG-65: updateProfile queues updates if profile hasn't loaded yet
  updateProfile:  (updates: Partial<UserProfile>) => void;
  clearProfile:   ()              => void;
}

// BUG-65: pending updates queue — module-level so it survives re-renders
let _pendingUpdates: Partial<UserProfile>[] = [];

export const useUserStore = create<UserState>()((set, get) => ({
  userId:           null,
  accessToken:      null,
  email:            null,
  profile:          null,
  isProfileLoading: false,
  profileError:     null,
  onboardingComplete: false,

  setUserId:        (id)    => set({ userId: id }),
  clearUserId:      ()      => set({ userId: null }),
  setAccessToken:   (token) => set({ accessToken: token }),
  setEmail:         (email: string | null) => set({ email }),
  clearAccessToken: ()      => set({ accessToken: null }),
  clearEmail:       ()      => set({ email: null }),

  // BUG-67: setProfile clears loading/error and flushes any pending updates
  setProfile: (profile) => {
    let merged = profile;
    if (_pendingUpdates.length > 0) {
      // FIX-M7: capture length BEFORE resetting — log was always showing 0
      const pendingCount = _pendingUpdates.length;
      for (const update of _pendingUpdates) {
        merged = { ...merged, ...update };
      }
      _pendingUpdates = [];
      console.log('[userStore] flushed', pendingCount, 'pending profile updates');
    }
    set({ profile: merged, isProfileLoading: false, profileError: null });
  },

  // BUG-67: explicit loading state setter
  setProfileLoading: (loading) => set({ isProfileLoading: loading }),

  // BUG-67: explicit error state setter
  setProfileError: (error) => set({ profileError: error, isProfileLoading: false }),

  setOnboardingComplete: (complete) => set({ onboardingComplete: complete }),

  // BUG-65: if profile hasn't loaded yet, queue the update.
  // Queued updates are flushed when setProfile is called.
  // This prevents consent.tsx, settings.tsx etc. from silently losing
  // updates they fire before the async profile DB fetch completes.
  updateProfile: (updates) => set((state) => {
    if (!state.profile) {
      // Profile not loaded yet — queue for later
      _pendingUpdates.push(updates);
      console.log('[userStore] profile not loaded — queued update:', Object.keys(updates));
      return state;
    }
    return { profile: { ...state.profile, ...updates } };
  }),

  clearProfile: () => {
    // Also clear any pending updates — they belong to the previous session
    _pendingUpdates = [];
    set({ profile: null, isProfileLoading: false, profileError: null });
  },
}));