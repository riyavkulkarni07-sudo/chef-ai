// src/engine/CookingResponseFormatter.ts
// The "silence + tone" layer between CookingStateFusionEngine and chef-ai.
//
// ALIVE IMPACT: This is the gatekeeper that decides whether the AI speaks.
// A wrong silence rule = a silent AI = a dead app. Every fix here makes
// the AI feel more present and appropriately timed.
//
// Fixes applied:
//  BUG-95: First phase of session now includes sauteing and simmering,
//          not just heating/risk. If the user skips oil and goes straight
//          to sauteing cold food, they never got "cooking has started."
//          A human chef always acknowledges when a phase begins.
//  BUG-96: format() now has explicit cases for 'risk' and 'uncertain'
//          phases — previously fell through to "Keep going." which is
//          wrong for both (risk needs attention, uncertain needs reassurance).
//  BUG-97: SAME_PHASE_REPEAT_COOLDOWN_MS is now phase-specific.
//          Searing lasts 60-90 seconds — a 2-minute cooldown means the AI
//          never gives a follow-up during the entire sear. Simmering lasts
//          20+ minutes — 2 minutes is appropriate there.

import type { CookingPhase, CookingState } from './CookingStateFusionEngine';

// BUG-97: per-phase cooldowns instead of a single flat constant.
// Logic: shorter phases need more frequent observations.
const PHASE_REPEAT_COOLDOWN_MS: Partial<Record<CookingPhase, number>> = {
  heating:   90_000,   // 1.5 min — oil shimmer → ready is fast, don't over-narrate
  sauteing:  60_000,   // 1 min — active phase, user is stirring, check in regularly
  searing:   45_000,   // 45s — critical window, sear can go from good to burnt quickly
  simmering: 120_000,  // 2 min — slow phase, user has time, less frequent is fine
  risk:       15_000,  // 15s — risk phase needs frequent re-evaluation
  uncertain:  30_000,  // 30s — uncertain = we lost track, check in sooner
  idle:        0,      // irrelevant — idle is always silent
};

const DEFAULT_COOLDOWN_MS = 90_000;
const SAUTEING_SILENCE_STABILITY_THRESHOLD = 0.55;

export class CookingResponseFormatter {

  static shouldSpeak(
    state: CookingState,
    prevPhase: CookingPhase | null,
    msSinceLastSpoken: number,
    // 3a: true when CookingStateEngine's composite burn_risk is climbing past the
    // intervention floor. Browning/crust are NOT fusion risk signals, so during a
    // sear riskLevel stays 'low' and the per-phase cooldown below would otherwise
    // suppress the burn_risk>=55 dispatch for 45-90s — exactly the window where
    // "browning is accelerating" must be caught before it becomes "it's burning".
    burnTrajectoryEscalating = false,
  ): boolean {
    const { phase, riskLevel, stability } = state;

    // 1. Risk always speaks — overrides all silence rules.
    if (riskLevel !== 'low') return true;

    // 1b. (3a) Trajectory escalation bypasses the phase-repeat cooldown. Every
    //     downstream guard (shouldDispatch, intervention budgets, decide()) still
    //     applies, so this cannot turn into spam — it only stops the cooldown
    //     from swallowing a genuinely escalating burn trajectory.
    if (burnTrajectoryEscalating) return true;

    // 2. Idle and uncertain = nothing happening — stay quiet.
    if (phase === 'idle') return false;

    // 3. Phase transition = milestone. Always acknowledge once.
    //    The previous version had sauteing silence BEFORE this check,
    //    so transitioning INTO sauteing with good stability was silenced —
    //    the user never heard "cooking has started."
    if (prevPhase !== null && phase !== prevPhase) return true;

    // 4. First phase of the session (prevPhase === null).
    //    BUG-95 fix: sauteing and simmering are now included.
    //    Previously only heating/risk spoke on session start, so a user
    //    who went straight to sauteing (cold pan, no oil shimmer) got silence.
    if (prevPhase === null) {
      return phase === 'heating'   ||
             phase === 'risk'      ||
             phase === 'sauteing'  ||   // BUG-95: added
             phase === 'simmering';     // BUG-95: added
    }

    // 5. Sauteing at normal stability = user is doing it right.
    //    A good friend doesn't narrate correct behaviour.
    //    Only applies to same-phase observations (transitions caught above).
    if (
      phase === 'sauteing' &&
      riskLevel === 'low' &&
      stability > SAUTEING_SILENCE_STABILITY_THRESHOLD
    ) {
      return false;
    }

    // 6. BUG-97: use phase-specific cooldown, not a single flat constant.
    const cooldown = PHASE_REPEAT_COOLDOWN_MS[phase] ?? DEFAULT_COOLDOWN_MS;
    if (msSinceLastSpoken < cooldown) return false;

    // 7. Default: speak.
    return true;
  }

  static format(state: CookingState): string {
    const { phase, riskLevel, stability } = state;

    if (riskLevel === 'high') {
      return 'Something needs attention — check heat or pan immediately.';
    }
    if (riskLevel === 'medium') {
      return 'Keep an eye on it — something may be slightly off.';
    }

    switch (phase) {
      case 'heating':
        return stability > 0.7
          ? 'Oil is nearly ready — you should see it shimmering.'
          : 'Still warming up — give it a moment.';

      case 'sauteing':
        return stability > 0.5
          ? 'Looking steady — sauteing well, keep the heat consistent.'
          : 'Uneven motion — keep it moving or adjust the flame.';

      case 'searing':
        return stability > 0.7
          ? "Sear is forming — leave it, don't move it yet."
          : 'Starting to sear — let it sit and develop.';

      case 'simmering':
        return stability > 0.7
          ? 'Good simmer going — steady heat from here.'
          : 'Getting close to a simmer — almost there.';

      // BUG-96: explicit case for 'risk' — the AI needs to check immediately.
      // Previously fell through to "Keep going." which is dangerously wrong.
      case 'risk':
        return stability > 0.6
          ? 'Something looks off — check the heat and pan now.'
          : 'Unusual activity detected — take a look at the pan.';

      // BUG-96: explicit case for 'uncertain' — reassuring, not alarming.
      // Previously "Keep going." which is ambiguous.
      case 'uncertain':
        return "Lost track of what's happening — can you show the pan?";

      default:
        return 'Keep going.';
    }
  }
}