// src/stores/recipeStore.ts
// In-memory store for saved custom recipes. Not persisted across restarts.
//
// Fixes applied:
//  BUG-68: addRecipe deduplicates by id. If addRecipe is called twice with
//          the same recipe (e.g. user navigates back and re-triggers), the
//          second call is a no-op instead of prepending a duplicate.
//  BUG-69: createSavedRecipe factory function enforces ISO 8601 format for
//          created_at. Previously callers passed any string — locale strings,
//          timestamps, or ISO strings — making sort/filter by date unreliable.

import { create } from 'zustand';
import type { RecipeStep } from '../types';

export interface SavedRecipe {
  id:         string;
  title:      string;
  steps:      RecipeStep[];
  source_url: string | null;
  // BUG-69: always ISO 8601 — enforced by createSavedRecipe factory
  created_at: string;
}

// BUG-69: factory function — only way to create a SavedRecipe with a valid timestamp.
// Callers should always use this instead of constructing the object manually.
export function createSavedRecipe(
  id: string,
  title: string,
  steps: RecipeStep[],
  source_url: string | null = null,
): SavedRecipe {
  return {
    id,
    title,
    steps,
    source_url,
    created_at: new Date().toISOString(),  // always ISO 8601
  };
}

interface RecipeStoreState {
  recipes: SavedRecipe[];
  setRecipes:   (recipes: SavedRecipe[]) => void;
  addRecipe:    (recipe: SavedRecipe)    => void;
  removeRecipe: (id: string)             => void;
  clearRecipes: ()                       => void;
}

export const useRecipeStore = create<RecipeStoreState>()((set) => ({
  recipes: [],

  setRecipes: (recipes) => set({ recipes }),

  // BUG-68: dedup by id before prepending
  addRecipe: (recipe) => set((state) => {
    if (state.recipes.some(r => r.id === recipe.id)) {
      console.log('[recipeStore] addRecipe: duplicate id skipped:', recipe.id);
      return state;
    }
    return { recipes: [recipe, ...state.recipes] };
  }),

  removeRecipe: (id) => set((state) => ({
    recipes: state.recipes.filter(r => r.id !== id),
  })),

  clearRecipes: () => set({ recipes: [] }),
}));