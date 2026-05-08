// src/stores/recipeStore.ts
// Stores saved custom recipes (from recipe-input.tsx).
// Separate from sessionStore — persists across sessions.

import { create } from 'zustand';

export interface SavedRecipe {
  id: string;
  title: string;
  steps: unknown[];
  source_url: string | null;
  created_at: string;
}

interface RecipeStoreState {
  recipes: SavedRecipe[];
  setRecipes: (recipes: SavedRecipe[]) => void;
  addRecipe: (recipe: SavedRecipe) => void;
  removeRecipe: (id: string) => void;
  clearRecipes: () => void;
}

export const useRecipeStore = create<RecipeStoreState>((set) => ({
  recipes: [],

  setRecipes: (recipes) => set({ recipes }),

  addRecipe: (recipe) => set((state) => ({
    recipes: [recipe, ...state.recipes],
  })),

  removeRecipe: (id) => set((state) => ({
    recipes: state.recipes.filter(r => r.id !== id),
  })),

  clearRecipes: () => set({ recipes: [] }),
}));