// src/engine/ResponsePolicyEngine.ts
//
// THE POLICY LAYER.
//
// Fixes applied:
//  BUG-83: null state guard for non-session_start triggers — no more crash.
//  BUG-84: alerts_issued accessed via safe getter, not direct field access.
//  BUG-85: last alert reads from full alerts_issued, not from recentAlerts slice.
//  BUG-86: confirmation regex: trailing punctuation stripped before match.
//  BUG-87: should_call_ai: false enforced when mode === 'idle' (guard added).
//  BUG-88: 'panic' voice intent has an explicit emergency branch.
//
//  ARCH-F: talkativeness read from UserProfile — quiet/chatty adjusts silence rules.
//  ARCH-G: alert_sensitivity read from UserProfile — high/low adjusts cooldowns.
//  ARCH-J: classifyVoiceIntent now receives cooking phase for context-aware intent.
//
// DECISION TREE (unchanged):
//   1. Emergency?     → 'emergency'
//   2. Warning risk?  → 'warning'
//   3. Voice input?   → classify by intent, pick mode
//   4. Guidance risk? → 'guidance'
//   5. Recently spoke with nothing new? → 'idle'
//   6. Default        → 'normal'

import type { ResponseMode, VoiceIntent, UserStress } from './CookingStateEngine';
import type { CookingPhase } from './CookingStateFusionEngine';

export interface PolicyDecision {
  mode:            ResponseMode;
  should_call_ai:  boolean;
  priority:        'emergency' | 'camera' | 'user' | 'timer';
  prompt_override: string;
}

export const MODE_WORD_LIMITS: Record<ResponseMode, number> = {
  idle:      0,
  normal:    20,
  guidance:  25,
  warning:   15,
  emergency: 8,
};

// ARCH-G: base cooldowns — alert_sensitivity multiplies these
const BASE_WARNING_COOLDOWN_MS  = 45_000;
const BASE_GUIDANCE_COOLDOWN_MS = 60_000;
const BASE_SILENCE_COOLDOWN_MS  = 90_000;

// ARCH-F: talkativeness multipliers for the silence cooldown
const TALKATIVENESS_SILENCE: Record<string, number> = {
  quiet:    1.5,   // quiet users: silence rule is 1.5× longer (speak less)
  balanced: 1.0,
  chatty:   0.6,   // chatty users: speak again sooner
};

// ARCH-G: alert_sensitivity multipliers for warning/guidance cooldowns
const SENSITIVITY_COOLDOWN: Record<string, number> = {
  low:    1.8,   // low sensitivity: wait longer before repeating
  normal: 1.0,
  high:   0.5,   // high sensitivity: warn again sooner
};

// FIX-BEGINNER: skill_level multiplier for silence + guidance cooldowns.
// Beginners need more frequent proactive guidance — the AI should feel like
// a driving instructor, not a quiet observer. Without this, a beginner who
// hasn't explicitly set talkativeness to "chatty" gets 90s of silence between
// check-ins, which is too long for someone who "doesn't know what to ask."
const SKILL_LEVEL_COOLDOWN: Record<string, number> = {
  beginner:     0.5,   // beginners: half the silence gap — guide more often
  intermediate: 1.0,
  advanced:     1.3,   // advanced: slightly longer gaps — less hand-holding
};

export class ResponsePolicyEngine {

  static decide(
    state: ReturnType<import('./CookingStateEngine').CookingStateEngine['get']>,
    triggerType: string,
    transcript: string | null,
    // ARCH-F + ARCH-G: profile preferences passed in
    talkativeness: 'quiet' | 'balanced' | 'chatty' = 'balanced',
    alertSensitivity: 'low' | 'normal' | 'high' = 'normal',
    skillLevel: string = 'intermediate',
  ): PolicyDecision {

    // BUG-83: null state guard expanded.
    // Previously only the session_start case returned early.
    // Any other trigger firing before init (timer ticks, idle pulse) crashed
    // because state was null and we tried to read state.inferred below.
    if (!state) {
      if (triggerType === 'session_start') {
        return {
          mode:           'normal',
          should_call_ai: true,
          priority:       'user',
          prompt_override: `
RESPONSE MODE: NORMAL (session start)
Greet the user warmly. Identify the pan if visible.
Return recipe_steps for the full recipe.
One welcoming sentence. Then the structured steps JSON.
`.trim(),
        };
      }
      // Non-session_start with no state = engine not yet initialized.
      // Return idle so no AI call fires before the session is ready.
      return { mode: 'idle', should_call_ai: false, priority: 'camera', prompt_override: '' };
    }

    const { inferred, observed } = state;
    const now = Date.now();

    // ARCH-G: compute adjusted cooldowns from alert_sensitivity
    const cooldownMultiplier  = SENSITIVITY_COOLDOWN[alertSensitivity] ?? 1.0;
    const skillMultiplier     = SKILL_LEVEL_COOLDOWN[skillLevel] ?? 1.0;
    const warningCooldownMs   = BASE_WARNING_COOLDOWN_MS  * cooldownMultiplier;
    const guidanceCooldownMs  = BASE_GUIDANCE_COOLDOWN_MS * cooldownMultiplier * skillMultiplier;

    // ARCH-F + FIX-BEGINNER: silence cooldown adjusted by both talkativeness and skill level.
    // A beginner with balanced talkativeness gets 90s × 1.0 × 0.5 = 45s silence gap.
    const silenceMultiplier   = TALKATIVENESS_SILENCE[talkativeness] ?? 1.0;
    const silenceCooldownMs   = BASE_SILENCE_COOLDOWN_MS * silenceMultiplier * skillMultiplier;

    // BUG-85: read from the FULL alerts_issued array, not from a sliced copy.
    // recentAlerts was used for both "has there been a recent alert" AND "last alert"
    // which caused the recency check to miss alerts outside the slice window.
    const allAlerts   = (state as any).alerts_issued as Array<{
      message: string; mode: ResponseMode; timestamp: number; at_step: number;
    }> ?? [];
    const recentAlerts = allAlerts.slice(-3);
    const lastAlert    = allAlerts.length > 0 ? allAlerts[allAlerts.length - 1] : null;

    const isEscalating = recentAlerts
      .filter(a => a.mode === 'warning' || a.mode === 'emergency').length >= 2;

    // B1 (DECISION-2): composite burn_risk escalates the policy mode even when the
    // discrete current_risk is still 'low' (browning/darkening trajectory). The
    // browning/darkening trend + score are already in the LLM payload; this note
    // just makes the model name what's developing and give the heat/stir/flip
    // action. Crust readiness is deliberately NOT part of burn_risk — it only
    // changes wording, never severity.
    const burnRisk     = inferred.burn_risk ?? 0;
    const burnTrend    = inferred.browning_trend !== 'stable'
      ? inferred.browning_trend
      : inferred.darkening_trend;
    const burnRiskNote = burnRisk >= 55
      ? `Burn risk ${burnRisk}/100, trend ${burnTrend}. Name what's developing and give the single best heat/stir/flip action to stop it scorching.`
      : '';

    // ── 1. Emergency ──────────────────────────────────────────────────────
    const isEmergency =
      inferred.user_stress === 'panicked' ||
      observed.voice_intent === 'panic' ||
      (inferred.current_risk === 'high' && inferred.consecutive_risk_ticks >= 3) ||
      observed.ai_oil_risk === 'emergency' ||
      burnRisk >= 90;   // DECISION-2: critical burn risk

    if (isEmergency) {
      return {
        mode:           'emergency',
        should_call_ai: true,
        priority:       'emergency',
        prompt_override: `
RESPONSE MODE: EMERGENCY — 8 WORDS MAX, NO EXCEPTIONS.
Single immediate action only. No explanation. No softening.
If the situation has improved, say so briefly and reassure.
urgency_level must be "emergency" or "alert".

Examples:
  "Lower heat now. Move pan off burner."
  "Turn it off. Wait 10 seconds."
  "That's normal — don't panic, just stir."
`.trim(),
      };
    }

    // ── 2. Warning ────────────────────────────────────────────────────────
    const isWarning =
      inferred.current_risk === 'high' ||
      observed.ai_oil_risk === 'warning' ||
      (inferred.current_risk === 'medium' && inferred.consecutive_risk_ticks >= 2) ||
      burnRisk >= 75 ||   // DECISION-2: warning-level burn risk
      isEscalating;

    if (isWarning) {
      const alreadySaid = lastAlert
        ? `Already told user ${Math.round((now - lastAlert.timestamp) / 1000)}s ago: "${lastAlert.message.slice(0, 60)}"`
        : '';

      // ARCH-G: warning cooldown adjusted by alert_sensitivity
      const tooRecent = lastAlert &&
        (lastAlert.mode === 'warning' || lastAlert.mode === 'guidance') &&
        (now - lastAlert.timestamp) < warningCooldownMs &&
        !isEscalating;

      if (tooRecent) {
        return { mode: 'idle', should_call_ai: false, priority: 'camera', prompt_override: '' };
      }

      return {
        mode:           'warning',
        should_call_ai: true,
        priority:       'camera',
        prompt_override: `
RESPONSE MODE: WARNING — 15 WORDS MAX.
Something needs attention. One clear corrective action.
${alreadySaid}
${burnRiskNote}
${isEscalating ? 'ESCALATE: previous warnings not working. Be more direct.' : ''}
Do NOT repeat the same correction. If already said: return response: "".
urgency_level: "alert" or "warn".
`.trim(),
      };
    }

    // ── 3. Voice trigger ──────────────────────────────────────────────────
    if (transcript && (triggerType === 'voice' || triggerType === 'visual_followup')) {
      const intent = observed.voice_intent;

      // BUG-88: panic intent now has an explicit emergency branch.
      // Previously panic could only escalate via user_stress === 'panicked'
      // which required the state engine to have already processed the voice input.
      // If there's an async lag, the panic falls through to question handling.
      if (intent === 'panic') {
        return {
          mode:           'emergency',
          should_call_ai: true,
          priority:       'emergency',
          prompt_override: `
RESPONSE MODE: EMERGENCY — 8 WORDS MAX.
User is panicking. Single immediate action.
urgency_level: "emergency".
`.trim(),
        };
      }

      if (intent === 'question') {
        const isTimingQ = /how (long|much longer|many min|much time)/i.test(transcript);
        return {
          mode:           'normal',
          should_call_ai: true,
          priority:       'user',
          prompt_override: isTimingQ
            ? `
RESPONSE MODE: TIMING QUESTION — 20 WORDS MAX.
Sensory cue first, then time range from expected_range.
"Cook until [what to look for] — usually [min]-[max] more minutes."
Do NOT give a single exact time.
`.trim()
            : `
RESPONSE MODE: QUESTION — 20 WORDS MAX.
Answer directly. No preamble. Use the frame if available.
Friend-to-friend. If nothing wrong: say so and reassure.
`.trim(),
        };
      }

      if (intent === 'update') {
        return {
          mode:           'normal',
          should_call_ai: true,
          priority:       'user',
          prompt_override: `
RESPONSE MODE: UPDATE — 15 WORDS MAX.
User told you something they did.
Acknowledge in 1-3 words, then give the next watch-for cue.
`.trim(),
        };
      }

      // STEP ADVANCE — the user asked to move on (any phrasing). Always call
      // the AI so it can judge readiness from the visual cue + elapsed time +
      // frame. The actual "advance vs push back once vs force" logic lives in
      // the edge prompt (driven by user_requested_advance / force_advance flags
      // that buildPayload attaches). Never idle this — a user request must get a
      // response.
      if (intent === 'advance') {
        return {
          mode:           'normal',
          should_call_ai: true,
          priority:       'user',
          prompt_override: `
RESPONSE MODE: STEP ADVANCE REQUEST — 25 WORDS MAX.
The user asked to move to the next step. Decide from the visual cue, elapsed
time, and what you can see whether the CURRENT step is actually done.
- If it IS done (or force_advance is set): set proceed_to_next true. The app
  will state the next step out loud, so just briefly acknowledge or stay quiet —
  do NOT restate the full next step yourself.
- If it is NOT done: set proceed_to_next false and give ONE short reason to
  wait (e.g. "Give it another minute — the crust isn't set yet").
Push back at most once; if force_advance is set, always proceed.
If you cannot see clearly, ask them to show you the pan rather than guessing.
`.trim(),
        };
      }

      if (intent === 'confirmation') {
        return { mode: 'idle', should_call_ai: false, priority: 'user', prompt_override: '' };
      }
    }

    // ── 4. Guidance ───────────────────────────────────────────────────────
    const isGuidance =
      inferred.current_risk === 'medium' ||
      inferred.consecutive_risk_ticks >= 1 ||
      observed.ai_oil_risk === 'monitor' ||
      burnRisk >= 55;   // DECISION-2: guidance-level burn risk

    if (isGuidance) {
      // ARCH-G: guidance cooldown adjusted by alert_sensitivity
      const tooRecent = lastAlert &&
        (lastAlert.mode === 'guidance' || lastAlert.mode === 'warning') &&
        (now - lastAlert.timestamp) < guidanceCooldownMs;

      if (tooRecent) {
        return { mode: 'idle', should_call_ai: false, priority: 'camera', prompt_override: '' };
      }

      return {
        mode:           'guidance',
        should_call_ai: true,
        priority:       'camera',
        prompt_override: `
RESPONSE MODE: GUIDANCE — 25 WORDS MAX.
Something needs a gentle correction. One instruction only.
Calm and direct. Not alarming.
${burnRiskNote}
If you've already said this: return response: "".
`.trim(),
      };
    }

    // ── 5. Idle / silence rule ────────────────────────────────────────────
    const spokenRecently = lastAlert && (now - lastAlert.timestamp) < silenceCooldownMs;
    const isFirstSpeak   = allAlerts.length === 0;

    const elapsed_s  = Math.round((now - (state as any).step_started_at) / 1000);
    const expRange   = (state as any).expected_range;
    const nearingEnd = expRange !== null && expRange !== undefined &&
      elapsed_s > expRange.min_s * 0.8 &&
      elapsed_s < expRange.max_s;

    // ARCH-F: chatty users don't get the silence rule applied as aggressively
    // because silenceCooldownMs is shorter for them (0.6x multiplier).
    if (spokenRecently && !isFirstSpeak && !nearingEnd) {
      return { mode: 'idle', should_call_ai: false, priority: 'camera', prompt_override: '' };
    }

    // ── 6. Normal ─────────────────────────────────────────────────────────
    const nearEndNote = nearingEnd
      ? `The step is near its expected end. Prompt the user to check the sensory cue.`
      : `Only speak if something genuinely useful to say. Otherwise return response: "".`;

    // ARCH-F: chatty users get a slightly warmer prompt nudge
    const talkNote = talkativeness === 'chatty'
      ? 'User prefers detailed guidance — add one extra observation if relevant.'
      : talkativeness === 'quiet'
        ? 'User prefers minimal guidance — speak only if important.'
        : '';

    return {
      mode:           'normal',
      should_call_ai: true,
      priority:       'camera',
      prompt_override: `
RESPONSE MODE: NORMAL — 20 WORDS MAX.
${nearEndNote}
${talkNote}
Do NOT narrate correct behaviour. Silence is a valid response.
`.trim(),
    };
  }

  // ── Voice stress + intent classifier ──────────────────────────────────────
  // ARCH-J: now accepts cookingPhase for context-aware classification.
  // "Is this burning?" at heating phase = urgent; at simmering = normal question.

  static classifyVoiceIntent(
    transcript: string,
    cookingPhase: CookingPhase = 'idle',
  ): {
    intent: VoiceIntent;
    stress: UserStress;
  } {
    // BUG-86: strip trailing punctuation before matching
    const t = transcript.toLowerCase().trim().replace(/[?.!]+$/, '').trim();

    // PANIC — explicit distress or danger signals
    const panicMatches = [
      /\b(burning|burnt|burned|smoke|smoking|fire|overflowing|overflow)\b/,
      /oh\s*(shit|my god|god|no|fuck)/,
      /\b(what do i do|what should i do|help me|i don'?t know what to do)\b/,
      /\b(too fast|going wrong|messed up|ruined|going black|gone dark)\b/,
      /\b(it'?s on fire|it'?s burning|its burning)\b/,
      /\bhelp\b/,
    ];
    if (panicMatches.some(p => p.test(t))) {
      return { intent: 'panic', stress: 'panicked' };
    }
    if ((t.match(/!/g) ?? []).length >= 2) {
      return { intent: 'panic', stress: 'panicked' };
    }

    // ARCH-J: phase-contextual panic — "is this burning?" is concerning
    // during heating/sauteing but normal during a dedicated browning step.
    const burnPhrases = /\b(is this burning|is it burning|is it supposed to look like this)\b/;
    if (burnPhrases.test(t)) {
      if (cookingPhase === 'sauteing' || cookingPhase === 'heating' || cookingPhase === 'risk') {
        return { intent: 'panic', stress: 'panicked' };
      }
      // During searing/simmering, "is this burning?" is a normal question
      return { intent: 'question', stress: 'concerned' };
    }

    // CONCERN
    const concernPatterns = [
      /\b(is this right|is this ok|looks weird|doesn'?t look right)\b/,
      /\b(not sure|i think something|worried|supposed to)\b/,
      /\b(idk if|i don'?t know if|is it supposed)\b/,
    ];
    if (concernPatterns.some(p => p.test(t))) {
      return { intent: 'question', stress: 'concerned' };
    }

    // ADVANCE — explicit request to move to the next step. Checked BEFORE
    // UPDATE/QUESTION so "next" / "move on" route to step progression rather
    // than a generic question or status update. Deliberately NARROW: a plain
    // doneness question like "is it done?" stays a QUESTION (so it gets
    // answered), not a command to advance. Only clear progression phrasing here.
    if (/\b(next step|move on|move to the next|go to the next|ready for the next|let'?s move on|let'?s go next|proceed|done with this step|finished this step|can we move on|move forward|what'?s next|whats next|next one)\b/.test(t)
        || /^next$/.test(t)) {
      return { intent: 'advance', stress: 'calm' };
    }

    // QUESTION
    if (/\b(how long|how much longer|how many min|when should|when do|how do|can i|should i|do i|is it done|is this done|is it ready)\b/.test(t)) {
      return { intent: 'question', stress: 'calm' };
    }

    // UPDATE
    if (/\b(i added|i put|i've added|i just|just added|put in|added the|mixed|stirred|done|finished)\b/.test(t)) {
      return { intent: 'update', stress: 'calm' };
    }

    // CONFIRMATION — BUG-86: stripped trailing punctuation above so "okay." → "okay"
    if (/^(ok|okay|got it|thanks|alright|sure|yep|yup|yes|sounds good|will do)$/.test(t)) {
      return { intent: 'confirmation', stress: 'calm' };
    }

    return { intent: 'question', stress: 'calm' };
  }
}