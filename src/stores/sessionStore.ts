// src/stores/sessionStore.ts
// Session state — cooking session lifecycle, standby, subscription, recipe steps.
//
// ALIVE IMPACT: The session store is the source of truth for "can the user cook?"
// Bug 60 (period_end ignored) means an expired subscriber still sees sessions
// as available. Bug 61 (no decrementSessionsUsed) means a failed session start
// leaves the count permanently one higher than reality — user loses a session
// they never used. Bug 62 (substitutionNote not cleared on startSession) means
// a substitution from the last cook bleeds into the new one.
//
// Fixes applied:
//  BUG-60: setSubscription checks period_end. A subscription whose period
//          expired server-side but whose is_active flag hasn't been flipped
//          yet (webhook delay) now correctly shows no sessions available.
//  BUG-61: decrementSessionsUsed added. Called by cooking-session when the
//          rollback_session RPC fires — keeps client state in sync with DB.
//  BUG-62: startSession now resets substitutionNote to null.
//  BUG-63: resetSession now includes selectedVariant: null so the dish
//          selection doesn't bleed into the next session after a hard crash.
//  BUG-64: MIN_SERVINGS and MAX_SERVINGS extracted as named constants.

import { create } from 'zustand';
import type { RecipeStep } from '../types';

// BUG-64: named constants — one place to change the limit
export const MIN_SERVINGS = 1;
export const MAX_SERVINGS = 10;

// ─── Types ─────────────────────────────────────────────────────────────────────

export interface SubscriptionState {
  plan:            string;
  sessions_used:   number;
  sessions_limit:  number;
  is_active:       boolean;
  period_end:      string | null;
}

export interface SelectedVariant {
  dishId:     string;
  variantId:  string;
  label:      string;
  region:     string;
  time:       number;
  difficulty: string;
  tagline:    string;
}

export interface CustomRecipe {
  recipe_id:  string;
  title:      string;
  source_url: string | null;
  raw_text:   string | null;
}

export interface PrefetchedIngredient {
  name:        string;
  quantity:    string;
  essential:   boolean;
  substitutes: string[];
}

interface SessionState {
  subscription:              SubscriptionState | null;
  sessionsAvailable:         boolean;
  selectedVariant:           SelectedVariant | null;
  prefetchedIngredients:     PrefetchedIngredient[] | null;
  ingredientsPrefetchState:  'idle' | 'loading' | 'done' | 'error';
  ingredientRequestId:       string | null;
  activePrefetchVariantId:   string | null;
  customRecipe:              CustomRecipe | null;
  isInSession:               boolean;
  sessionId:                 string | null;
  recipeSteps:               RecipeStep[];
  currentStepIndex:          number;
  servings:                  number;
  substitutionNote:          string | null;
  // Equipment selected by user on dish-ingredients screen.
  // Stored here so cooking-session and CookingStateEngine can read it.
  // Cleared on session end so it doesn't bleed into the next cook.
  equipment:                 string[];
  isInStandby:               boolean;

  setSubscription:             (sub: SubscriptionState) => void;
  setSessionsAvailable:        (available: boolean) => void;
  incrementSessionsUsed:       () => void;
  decrementSessionsUsed:       () => void;   // BUG-61: added for rollback

  setSelectedVariant:          (variant: SelectedVariant | null) => void;
  clearSelectedVariant:        () => void;

  setPrefetchedIngredients:    (ingredients: PrefetchedIngredient[] | null) => void;
  setIngredientsPrefetchState: (state: 'idle' | 'loading' | 'done' | 'error') => void;
  setIngredientRequestId:      (id: string | null) => void;
  setActivePrefetchVariantId:  (id: string | null) => void;
  clearPrefetchedIngredients:  () => void;

  setCustomRecipe:             (recipe: CustomRecipe | null) => void;
  clearCustomRecipe:           () => void;

  startSession:                (sessionId: string) => void;
  endSession:                  () => void;

  setRecipeSteps:              (steps: RecipeStep[]) => void;
  clearRecipeSteps:            () => void;
  setCurrentStepIndex:         (index: number) => void;

  setServings:                 (n: number) => void;
  setSubstitutionNote:         (note: string | null) => void;
  setEquipment:                (equipment: string[]) => void;

  enterStandby:                () => void;
  exitStandby:                 () => void;

  resetSession:                () => void;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

// BUG-60: compute sessionsAvailable including period_end check.
// A subscription with is_active: true but an expired period_end should
// NOT show sessions as available — the webhook may be delayed.
function computeSessionsAvailable(sub: SubscriptionState): boolean {
  if (!sub.is_active) return false;
  if (sub.sessions_used >= sub.sessions_limit) return false;
  // BUG-60: if period has ended server-side, treat as unavailable
  if (sub.period_end && new Date(sub.period_end) < new Date()) return false;
  return true;
}

// ─── Store ─────────────────────────────────────────────────────────────────────

export const useSessionStore = create<SessionState>()((set, get) => ({
  subscription:             null,
  sessionsAvailable:        false,
  selectedVariant:          null,
  prefetchedIngredients:    null,
  ingredientsPrefetchState: 'idle',
  ingredientRequestId:      null,
  activePrefetchVariantId:  null,
  customRecipe:             null,
  isInSession:              false,
  sessionId:                null,
  recipeSteps:              [],
  currentStepIndex:         0,
  isInStandby:              false,
  servings:                 MIN_SERVINGS,
  substitutionNote:         null,
  equipment:                [],

  // ── Subscription ────────────────────────────────────────────────────────────

  setSubscription: (sub) => set({
    subscription:      sub,
    // BUG-60: use helper that includes period_end check
    sessionsAvailable: computeSessionsAvailable(sub),
  }),

  setSessionsAvailable: (available) => set({ sessionsAvailable: available }),

  incrementSessionsUsed: () => set((state) => {
    if (!state.subscription) return state;
    const updated = {
      ...state.subscription,
      sessions_used: state.subscription.sessions_used + 1,
    };
    return {
      subscription:      updated,
      sessionsAvailable: computeSessionsAvailable(updated),
    };
  }),

  // BUG-61: decrementSessionsUsed — called when rollback_session RPC fires.
  // Keeps client count in sync when a session start is rolled back DB-side.
  decrementSessionsUsed: () => set((state) => {
    if (!state.subscription) return state;
    const updated = {
      ...state.subscription,
      sessions_used: Math.max(0, state.subscription.sessions_used - 1),
    };
    return {
      subscription:      updated,
      sessionsAvailable: computeSessionsAvailable(updated),
    };
  }),

  // ── Dish selection ───────────────────────────────────────────────────────────

  setSelectedVariant:  (variant) => set({ selectedVariant: variant }),
  clearSelectedVariant: ()       => set({ selectedVariant: null }),

  // ── Prefetched ingredients ───────────────────────────────────────────────────

  setPrefetchedIngredients:    (ingredients) => set({ prefetchedIngredients: ingredients }),
  setIngredientsPrefetchState: (s)           => set({ ingredientsPrefetchState: s }),
  setIngredientRequestId:      (id)          => set({ ingredientRequestId: id }),
  setActivePrefetchVariantId:  (id)          => set({ activePrefetchVariantId: id }),

  clearPrefetchedIngredients: () => set({
    prefetchedIngredients:    null,
    ingredientsPrefetchState: 'idle',
    ingredientRequestId:      null,
    activePrefetchVariantId:  null,
  }),

  // ── Custom recipe ────────────────────────────────────────────────────────────

  setCustomRecipe:  (recipe) => set({ customRecipe: recipe }),
  clearCustomRecipe: ()      => set({ customRecipe: null }),

  // ── Session lifecycle ────────────────────────────────────────────────────────

  startSession: (sessionId) => set({
    isInSession:      true,
    sessionId,
    recipeSteps:      [],
    currentStepIndex: 0,
    isInStandby:      false,
    // BUG-62: substitutionNote cleared — previous cook's sub doesn't bleed in
    substitutionNote: null,
    // equipment is intentionally NOT cleared here — it was set just before
    // startSession fires (in dish-ingredients) and must survive into the session.
  }),

  endSession: () => set({
    isInSession:              false,
    sessionId:                null,
    recipeSteps:              [],
    currentStepIndex:         0,
    isInStandby:              false,
    customRecipe:             null,
    substitutionNote:         null,
    equipment:                [],
    prefetchedIngredients:    null,
    ingredientsPrefetchState: 'idle',
    ingredientRequestId:      null,
    activePrefetchVariantId:  null,
  }),

  // ── Recipe steps ─────────────────────────────────────────────────────────────

  setRecipeSteps:      (steps) => set({ recipeSteps: steps }),
  clearRecipeSteps:    ()      => set({ recipeSteps: [], currentStepIndex: 0 }),
  setCurrentStepIndex: (index) => set({ currentStepIndex: index }),

  // ── Servings ─────────────────────────────────────────────────────────────────

  // BUG-64: use named constants
  setServings: (n) => set({ servings: Math.max(MIN_SERVINGS, Math.min(MAX_SERVINGS, n)) }),

  setSubstitutionNote: (note) => set({ substitutionNote: note }),

  setEquipment: (equipment) => set({ equipment }),

  // ── Standby ──────────────────────────────────────────────────────────────────

  enterStandby: () => set({ isInStandby: true }),
  exitStandby:  () => set({ isInStandby: false }),

  // ── Full reset ───────────────────────────────────────────────────────────────

  // BUG-63: resetSession now also clears selectedVariant.
  // Previously a crash mid-session left the selected dish populated,
  // so the next app open would skip dish selection entirely.
  resetSession: () => set({
    isInSession:              false,
    sessionId:                null,
    recipeSteps:              [],
    currentStepIndex:         0,
    isInStandby:              false,
    customRecipe:             null,
    substitutionNote:         null,
    equipment:                [],
    prefetchedIngredients:    null,
    ingredientsPrefetchState: 'idle',
    ingredientRequestId:      null,
    activePrefetchVariantId:  null,
    // BUG-63: clear selected dish too
    selectedVariant:          null,
  }),
}));