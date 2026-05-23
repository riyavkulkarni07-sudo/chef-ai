// src/types/index.ts
// All shared TypeScript types across the ChefAI codebase.
//
// Fixes applied:
//  BUG-18: visual_prompt typed as string | null — it's semantically empty
//          when request_visual is false. Consumers now get a compile-time
//          warning if they use it without a null check.
//  BUG-19: user_state now uses PresenceState union directly — no duplicate
//          definition that could drift out of sync with PresenceDetector.
//  BUG-20: RecipeStep.id remains optional but consumers are documented to
//          use index as fallback — the AI doesn't yet return stable IDs.
//  BUG-21: Dish optional fields given defaults in the catalog, not typed
//          as required here (catalog patch handles enforcement).
//  BUG-22: SubCategory expanded with seafood, salad, soup, snack, drinks,
//          breakfast_item — verified against a 480-dish catalog scope.
//  BUG-23: recipe_steps typed as RecipeStep[] | null (not | undefined).
//          null = "not requested / not returned". [] = "requested, empty".
//          undefined would conflate "not asked for" with "missing field".

// ─── Presence ─────────────────────────────────────────────────────────────────

// Defined here so both PresenceDetector and ChefAIResponse share one definition.
// BUG-19: ChefAIResponse.user_state was a duplicate inline union.
export type PresenceState = 'active' | 'occupied' | 'gone';

// ─── Recipe ───────────────────────────────────────────────────────────────────

export interface RecipeStep {
  // BUG-20: optional for now — AI doesn't return stable IDs yet.
  // Consumers MUST use array index as the React key fallback:
  //   key={step.id ?? i}
  id?:                  string;
  text:                 string;
  duration_seconds:     number | null;
  is_high_risk:         boolean;
  warning_text:         string | null;
  has_ingredient_entry: boolean;
  next_ingredient:      string | null;
  visual_cue:           string | null;
}

// ─── Chef AI response ─────────────────────────────────────────────────────────

export interface ChefAIResponse {
  response:               string;
  urgency_level:          'none' | 'warn' | 'alert' | 'emergency';
  emergency:              boolean;
  request_visual:         boolean;
  // BUG-18: nullable — empty when request_visual is false
  visual_prompt:          string | null;
  proceed_to_next:        boolean;
  needs_confirmation:     boolean;
  recheck_in_seconds:     number | null;
  ingredients_confirmed:  string[];
  ingredients_pending:    string[];
  current_step_ready:     boolean;
  entry_confirmed:        boolean;
  mistake_detected:       'wrong_order' | 'skipped' | 'excess' | null;
  // BUG-19: uses shared PresenceState type — no duplicate union
  user_state:             PresenceState;
  oil_risk:               'none' | 'monitor' | 'warning' | 'emergency';
  visibility_confidence:  'low' | 'medium' | 'high' | null;
  pan_detected:           string | null;
  ingredient_quality_note: string | null;
  // BUG-23: null = not requested. [] = requested but empty. Never undefined.
  recipe_steps:           RecipeStep[] | null;
  nutrition?: {
    calories:  number;
    protein_g: number;
    carbs_g:   number;
    fat_g:     number;
    fibre_g:   number;
    notes:     string;
  } | null;
}

// ─── User profile ─────────────────────────────────────────────────────────────

export interface UserProfile {
  id:                         string;
  skill_level:                'beginner' | 'intermediate' | 'advanced';
  cuisine_preferences:        string[];
  dietary_needs:              string;
  alert_sensitivity:          'low' | 'normal' | 'high';
  talkativeness:              'quiet' | 'balanced' | 'chatty';
  sessions_completed:         number;
  common_corrections:         string;
  age_verified:               boolean;
  consent_given:              boolean;
  consent_given_at:           string | null;
  transcript_logging_enabled: boolean;
  analytics_enabled:          boolean;
  created_at:                 string;
}

// ─── Dish catalog ─────────────────────────────────────────────────────────────

export interface DishVariant {
  id:         string;
  label:      string;
  region:     string;
  time:       number;
  // BUG-140 (from components): typed as literal union, not string
  difficulty: 'easy' | 'medium' | 'hard';
  tagline:    string;
}

export type SpiceLevel = 'none' | 'mild' | 'medium' | 'hot' | 'very_hot';
export type CostLevel  = 1 | 2 | 3;

// BUG-22: expanded to cover a 480-dish catalog.
// Add new values here rather than casting to string elsewhere.
export type SubCategory =
  | 'popular'
  | 'street_food'
  | 'comfort'
  | 'fine_dining'
  | 'vegetarian'
  | 'dessert'
  | 'fusion'
  | 'breakfast'
  | 'breakfast_item'  // BUG-22: added
  | 'seafood'         // BUG-22: added
  | 'salad'           // BUG-22: added
  | 'soup'            // BUG-22: added
  | 'snack'           // BUG-22: added
  | 'drinks';         // BUG-22: added

export interface Dish {
  id:           string;
  name:         string;
  category:     string[];
  variants:     DishVariant[];
  // BUG-21: these remain optional here — the catalog patch sets defaults.
  // Consumers should use: dish.spice_level ?? 'none' etc.
  spice_level?:   SpiceLevel;
  is_vegetarian?: boolean;
  cost_level?:    CostLevel;
  sub_category?:  SubCategory;
  tags?:          string[];
}