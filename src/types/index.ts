// src/types/index.ts
// All shared TypeScript types across the ChefAI codebase.
// Import from here — never redefine these elsewhere.

// ─── Recipe ───────────────────────────────────────────────────────────────────

export interface RecipeStep {
  text: string;
  duration_seconds: number | null;   // null for prep/action steps
  is_high_risk: boolean;
  warning_text: string | null;       // T-30 warning text
  has_ingredient_entry: boolean;     // true = watch for ingredient entering pan
  next_ingredient: string | null;    // what to watch for
}

// ─── Trigger Engine ───────────────────────────────────────────────────────────

export interface TriggerEvent {
  type: string;
  priority: 'emergency' | 'camera' | 'user' | 'timer';
  frame?: string | null;             // base64 JPEG
  transcript?: string | null;       // voice transcript
  urgency?: string | null;          // 'high' | null
  ingredient?: string | null;       // for ingredient_entry_check
}

// ─── Presence ─────────────────────────────────────────────────────────────────

export type PresenceState = 'active' | 'occupied' | 'gone';

// ─── Chef AI response ─────────────────────────────────────────────────────────

export interface ChefAIResponse {
  response: string;
  request_visual: boolean;
  visual_prompt: string;
  proceed_to_next: boolean;
  needs_confirmation: boolean;
  recheck_in_seconds: number | null;
  ingredients_confirmed: string[];
  ingredients_pending: string[];
  current_step_ready: boolean;
  entry_confirmed: boolean;
  mistake_detected: 'wrong_order' | 'skipped' | 'excess' | null;
  user_state: 'active' | 'occupied' | 'gone';
  oil_risk: 'none' | 'monitor' | 'warning' | 'emergency';
  emergency: boolean;
  // Only present on session_start
  recipe_steps?: RecipeStep[];
  // Only present on nutrition_summary
  nutrition?: {
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    fibre_g: number;
    notes: string;
  } | null;
}

// ─── User profile ─────────────────────────────────────────────────────────────

export interface UserProfile {
  id: string;
  skill_level: 'beginner' | 'intermediate' | 'advanced';
  cuisine_preferences: string[];
  dietary_needs: string;
  alert_sensitivity: 'low' | 'normal' | 'high';
  talkativeness: 'quiet' | 'balanced' | 'chatty';
  sessions_completed: number;
  common_corrections: string;
  age_verified: boolean;
  consent_given: boolean;
  consent_given_at: string | null;
  transcript_logging_enabled: boolean;
  analytics_enabled: boolean;
  created_at: string;
}

// ─── Dish catalog ─────────────────────────────────────────────────────────────

export interface DishVariant {
  id: string;
  label: string;
  region: string;
  time: number;           // minutes
  difficulty: 'easy' | 'medium' | 'hard';
  tagline: string;
}

export interface Dish {
  id: string;
  name: string;
  category: string[];
  variants: DishVariant[];
}