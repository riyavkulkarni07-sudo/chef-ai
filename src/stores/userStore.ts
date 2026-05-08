// src/stores/userStore.ts
// Global user profile state. Persists for the app lifetime.
// Populated by root layout on auth state change.

import { create } from 'zustand';
import type { UserProfile } from '../types';

interface UserStoreState {
  profile: UserProfile | null;
  setProfile: (profile: UserProfile) => void;
  updateProfile: (partial: Partial<UserProfile>) => void;
  clearProfile: () => void;
}

export const useUserStore = create<UserStoreState>((set) => ({
  profile: null,

  setProfile: (profile) => set({ profile }),

  updateProfile: (partial) => set((state) => ({
    profile: state.profile ? { ...state.profile, ...partial } : null,
  })),

  clearProfile: () => set({ profile: null }),
}));