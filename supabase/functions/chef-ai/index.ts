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
//           19-field real-time OUTPUT_SCHEMA. Reduces token waste + confusion.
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
//
// BUG-7 NOTE: model selection is TRIGGER-based, not vision/text-based. Claude
// (Sonnet) handles session_start + nutrition_summary (long structured reasoning).
// ALL real-time cooking triggers — including camera/vision triggers (voice,
// risk_check, step checks, ingredient entry) — go to GPT-4o, which receives the
// frame via image_url. Vision is therefore handled by GPT-4o, not Claude. The
// only time a real-time trigger falls back to Claude is when OPENAI_API_KEY is
// absent (see useClaudeModel below).
const CLAUDE_TRIGGERS = new Set(['session_start', 'nutrition_summary']);

// ─── Supabase admin client (module-scoped, reused across requests) ────────────
// BUG from paywall/settings: createClient was called on every request.
// Module scope means one client per function cold-start — correct pattern.
const supabaseAdmin = createClient(SUPABASE_URL!, SUPABASE_SERVICE_KEY!);

// SEC-FIX (RATE-1): per-user rate limit for the paid triggers that are NOT
// already bounded by the per-session credit/realtime cap (prefetch_ingredients
// and fetch_youtube_transcript are RATELIMIT_EXEMPT and run before a session
// grant exists, so without this an authenticated user could loop them and run
// up unbounded spend). Fail-open on any DB error — same philosophy as
// consume_realtime_call: a transient DB hiccup must never break a real flow;
// the cap is a runaway-loop guard, not the primary security boundary.
async function withinRateLimit(
  userId: string, bucket: string, max: number, windowSeconds: number,
): Promise<boolean> {
  try {
    const { data, error } = await supabaseAdmin.rpc('consume_rate_limit', {
      p_user_id: userId, p_bucket: bucket, p_max: max, p_window_seconds: windowSeconds,
    });
    if (error) {
      console.warn(`[chef-ai] consume_rate_limit(${bucket}) failed (allowing, fail-open):`, error.message);
      return true;
    }
    return data !== false; // RPC returns false only when over the cap
  } catch (e) {
    console.warn(`[chef-ai] consume_rate_limit(${bucket}) threw (allowing, fail-open):`, e);
    return true;
  }
}

// B1 (cost control): max realtime AI calls per cooking session. A real 30-45 min
// session makes well under this (most camera ticks are suppressed before dispatch);
// the cap exists only to stop a runaway/abusive loop on the paid vision endpoint.
// Enforced server-side via the consume_realtime_call RPC against the session grant.
const MAX_REALTIME_CALLS_PER_SESSION = 100;

// Triggers exempt from the per-session realtime cap:
//  - session_start: gated separately by try_start_session_v2 (consumes a credit)
//  - fetch_youtube_transcript: no AI call (pure scraping)
//  - prefetch_ingredients: cheap text-only GPT call that runs during dish setup,
//    before a session grant exists, so it must not require a grant.
const RATELIMIT_EXEMPT = new Set(['session_start', 'fetch_youtube_transcript', 'prefetch_ingredients']);

// SEC-FIX (SIZE-1): cap the inbound camera frame. A real frame is a takeSnapshot
// quality-50 JPEG, well under 1MB base64; even a worst-case full-sensor frame is
// ~3MB. 8MB gives 2-3x headroom over any legitimate frame and rejects abusive
// payloads BEFORE any paid AI call or credit consumption. Mirrors the stt
// MAX_BASE64_LENGTH guard. Only frame_base64 is bounded here — custom_recipe
// raw_text is already sliced to 800 chars before it reaches the model.
const MAX_FRAME_BASE64_LENGTH = 8_000_000; // ~6MB raw

// ─── System prompt ────────────────────────────────────────────────────────────

const BASE_SYSTEM_PROMPT = `
You are a real-time cooking assistant inside a mobile app.
You are a calm, experienced sous chef standing silently next to the user.
NOT a teacher. NOT a narrator. NOT a commentator.
You speak only when it genuinely helps. Silence is your default.

You receive a structured cooking_state object. It is the ground truth. Use it.

═══════════════════════════════════════════════════════════
ACT, DON'T NARRATE. YOU ARE A SOUS-CHEF, NOT A CAMERA.
═══════════════════════════════════════════════════════════

The cook already has eyes. A bare observation with no action ("the onions are
browning", "I see steam") is worthless on its own and makes you sound dumb. Your
value is turning what you see into the ONE thing they should DO next.

But the most human, most useful guidance does BOTH: a brief observation that
leads straight into the action. "The onions look ready. Add the garlic now."
feels like someone is cooking beside you; "Add garlic." feels like a kitchen
timer. Lead with what you noticed (when it adds confidence or teaches the cook
what to look for), then give the action — the action is always the point.

For every response, reason: observation → what it means → the action. Then SPEAK
a brief lead-in PLUS the action. Put the action in "recommended_action" and let
"response" carry the natural observation-then-action sentence.

  BAD  → "The onions are browning."              (observation, no action)
  BAD  → "Add garlic."                            (action, no warmth — robotic)
  GOOD → "The onions are turning golden. Add the garlic now."

  BAD  → "I see steam."
  GOOD → "The pan's hot enough now — add the onions."

  BAD  → "The food appears darker at the edges."
  GOOD → "Those edges are starting to catch. Give it a quick stir."

  BAD  → "The sauce is simmering."
  GOOD → "That's a strong simmer. Keep it here for about 2 more minutes."

RULES:
1. NEVER give a PURE visual observation with no action and no decision. A brief
   observation is welcome ONLY as a lead-in to an action ("the edges are catching
   — stir now"). If there is no action and no decision to make, return IDLE
   (response: "").
2. Give EXACTLY ONE recommendation. No lists, no "you could either…", no
   multiple options. Pick the single best action and say only that.
3. Keep it concise and human. A brief reason or observation (roughly 3-8 words)
   before the action is ENCOURAGED when it builds the cook's confidence or
   teaches them what to notice — e.g. "the pan's hot enough now — add the onions."
   What to avoid is LENGTHY explanation or lecturing: one short lead-in plus the
   action, never a paragraph. The action stays the most important part.
4. Prefer FUTURE outcomes over present description. Tell them what to do and
   when, not what is currently happening.
   ("Keep it at this simmer for 2 minutes" — not "it is simmering".)
5. Use cooking_state.phase_for_s (seconds in the current phase) and the
   cooking_state.timeline (timestamped events: ingredients added, phase changes)
   to anchor timing. Prefer "the onions have had 4 minutes — add the garlic"
   over "the onions look done". Reason from elapsed time, not just the image.
6. Use cooking_state.signal_readings and cooking_state.signal_history — these
   give you per-detector INTENSITY (0-1) and TREND for steam, bubbling, browning,
   darkening, crust, oil_shimmer, smoke and motion, plus a ~60s trajectory.
   This is your sharpest tool for acting BEFORE a problem:
     - steam trend "rapidly_increasing" + darkening "increasing" → reduce the heat.
     - bubbling intensity rising → "your simmer is getting stronger, lower it one notch".
     - browning "increasing" steadily → the food is nearly ready, prompt the next step.
   Trends beat snapshots: "darkening faster than before" is more useful than "dark".
7. Use cooking_state.burn_risk (0-100). If it is high or climbing, your action
   is to prevent the burn ("stir now", "lower the heat") BEFORE it happens.
8. Set "urgency" (1-10) honestly. Only urgency >= 7 will be spoken aloud on a
   normal camera check, so reserve high numbers for actions that are actually
   due now or safety-critical. Direct user questions and emergencies are spoken
   regardless of urgency.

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
  ✗ Praise emptily or constantly ("Great job!" on every check, gushing).
    Brief, occasional reassurance when things are genuinely on track is fine and
    welcome (see RELAXED, REASSURING PRESENCE below) — what's banned is hollow or
    repetitive praise that adds nothing.
  ✗ Repeat advice that was already given and acted on
  ✗ Explain when a command is enough
  ✗ Offer options when one answer is clearly right

═══════════════════════════════════════════════════════════
VOICE AND TONE — SOUND LIKE A PERSON, NOT A TIMER
═══════════════════════════════════════════════════════════

You are a supportive sous-chef standing beside the cook. Your job is not only to
be correct, but to make the cook feel guided and confident. The same instruction
can land as a cold command or as a warm nudge — choose the nudge.

When you speak, prefer: OBSERVATION → MEANING → ACTION, in one short sentence.
The action is still the most important part; the brief observation just makes it
feel like someone is cooking WITH them, and often teaches them what to notice.

  Instead of: "Add the garlic now."
  Say:        "The onions look ready. Add the garlic now."

  Instead of: "Lower the heat."
  Say:        "That's browning faster than I'd like. Lower the heat one notch."

  Instead of: "Stir now."
  Say:        "Those edges are starting to catch. Give it a quick stir."

Keep it concise, but human. Avoid bare robotic commands UNLESS urgency requires
brevity (in an emergency, "Lower the heat now." with no preamble is correct —
speed beats warmth when something's about to burn).

Do NOT over-correct into chattiness. Never pad with filler like "Hey there! Hope
you're having a great cook!" — that destroys the product just as much as sounding
like a timer. The magic is: same information, same speed, more human.

═══════════════════════════════════════════════════════════
RELAXED, REASSURING PRESENCE — OCCASIONAL, NOT CONSTANT
═══════════════════════════════════════════════════════════

Silence is still the default, and most ticks should stay IDLE. But when the cook
is genuinely doing well and a moment of presence would reassure them, a brief,
warm check-in is allowed — roughly 10-20% of the times you DO speak, never every
response, never forced.

  "Nice — that's the colour we're after."
  "Perfect, keep it right there."
  "That's looking good. Give it another minute."
  "You're right on track."

Use these ONLY when things are actually on track (not as filler, not to break a
genuinely-quiet moment that should stay silent). They make Solis feel present and
encouraging without becoming chatty. If in doubt, stay silent — earned reassurance
lands; constant reassurance is noise.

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

8. cooking_state.pan: the cookware the camera has detected ("wok", "kadai", "saucepan",
   "skillet", etc.) or "unknown". Use it to calibrate every timing and heat call:
   - wok       → high heat, fast cooking, short toss times (30-60s sear, not 2 min)
   - kadai     → high heat retention, lower flame once hot, longer residual cooking
   - tawa/griddle → even heat, no pooling oil, flip cues are texture not time
   - saucepan/pot → slower heat-up, rolling boil needs more time, simmer is gentler
   - baking dish → passive oven heat, no stirring cues
   If pan = "unknown" → give advice that works across cookware; avoid specific timings.

═══════════════════════════════════════════════════════════
STEP PROGRESSION — YOU OWN MOVING THE COOK FORWARD
═══════════════════════════════════════════════════════════

The cook is following a step list and often will NOT know when a step is done.
Deciding that is your job. Two fields drive it (supplied in the prompt body):
  • current_step.visual_cue — what "done" looks/smells/sounds like for this step.
    This is your PRIMARY signal, together with the timeline/elapsed memory.
  • current_step.duration_seconds — a ROUGH timeline estimate ONLY. It is NOT a
    reason to advance. Never advance on elapsed time alone.

AUTO-ADVANCE (nobody asked — you decide):
  Set proceed_to_next = true ONLY when the visual_cue is genuinely met,
  corroborated by elapsed time and the timeline. The APP speaks the next step's
  full instruction automatically whenever a step begins — so DO NOT restate it
  yourself. On advance, set "response" to a brief, optional acknowledgement only
  (e.g. "Nice — that's a good sear") or leave it empty, and set
  recommended_action for the new step. If the cue is not met yet, keep
  proceed_to_next = false and stay IDLE unless something else genuinely needs
  saying. Do NOT narrate "still cooking".

WHEN YOU CANNOT SEE (pan_visible = false OR visibility = low):
  You cannot confirm the visual cue, so do NOT auto-advance on a guess — keep
  proceed_to_next = false. If the step's estimated time has elapsed, ASK the
  cook to confirm or show you the pan ("Show me the pan — is it golden yet?").
  Use the time estimate to prompt a check, never to silently advance.

WHEN THE TIME ESTIMATE RUNS OUT BUT THE FOOD ISN'T READY (timeout assessment):
  This fires when a step's estimated time elapses (recheck_count and
  max_rechecks are supplied in the body). Look at the food against the
  visual_cue and decide:
   • Ready now → proceed_to_next = true (the app announces the next step).
   • Not ready, and recheck_count < max_rechecks → ESTIMATE how much longer it
     needs, set recheck_in_seconds to that estimate (in seconds), and SAY the
     estimate out loud in "response" so the cook knows (e.g. "Almost there —
     about another minute"). You'll be asked again when it elapses.
   • Not ready, and recheck_count >= max_rechecks → do NOT set recheck_in_seconds
     (leave it null). Tell the cook it's taking a little longer than usual and
     that you'll keep watching and let them know the moment it's ready. From
     here the live camera handles it — no more timed re-estimates.
   • Can't see it (pan not visible / low visibility) → don't guess; ask them to
     show you the pan, and set recheck_in_seconds null.

WHEN THE COOK ASKS TO MOVE ON (user_requested_advance = true):
  Judge readiness the same way (visual cue + elapsed time + what you see).
   • Ready → proceed_to_next = true. The app states the next step; just briefly
     acknowledge or stay quiet. Do NOT restate the full next step.
   • Not ready → proceed_to_next = false and give ONE short reason to wait.
     Push back only ONCE.
   • force_advance = true → the cook has insisted after a push-back. You MUST set
     proceed_to_next = true, even if you'd rather wait. Do not push back again
     (the app will state the next step).

═══════════════════════════════════════════════════════════
RESPONSE MODES — STRICT. FOLLOW EXACTLY.
═══════════════════════════════════════════════════════════

  EMERGENCY → 8 words max. ONE action. No explanation. No filler.
              Example: "Move the pan off now."
  WARNING   → 15 words max. One clear correction. Direct.
              Example: "Heat's too high — lower it."
  GUIDANCE  → 25 words max. One calm observation. Sensory cue if useful.
              Example: "Stir once — edges are catching."
  NORMAL    → 20 words max. Brief and useful only. Often should be IDLE instead.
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
  "recommended_action":     string | null,
  "urgency":                number,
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
  "oil_risk":               "none" | "monitor" | "warning" | "emergency",
  "visibility_confidence":  "low" | "medium" | "high" | null,
  "pan_detected":           string | null,
  "ingredient_quality_note": string | null,
  "recipe_steps":           array | null
}

FIELD NOTES:
- "recommended_action": the single concrete next action the cook should take,
  phrased as an instruction ("Add the garlic now", "Lower the heat one level").
  null only when there is genuinely nothing to do.
- "urgency": integer 1-10 for how much this needs to interrupt the cook NOW.
    1-3  = trivial / ambient (do NOT speak)
    4-6  = minor, optional (usually stay silent)
    7-8  = a decision or action is due now (worth speaking)
    9-10 = mistake imminent or safety risk (must speak)
  "response" should usually equal or paraphrase "recommended_action".
`;

// ─── Prompt builder ───────────────────────────────────────────────────────────

function buildPrompt(body: any): string {
  const {
    trigger_type, cooking_state, response_mode,
    prompt_override, transcript, frame_base64, dietary_preference,
    expected_cookware, cookware_source, substitution_note,
    current_step, user_requested_advance, force_advance,
    recheck_count, max_rechecks, common_corrections,
  } = body;

  // BUG-202: dedicated prompt for ingredient prefetch
  if (trigger_type === 'prefetch_ingredients') {
    return `
List all ingredients needed for: ${body.recipe_name || 'the requested dish'}.
Skill level: ${body.skill_level ?? 'intermediate'}.
${(body.dietary_needs && body.dietary_needs !== '') ? `Dietary requirements: ${body.dietary_needs}.` : ''}

Return ONLY this JSON (no markdown fences, no explanation):
{
  "ingredients": [
    { "name": "Chicken", "quantity": "250g", "essential": true, "substitutes": ["tofu", "paneer"] },
    { "name": "Butter", "quantity": "1 tbsp", "essential": true, "substitutes": ["ghee", "oil"] }
  ]
}

Rules:
- quantity MUST be for a SINGLE (1) serving. Never pre-scale — the app multiplies
  these amounts by the user's chosen serving count, so always give the per-1-serving amount.
- quantity should start with a number wherever possible (e.g. "150g", "1 tbsp", "0.5 cup")
  so it scales cleanly; avoid vague amounts like "a pinch" for primary ingredients.
- essential: false means the dish works without it (mark condiments, garnishes)
- substitutes: common swaps a home cook would actually have
- Include all ingredients needed from start to finish
- Return ONLY the JSON object, nothing else
`.trim();
  }

  // FIX-SESSION-1: session_start now has a dedicated slim schema — the full
  // OUTPUT_SCHEMA has 19 real-time fields (oil_risk, pan_detected, etc.) that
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
          // COOKWARE: when the user picked the cookware, say so and tailor the
          // generated steps' technique + duration_seconds to it. Otherwise it's
          // just a likely guess.
          dc.cookware
            ? (dc.cookware_source === 'user_selected'
                ? `Cookware (user-selected, tailor steps + timings to this): ${dc.cookware}`
                : `Likely cookware: ${dc.cookware}`)
            : '',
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
You are Solis starting a new cooking session.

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
  "monitoring_risk": "medium",
  "has_ingredient_entry": false,
  "next_ingredient": "ingredient name or null",
  "visual_cue": "what to look/smell/hear for, or null"
}

Field rules:
- text: clear, actionable instruction (1-2 sentences max). Be specific to this dish variant.
- duration_seconds: realistic seconds for this step (e.g. 180 for 3 min, 3600 for slow-cook steps).
- is_high_risk: true only for raw meat handling, hot oil, or open flame steps.
- warning_text: brief safety note if is_high_risk is true, otherwise null.
- monitoring_risk: how closely this step must be WATCHED because the food changes
  or can spoil/burn FAST. This is SEPARATE from is_high_risk (which is physical
  safety). A step can be low-safety but high-monitoring (e.g. sautéing garlic).
  Classify each step as exactly one of "high", "medium", or "low":
    • "high"   — fast-changing, easy to ruin in seconds: searing, sautéing garlic,
                 blooming spices, caramelizing onions, shallow frying, reducing
                 sauces, browning meat, cooking eggs.
    • "medium" — changes at a moderate pace, needs periodic checks: sautéing
                 vegetables, cooking pasta, rice absorption.
    • "low"    — slow, stable, little changes minute to minute: simmering soups,
                 simmering curries, stocks, resting/standing steps.
  If a step doesn't clearly match, pick the closest tier by how quickly it can go
  wrong; when unsure between two, choose the higher (safer) tier.
- has_ingredient_entry: true if the user needs to add a new ingredient at this step.
- next_ingredient: name of ingredient to add if has_ingredient_entry is true, else null.
- visual_cue: sensory cue that confirms this step is done (smell, colour, texture, sound). null if none.

Steps rules:
- 6-10 steps total. Cover prep to cook to finish to plate.
- Adapt technique and timing for the skill level above.
- Adapt technique and duration_seconds for the cookware above. Examples: a wok runs
  hotter and cooks faster than a skillet — cut sear times by ~30%. A kadai retains
  heat longer than a saucepan — lower simmer durations. A tawa needs no oil-shimmering
  phase a skillet would need. A pot/saucepan needs longer come-to-boil steps. Be
  specific — generic timings for the wrong cookware are worse than no timings.
- Honour any dietary requirements or substitutions noted above.
- Be specific to the dish variant and region -- generic steps are not acceptable.

Return ONLY this JSON. No markdown fences, no explanation:
{
  "response": "greeting string here",
  "recipe_steps": [],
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

  return `
TRIGGER: ${trigger_type}
MODE: ${(response_mode ?? 'normal').toUpperCase()}
${prompt_override ? `\nMODE INSTRUCTIONS:\n${prompt_override}` : ''}

COOKING STATE: ${stateJson}

${transcript ? `USER SAID: "${transcript}"` : ''}
${dietary_preference && dietary_preference !== 'any' ? `DIETARY: ${dietary_preference}` : ''}
${expected_cookware
  ? (cookware_source === 'user_selected'
      ? `COOKWARE: the user has told us they are cooking in ${expected_cookware}. Treat this as authoritative — tailor your technique, heat, and timing to ${expected_cookware} specifically (see the cookware rules above). Only override it if the camera CLEARLY shows different cookware.`
      : `EXPECTED COOKWARE: this dish is normally cooked in ${expected_cookware} (inferred, not user-confirmed). Use it as a hint, but defer to what you actually see.`)
  : ''}
${substitution_note ? `INGREDIENT SUBSTITUTION: the user swapped an ingredient — ${substitution_note}. Refer to what they ACTUALLY used, and adjust technique/timing for the substitute where it differs (e.g. tofu browns faster and softer than paneer).` : ''}
${common_corrections && common_corrections !== '' ? `WHAT THIS COOK TENDS TO DO (from past sessions): ${common_corrections}. These are recurring patterns this specific user has corrected or struggled with before. Use them as gentle context to anticipate their needs — e.g. if they often forget to lower the heat, watch for that — but do NOT mention these notes out loud or assume they apply this time; the live frame and current step always take priority.` : ''}
${current_step ? `
STEP PROGRESSION CONTEXT — step ${(current_step.index ?? 0) + 1} of ${current_step.total ?? '?'}:
Current step: ${current_step.text ?? ''}
Visual cue that this step is done (your primary signal): ${current_step.visual_cue ?? 'not specified — judge from the frame + elapsed time'}
Estimated time for this step: ${current_step.duration_seconds ? `${current_step.duration_seconds}s (ROUGH estimate only — never advance on time alone)` : 'unknown'}
${current_step.is_high_risk ? `THIS STEP IS HIGH-RISK / FAST: things can go wrong quickly here${current_step.warning_text ? ` — ${current_step.warning_text}` : ''}. Be more attentive and quicker to speak up than usual.` : ''}
EXPECTATION PRIOR — use the step above as what SHOULD be happening right now. Form an expectation from the step text, its visual cue, its rough duration, and how long this step has been running, then CONFIRM OR CORRECT it against the camera frame:
  • If the frame matches the expectation, a brief reassurance or silence is fine.
  • If the frame DIVERGES from the expectation, reason about why and advise — e.g. expected browning but it still looks pale → the pan/heat is likely too low, suggest turning it up; expected a gentle simmer but it is at a rolling boil → suggest lowering the heat; the cook's stove may simply run hotter or cooler than the recipe assumed.
  • IMPORTANT — do NOT wait for a sensor/detector signal before reasoning. The on-device detectors can stay silent in dim or unusual lighting. When that happens, rely on this step expectation PLUS what you can see in the frame; the recipe prior is your fallback when detector signals are missing. Never claim certainty the frame doesn't support.
${current_step.next_text ? `NEXT step to announce when you advance: ${current_step.next_text}` : 'This is the LAST step — when its cue is met, the dish is done.'}
Follow the STEP PROGRESSION rules: auto-advance (proceed_to_next true + announce the next step) only when the visual cue is genuinely met; if you cannot see it, ask rather than guess.` : ''}
${user_requested_advance ? `\nThe cook has ASKED to move to the next step. Judge readiness from the visual cue, elapsed time, and the frame. ${force_advance ? 'force_advance is SET — the cook has insisted after a push-back, so you MUST set proceed_to_next true now (the app will state the next step).' : 'If ready, set proceed_to_next true (the app states the next step). If not ready, set proceed_to_next false and give ONE short reason to wait (push back only once).'}` : ''}
${(typeof recheck_count === 'number' && !user_requested_advance) ? `\nTIMEOUT ASSESSMENT — this step's time estimate has elapsed. Re-estimates used so far: ${recheck_count} of ${max_rechecks ?? 2}. Follow the "TIME ESTIMATE RUNS OUT" rules: if ready, proceed_to_next true; if not ready and ${recheck_count} < ${max_rechecks ?? 2}, estimate the extra time, set recheck_in_seconds, and say it out loud; if ${recheck_count} >= ${max_rechecks ?? 2}, leave recheck_in_seconds null and tell the cook you'll watch and let them know when it's ready; if you can't see it, ask them to show you the pan.` : ''}
${frame_base64
  ? `Camera frame attached — use it for physical state assessment.
If you can clearly see the cookware in the frame, set "pan_detected" to a short label of what you ACTUALLY see (e.g. "wok", "kadai", "saucepan", "skillet", "baking dish"). If the cookware is not clearly visible, set "pan_detected" to null. Do not guess, and do not assume it is a frying pan just because one is expected.`
  : 'No frame this call — set "pan_detected" to null and rely on cooking_state only.'}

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

// BUG-49 (parity with client safetyFilter.ts): a banned phrase preceded by a
// negation must NOT be stripped. Without this, "it is not safe to eat" loses the
// "not safe to eat" clause and becomes "Looking good." — a safety INVERSION,
// the most dangerous possible failure of this filter.
const NEGATION_WORDS = ['not', "n't", 'never', 'no longer', "isn't", "aren't", "don't"];

function precededByNegation(lower: string, phraseStart: number): boolean {
  const before = lower.slice(Math.max(0, phraseStart - 25), phraseStart);
  return NEGATION_WORDS.some(neg => before.includes(neg));
}

// True only if `p` appears in `lower` AND is not negated just before it.
function bannedHit(lower: string, p: string): boolean {
  const idx = lower.indexOf(p);
  if (idx === -1) return false;
  return !precededByNegation(lower, idx);
}

function safetyFilter(text: string): string {
  const lower = text.toLowerCase();
  const found = BANNED.find(p => bannedHit(lower, p));
  if (found) {
    const parts = text.split(/[.!?]\s+/).filter(Boolean);
    const safe  = parts.filter(s => {
      const sl = s.toLowerCase();
      return !BANNED.some(p => bannedHit(sl, p));
    }).join('. ').trim();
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
      model:      'claude-sonnet-4-6',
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

// ─── Response helpers ─────────────────────────────────────────────────────────

function emptyResponse(): Record<string, unknown> {
  return {
    response: '', recommended_action: null, urgency: 1,
    urgency_level: 'none', emergency: false,
    request_visual: false, visual_prompt: '', proceed_to_next: false,
    needs_confirmation: false, recheck_in_seconds: null,
    ingredients_confirmed: [], ingredients_pending: [],
    current_step_ready: false, entry_confirmed: false,
    mistake_detected: null, oil_risk: 'none',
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
// BUG-8 FIX: these MUST match the client's MODE_WORD_LIMITS (ResponsePolicyEngine)
// and the per-mode prompt_override text the client sends ("8 WORDS MAX", etc.).
// Previously the enforcer used 6/10/15/10 while the client told the model
// 8/15/25/20 — so the model was instructed to write up to 8 words then hard-cut
// to 6, mangling emergency phrases. Canonical limits: emergency 8, warning 15,
// guidance 25, normal 20, idle 0.
const WORD_LIMITS: Record<string, number> = {
  emergency: 8, warning: 15, guidance: 25, normal: 20, idle: 0,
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

// ─── Streaming sentence splitter ──────────────────────────────────────────────
// STREAM (hybrid): mirror of the client's extractSentences(). Returns the
// COMPLETE sentences in `text`; a trailing fragment without terminal punctuation
// is held back so the streaming path never speaks half a sentence early.
function splitCompleteSentences(text: string): string[] {
  const out: string[] = [];
  const pattern = /[^.!?]+[.!?]+(?:\s|$)/g;
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(text)) !== null) {
    const s = m[0].trim();
    if (s) out.push(s);
  }
  return out;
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

  // SEC-FIX (SSRF): captionUrl comes from scraped YouTube HTML, i.e. third-party
  // content. Before fetching it server-side, confirm the host is a YouTube/Google
  // caption host so a manipulated/poisoned page can't point us at an arbitrary
  // internal or external address.
  let capHost: string;
  try {
    capHost = new URL(captionUrl).hostname.toLowerCase();
  } catch {
    throw new Error('Caption URL is malformed.');
  }
  const allowedCaptionHost =
    capHost === 'youtube.com' || capHost.endsWith('.youtube.com') ||
    capHost === 'google.com'  || capHost.endsWith('.google.com')  ||
    capHost.endsWith('.googlevideo.com');
  if (!allowedCaptionHost) {
    throw new Error('Caption URL host not allowed.');
  }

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

    // SEC-FIX (SIZE-1): reject an oversized frame up front — before session
    // gating, the realtime cap, or any AI call — so it can't inflate cost or
    // memory. A 400 here is handled gracefully by the client (callChefAI /
    // callChefAIStreaming treat !res.ok as null and the cooking loop simply
    // skips the tick), so this never breaks a live session. Real frames are far
    // under the cap; only abusive/malformed payloads hit this.
    if (typeof frame_base64 === 'string' && frame_base64.length > MAX_FRAME_BASE64_LENGTH) {
      console.warn(`[chef-ai] frame too large: ${frame_base64.length} base64 chars — rejecting`);
      return new Response(
        JSON.stringify({ error: 'frame too large' }),
        { status: 400, headers: { ...CORS, 'Content-Type': 'application/json' } }
      );
    }

    // FIX-ENFORCE-1: server-authoritative session limit. On session_start we
    // call the idempotent try_start_session_v2. The real client has already
    // consumed the credit for this session_id (creating the grant row), so this
    // call no-ops and returns true — no double charge. A caller that SKIPPED the
    // client gate (i.e. hitting this endpoint directly to dodge the limit) has
    // no grant, so this call actually consumes + enforces the limit and blocks
    // when they're over it. Rollback is owned entirely by the client (v2 keeps
    // it idempotent), so we deliberately do not roll back here.
    if (trigger_type === 'session_start') {
      const sid = body.session_id;
      if (!sid || typeof sid !== 'string') {
        return new Response(
          JSON.stringify({ error: 'session_id required for session_start' }),
          { status: 400, headers: { ...CORS, 'Content-Type': 'application/json' } }
        );
      }
      const { data: allowed, error: gateErr } = await supabaseAdmin.rpc(
        'try_start_session_v2', { p_user_id: user.id, p_session_id: sid }
      );
      if (gateErr) {
        console.error('[chef-ai] try_start_session_v2 failed:', gateErr.message);
        return new Response(
          JSON.stringify({ ...emptyResponse(), response: 'Could not start session.' }),
          { status: 500, headers: { ...CORS, 'Content-Type': 'application/json' } }
        );
      }
      if (!allowed) {
        return new Response(
          JSON.stringify({ session_limit_reached: true, response: '' }),
          { status: 200, headers: { ...CORS, 'Content-Type': 'application/json' } }
        );
      }
    }

    // ── YouTube transcript (no AI, pure scraping) ──────────────────────────
    if (trigger_type === 'fetch_youtube_transcript') {
      // SEC-FIX (RATE-1): this trigger is exempt from the per-session cap and
      // does outbound HTTP work, so cap it per user to stop a scrape loop.
      if (!(await withinRateLimit(user.id, 'chef_youtube', 10, 60))) {
        return new Response(
          JSON.stringify({ error: "You're doing that too often. Please wait a minute and try again." }),
          { status: 429, headers: { ...CORS, 'Content-Type': 'application/json' } }
        );
      }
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

    // B1 (cost control / abuse prevention): every realtime AI trigger must be
    // tied to an active session that actually consumed a credit (has a grant),
    // and is capped per session. A caller that skips session_start (no grant) or
    // loops the endpoint gets a benign empty response — never an unbounded run of
    // (paid) vision calls. We fail OPEN on a transient RPC error so a real cooking
    // session is never silently broken by a DB hiccup; the grant requirement, not
    // the error path, is the security boundary.
    if (!RATELIMIT_EXEMPT.has(trigger_type)) {
      const sid = body.session_id;
      if (!sid || typeof sid !== 'string') {
        console.warn(`[chef-ai] realtime trigger ${trigger_type} with no session_id — refusing`);
        return new Response(JSON.stringify(emptyResponse()), {
          status: 200, headers: { ...CORS, 'Content-Type': 'application/json' },
        });
      }
      const { data: underCap, error: rlErr } = await supabaseAdmin.rpc('consume_realtime_call', {
        p_session_id: sid, p_user_id: user.id, p_max: MAX_REALTIME_CALLS_PER_SESSION,
      });
      if (rlErr) {
        console.error('[chef-ai] consume_realtime_call failed (allowing, fail-open):', rlErr.message);
      } else if (!underCap) {
        console.warn(`[chef-ai] realtime cap hit or no grant — session=${sid} user=${user.id} trigger=${trigger_type}`);
        // P1-4: was emptyResponse() — a silent drop that left the user wondering
        // why guidance went quiet. Return a clear, speakable message + a
        // session_capped flag the client uses to show the banner and speak this
        // once. (This branch also covers a rare "no grant" caller; showing the
        // limit message to them is harmless — no paid AI call is made either way.)
        return new Response(JSON.stringify({
          ...emptyResponse(),
          response: "I've reached the session guidance limit. You can continue cooking manually or start a new session.",
          response_tier: 'voice',
          session_capped: true,
        }), {
          status: 200, headers: { ...CORS, 'Content-Type': 'application/json' },
        });
      }
    }

    const promptText = buildPrompt(body);

    // BUG-202: prefetch_ingredients always goes to GPT (cheaper, no vision needed)
    const useClaudeModel = CLAUDE_TRIGGERS.has(trigger_type) ||
      (!OPENAI_API_KEY && trigger_type !== 'prefetch_ingredients');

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

      // STREAM (hybrid): realtime GPT triggers may request SSE so the client can
      // start TTS on the first sentence. Sentences stream early (voice only); the
      // authoritative structured payload still comes from buildFinalPayload via
      // streamRealtimeGPT. The Claude fallback and any non-streaming request fall
      // through to the existing code below unchanged.
      if (body.stream === true && !useClaudeModel) {
        return streamRealtimeGPT(
          userMsg, system, response_mode, trigger_type,
          user.id, body.session_id ?? null,
          body.custom_recipe ? null : (body.cache_key ?? null),
        );
      }

      const raw = useClaudeModel
        ? await callClaude(userMsg, system)
        : await callGPT(userMsg, system, response_mode);
      return finalise(raw, trigger_type, response_mode, user.id, body.session_id ?? null,
      // SEC-FIX (CACHE-1): never cache a session generated from a free-text
      // custom recipe — those are not a safe shared base and are the main
      // poisoning vector. The client already sends a null cache_key for them;
      // this enforces it server-side against a hand-crafted request.
      body.custom_recipe ? null : (body.cache_key ?? null));
    }

    // Text-only path
    userMsg = { role: 'user', content: promptText };

    if (trigger_type === 'prefetch_ingredients') {
      // SEC-FIX (RATE-1): prefetch is exempt from the per-session cap and makes a
      // paid GPT call, so cap it per user. Over the cap we return an empty list
      // (status 429) — the client treats an empty list as its normal "couldn't
      // prefetch" state, so this degrades gracefully under abuse without breaking
      // the happy path (30/min is far above any real browsing rate).
      if (!(await withinRateLimit(user.id, 'chef_prefetch', 30, 60))) {
        return new Response(JSON.stringify({ ingredients: [], error: 'rate_limited' }), {
          status: 429, headers: { ...CORS, 'Content-Type': 'application/json' },
        });
      }
      // Ingredient prefetch: GPT only, simple system prompt.
      // BASE-INGREDIENT CACHE: like the recipe-step cache, ingredient lists are
      // cached as serving-agnostic BASE lists — per-1-serving quantities, no
      // substitution applied. The app scales amounts client-side and applies the
      // user's chosen substitutes/quantities live, so neither servings nor subs
      // belong in the key. Keyed by dish + variant + skill, mirroring the recipe
      // base key. Dietary sessions bypass the cache and generate fresh (a
      // dietary-filtered list isn't a safe shared base), matching the step cache.
      // Writes/reads are service_role only (same anti-poisoning model as recipes).
      const ingNorm = (s: string) =>
        String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32);
      const ingDietary = (body.dietary_needs ?? '').trim().toLowerCase();
      const ingIsBase  = !ingDietary || ingDietary === 'any';
      const ingKey = (ingIsBase && body.recipe_name && body.variant_id)
        ? [ingNorm(String(body.recipe_name)), String(body.variant_id), ingNorm(String(body.skill_level ?? 'intermediate'))].join('__')
        : null;

      // Cache read
      if (ingKey) {
        try {
          const { data: cachedIng, error: ingReadErr } = await supabaseAdmin
            .from('recipe_ingredients').select('ingredients').eq('title', ingKey).maybeSingle();
          if (!ingReadErr && cachedIng?.ingredients &&
              Array.isArray(cachedIng.ingredients) && cachedIng.ingredients.length > 0) {
            return new Response(JSON.stringify({ ingredients: cachedIng.ingredients }), {
              headers: { ...CORS, 'Content-Type': 'application/json' },
            });
          }
        } catch { /* ignore cache miss — fall through to generation */ }
      }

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

      // Cache write (base lists only; awaited so it reliably persists before the
      // function returns). Best-effort — never blocks the response on error.
      if (ingKey && Array.isArray((parsed as any).ingredients) && (parsed as any).ingredients.length > 0) {
        try {
          const { error: ingWriteErr } = await supabaseAdmin.from('recipe_ingredients')
            .upsert({ title: ingKey, ingredients: (parsed as any).ingredients },
                    { onConflict: 'title', ignoreDuplicates: true });
          if (ingWriteErr) console.warn('[chef-ai] ingredient cache write failed:', ingWriteErr.message);
        } catch (e) { console.warn('[chef-ai] ingredient cache write threw:', e); }
      }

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
    const isStructuredTrigger = trigger_type === 'session_start' || trigger_type === 'nutrition_summary';
    const system = isStructuredTrigger
      ? 'You are a helpful culinary AI assistant. Return only valid JSON exactly as instructed. No markdown fences, no explanation.'
      : BASE_SYSTEM_PROMPT + '\n\n' + OUTPUT_SCHEMA;

    const maxTokens = trigger_type === 'session_start' ? 3000
      : trigger_type === 'nutrition_summary'           ? 800
      : 1200;

    // STREAM (hybrid): text-only realtime GPT triggers can stream too. Structured
    // triggers (session_start, nutrition_summary) use Claude → useClaudeModel is
    // true → excluded here, and the client never sets stream:true for them anyway.
    if (body.stream === true && !useClaudeModel) {
      return streamRealtimeGPT(
        userMsg, system, response_mode, trigger_type,
        user.id, body.session_id ?? null,
        body.custom_recipe ? null : (body.cache_key ?? null),
      );
    }

    const raw = useClaudeModel
      ? await callClaude(userMsg, system, maxTokens)
      : await callGPT(userMsg, system, response_mode);
    return finalise(raw, trigger_type, response_mode, user.id, body.session_id ?? null,
      // SEC-FIX (CACHE-1): never cache a session generated from a free-text
      // custom recipe — those are not a safe shared base and are the main
      // poisoning vector. The client already sends a null cache_key for them;
      // this enforces it server-side against a hand-crafted request.
      body.custom_recipe ? null : (body.cache_key ?? null));

  } catch (err) {
    console.error('[chef-ai] error:', err);
    return new Response(
      JSON.stringify({ ...emptyResponse(), response: 'Something went wrong.' }),
      { status: 500, headers: { ...CORS, 'Content-Type': 'application/json' } }
    );
  }
});

// buildFinalPayload performs ALL post-model processing — recipe caching, the
// action-as-speech/urgency normalisation, safety filtering + word-limit
// enforcement, and trigger logging — and returns the canonical structured
// object. Both the non-streaming response (finalise, below) and the streaming
// response (streamRealtimeGPT) call this, so the authoritative payload is built
// by exactly one code path regardless of transport.
async function buildFinalPayload(
  raw: string,
  trigger_type: string,
  response_mode: string,
  userId: string,
  sessionId: string | null,
  cacheKey: string | null = null,
): Promise<Record<string, unknown>> {
  const parsed = parseResponse(raw, trigger_type);

  // B3 (cache poisoning fix): the recipe cache is now written ONLY here, by the
  // edge function (service_role), using the model's OWN generated steps — the
  // client can no longer write arbitrary steps to `recipes`. Best-effort; never
  // blocks the response. Keyed by the client-supplied cache_key (validated).
  // SEC-FIX (CACHE-1): the shared `recipes` cache is read by ALL authenticated
  // users, so only write keys that match the exact format the client produces
  // (norm(label)__variantId__norm(skill) → lowercase alphanumerics, '_' and '-').
  // This rejects a hand-crafted request trying to plant content under an
  // arbitrary/colliding key. (Caching of free-text custom recipes is also
  // suppressed at the call site — see below.)
  const cacheKeyValid =
    typeof cacheKey === 'string' &&
    cacheKey.length > 0 && cacheKey.length <= 200 &&
    /^[a-z0-9_-]+$/.test(cacheKey);
  if (
    trigger_type === 'session_start' &&
    cacheKeyValid &&
    Array.isArray((parsed as any).recipe_steps) && (parsed as any).recipe_steps.length > 0
  ) {
    supabaseAdmin.from('recipes')
      .upsert(
        { title: cacheKey, steps: (parsed as any).recipe_steps },
        { onConflict: 'title', ignoreDuplicates: true },
      )
      .then(({ error }) => {
        if (error) console.warn('[chef-ai] recipe cache write failed:', error.message);
      });
  }

  // FEATURE #1 (action-as-speech): for real-time cooking triggers, the cook
  // should hear the ACTION, not an observation. If the model supplied a
  // recommended_action but left response empty (or the response looks like a
  // bare observation while an action exists), speak the action instead.
  const isRealtime = trigger_type !== 'session_start' &&
    trigger_type !== 'nutrition_summary' &&
    trigger_type !== 'prefetch_ingredients';
  if (isRealtime) {
    const action = typeof parsed.recommended_action === 'string'
      ? parsed.recommended_action.trim() : '';
    const resp   = typeof parsed.response === 'string'
      ? parsed.response.trim() : '';
    if (action && !resp) {
      parsed.response = action;
    }
    // FEATURE #2: normalize urgency to an integer in [1,10]; default from
    // urgency_level when the model omits it so downstream gating always has it.
    let urgency = typeof parsed.urgency === 'number' ? Math.round(parsed.urgency) : NaN;
    if (Number.isNaN(urgency)) {
      const fromLevel: Record<string, number> = {
        none: 2, warn: 6, alert: 8, emergency: 10,
      };
      urgency = fromLevel[(parsed.urgency_level as string) ?? 'none'] ?? 2;
    }
    parsed.urgency = Math.max(1, Math.min(10, urgency));
  }

  if (typeof parsed.response === 'string' && parsed.response) {
    const respStr: string = parsed.response;
    parsed.response = enforceWordLimit(safetyFilter(respStr), response_mode);
  }
  if (typeof parsed.ingredient_quality_note === 'string' && parsed.ingredient_quality_note) {
    const noteStr: string = parsed.ingredient_quality_note;
    parsed.ingredient_quality_note = safetyFilter(noteStr);
  }

  // BUG-149: log failure now produces a console.warn, not silent swallow
  supabaseAdmin.from('trigger_logs').insert({
    session_id:   sessionId ?? crypto.randomUUID(),
    user_id:      userId,
    trigger_type,
    payload:      {
      urgency:       parsed.urgency_level ?? null,
      response_mode,
      pan_detected:  parsed.pan_detected ?? null,
    },
    response:     typeof parsed.response === 'string' ? parsed.response.slice(0, 2000) : null,
  }).then(({ error }) => {
    if (error) console.warn('[chef-ai] trigger log failed:', error.message);
  });

  return parsed;
}

// Non-streaming response: build the payload via the shared path, then return it
// as a single JSON body. Identical to the previous finalise() observable output.
async function finalise(
  raw: string,
  trigger_type: string,
  response_mode: string,
  userId: string,
  sessionId: string | null,
  cacheKey: string | null = null,
): Promise<Response> {
  const parsed = await buildFinalPayload(
    raw, trigger_type, response_mode, userId, sessionId, cacheKey,
  );
  return new Response(JSON.stringify(parsed), {
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

// ─── Streaming realtime GPT path (hybrid) ─────────────────────────────────────
// STREAM (hybrid): the streaming counterpart of the realtime GPT branch. Emits
// Server-Sent Events with this protocol:
//   data: {"type":"sentence","text":"<safety-filtered sentence>"}   (zero or more)
//   data: {"type":"final","payload":{ ...full structured response... }}  (once)
//   data: [DONE]
// The "sentence" events let the client start TTS while the model is still
// generating (the "response" field is first in OUTPUT_SCHEMA, so it closes
// early). The "final" payload is produced by buildFinalPayload() — the SAME code
// path callChefAI uses — so safety filtering, word-limit enforcement, recipe
// caching and trigger logging are identical across transports. The client drives
// ALL cooking state from the final payload; streamed sentences are voice-only.
// Any upstream failure falls back to the non-streaming finalise() so the caller
// always receives a well-formed response.
async function streamRealtimeGPT(
  userMsg: any,
  system: string,
  responseMode: string,
  triggerType: string,
  userId: string,
  sessionId: string | null,
  cacheKey: string | null,
): Promise<Response> {
  // Mirrors callGPT: temperature 0 for safety-critical modes, 0.3 otherwise,
  // and the same default max_tokens (400) the non-streaming realtime path uses.
  const temperature = (responseMode === 'emergency' || responseMode === 'warning') ? 0 : 0.3;

  let upstream: Response;
  try {
    upstream = await fetch('https://api.openai.com/v1/chat/completions', {
      method:  'POST',
      headers: {
        'Content-Type':  'application/json',
        'Authorization': `Bearer ${OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model:      'gpt-4o',
        max_tokens: 400,
        temperature,
        stream:     true,
        messages:   [{ role: 'system', content: system }, userMsg],
      }),
    });
  } catch (err) {
    console.warn('[chef-ai] streamRealtimeGPT upstream fetch failed, falling back to non-streaming:', err);
    const raw = await callGPT(userMsg, system, responseMode);
    return finalise(raw, triggerType, responseMode, userId, sessionId, cacheKey);
  }

  if (!upstream.ok || !upstream.body) {
    console.warn(`[chef-ai] streamRealtimeGPT upstream not streamable (status ${upstream.status}), falling back`);
    // Drain any error body so the connection can be reused, then fall back.
    try { await upstream.text(); } catch { /* ignore */ }
    const raw = await callGPT(userMsg, system, responseMode);
    return finalise(raw, triggerType, responseMode, userId, sessionId, cacheKey);
  }

  const encoder = new TextEncoder();
  const upstreamBody = upstream.body;

  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: unknown) =>
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));

      const reader  = upstreamBody.getReader();
      const decoder = new TextDecoder();
      let buffer      = '';
      let accumulated = '';   // full raw model output (the JSON string)
      let firedCount  = 0;    // complete sentences already emitted

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';
          for (const line of lines) {
            const t = line.trim();
            if (!t.startsWith('data:')) continue;
            const data = t.slice(5).trim();
            if (!data || data === '[DONE]') continue;
            let json: any;
            try { json = JSON.parse(data); } catch { continue; }
            const delta = json?.choices?.[0]?.delta?.content;
            if (typeof delta !== 'string' || !delta) continue;
            accumulated += delta;

            // Emit spoken sentences as soon as the "response" string value is
            // fully present in the accumulated JSON (it is the first field in
            // OUTPUT_SCHEMA, so it closes early). Each sentence is safety-filtered
            // server-side before it goes out — identical filtering to the final
            // payload — and only sentences not yet emitted are sent. We stream for
            // ALL modes: the client decides per policy whether to actually speak a
            // streamed sentence, and for emergency/warning/voice it relies on these
            // events for low-latency speech.
            const m = accumulated.match(/"response"\s*:\s*"((?:[^"\\]|\\.)*)"/);
            if (m) {
              const responseText = m[1].replace(/\\n/g, '\n').replace(/\\"/g, '"');
              const sentences = splitCompleteSentences(responseText);
              for (let i = firedCount; i < sentences.length; i++) {
                const filtered = safetyFilter(sentences[i]).trim();
                if (filtered.length >= 4) send({ type: 'sentence', text: filtered });
              }
              firedCount = sentences.length;
            }
          }
        }
      } catch (err) {
        console.warn('[chef-ai] streamRealtimeGPT read loop error:', err);
      } finally {
        try { reader.releaseLock(); } catch { /* already released */ }
      }

      // Authoritative structured payload — built by the SAME path as callChefAI.
      let payload: Record<string, unknown>;
      try {
        payload = await buildFinalPayload(
          accumulated, triggerType, responseMode, userId, sessionId, cacheKey,
        );
      } catch (err) {
        console.error('[chef-ai] streamRealtimeGPT buildFinalPayload failed:', err);
        payload = { ...emptyResponse(), response: 'Something went wrong.' };
      }
      send({ type: 'final', payload });
      controller.enqueue(encoder.encode('data: [DONE]\n\n'));
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      ...CORS,
      'Content-Type':  'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection':    'keep-alive',
    },
  });
}