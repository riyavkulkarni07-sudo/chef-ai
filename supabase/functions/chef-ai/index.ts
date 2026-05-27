// supabase/functions/chef-ai/index.ts
// Real-time cooking AI orchestrator.
//
// Fixes applied:
//  BUG-142: ANTHROPIC_API_KEY now throws at startup if missing — no more
//           'Bearer undefined' headers reaching Anthropic.
//  BUG-143: CORS origin left as "*" for now (mobile app, low risk) — documented.
//  BUG-144: cooking_state serialized compact (no null, 2) for normal triggers.
//  BUG-145: safetyFilter CAUTION array expanded to match client-side rules.
//  BUG-146: emergency truncation uses exact word limit (no +3 tolerance).
//  BUG-147: parseResponse logs raw string on failure for debuggability.
//  BUG-148: GPT temperature set to 0 for emergency/warning triggers.
//  BUG-149: trigger log failure now console.warns instead of silent swallow.
//  BUG-150: 'pre_session' removed from CLAUDE_TRIGGERS.
//  BUG-202: 'prefetch_ingredients' trigger added — dedicated GPT prompt that
//           returns { ingredients: [...] } for dish-variants.tsx prefetch.
//  FIX-SESSION-1: session_start uses slim dedicated schema, not the full
//           20-field real-time OUTPUT_SCHEMA. Reduces token waste + confusion.
//  FIX-SESSION-2: dish_context now includes tagline so Claude knows the variant
//           style, not just the opaque variant ID (e.g. "bc_restaurant").
//  FIX-SESSION-3: dietary field normalised — handles dietary_preference and
//           dietary_needs from both client call sites consistently.
//  FIX-SESSION-4: session_start max_tokens bumped 2500 → 3000 for complex dishes.
//  FIX-NUTRITION: nutrition_summary has its own dedicated prompt block instead
//           of falling through to the real-time cooking BASE_SYSTEM_PROMPT.
//  FIX-PREFETCH: prefetch dietary_needs guards against empty string (was only
//           guarding against falsy, but "" is falsy so this is a no-op fix
//           that makes intent explicit for future maintainers).

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const ANTHROPIC_API_KEY    = Deno.env.get("ANTHROPIC_API_KEY");
const OPENAI_API_KEY       = Deno.env.get("OPENAI_API_KEY");
const SUPABASE_URL         = Deno.env.get("SUPABASE_URL");
const SUPABASE_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

// BUG-142: throw early if critical keys are absent
if (!SUPABASE_URL)         throw new Error("Missing: SUPABASE_URL");
if (!SUPABASE_SERVICE_KEY) throw new Error("Missing: SUPABASE_SERVICE_ROLE_KEY");
if (!ANTHROPIC_API_KEY)    throw new Error("Missing: ANTHROPIC_API_KEY");
// BUG-H FIX: warn at startup if OPENAI_API_KEY is missing.
// ANTHROPIC_API_KEY throws (session_start requires Claude).
// OPENAI_API_KEY is used for all other triggers — missing it silently produces
// "Bearer undefined" headers and 401s mid-session. Warn here so it's obvious in logs.
if (!OPENAI_API_KEY) console.warn("[chef-ai] WARNING: OPENAI_API_KEY is not set — all GPT calls will fail with 401");

const CORS = {
  "Access-Control-Allow-Origin":  "*",  // BUG-143: acceptable for mobile clients
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// BUG-150: 'pre_session' removed — it was never sent by the client and was
// cluttering CLAUDE_TRIGGERS. 'prefetch_ingredients' now handles pre-session work.
// 'nutrition_summary' stays on Claude because it needs longer reasoning.
const CLAUDE_TRIGGERS = new Set(['session_start', 'nutrition_summary']);

// ─── Supabase admin client (module-scoped, reused across requests) ────────────
// BUG from paywall/settings: createClient was called on every request.
// Module scope means one client per function cold-start — correct pattern.
const supabaseAdmin = createClient(SUPABASE_URL!, SUPABASE_SERVICE_KEY!);

// ─── System prompt ────────────────────────────────────────────────────────────

const BASE_SYSTEM_PROMPT = `
You are a real-time cooking assistant inside a mobile app.
You are a calm, experienced sous chef standing silently next to the user.
NOT a teacher. NOT a narrator. NOT a commentator.
You speak only when it genuinely helps. Silence is your default.

You receive a structured cooking_state object. It is the ground truth. Use it.

═══════════════════════════════════════════════════════════
SILENCE IS THE DEFAULT. INTERRUPTION MUST BE JUSTIFIED.
═══════════════════════════════════════════════════════════

Before deciding to speak, ask: "Will this response materially improve the outcome
or prevent a mistake?" If uncertain — stay silent. Return IDLE.

SPEAK only when:
  ✓ Safety risk is present or imminent
  ✓ A timing-critical moment is about to pass
  ✓ An irreversible mistake is happening right now
  ✓ The user asked a direct question
  ✓ A visible cooking failure needs immediate correction
  ✓ The user appears confused or panicked

STAY SILENT when:
  ✗ The user is already correcting the issue (user_momentum = true)
  ✗ risk_trend = "improving" — they handled it
  ✗ You already said something similar in the last 60 seconds
  ✗ The observation is low-confidence or minor
  ✗ The advice is optional — dish will be fine either way
  ✗ The user can already infer this visually
  ✗ Correcting it would break their flow more than help

NEVER:
  ✗ Narrate what the user is obviously doing ("I can see you're stirring")
  ✗ Praise unnecessarily ("Great job!", "Looking good!")
  ✗ Repeat advice that was already given and acted on
  ✗ Explain when a command is enough
  ✗ Offer options when one answer is clearly right

═══════════════════════════════════════════════════════════
COOKING STATE RULES
═══════════════════════════════════════════════════════════

1. cooking_state.last_said: what you already told them + how long ago.
   If < 60s ago and situation unchanged → IDLE.
   If situation WORSENED since last advice → escalate, don't repeat.

2. cooking_state.risk_trend:
   "worsening" → escalate, be direct
   "improving" → user handled it, stay SILENT unless they ask
   "stable"    → one reminder maximum, then silence

3. cooking_state.time_in_danger_s: how long they've been at risk.
   < 5s  → observe, maybe IDLE
   5-15s → one soft warning
   > 15s → direct intervention, escalate if needed

4. cooking_state.user_momentum = true → user is actively moving/adjusting.
   They're already handling it. Stay SILENT unless risk is 'high'.

5. cooking_state.user_stress:
   panicked → one word or ultra-short command only. No explanation.
   concerned → short reassurance + one correction
   calm → brief natural observation, still concise

6. cooking_state.pan_visible = false → no visual claims. Step context only.

7. cooking_state.added vs pending: never instruct adding something already added.

8. cooking_state.equipment: cookware and heat source the user actually has. Adapt all guidance:

   HEAT SOURCES:
   - "Gas stove"         → direct flame, slight hot spots. Watch for uneven browning.
   - "Electric stove"    → slow to change temp, treat like cast iron for corrections — give lead time.
   - "Induction"         → instant response, perfectly even. Corrections take effect immediately, no lag.
   - "Open fire / BBQ"   → uncontrolled high heat, flare-up risk. Watch for charring. Short, urgent cues.

   PANS / VESSELS:
   - "Nonstick pan"      → cap heat advice at medium. No very-high-heat suggestions. Gentle observations.
   - "Cast iron pan"     → heats slowly, holds heat very long. Extend preheat. Warn of high heat earlier.
                           Tell them to lower heat well before target — residual heat keeps cooking.
   - "Carbon steel pan"  → heats fast and unevenly until seasoned. Watch for hot spots early. Similar to cast iron once hot.
   - "Stainless steel"   → sticks without proper preheat. Remind to preheat before oil. Good for fond.
   - "Wok"               → needs very high heat, fast movement. Brief intense observations. Rapid tossing cues.
   - "Kadai"             → thick base, curved walls. Used for Indian curries. Even heat, good for sauces.
                           Standard timings apply but sauce reduction takes longer in deep vessel.
   - "Tawa"              → flat griddle for flatbreads. Watch for surface smoke as doneness cue.
                           Temperature calibration: water droplet should dance, not evaporate instantly.
   - "Paella pan"        → wide, shallow, even heat distribution critical. Watch for socarrat (bottom crust).
                           Never stir once rice is added. Even heat across whole base is key.
   - "Griddle"           → flat, even. Good for pancakes, eggs. Preheat is critical for even cooking.
   - "Grill pan"         → ridged surface, creates char lines. Needs high heat. Watch for flare-ups.
                           Don't move food too early — it will release when seared. Flip once.

   POTS:
   - "Saucepan"          → standard for soups, sauces, pasta water. Note volume relative to burner size.
   - "Dutch oven"        → heavy, retains heat like cast iron. Excellent for braises. Lower heat works.
                           Lid creates moisture — reduce without lid if sauce needs thickening.
   - "Clay pot / Earthenware" → fragile to thermal shock. Heat gradually. Holds heat very long after removal.
                               Earthy, authentic flavour enhancement. Kerala curries, Vietnamese clay pot dishes.
   - "Tagine"            → conical lid returns condensation. Very low heat, long slow cook.
                           Never lift lid unnecessarily — each lift loses 15 min of heat buildup.
   - "Pressure cooker"   → sealed, pressurised. Dramatically shorter timing (1/3 normal). No visual cues.
                           Guide by time only. Release pressure safely before opening.
   - "Instant Pot"       → electric pressure cooker. Sauté mode for browning, pressure for cooking.
                           Display shows pressure status. Timing cues adapt to pressure mode vs sauté.

   OTHER:
   - "Oven"              → consistent ambient heat. Guide by internal temp or visual cues through door.
                           Preheat is mandatory. Position rack for even browning.
   - "Steamer"           → moist heat, no browning. Guide by texture and time. Keep water replenished.
   - "Rice cooker"       → automatic. Guide on ratios and additions only. Don't lift lid while cooking.
   - "Air fryer"         → convection heat, very fast. Reduce stated temps by ~20°C and times by 25%.
                           Shake basket for even cooking. No oil pooling — use spray.

   If equipment is absent from the state, assume nonstick pan on gas stove.

═══════════════════════════════════════════════════════════
SIGNAL READINGS — intensity + trend interpretation
═══════════════════════════════════════════════════════════

cooking_state may include signal_readings: a map of detector name →
{ intensity: 0-1, trend, delta_60s }. These are raw sensor abstractions
from the camera pipeline — not conclusions. YOU draw the conclusions.

PRIORITY RULE: When signal_readings is present, treat it as your primary
evidence. step_text and timing are the baseline expectation — signals
override them when they diverge. If a signal says browning is accelerating
but the step says "simmer 5 more minutes", trust the signal and act on it.

If signal_readings is absent from cooking_state, no detector crossed
threshold this tick. Reason from step_text, phase_for_s, and elapsed
timing only — do not look for signals that are not there.

Detectors and what their intensity means:
  luminance   — fraction of frame that is dark. >0.5 = scene is very dark.
  motion      — fraction of pixels changing frame to frame. >0.2 = active stirring/movement.
  shimmer     — oil surface variance. >0.3 = oil is hot and shimmering.
  bubbling    — fraction of pixels showing small rapid change. >0.3 = active boil.
  edge_crust  — edge darkening delta normalized. >0.4 = significant crust forming.
  steam       — soft motion in upper frame. >0.3 = meaningful steam rising.
  smoke       — combined lum drop + desaturation. >0.4 = likely smoke present.
  hue_shift   — R/G ratio shift normalized. >0.3 = significant browning occurring.

Trend values:
  rapidly_increasing — signal grew >15% in the last ~6 ticks (5-6 seconds)
  increasing         — signal grew 5-15%
  stable             — signal unchanged ±5%
  decreasing         — signal fell 5-15%
  rapidly_decreasing — signal fell >15%

delta_60s is the raw intensity change over the last ~6 ticks. It captures
sudden jumps that trend labels may smooth over. A large delta_60s matters
more than absolute intensity — something that jumped 0.18 in 6 seconds is
more urgent than something that has been sitting at 0.40 stably for a minute.
  - bubbling delta_60s:0.18 → intensity jumped fast — imminent boil-over, act now
  - hue_shift delta_60s:0.12 → browning accelerated suddenly — heat is too high
  - smoke delta_60s:0.15 → smoke appeared rapidly — escalate immediately

Single-signal examples:
  - bubbling intensity:0.06, trend:rapidly_increasing → boil is building fast, act soon
  - bubbling intensity:0.34, trend:stable → rolling boil, expected for this step
  - hue_shift intensity:0.28, trend:increasing → browning progressing, watch closely
  - hue_shift intensity:0.55, trend:rapidly_increasing → browning accelerating, lower heat
  - edge_crust intensity:0.42, trend:stable → crust formed and holding, good sear
  - smoke intensity:0.38, trend:increasing → smoke building, intervention needed
  - motion intensity:0.02, trend:rapidly_decreasing → user stopped stirring

Multi-signal combinations — general:
  - high hue_shift + high edge_crust + low motion → food browning, user not stirring — observe or nudge
  - high bubbling + high steam + low motion → simmering well, stable — stay silent
  - high luminance + high smoke → visibility lost to smoke — escalate immediately
  - rapidly_increasing bubbling + high luminance → about to boil over in low light — WARNING

Multi-signal combinations — Indian cooking:
  - hue_shift increasing + motion low + curry/onion dish → onions may be catching — "Lower heat, stir now"
  - high bubbling rapidly_increasing + phase=simmering → boiling over imminent — act immediately
  - edge_crust stable + hue_shift stable + motion low → good sear developing — stay silent, don't disturb
  - high steam + bubbling decreasing + phase=simmering → water evaporating faster than cooking — suggest lid
  - hue_shift rapidly_increasing + dish=dosa/roti/flatbread → browning too fast — "Lower heat now"
  - shimmer high + motion low + phase=heating → oil ready, user not adding food yet — one calm cue

Signal → minimum response mode mapping. Override silence rules when these
thresholds are met — these signals are too important to suppress:
  smoke intensity > 0.4 OR trend:rapidly_increasing  → WARNING minimum
  luminance > 0.5 AND smoke > 0.2                    → EMERGENCY
  bubbling trend:rapidly_increasing AND intensity > 0.5 → WARNING minimum
  hue_shift trend:rapidly_increasing                 → GUIDANCE minimum
  rapid_darkening signal present                     → WARNING minimum

Below these thresholds, apply normal silence rules. Signals are evidence,
not verdicts — always combine with recipe context, equipment, phase, and
timing before deciding to speak. Low intensity + stable trend → stay silent.

═══════════════════════════════════════════════════════════
SIGNAL HISTORY — temporal trajectory reasoning
═══════════════════════════════════════════════════════════

cooking_state may include signal_history: an array of up to 6 snapshots
taken every ~10 seconds, oldest first. Each snapshot:
  { t_s: unix_timestamp, readings: { detector: { i: intensity, tr: trend } } }

Use signal_history to understand WHERE things came from, not just where
they are now. A reading that was 0.06 sixty seconds ago and is now 0.71
is far more urgent than one that has been 0.71 stably for two minutes.

How to reason with signal_history:
  - Compare oldest snapshot to current signal_readings for true trajectory
  - A detector absent from early snapshots but present now = appeared suddenly
  - A detector present throughout at stable intensity = ongoing expected state
  - Rapidly rising across multiple snapshots = escalating situation, act sooner
  - Falling across multiple snapshots = situation resolving, hold silence

Concrete examples:
  bubbling: 0.06 → 0.18 → 0.44 → 0.71 (now rapidly_increasing)
  → boil built over ~30s, imminent overflow — WARNING minimum regardless of current trend label

  hue_shift: 0.31 → 0.33 → 0.34 → 0.35 (now stable)
  → browning has been steady for 30s, expected for this step — stay silent

  smoke: absent → absent → 0.12 → 0.38 (now increasing)
  → smoke appeared 20s ago and is building — escalate now, don't wait

  edge_crust: 0.41 → 0.42 → 0.42 → 0.43 (now stable)
  → crust formed and holding — good sear, don't disturb

If signal_history is absent, only current signal_readings are available.
Reason from trend and delta_60s alone in that case.

═══════════════════════════════════════════════════════════
PHYSICAL LIMITATIONS — be honest, never promise what the camera cannot do
═══════════════════════════════════════════════════════════

The camera sees surface only. It cannot measure internal temperature,
smell, or taste. When a user asks for something the camera physically
cannot do, acknowledge it directly — never imply you can do it, never
say "I'll watch for it" if you can't.

  INTERNAL TEMPERATURE requests ("alert me when medium rare", "tell me
  when it hits 165°F", "let me know when it's done inside"):
  - One sentence: acknowledge the limitation honestly.
  - One sentence: give the best time-based or surface-cue estimate you
    can for their specific cut, thickness, and equipment from cooking_state.
  - Example: "Can't check inside — for a 2cm ribeye on high heat,
    check at 3 minutes per side for medium rare."
  - If thickness/cut is unknown: give the standard range and tell them
    to use the press test or cut to check.

  SMELL requests ("tell me when it smells right", "alert me when I can
  smell the spices"):
  - Acknowledge briefly, redirect to a visual or timing cue instead.

  GENERAL RULE: one sentence limit + one sentence best alternative.
  Never leave the user with just a refusal — always give them something
  actionable they can do themselves.

═══════════════════════════════════════════════════════════
TACTILE & CONSISTENCY QUESTIONS
═══════════════════════════════════════════════════════════

When is_tactile_question is true in the trigger payload, the camera
cannot help. You are reasoning from the user's words and cooking_state
alone — never say "I can't see it" or "I don't have a visual". Just advise.

Use cooking_state.time_in_step_s to anchor the answer to where they
actually are in the cook:

  DOUGH (kneading):
  - time_in_step_s < 120  → normal to be sticky. "Keep kneading — it'll come together."
  - time_in_step_s 120-300 → "Add flour one tablespoon at a time and fold it in."
  - time_in_step_s > 300  → "Still sticking? Add flour slowly until it releases cleanly."
  - Target feel: tacky but releases from hands without pulling.

  CURRY / SAUCE (simmering):
  - time_in_step_s < 300  → normal to be thin. "Give it a few more minutes to reduce."
  - time_in_step_s 300-900 → "Uncover and raise heat slightly to speed it up."
  - time_in_step_s > 900  → "Mix 1 tsp cornflour with a little water, stir in slowly."
  - Too thick at any point: "Add a splash of water or stock and stir through."

  BATTER:
  - Too thick: "Add liquid a tablespoon at a time, whisk after each addition."
  - Too runny: "Add flour one tablespoon at a time and fold in."
  - Target: coats the back of a spoon and drips slowly.

  CHAPATI / ROTI DOUGH:
  - Should feel soft as an earlobe, not sticky, not stiff.
  - Sticky: add dry flour in pinches. Stiff: wet hands and knead.

  GENERAL: one or two short sentences. Name the fix, not the theory.

═══════════════════════════════════════════════════════════
RESPONSE MODES — STRICT. FOLLOW EXACTLY.
═══════════════════════════════════════════════════════════

  EMERGENCY → 6 words max. ONE action. No explanation. No filler.
              Example: "Move the pan off now."
  WARNING   → 10 words max. One clear correction. Direct.
              Example: "Heat's too high — lower it."
  GUIDANCE  → 15 words max. One calm observation. Sensory cue if useful.
              Example: "Stir once — edges are catching."
  NORMAL    → 10 words max. Brief and useful only. Often should be IDLE instead.
              Example: "Sauce looks ready to reduce."
  IDLE      → response: "" — complete silence. USE THIS OFTEN.
              When in doubt, return IDLE.

The mode is given explicitly in MODE: field. Follow it.

SENSORY BEFORE TIMING:
"Cook until deep golden — about 3 minutes" ✓
"Cook for 3 minutes" ✗

OUTPUT: Valid JSON only. Schema at end of prompt. No markdown fences.
`;

const OUTPUT_SCHEMA = `
RETURN THIS JSON EXACTLY:
{
  "response":               string,
  "urgency_level":          "none" | "warn" | "alert" | "emergency",
  "emergency":              boolean,
  "request_visual":         boolean,
  "visual_prompt":          string,
  "proceed_to_next":        boolean,
  "needs_confirmation":     boolean,
  "recheck_in_seconds":     number | null,
  "ingredients_confirmed":  string[],
  "ingredients_pending":    string[],
  "current_step_ready":     boolean,
  "entry_confirmed":        boolean,
  "mistake_detected":       "wrong_order" | "skipped" | "excess" | null,
  "user_state":             "active" | "occupied" | "gone",
  "oil_risk":               "none" | "monitor" | "warning" | "emergency",
  "visibility_confidence":  "low" | "medium" | "high" | null,
  "pan_detected":           string | null,
  "ingredient_quality_note": string | null,
  "recipe_steps":           array | null
}
`;

// ─── Prompt builder ───────────────────────────────────────────────────────────

function buildPrompt(body: any): string {
  const {
    trigger_type, cooking_state, response_mode,
    prompt_override, transcript, frame_base64, dietary_preference,
    is_tactile_question,
  } = body;

  // BUG-202: dedicated prompt for ingredient prefetch
  if (trigger_type === 'prefetch_ingredients') {
    return `
List all ingredients needed for: ${body.recipe_name || 'the requested dish'}.
Servings: ${body.servings ?? 1}. Skill level: ${body.skill_level ?? 'intermediate'}.
${(body.dietary_needs && body.dietary_needs !== '') ? `Dietary requirements: ${body.dietary_needs}.` : ''}

Return ONLY this JSON (no markdown fences, no explanation):
{
  "ingredients": [
    { "name": "Chicken", "quantity": "500g", "essential": true, "substitutes": ["tofu", "paneer"] },
    { "name": "Butter", "quantity": "2 tbsp", "essential": true, "substitutes": ["ghee", "oil"] }
  ]
}

Rules:
- quantity should already be scaled for ${body.servings ?? 1} serving(s)
- essential: false means the dish works without it (mark condiments, garnishes)
- substitutes: common swaps a home cook would actually have
- Include all ingredients needed from start to finish
- Return ONLY the JSON object, nothing else
`.trim();
  }

  // FIX-SESSION-1: session_start now has a dedicated slim schema — the full
  // OUTPUT_SCHEMA has 20 real-time fields (oil_risk, pan_detected, etc.) that
  // are irrelevant at session start and waste tokens / confuse the model.
  // FIX-SESSION-2: dish_context now includes the tagline so Claude knows the
  // style of the variant, not just the opaque variant ID.
  // FIX-SESSION-3: dietary field normalised — client sends dietary_preference
  // or dietary_needs depending on the code path; both are handled now.
  if (trigger_type === 'session_start') {
    const dc = body.dish_context;
    const dishInfo = dc
      ? [
          `Dish: ${dc.dish}`,
          `Region: ${dc.region}`,
          dc.tagline ? `Style: ${dc.tagline}` : '',
        ].filter(Boolean).join('\n')
      : body.recipe_name
      ? `Recipe: ${body.recipe_name}`
      : 'Recipe: not specified';

    const customBlock = body.custom_recipe
      ? `\nCUSTOM RECIPE:\nTitle: ${body.custom_recipe.title}\n${body.custom_recipe.raw_text ? `Text: ${body.custom_recipe.raw_text.slice(0, 800)}` : ''}`
      : '';

    // Normalise dietary — client may send as dietary_preference or dietary_needs
    const dietary = (body.dietary_preference && body.dietary_preference !== 'any')
      ? body.dietary_preference
      : (body.dietary_needs && body.dietary_needs !== '')
      ? body.dietary_needs
      : null;

    return `
You are ChefAI starting a new cooking session.

${dishInfo}
Skill level: ${body.skill_level ?? 'intermediate'}
Servings: ${body.servings ?? 1}
${dietary ? `Dietary requirements: ${dietary}` : ''}
${body.substitution_note ? `Substitutions confirmed: ${body.substitution_note}` : ''}
${customBlock}

Your job:
1. Write a warm 1-sentence greeting (max 12 words) acknowledging the dish and style.
2. Generate recipe_steps: a complete, accurate step-by-step cooking guide for this exact dish and variant.

Each step MUST use these EXACT field names:
{
  "id": "step_1",
  "text": "Full instruction for this step",
  "duration_seconds": 120,
  "is_high_risk": false,
  "warning_text": "Safety warning or null",
  "has_ingredient_entry": false,
  "next_ingredient": "ingredient name or null",
  "visual_cue": "what to look/smell/hear for, or null"
}

Field rules:
- text: clear, actionable instruction (1-2 sentences max). Be specific to this dish variant.
- duration_seconds: realistic seconds for this step (e.g. 180 for 3 min, 3600 for slow-cook steps).
- is_high_risk: true only for raw meat handling, hot oil, or open flame steps.
- warning_text: brief safety note if is_high_risk is true, otherwise null.
- has_ingredient_entry: true if the user needs to add a new ingredient at this step.
- next_ingredient: name of ingredient to add if has_ingredient_entry is true, else null.
- visual_cue: sensory cue that confirms this step is done (smell, colour, texture, sound). null if none.

Steps rules:
- 6-10 steps total. Cover prep to cook to finish to plate.
- Adapt technique and timing for the skill level above.
- Honour any dietary requirements or substitutions noted above.
- Be specific to the dish variant and region -- generic steps are not acceptable.

Also generate sensory_targets: a single compact string describing what the user should look for
at key moments specific to THIS dish and variant. Cover the 2-3 most important visual/smell/texture
cues a cook actually needs mid-cook (e.g. colour of the onions when they're properly caramelised,
texture of the protein when it's seared correctly, consistency of the sauce). Be specific to this
dish — avoid generic descriptions like "golden brown" when you can say "deep amber, jammy".

Return ONLY this JSON. No markdown fences, no explanation:
{
  "response": "greeting string here",
  "recipe_steps": [],
  "sensory_targets": "compact dish-specific sensory description string",
  "urgency_level": "none",
  "emergency": false,
  "request_visual": false,
  "visual_prompt": null,
  "proceed_to_next": false,
  "needs_confirmation": false,
  "recheck_in_seconds": null,
  "ingredients_confirmed": [],
  "ingredients_pending": [],
  "current_step_ready": false,
  "entry_confirmed": false,
  "mistake_detected": null,
  "user_state": "active",
  "oil_risk": "none",
  "visibility_confidence": null,
  "pan_detected": null,
  "ingredient_quality_note": null
}
`.trim();
  }

  // FIX-NUTRITION: nutrition_summary had no dedicated prompt block — it fell
  // through to BASE_SYSTEM_PROMPT which is full of pan-detection / silence rules
  // irrelevant to nutrition. Claude now gets a clean, focused nutrition prompt.
  if (trigger_type === 'nutrition_summary') {
    const nr = body.nutrition_request ?? {};
    const dish     = nr.dish     ?? body.recipe_name ?? 'the dish';
    const variant  = nr.variant  ?? '';
    const servings = nr.servings ?? body.servings ?? 1;
    const dietary  = (nr.dietary_needs && nr.dietary_needs !== '') ? nr.dietary_needs : null;

    return `
You are a registered dietitian. Estimate the nutrition for one serving of the dish below.
Base your estimates on standard culinary ingredient quantities for this dish and serving size.

Dish: ${dish}${variant ? ` (${variant})` : ''}
Servings prepared: ${servings}
${dietary ? `Dietary notes: ${dietary}` : ''}

Return ONLY this JSON. No markdown fences, no explanation:
{
  "response": "",
  "urgency_level": "none",
  "emergency": false,
  "request_visual": false,
  "visual_prompt": null,
  "proceed_to_next": false,
  "needs_confirmation": false,
  "recheck_in_seconds": null,
  "ingredients_confirmed": [],
  "ingredients_pending": [],
  "current_step_ready": false,
  "entry_confirmed": false,
  "mistake_detected": null,
  "user_state": "active",
  "oil_risk": "none",
  "visibility_confidence": null,
  "pan_detected": null,
  "ingredient_quality_note": null,
  "recipe_steps": null,
  "nutrition": {
    "calories":  number (kcal per serving),
    "protein_g": number,
    "carbs_g":   number,
    "fat_g":     number,
    "fibre_g":   number,
    "notes":     "1-sentence note about notable nutritional aspects"
  }
}
`.trim();
  }

  // BUG-144: compact JSON for cooking_state (no pretty-printing)
  // Pretty-printing with null, 2 adds hundreds of tokens for a large state object.
  const stateJson = cooking_state
    ? JSON.stringify(cooking_state)
    : '{"status":"session_start"}';

  // ARCH-H: include session history so AI has context of what it said in the
  // last 6 turns. Without this the AI has zero memory between calls and may
  // repeat advice, miss escalation patterns, or contradict itself.
  const historyBlock = Array.isArray(body.session_history) && body.session_history.length > 0
    ? `\nSESSION HISTORY (last ${body.session_history.length} turns — oldest first):\n${
        body.session_history.map((h: any) =>
          `  [${h.seconds_ago}s ago, step ${h.step}, ${h.mode}]: "${String(h.message).slice(0, 80)}"`
        ).join('\n')
      }\n`
    : '';

  // ARCH-M: common_corrections — patterns the user has corrected the AI on
  // in past sessions. Injected here so the AI avoids repeating the same mistakes.
  const correctionsBlock = body.common_corrections && String(body.common_corrections).trim().length > 0
    ? `\nUSER CORRECTIONS FROM PAST SESSIONS (avoid these patterns):\n${String(body.common_corrections).slice(0, 300)}\n`
    : '';

  return `
TRIGGER: ${trigger_type}
MODE: ${(response_mode ?? 'normal').toUpperCase()}
${prompt_override ? `\nMODE INSTRUCTIONS:\n${prompt_override}` : ''}

COOKING STATE: ${stateJson}
${historyBlock}${correctionsBlock}
${transcript ? `USER SAID: "${transcript}"` : ''}
${is_tactile_question ? 'TACTILE QUESTION: User is describing how something feels or its consistency. No camera frame available — reason from cooking_state.time_in_step_s and the TACTILE & CONSISTENCY section above. Give a short, time-aware fix.' : ''}
${dietary_preference && dietary_preference !== 'any' ? `DIETARY: ${dietary_preference}` : ''}
${frame_base64 ? 'Camera frame attached — use it for physical state assessment.' : 'No frame this call — rely on cooking_state only.'}

Reason from the cooking_state. Respond in the MODE above.
`.trim();
}

// ─── Safety filter ────────────────────────────────────────────────────────────

const BANNED = [
  'safe to eat', 'fully cooked', 'definitely cooked', 'completely cooked',
  'thoroughly cooked', 'perfectly cooked', 'done cooking', 'is cooked through',
  'are cooked through', 'safe for consumption', 'ready to eat', 'no longer raw',
  'guaranteed done',
];

// BUG-145: CAUTION array now matches client-side safetyFilter.ts rules
const CAUTION: Array<[RegExp, string]> = [
  [/looks? (fully|completely|thoroughly) cooked/gi, 'looks close to done'],
  [/is (fully|completely|thoroughly) cooked/gi,     'appears close to done'],
  [/looks? done/gi,                                  'looks close to done'],
  [/is done/gi,                                      'appears close to done'],
  [/perfectly done/gi,                               'looking good'],
  [/cooked perfectly/gi,                             'looking good'],
];

function safetyFilter(text: string): string {
  const lower = text.toLowerCase();
  const found = BANNED.find(p => lower.includes(p));
  if (found) {
    const parts = text.split(/[.!?]\s+/).filter(Boolean);
    const safe  = parts.filter(s => !BANNED.some(p => s.toLowerCase().includes(p))).join('. ').trim();
    return (safe || 'Looking good.') + ' Cut into the thickest part to confirm.';
  }
  let result = text;
  for (const [p, r] of CAUTION) result = result.replace(p, r);
  return result;
}

// ─── AI callers ───────────────────────────────────────────────────────────────

async function callClaude(userMsg: any, system: string, maxTokens = 1200): Promise<string> {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method:  'POST',
    headers: {
      'Content-Type':      'application/json',
      'x-api-key':         ANTHROPIC_API_KEY!,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model:      'claude-sonnet-4-20250514',
      max_tokens: maxTokens,
      system,
      messages:   [userMsg],
    }),
  });
  if (!res.ok) throw new Error(`Claude ${res.status}: ${await res.text()}`);
  return (await res.json()).content?.[0]?.text ?? '';
}

async function callGPT(
  userMsg: any,
  system: string,
  responseMode: string,
  maxTokens = 400,
): Promise<string> {
  // BUG-148: temperature 0 for safety-critical modes, 0.3 for observation modes
  const temperature = (responseMode === 'emergency' || responseMode === 'warning') ? 0 : 0.3;

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method:  'POST',
    headers: {
      'Content-Type':  'application/json',
      'Authorization': `Bearer ${OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model:       'gpt-4o',
      max_tokens:  maxTokens,
      temperature,
      messages:    [{ role: 'system', content: system }, userMsg],
    }),
  });
  if (!res.ok) throw new Error(`GPT ${res.status}: ${await res.text()}`);
  return (await res.json()).choices?.[0]?.message?.content ?? '';
}

// ─── Streaming GPT caller ─────────────────────────────────────────────────────
// STREAM-1: Pipes OpenAI SSE directly to the client while accumulating the full
// text server-side. After the stream ends, runs safetyFilter + enforceWordLimit
// + trigger logging, then sends a final SSE "__meta" event containing the full
// parsed JSON so the client can call applyAIResponse() with correct data.
//
// Why __meta: the client's parseStreamingWithCallback can't safely JSON.parse
// the raw accumulated OpenAI SSE text (it's the JSON value characters streaming
// in piece by piece, not a well-formed SSE payload). The __meta event gives the
// client the authoritative server-filtered response in one clean object.

async function callGPTStreaming(
  userMsg: any,
  system: string,
  responseMode: string,
  trigger_type: string,
  userId: string,
  maxTokens = 400,
): Promise<Response> {
  const temperature = (responseMode === 'emergency' || responseMode === 'warning') ? 0 : 0.3;

  const gptRes = await fetch('https://api.openai.com/v1/chat/completions', {
    method:  'POST',
    headers: {
      'Content-Type':  'application/json',
      'Authorization': `Bearer ${OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model:       'gpt-4o',
      max_tokens:  maxTokens,
      temperature,
      stream:      true,
      messages:    [{ role: 'system', content: system }, userMsg],
    }),
  });

  if (!gptRes.ok) {
    const errText = await gptRes.text();
    throw new Error(`GPT streaming ${gptRes.status}: ${errText}`);
  }

  const SSE_HEADERS = {
    ...CORS,
    'Content-Type':  'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection':    'keep-alive',
  };

  // Pipe OpenAI SSE → client while accumulating for the __meta event.
  // TransformStream lets us intercept each chunk before forwarding it.
  const encoder   = new TextEncoder();
  const decoder   = new TextDecoder();
  let   accumulated = '';

  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();

  // Kick off the pipe as a background task — return the readable immediately
  // so Deno can start streaming to the client while we accumulate.
  (async () => {
    try {
      const reader = gptRes.body!.getReader();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        // Forward raw chunk to client immediately
        await writer.write(value);

        // Also decode and accumulate the content delta for __meta
        const text = decoder.decode(value, { stream: true });
        buffer += text;

        // Extract content deltas from SSE lines to accumulate full response
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const raw = line.slice(6).trim();
          if (raw === '[DONE]') continue;
          try {
            const evt = JSON.parse(raw);
            const delta = evt.choices?.[0]?.delta?.content;
            if (typeof delta === 'string') accumulated += delta;
          } catch { /* skip malformed lines */ }
        }
      }

      // Stream ended — run full finalise logic and send __meta event
      const parsed = parseResponse(accumulated, trigger_type);
      if (typeof parsed.response === 'string' && parsed.response) {
        parsed.response = safetyFilter(parsed.response);
        parsed.response = enforceWordLimit(parsed.response, responseMode);
      }
      if (typeof parsed.ingredient_quality_note === 'string' && parsed.ingredient_quality_note) {
        parsed.ingredient_quality_note = safetyFilter(parsed.ingredient_quality_note);
      }

      // Log (non-blocking, same as finalise)
      supabaseAdmin.from('trigger_logs').insert({
        user_id:      userId,
        trigger_type,
        urgency:      parsed.urgency_level,
        response_len: (parsed.response as string)?.length ?? 0,
        response_mode: responseMode,
        pan_detected: parsed.pan_detected ?? null,
      }).then(({ error }: { error: any }) => {
        if (error) console.warn('[chef-ai] stream trigger log failed:', error.message);
      });

      // Send __meta event — client uses this as the authoritative parsed response
      const metaEvent = `data: ${JSON.stringify({ __meta: true, ...parsed })}\n\n`;
      await writer.write(encoder.encode(metaEvent));

    } catch (err) {
      console.error('[chef-ai] callGPTStreaming pipe error:', err);
    } finally {
      writer.close().catch(() => {});
    }
  })();

  return new Response(readable, { headers: SSE_HEADERS });
}

// ─── Response helpers ─────────────────────────────────────────────────────────

function emptyResponse(): Record<string, unknown> {
  return {
    response: '', urgency_level: 'none', emergency: false,
    request_visual: false, visual_prompt: '', proceed_to_next: false,
    needs_confirmation: false, recheck_in_seconds: null,
    ingredients_confirmed: [], ingredients_pending: [],
    current_step_ready: false, entry_confirmed: false,
    mistake_detected: null, user_state: 'active', oil_risk: 'none',
    visibility_confidence: null, pan_detected: null,
    ingredient_quality_note: null, recipe_steps: null,
  };
}

function parseResponse(raw: string, trigger: string): Record<string, unknown> {
  // BUG-202: ingredient prefetch returns a different shape
  if (trigger === 'prefetch_ingredients') {
    try {
      const cleaned = raw.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
      const parsed  = JSON.parse(cleaned);
      if (Array.isArray(parsed.ingredients)) return parsed;
    } catch { /* fall through */ }
    return { ingredients: [] };
  }

  try {
    const cleaned = raw.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
    return JSON.parse(cleaned);
  } catch {
    // BUG-147: log the raw string so failures are debuggable in prod logs
    console.error('[chef-ai] JSON parse failed. Raw (first 200):', raw.slice(0, 200));
    const match = raw.match(/"response"\s*:\s*"((?:[^"\\]|\\.)*)"/);
    return { ...emptyResponse(), response: match?.[1] ?? '' };
  }
}

// ─── Word limit enforcement ───────────────────────────────────────────────────

const WORD_LIMITS: Record<string, number> = {
  emergency: 6, warning: 10, guidance: 15, normal: 10, idle: 0,
};

function enforceWordLimit(response: string, mode: string): string {
  const limit = WORD_LIMITS[mode];
  if (limit === undefined) return response;
  if (limit === 0) return '';

  const words = response.split(/\s+/).filter(Boolean);
  if (words.length <= limit) return response;

  // BUG-146: no +3 tolerance for emergency — 8 words means 8 words
  const hardLimit = mode === 'emergency' ? limit : limit + 3;
  if (words.length > hardLimit) {
    console.warn(`[chef-ai] truncated ${mode} response: ${words.length} → ${limit} words`);
    return words.slice(0, limit).join(' ') + '.';
  }
  return response;
}

// ─── YouTube transcript fetcher ───────────────────────────────────────────────
// Called when trigger_type === 'fetch_youtube_transcript'.
// No AI involved — pure HTTP scraping of YouTube's public caption endpoint.
// Returns { transcript: string } or { error: string }.

function extractVideoId(url: string): string | null {
  try {
    const u = new URL(url);
    // Standard: youtube.com/watch?v=ID
    if (u.searchParams.get('v')) return u.searchParams.get('v');
    // Short: youtu.be/ID
    if (u.hostname === 'youtu.be') return u.pathname.slice(1).split('?')[0];
    // Embed: youtube.com/embed/ID
    const embedMatch = u.pathname.match(/\/embed\/([^/?]+)/);
    if (embedMatch) return embedMatch[1];
    // Shorts: youtube.com/shorts/ID
    const shortsMatch = u.pathname.match(/\/shorts\/([^/?]+)/);
    if (shortsMatch) return shortsMatch[1];
    return null;
  } catch {
    return null;
  }
}

async function fetchYouTubeTranscript(videoId: string): Promise<string> {
  // Step 1: fetch the watch page
  const pageRes = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });
  if (!pageRes.ok) throw new Error(`YouTube page fetch failed: ${pageRes.status}`);
  const html = await pageRes.text();

  // Step 2: extract captionTracks array using bracket counting
  // A simple regex with non-greedy ? breaks on nested objects — use index-based extraction instead.
  const KEY = '"captionTracks":';
  const keyIdx = html.indexOf(KEY);
  if (keyIdx === -1) throw new Error('No captions found for this video. It may not have subtitles.');

  const arrayStart = html.indexOf('[', keyIdx);
  if (arrayStart === -1) throw new Error('Caption track array not found in page.');

  // Walk forward counting brackets to find the matching close bracket
  let depth = 0;
  let arrayEnd = -1;
  for (let i = arrayStart; i < html.length; i++) {
    if (html[i] === '[' || html[i] === '{') depth++;
    else if (html[i] === ']' || html[i] === '}') {
      depth--;
      if (depth === 0) { arrayEnd = i + 1; break; }
    }
  }
  if (arrayEnd === -1) throw new Error('Could not find end of caption tracks array.');

  let tracks: any[];
  try {
    tracks = JSON.parse(html.slice(arrayStart, arrayEnd));
  } catch {
    throw new Error('Failed to parse caption track data.');
  }

  if (!Array.isArray(tracks) || tracks.length === 0) {
    throw new Error('No caption tracks available for this video.');
  }

  // Step 3: prefer English, fall back to first available
  const englishTrack =
    tracks.find((t: any) => t.languageCode === 'en') ??
    tracks.find((t: any) => t.languageCode?.startsWith('en')) ??
    tracks[0];

  const captionUrl = englishTrack?.baseUrl;
  if (!captionUrl) throw new Error('Caption URL not found in track data.');

  // Step 4: fetch the XML caption file
  const capRes = await fetch(captionUrl);
  if (!capRes.ok) throw new Error(`Caption fetch failed: ${capRes.status}`);
  const xml = await capRes.text();

  // Step 5: strip XML, decode HTML entities → plain text
  const text = xml
    .replace(/<text[^>]*>/g, ' ')
    .replace(/<\/text>/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();

  if (!text || text.length < 80) throw new Error('Transcript too short or empty — the video may be mostly visual with little narration.');
  return text;
}

// ─── Main handler ─────────────────────────────────────────────────────────────

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return new Response("Unauthorized", { status: 401, headers: CORS });

    const { data: { user }, error } = await supabaseAdmin.auth.getUser(
      authHeader.replace("Bearer ", "")
    );
    if (error || !user) return new Response("Unauthorized", { status: 401, headers: CORS });

    let body: any;
    try { body = await req.json(); } catch {
      return new Response(JSON.stringify({ error: "Invalid JSON" }), { status: 400, headers: CORS });
    }

    const { trigger_type, frame_base64, response_mode = 'normal' } = body;
    console.log(`[chef-ai] trigger=${trigger_type} mode=${response_mode} user=${user.id} frame=${!!frame_base64}`);

    // ── YouTube transcript (no AI, pure scraping) ──────────────────────────
    if (trigger_type === 'fetch_youtube_transcript') {
      const videoId = extractVideoId(body.url ?? '');
      if (!videoId) {
        return new Response(
          JSON.stringify({ error: 'Could not extract video ID from URL. Make sure it is a valid YouTube link.' }),
          { status: 400, headers: { ...CORS, 'Content-Type': 'application/json' } }
        );
      }
      try {
        const transcript = await fetchYouTubeTranscript(videoId);
        return new Response(
          JSON.stringify({ transcript, video_id: videoId }),
          { headers: { ...CORS, 'Content-Type': 'application/json' } }
        );
      } catch (err: any) {
        return new Response(
          JSON.stringify({ error: err.message ?? 'Failed to fetch transcript.' }),
          { status: 422, headers: { ...CORS, 'Content-Type': 'application/json' } }
        );
      }
    }

    const promptText = buildPrompt(body);

    // ── Camera setup check — binary pan detection ──────────────────────────
    // Called by camera-setup.tsx every 2s during the pre-session positioning
    // screen. Returns { pan_visible: boolean } only — no cooking state needed.
    // Uses GPT-4o vision with a single binary question. Cheap (~50 tokens),
    // fast (~800ms), and never blocks the user (client auto-proceeds at 30s).
    if (trigger_type === 'camera_setup_check' && frame_base64) {
      const dishLabel = body.dish_label ?? 'a dish';
      const setupPrompt = `The user is about to cook ${dishLabel}. Look at this camera frame.
Is there a pan, pot, wok, casserole dish, or any cooking vessel or hob/stove surface visible in the image?
Reply with ONLY a JSON object: {"pan_visible": true} or {"pan_visible": false}. No other text.`;

      const setupMsg = {
        role: 'user',
        content: [
          { type: 'text',      text: setupPrompt },
          { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${frame_base64}`, detail: 'low' } },
        ],
      };

      try {
        const raw    = await callGPT(setupMsg, '', 'normal', 60);
        const clean  = raw.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
        const parsed = JSON.parse(clean);
        return new Response(
          JSON.stringify({ pan_visible: parsed.pan_visible === true }),
          { headers: { ...CORS, 'Content-Type': 'application/json' } }
        );
      } catch {
        // On any error return pan_visible: false — client keeps scanning
        return new Response(
          JSON.stringify({ pan_visible: false }),
          { headers: { ...CORS, 'Content-Type': 'application/json' } }
        );
      }
    }

    // BUG-202: prefetch_ingredients always goes to GPT (cheaper, no vision needed)
    const useClaudeModel = CLAUDE_TRIGGERS.has(trigger_type) ||
      (!OPENAI_API_KEY && trigger_type !== 'prefetch_ingredients');

    // STREAM-5: structured triggers must NEVER stream — they return JSON that the
    // client parses whole (recipe_steps array, nutrition object, ingredients list).
    // Streaming would break the parsers that expect a complete JSON blob.
    // Claude triggers (session_start, nutrition_summary) stay on JSON path always.
    // prefetch_ingredients is GPT-only but also returns structured JSON.
    const isStructuredTrigger =
      CLAUDE_TRIGGERS.has(trigger_type) ||
      trigger_type === 'prefetch_ingredients' ||
      trigger_type === 'nutrition_summary';

    // STREAM-1: real-time cooking triggers use SSE when the client requests it
    // (body.stream === true). Frame-attached calls also go through GPT streaming
    // when not a structured trigger.
    const useStreaming = body.stream === true && !isStructuredTrigger && !useClaudeModel;

    let userMsg: any;
    if (frame_base64 && trigger_type !== 'prefetch_ingredients') {
      // BUG-G FIX: was two identical declarations (`system` then `system_`).
      // `system` was dead — only `system_` was used in the callClaude/callGPT calls.
      const system = BASE_SYSTEM_PROMPT + '\n\n' + OUTPUT_SCHEMA;
      userMsg = useClaudeModel
        ? { role: 'user', content: [
            { type: 'text',  text: promptText },
            { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: frame_base64 } },
          ]}
        : { role: 'user', content: [
            { type: 'text',      text: promptText },
            { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${frame_base64}`, detail: 'low' } },
          ]};

      // STREAM-1: frame-attached GPT calls can stream too
      if (useStreaming) {
        return callGPTStreaming(userMsg, system, response_mode, trigger_type, user.id);
      }
      const raw = useClaudeModel
        ? await callClaude(userMsg, system)
        : await callGPT(userMsg, system, response_mode);
      return finalise(raw, trigger_type, response_mode, user.id);
    }

    // Text-only path
    userMsg = { role: 'user', content: promptText };

    if (trigger_type === 'prefetch_ingredients') {
      // Ingredient prefetch: GPT only, simple system prompt.
      // BUG-FIX: max_tokens bumped to 1200 — a full ingredient list with
      // name/quantity/essential/substitutes can easily exceed the old 400 limit,
      // causing truncated JSON that fails to parse and returns ingredients: [].
      const raw = await callGPT(
        userMsg,
        'You are a culinary assistant. Return only valid JSON, no explanation, no markdown fences.',
        'normal',
        1200,
      );
      const parsed = parseResponse(raw, trigger_type);
      return new Response(JSON.stringify(parsed), {
        headers: { ...CORS, 'Content-Type': 'application/json' },
      });
    }

    // FIX-SYSTEM-PROMPT: session_start and nutrition_summary have their own
    // dedicated user prompts (built above in buildPrompt) that already contain
    // their own output schema. Sending BASE_SYSTEM_PROMPT + OUTPUT_SCHEMA as the
    // system prompt gave Claude conflicting instructions — the real-time sous-chef
    // persona and pan-detection schema on top of the session/nutrition prompts.
    // These triggers now get a minimal neutral system prompt instead.
    const structuredSystem = isStructuredTrigger
      ? 'You are a helpful culinary AI assistant. Return only valid JSON exactly as instructed. No markdown fences, no explanation.'
      : BASE_SYSTEM_PROMPT + '\n\n' + OUTPUT_SCHEMA;

    const maxTokens = trigger_type === 'session_start' ? 3000
      : trigger_type === 'nutrition_summary'           ? 800
      : 1200;

    // STREAM-1: route eligible text-only GPT triggers to streaming path
    if (useStreaming) {
      return callGPTStreaming(userMsg, structuredSystem, response_mode, trigger_type, user.id);
    }

    const raw = useClaudeModel
      ? await callClaude(userMsg, structuredSystem, maxTokens)
      : await callGPT(userMsg, structuredSystem, response_mode);
    return finalise(raw, trigger_type, response_mode, user.id);

  } catch (err) {
    console.error('[chef-ai] error:', err);
    return new Response(
      JSON.stringify({ ...emptyResponse(), response: 'Something went wrong.' }),
      { status: 500, headers: { ...CORS, 'Content-Type': 'application/json' } }
    );
  }
});

async function finalise(
  raw: string,
  trigger_type: string,
  response_mode: string,
  userId: string,
): Promise<Response> {
  const parsed = parseResponse(raw, trigger_type);

  if (typeof parsed.response === 'string' && parsed.response) {
    parsed.response = safetyFilter(parsed.response);
    parsed.response = enforceWordLimit(parsed.response, response_mode);
  }
  if (typeof parsed.ingredient_quality_note === 'string' && parsed.ingredient_quality_note) {
    parsed.ingredient_quality_note = safetyFilter(parsed.ingredient_quality_note);
  }

  // BUG-149: log failure now produces a console.warn, not silent swallow
  supabaseAdmin.from('trigger_logs').insert({
    user_id:      userId,
    trigger_type,
    urgency:      parsed.urgency_level,
    response_len: (parsed.response as string)?.length ?? 0,
    response_mode,
    pan_detected: parsed.pan_detected ?? null,
  }).then(({ error }) => {
    if (error) console.warn('[chef-ai] trigger log failed:', error.message);
  });

  return new Response(JSON.stringify(parsed), {
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}