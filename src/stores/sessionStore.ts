// src/stores/sessionStore.ts
// Session state — cooking session lifecycle, standby mode, subscription status,
// selected dish/variant, custom recipe context, and recipe steps.
// Everything that dies when the session ends lives here.

import { create } from 'zustand';
import type { RecipeStep } from '../types';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface SubscriptionState {
  plan: string;
  sessions_used: number;
  sessions_limit: number;
  is_active: boolean;
  period_end: string | null;
}

export interface SelectedVariant {
  dishId: string;
  variantId: string;
  label: string;
  region: string;
  time: number;
  difficulty: string;
  tagline: string;
}

export interface CustomRecipe {
  recipe_id: string;
  title: string;
  source_url: string | null;
  raw_text: string | null;
}

// How many people the user is cooking for.
// Set in dish-variants.tsx before navigating to dish-ingredients.
// Passed in every session payload so Claude scales quantities correctly.
export type Servings = 1 | 2 | 3 | 4 | 5;

interface SessionState {
  // ── Subscription ────────────────────────────────────────────────────────────
  subscription: SubscriptionState | null;
  sessionsAvailable: boolean;

  // ── Selected dish/variant ────────────────────────────────────────────────
  selectedVariant: SelectedVariant | null;

  // ── Custom recipe (recipe-input.tsx path) ───────────────────────────────
  customRecipe: CustomRecipe | null;

  // ── Active cooking session ───────────────────────────────────────────────
  isInSession: boolean;
  sessionId: string | null;
  recipeSteps: RecipeStep[];
  currentStepIndex: number;

  // ── Servings ─────────────────────────────────────────────────────────────
  servings: number;

  // ── Substitution note ─────────────────────────────────────────────────────
  // Comma-separated "original → substitute" pairs from dish-ingredients.tsx.
  // Passed as ingredients_manifest to chef-ai so Claude knows what was swapped.
  substitutionNote: string | null;

  // ── Standby mode ─────────────────────────────────────────────────────────
  isInStandby: boolean;

  // ── Actions ──────────────────────────────────────────────────────────────

  // Subscription
  setSubscription: (sub: SubscriptionState) => void;
  setSessionsAvailable: (available: boolean) => void;
  incrementSessionsUsed: () => void;

  // Dish selection
  setSelectedVariant: (variant: SelectedVariant | null) => void;
  clearSelectedVariant: () => void;

  // Custom recipe
  setCustomRecipe: (recipe: CustomRecipe | null) => void;
  clearCustomRecipe: () => void;

  // Session lifecycle
  startSession: (sessionId: string) => void;
  endSession: () => void;

  // Recipe steps — set from Claude's session_start response
  setRecipeSteps: (steps: RecipeStep[]) => void;
  clearRecipeSteps: () => void;
  setCurrentStepIndex: (index: number) => void;

  // Servings + substitutions
  setServings: (n: number) => void;
  setSubstitutionNote: (note: string | null) => void;

  // Standby
  enterStandby: () => void;
  exitStandby: () => void;

  // Full reset (between sessions)
  resetSession: () => void;
}

// ─── Store ───────────────────────────────────────────────────────────────────

export const useSessionStore = create<SessionState>((set, get) => ({
  // ── Initial state ─────────────────────────────────────────────────────────

  subscription: null,
  sessionsAvailable: false,
  selectedVariant: null,
  customRecipe: null,
  isInSession: false,
  sessionId: null,
  recipeSteps: [],
  currentStepIndex: 0,
  isInStandby: false,
  servings: 1,
  substitutionNote: null,

  // ── Subscription actions ──────────────────────────────────────────────────

  setSubscription: (sub) => set({
    subscription: sub,
    // Available if active and sessions remain
    sessionsAvailable: sub.is_active && sub.sessions_used < sub.sessions_limit,
  }),

  setSessionsAvailable: (available) => set({ sessionsAvailable: available }),

  // ── Servings + substitution actions ──────────────────────────────────────
  // Clamp servings to 1-10 — prevents garbage values
  setServings: (n) => set({ servings: Math.max(1, Math.min(10, n)) }),
  setSubstitutionNote: (note) => set({ substitutionNote: note }),

  incrementSessionsUsed: () => set(state => {
    if (!state.subscription) return state;
    const updated = {
      ...state.subscription,
      sessions_used: state.subscription.sessions_used + 1,
    };
    return {
      subscription: updated,
      sessionsAvailable: updated.is_active && updated.sessions_used < updated.sessions_limit,
    };
  }),

  // ── Dish selection actions ────────────────────────────────────────────────

  setSelectedVariant: (variant) => set({ selectedVariant: variant }),
  clearSelectedVariant: () => set({ selectedVariant: null }),

  // ── Custom recipe actions ─────────────────────────────────────────────────

  setCustomRecipe: (recipe) => set({ customRecipe: recipe }),
  clearCustomRecipe: () => set({ customRecipe: null }),

  // ── Session lifecycle actions ─────────────────────────────────────────────

  startSession: (sessionId) => set({
    isInSession: true,
    sessionId,
    recipeSteps: [],
    currentStepIndex: 0,
    isInStandby: false,
  }),

  endSession: () => set({
    isInSession: false,
    sessionId: null,
    recipeSteps: [],
    currentStepIndex: 0,
    isInStandby: false,
    customRecipe: null,
    substitutionNote: null, // clear after session — don't bleed into next
    // Keep servings — user may cook same dish again immediately
  }),

  // ── Recipe steps actions ──────────────────────────────────────────────────

  setRecipeSteps: (steps) => set({ recipeSteps: steps }),
  clearRecipeSteps: () => set({ recipeSteps: [], currentStepIndex: 0 }),
  setCurrentStepIndex: (index) => set({ currentStepIndex: index }),

  // ── Standby actions ───────────────────────────────────────────────────────

  enterStandby: () => set({ isInStandby: true }),
  exitStandby: () => set({ isInStandby: false }),

  // ── Full reset ────────────────────────────────────────────────────────────
  // Call between sessions — clears all transient state but keeps subscription.

  resetSession: () => set(state => ({
    isInSession: false,
    sessionId: null,
    recipeSteps: [],
    currentStepIndex: 0,
    isInStandby: false,
    customRecipe: null,
    // Keep subscription and selectedVariant — user may cook the same dish again
  })),
}));