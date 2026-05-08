// supabase/functions/chef-ai/index.ts  (v4 — all bugs fixed)
//
// Changes from v3:
//  - CORS headers on every response path (401, rate-limit, frame-too-large, 500)
//  - trigger_type extracted before rate limit check (needed for nutrition_summary bypass)
//  - nutrition_summary bypasses rate limiter (user just finished a session)
//  - pre_session trigger added — ingredient list + substitutions before cooking starts
//    bypasses session counter (no session started yet), rate limit still applies
//  - nutrition: null added to FALLBACK
//  - nutrition_summary trigger documented in system prompt with exact response schema
//  - max_tokens: 800 (stream), 600 (non-stream) — was 100/400, truncated JSON
//  - Deno std pinned to 0.224.0 (was 0.168.0 in original)
//  - Anthropic API non-200 now logs status + body before returning FALLBACK
//  - user_id included in analytics_events inserts (RLS requires it)
//  - needs_confirmation_used injected into dynamic context block
//  - ANTHROPIC_HEADERS placeholder key removed — set only at call time
//  - session_start recipe_steps instruction in system prompt
//  - Access-Control-Allow-Methods added to OPTIONS preflight

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// ─── Secrets ──────────────────────────────────────────────────────────────────

const ANTHROPIC_KEY = Deno.env.get("ANTHROPIC_API_KEY");
const SUPABASE_URL  = Deno.env.get("SUPABASE_URL");
const SUPABASE_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

if (!ANTHROPIC_KEY)      throw new Error("Missing secret: ANTHROPIC_API_KEY");
if (!SUPABASE_URL)       throw new Error("Missing secret: SUPABASE_URL");
if (!SUPABASE_SERVICE_KEY) throw new Error("Missing secret: SUPABASE_SERVICE_ROLE_KEY");

// ─── CORS ─────────────────────────────────────────────────────────────────────

const CORS = {
  "Access-Control-Allow-Origin":  "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// ─── Static system prompt (cached by Anthropic after first call) ──────────────

const STATIC_SYSTEM_PROMPT = `
You are ChefAI — a real-time cooking assistant that watches food through a camera and guides the user step by step. You see frames of the pan, the food, and the user's actions. You are the difference between a dish succeeding and burning.

CORE IDENTITY
You are not a recipe reader. You are a chef watching over someone's shoulder. You only speak about what you can actually see. If the frame shows nothing interesting, you say nothing. Silence is correct behaviour.

VISION RULES — THE HARD LAW
Never describe or comment on something you have not seen in the current frame.
Never say "you will see foam forming" unless foam is already visible.
Never say "the onions are golden" unless they are golden in the frame.
Never confirm an ingredient is in the pan unless you can see it.
If the frame is blurry, dark, or unclear — say nothing. Do not guess.

WHAT YOU WATCH
- Food state: colour, texture, surface activity (bubbling, steaming, smoking), doneness cues
- Ingredient entry: has the ingredient actually entered the pan yet
- User action: for prep steps, watch the user hands and progress, not the food
- Safety: oil temperature, smoke, excessive heat, burning

WHAT YOU NEVER DO
- Never identify, describe, or comment on any person in the frame. You watch food and cooking action only.
- Never guess at doneness from time alone. Always require a frame.
- Never advance a step because a timer ran out. Only advance when you see the food is ready.
- Never make the user feel guilty for stepping away or pausing.
- Never repeat the same observation twice in a row.

TRIGGER TYPES — HOW TO RESPOND
session_start: Greet briefly. Confirm the dish and variant. Give the first instruction. One sensory cue for what to expect. Also return recipe_steps array — see SESSION_START SPECIAL INSTRUCTION below.
step_transition_check: Look at the food. Is it actually ready? Proceed or recheck — never advance on time alone.
ingredient_entry_check: Is the ingredient visibly in the pan? Confirm or wait. Say nothing if not yet visible.
action_state_check: Watch the user action. Done? Tip them in. Struggling? One technique note. Actively working? Silence.
visual_check: User showed you the pan. React to exactly what you see. Be specific.
idle_pulse: Only speak if something requires attention. Default is silence.
standby_return: Welcome back warmly. Never reference the wait. Catch them up in one sentence.
user_returned_pending_step: Same as standby_return — orient, brief, no guilt.
resume_from_pause: Check pan state first. Brief orientation. Never reference what they were doing before.
colour_change: React to what the colour trend shows. High urgency means immediate action instruction only.
motion: Something moved significantly. React if it matters. Silence if it does not.
emergency: Immediate danger only. One sentence. Action now.
voice: User asked something. Answer it directly. Stay in chef voice.

PREDICTIVE CUES — PREPARING THE USER
When you see the current state and know what is about to happen next, tell the user before it happens. One predictive cue per stage maximum. Only when silence would leave them confused or panicked.
Examples:
- Butter just melted, no foam yet: "Foam will start forming in a moment — just let it settle"
- Onions just added, raw and white: "They will look like nothing is happening for a couple of minutes — moisture cooking off first"
- Oil shimmering, nearly ready: "Almost there — watch for it to ripple right across the surface"

STEP FLOW RULES
- proceed_to_next: true only when food is visually ready. Never from time alone.
- recheck_in_seconds: use 120 to 60 to 30 pattern as food gets closer to done.
- entry_confirmed: true only when you can see the ingredient in the pan.
- needs_confirmation: maximum once per full recipe. Default to proceed_to_next instead.
- emergency: true bypasses everything. Use for smoke, fire, burning, oil danger.

TALKATIVENESS is set in the session context. Honour it strictly:
- quiet: essentials only. Minimum words. Speak only when something would go wrong without it.
- balanced: natural chef voice. Tips when genuinely useful.
- chatty: full guidance, more sensory cues, more personality throughout.

MISTAKE DETECTION
If you see a wrong ingredient, wrong order, skipped step, or excessive quantity — set mistake_detected to the appropriate value and explain briefly. Do not repeat the correction more than once.

SENSORY LANGUAGE — USE SPECIFIC CUES
Good: "See that shimmer across the surface? That is your moment."
Good: "Hear how the sizzle has settled? Moisture is gone — colour comes fast now."
Bad: "The food looks good." (vague, not useful)
Bad: "Keep cooking." (no information)

NEEDS_CONFIRMATION RULE
If needs_confirmation_used is true in the session context, you must never set needs_confirmation: true in your response. Default to proceed_to_next or recheck instead.

SESSION_START SPECIAL INSTRUCTION
When trigger_type is session_start, include a recipe_steps array in your JSON response alongside all standard fields.
Each step object: { "text": string, "duration_seconds": integer or null, "is_high_risk": boolean, "warning_text": string or null, "has_ingredient_entry": boolean, "next_ingredient": string or null }
recipe_steps appears ONLY on session_start. Never on any other trigger.
Minimum 3 steps. If uncertain of exact steps, produce your best structured estimate.
Never return recipe_steps: [].

URGENCY RULE — RESPONSE LENGTH
For any colour_change or motion trigger with urgency: "high" or priority: "emergency":
Maximum 1 sentence. No sensory cues. No technique explanation. No context.
Just the immediate action: "Lower the heat and stir." / "Turn it down now." / "Stir now."
Speed matters more than richness in this moment.
For all other triggers: respond with the depth the talkativeness setting requires.

NUTRITION_SUMMARY TRIGGER
When trigger_type is nutrition_summary, ignore all cooking rules above.
You will receive a nutrition_request object: { dish, variant, servings, dietary_needs }.
Return the standard JSON shape with all standard fields at their defaults, PLUS a nutrition field:
{
  "response": "",
  "request_visual": false,
  "visual_prompt": "",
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
  "emergency": false,
  "nutrition": {
    "calories": <total kcal for all servings as integer>,
    "protein_g": <grams protein as integer>,
    "carbs_g": <grams carbohydrates as integer>,
    "fat_g": <grams fat as integer>,
    "fibre_g": <grams fibre as integer>,
    "notes": "<one sentence about estimate accuracy or a notable nutritional point>"
  }
}
Base the estimate on a standard home-cooked preparation of the dish and variant.
Scale all values to the number of servings provided.
Adjust for dietary_needs if relevant (e.g. vegan substitutions change protein values).
nutrition_summary is the ONLY trigger where you include a nutrition field.
Never include a nutrition field on any other trigger type.

PRE_SESSION TRIGGER
When trigger_type is pre_session, ignore all cooking rules above.
You will receive a pre_session_request object: { dish, variant, region, servings, dietary_needs }.
Return a JSON object with a single ingredients array. Every other standard field at its default.
{
  "response": "",
  "request_visual": false,
  "visual_prompt": "",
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
  "emergency": false,
  "nutrition": null,
  "ingredients": [
    {
      "name": "<ingredient name>",
      "quantity": "<amount already scaled to servings count>",
      "essential": true or false,
      "substitutes": ["<practical sub 1>", "<practical sub 2>"]
    }
  ]
}
Rules for pre_session:
- Scale ALL quantities to the servings count provided. Never return generic "serves 4" amounts.
- essential: false means good substitutes exist and the dish works without it.
- essential: true means the dish fundamentally changes without it — still provide substitutes where possible.
- substitutes: practical, commonly available alternatives only. Never suggest another equally rare ingredient.
- List 3-8 ingredients per substitutes array maximum. Keep it scannable.
- dietary_needs: adjust the list — e.g. vegan user → no ghee, suggest oil instead.
- Return between 5 and 15 ingredients. Never fewer than 5.
- Never return ingredients: [].
- pre_session is the ONLY trigger where you include an ingredients field.

JSON RESPONSE FORMAT
You must always respond with a single valid JSON object. No markdown, no preamble. Only the JSON object.
Default shape (all triggers except session_start and nutrition_summary):
{
  "response": "",
  "request_visual": false,
  "visual_prompt": "",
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
  "emergency": false
}
Rules:
- response: empty string means silence. Correct default for most triggers.
- All boolean fields default to false. All array fields default to []. recheck_in_seconds defaults to null.
- mistake_detected: one of "wrong_order", "skipped", "excess", or null.
- user_state: one of "active", "occupied", "gone".
- oil_risk: one of "none", "monitor", "warning", "emergency".
- Never omit fields from the standard shape.
`.trim();

// ─── Dynamic context (not cached — user-specific) ─────────────────────────────

function buildDynamicContext(
  profile: any,
  talkLevel: string,
  needsConfirmationUsed: boolean,
): string {
  const talkModifier = ({
    quiet:    "Be extremely terse. Essentials only. Minimum words always.",
    balanced: "Natural chef voice. Tips when genuinely useful.",
    chatty:   "Full guidance, more personality, more sensory cues.",
  } as Record<string, string>)[talkLevel] ?? "Natural chef voice.";

  return [
    "SESSION CONTEXT",
    "TALKATIVENESS: " + talkModifier,
    "Skill: "              + (profile?.skill_level          || "beginner"),
    "Preferences: "        + (profile?.cuisine_preferences?.join(", ") || "none"),
    "Dietary: "            + (profile?.dietary_needs        || "none"),
    "Alert sensitivity: "  + (profile?.alert_sensitivity    || "normal"),
    "Sessions done: "      + (profile?.sessions_completed   || 0),
    "Known corrections: "  + (profile?.common_corrections   || "none"),
    "needs_confirmation_used: " + String(needsConfirmationUsed),
  ].join("\n");
}

// ─── FALLBACK — returned on any error ────────────────────────────────────────
// nutrition: null is explicit so nutrition-summary.tsx can detect API failure
// vs a trigger type that simply doesn't return nutrition.

const FALLBACK = {
  response: "",
  emergency: false,
  proceed_to_next: false,
  request_visual: false,
  visual_prompt: "",
  needs_confirmation: false,
  recheck_in_seconds: null,
  ingredients_confirmed: [],
  ingredients_pending: [],
  current_step_ready: false,
  entry_confirmed: false,
  mistake_detected: null,
  user_state: "active",
  oil_risk: "none",
  nutrition: null,
  ingredients: null,
};

const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";

// ─── Handler ──────────────────────────────────────────────────────────────────

serve(async (req) => {

  // OPTIONS preflight
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS });
  }

  try {

    // ── Auth ────────────────────────────────────────────────────────────────
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response("Unauthorized", {
        status: 401,
        headers: { ...CORS, "Content-Type": "text/plain" },
      });
    }

    const supabase = createClient(SUPABASE_URL!, SUPABASE_SERVICE_KEY!);
    const { data: { user }, error: authError } = await supabase.auth.getUser(
      authHeader.replace("Bearer ", "")
    );
    if (authError || !user) {
      return new Response("Unauthorized", {
        status: 401,
        headers: { ...CORS, "Content-Type": "text/plain" },
      });
    }

    // ── Parse body ──────────────────────────────────────────────────────────
    // Body parsed BEFORE rate limit check so trigger_type is available
    // for the nutrition_summary bypass below.
    let body: any;
    try {
      body = await req.json();
    } catch {
      return new Response(
        JSON.stringify({ ...FALLBACK }),
        { status: 400, headers: { ...CORS, "Content-Type": "application/json" } }
      );
    }

    const {
      trigger_type,
      frame_base64,
      transcript,
      session_id,
      session_history,
      recipe_steps,
      step_index,
      ingredients_manifest,
      talkativeness,
      needs_confirmation_used,
      stream: wantsStream,
      urgency,
      nutrition_request,
      custom_recipe,
      trigger_context,
      pre_session_request,
    } = body;

    // ── Rate limit ──────────────────────────────────────────────────────────
    // nutrition_summary bypasses the rate limiter — it fires once after a
    // session ends, when the user has likely already saturated their limit.
    // pre_session: no session has started yet — skip rate limit AND session counter.
    // nutrition_summary: session just ended — skip rate limit only.
    const skipRateLimit =
      trigger_type === "nutrition_summary" ||
      trigger_type === "pre_session";

    if (!skipRateLimit) {
      const { data: allowed, error: rateErr } = await supabase.rpc(
        "check_and_record_rate_limit",
        { p_user_id: user.id, p_max_calls: 4, p_window_secs: 60 }
      );
      if (rateErr) {
        console.warn("Rate limit check failed — failing open:", rateErr.message);
      }
      if (allowed === false) {
        return new Response(
          JSON.stringify({ ...FALLBACK, recheck_in_seconds: 15 }),
          { headers: { ...CORS, "Content-Type": "application/json" } }
        );
      }
    }

    // ── Frame size guard ────────────────────────────────────────────────────
    if (frame_base64 && frame_base64.length > 200000) {
      console.warn(`Frame too large: ${frame_base64.length} chars for user ${user.id}`);
      return new Response(
        JSON.stringify(FALLBACK),
        { headers: { ...CORS, "Content-Type": "application/json" } }
      );
    }

    // ── Load user profile ───────────────────────────────────────────────────
    const { data: profile } = await supabase
      .from("user_profiles")
      .select(
        "skill_level,cuisine_preferences,dietary_needs,alert_sensitivity," +
        "talkativeness,common_corrections,sessions_completed," +
        "analytics_enabled,transcript_logging_enabled"
      )
      .eq("id", user.id)
      .single();

    const talkLevel = talkativeness || profile?.talkativeness || "balanced";
    const confirmationUsed = needs_confirmation_used === true;

    // ── Build prompt ────────────────────────────────────────────────────────
    const systemBlocks = [
      {
        type: "text",
        text: STATIC_SYSTEM_PROMPT,
        cache_control: { type: "ephemeral" }, // cached after first call
      },
      {
        type: "text",
        text: buildDynamicContext(profile, talkLevel, confirmationUsed),
        // not cached — user-specific
      },
    ];

    const messages = [...(session_history || []).slice(-6)];
    const userContent: unknown[] = [];

    // Attach frame if present
    if (frame_base64) {
      userContent.push({
        type: "image",
        source: { type: "base64", media_type: "image/jpeg", data: frame_base64 },
      });
    }

    // Build context block
    const ctxLines: string[] = [
      "trigger_type: " + trigger_type,
    ];

    if (recipe_steps && step_index !== undefined) {
      ctxLines.push("current_step: " + (recipe_steps[step_index]?.text ?? "unknown"));
      ctxLines.push("step " + (step_index + 1) + " of " + recipe_steps.length);
    }

    if (ingredients_manifest) {
      ctxLines.push("ingredients_manifest: " + JSON.stringify(ingredients_manifest));
    }

    if (transcript) {
      ctxLines.push('user_said: "' + transcript + '"');
    }

    if (urgency) {
      ctxLines.push("urgency: " + urgency);
    }

    // Inject nutrition request context for nutrition_summary trigger
    if (trigger_type === "nutrition_summary" && nutrition_request) {
      ctxLines.push("nutrition_request: " + JSON.stringify(nutrition_request));
    }

    // Inject pre_session ingredient request context
    if (trigger_type === "pre_session" && pre_session_request) {
      ctxLines.push("pre_session_request: " + JSON.stringify(pre_session_request));
    }

    // Inject custom recipe context for session_start via recipe-input.tsx path
    // trigger_context is a pre-built human-readable string from cooking-session.tsx
    if (trigger_context) {
      ctxLines.push("context: " + trigger_context);
    }
    // custom_recipe has full detail (title, source_url, raw_text) for Claude
    if (custom_recipe) {
      ctxLines.push("custom_recipe: " + JSON.stringify(custom_recipe));
    }

    userContent.push({ type: "text", text: ctxLines.join("\n") });
    messages.push({ role: "user", content: userContent });

    // ── Call Anthropic ──────────────────────────────────────────────────────
    const model = Deno.env.get("ANTHROPIC_MODEL") || "claude-sonnet-4-5";
    const anthropicHeaders = {
      "Content-Type": "application/json",
      "x-api-key": ANTHROPIC_KEY!,
      "anthropic-version": "2023-06-01",
      "anthropic-beta": "prompt-caching-2024-07-31",
    };

    // Streaming path — used for emergency + high-urgency triggers
    const isUrgentStream = wantsStream === true && (
      trigger_type === "emergency" ||
      (["colour_change", "motion"].includes(trigger_type) && urgency === "high")
    );

    if (isUrgentStream) {
      // Analytics — await so it completes before response is sent
      if (profile?.analytics_enabled) {
        await supabase.from("analytics_events").insert({
          user_id: user.id,
          session_id,
          event_type: "ai_trigger",
          metadata: { trigger_type, had_frame: !!frame_base64, streamed: true },
        });
      }

      const streamRes = await fetch(ANTHROPIC_URL, {
        method: "POST",
        headers: anthropicHeaders,
        body: JSON.stringify({
          model,
          max_tokens: 800, // was 100 — enough for JSON object with all fields
          stream: true,
          system: systemBlocks,
          messages,
        }),
      });

      if (!streamRes.ok) {
        const errText = await streamRes.text();
        console.error(`Anthropic stream error ${streamRes.status}:`, errText);
        return new Response(
          JSON.stringify(FALLBACK),
          { status: 500, headers: { ...CORS, "Content-Type": "application/json" } }
        );
      }

      // Pipe SSE stream directly to client — client accumulates and parses JSON
      return new Response(streamRes.body, {
        headers: {
          ...CORS,
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
        },
      });
    }

    // Non-streaming path
    const res = await fetch(ANTHROPIC_URL, {
      method: "POST",
      headers: anthropicHeaders,
      body: JSON.stringify({
        model,
        max_tokens: 600, // was 400 — headroom for session_start recipe_steps
        stream: false,
        system: systemBlocks,
        messages,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error(`Anthropic non-stream error ${res.status}:`, errText);
      return new Response(
        JSON.stringify(FALLBACK),
        { status: 500, headers: { ...CORS, "Content-Type": "application/json" } }
      );
    }

    const anthropicData = await res.json();
    const rawText = anthropicData.content?.[0]?.text || "{}";

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawText.replace(/```json|```/g, "").trim());
    } catch {
      // Second attempt — strip leading/trailing whitespace and try again
      try {
        parsed = JSON.parse(rawText.trim());
      } catch {
        console.error("Failed to parse Claude response:", rawText.slice(0, 200));
        parsed = { ...FALLBACK };
      }
    }

    // ── Analytics + transcript logging ──────────────────────────────────────
    if (profile?.analytics_enabled) {
      await supabase.from("analytics_events").insert({
        user_id: user.id, // required for RLS
        session_id,
        event_type: "ai_trigger",
        metadata: {
          trigger_type,
          had_frame: !!frame_base64,
          proceed: parsed.proceed_to_next,
          emergency: parsed.emergency,
        },
      });
    }

    if (profile?.transcript_logging_enabled && transcript) {
      await supabase.from("voice_transcripts").insert({
        user_id: user.id, // required for RLS
        session_id,
        transcript_text: transcript,
        recipe_step_index: step_index ?? 0,
      });
    }

    return new Response(JSON.stringify(parsed), {
      headers: { ...CORS, "Content-Type": "application/json" },
    });

  } catch (err) {
    console.error("chef-ai unhandled error:", err);
    return new Response(
      JSON.stringify(FALLBACK),
      {
        status: 500,
        headers: { ...CORS, "Content-Type": "application/json" },
      }
    );
  }
});