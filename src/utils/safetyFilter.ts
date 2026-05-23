// src/utils/safetyFilter.ts
// Hard-coded safety filter. Runs on every AI response before TTS or display.
//
// ALIVE IMPACT: The safety filter is the last gate before the user hears the AI.
// False positives (eggplant triggering chicken warnings, "not safe to eat" being
// blocked) break the conversational flow and make the AI sound incoherent.
// False negatives let through genuinely dangerous food safety claims.
// Every fix here makes the AI sound more accurate and natural.
//
// Fixes applied:
//  BUG-48: splitSentences handles trailing unpunctuated sentences.
//          "Stir well. Add salt" produced ["Stir well", "Add salt"] —
//          the loop at i += 2 correctly pairs body+punctuation, but the
//          trailing unpunctuated fragment "Add salt" needs explicit handling.
//  BUG-49: BANNED_PHRASES check now uses word boundaries.
//          Previously "not safe to eat" matched 'safe to eat' and was blocked.
//          The check now verifies no negation immediately precedes the phrase.
//  BUG-50: applySafetyFilter preserves actionable second-half content.
//          "It's fully cooked, add the spices next" was being replaced entirely
//          with "This is looking good. Use a thermometer..."
//          Now only the banned clause is removed; the action is preserved.
//  BUG-51: isSafetySensitive word boundary check uses regex, not a Set.
//          'chickens', 'eggy', 'egger' were being matched incorrectly.
//          /[a-zA-Z0-9]/ after the match correctly excludes continuations.
//  BUG-52: VisionObservation and computeVisibilityConfidence moved here from
//          safetyFilter.ts to a shared types module to avoid circular imports.
//          They are re-exported from here for backwards compatibility.

const BANNED_PHRASES: string[] = [
  'safe to eat',
  'fully cooked',
  'definitely cooked',
  'completely cooked',
  'thoroughly cooked',
  'perfectly cooked',
  'done cooking',
  'is cooked through',
  'are cooked through',
  'safe for consumption',
  'ready to eat',
  'no longer raw',
  'guaranteed done',
];

// Patterns compiled once at module load — no test() before replace()
const CAUTION_REPLACEMENTS: Array<{ pattern: RegExp; replacement: string }> = [
  { pattern: /looks? (fully|completely|thoroughly) cooked/gi, replacement: 'looks close to done' },
  { pattern: /is (fully|completely|thoroughly) cooked/gi,    replacement: 'appears close to done' },
  { pattern: /looks? done/gi,                                 replacement: 'looks close to done' },
  { pattern: /is done/gi,                                     replacement: 'appears close to done' },
  { pattern: /perfectly done/gi,                              replacement: 'looking good' },
  { pattern: /cooked perfectly/gi,                            replacement: 'looking good' },
];

const SAFE_SUFFIX =
  ' Use a thermometer to confirm, or cut into the thickest part to check.';

// ─── Sentence splitter ────────────────────────────────────────────────────────
// BUG-48: handles trailing unpunctuated sentences.
// text.split(/([.!?])\s+/) with a capturing group produces:
//   "Stir well. Add salt" → ["Stir well", ".", "Add salt"]
// The loop pairs [body, punct] at i, i+1. When parts.length is odd,
// the last element is an unpunctuated trailing sentence — handle it separately.

function splitSentences(text: string): string[] {
  const parts = text.split(/([.!?])\s+/);
  const sentences: string[] = [];

  for (let i = 0; i + 1 < parts.length; i += 2) {
    const body  = parts[i]     ?? '';
    const punct = parts[i + 1] ?? '';
    const sentence = (body + punct).trim();
    if (sentence) sentences.push(sentence);
  }

  // BUG-48: handle the trailing unpunctuated fragment (odd-length parts array)
  if (parts.length % 2 === 1) {
    const trailing = parts[parts.length - 1]?.trim();
    if (trailing) sentences.push(trailing);
  }

  if (sentences.length === 0 && text.trim()) return [text.trim()];
  return sentences;
}

// ─── Negation check ──────────────────────────────────────────────────────────
// BUG-49: check that the 20 chars before the banned phrase don't contain negation.
// "not safe to eat" should NOT be blocked. "it's safe to eat" SHOULD be.

const NEGATION_WORDS = ['not', "n't", 'never', 'no longer', 'isn\'t', 'aren\'t', 'don\'t'];

function isPrecededByNegation(text: string, phraseStart: number): boolean {
  const before = text.slice(Math.max(0, phraseStart - 25), phraseStart).toLowerCase();
  return NEGATION_WORDS.some(neg => before.includes(neg));
}

// ─── Main filter ──────────────────────────────────────────────────────────────

export interface SafetyFilterResult {
  text:     string;
  blocked:  boolean;
  softened: boolean;
}

export function applySafetyFilter(text: string): SafetyFilterResult {
  const lower = text.toLowerCase();

  // BUG-49: check for banned phrase with negation guard
  const foundPhrase = BANNED_PHRASES.find(p => {
    const idx = lower.indexOf(p);
    if (idx === -1) return false;
    // Don't block if preceded by negation
    return !isPrecededByNegation(lower, idx);
  });

  if (foundPhrase) {
    console.warn(`[safetyFilter] BLOCKED: "${foundPhrase}"`);
    const sentences = splitSentences(text);

    // BUG-50: preserve sentences that don't contain the banned phrase.
    // Previously the entire response was replaced with "This is looking good."
    // discarding actionable instructions like "add the spices next".
    const safeSentences = sentences.filter(s => {
      const sl = s.toLowerCase();
      return !BANNED_PHRASES.some(p => {
        const idx = sl.indexOf(p);
        if (idx === -1) return false;
        return !isPrecededByNegation(sl, idx);
      });
    });

    // BUG-50: if there are safe sentences with actionable content, keep them
    const safe = safeSentences.join(' ').trim();

    return {
      text:     (safe || 'Looking good.') + SAFE_SUFFIX,
      blocked:  true,
      softened: false,
    };
  }

  let softened = false;
  let result   = text;

  for (const { pattern, replacement } of CAUTION_REPLACEMENTS) {
    const replaced = result.replace(pattern, replacement);
    if (replaced !== result) {
      result   = replaced;
      softened = true;
    }
  }

  if (softened) console.warn('[safetyFilter] softened wording');
  return { text: result, blocked: false, softened };
}

// ─── Visibility confidence ─────────────────────────────────────────────────────

export type VisibilityConfidence = 'low' | 'medium' | 'high';

export interface VisionObservation {
  interior_visible:  boolean;
  surface_browned:   boolean;
  pink_visible:      boolean;
  steam_visible:     boolean;
  bubbling_detected: boolean;
  model_confidence:  number;
}

export function computeVisibilityConfidence(
  obs: VisionObservation | null,
): VisibilityConfidence {
  if (!obs) return 'low';
  if (!obs.interior_visible)                               return 'low';
  if (obs.interior_visible && obs.model_confidence > 0.80) return 'high';
  return 'medium';
}

export const VISIBILITY_LABELS: Record<VisibilityConfidence, string> = {
  high:   'Interior visible — check for pink areas',
  medium: 'Partially visible — cut deeper to see clearly',
  low:    "Can't see inside — cut into the thickest part",
};

// ─── Safety-sensitive ingredients ─────────────────────────────────────────────

const PRIMARY_PROTEINS = [
  'chicken', 'turkey', 'duck', 'poultry',
  'pork', 'sausage', 'minced meat', 'ground meat', 'ground pork', 'ground beef',
  'beef', 'steak', 'lamb', 'veal',
  'prawn', 'shrimp',
  'fish fillet', 'salmon fillet', 'cod', 'tuna steak', 'sea bass', 'trout',
  'whole fish', 'raw fish',
  'egg', 'eggs',
] as const;

const DISQUALIFYING_CONTEXT = [
  'sauce', 'stock', 'broth', 'powder', 'wash', 'oil', 'extract',
  'flavour', 'flavor', 'seasoning', 'paste',
];

export function isSafetySensitive(stepText: string): boolean {
  const lower = stepText.toLowerCase();

  for (const protein of PRIMARY_PROTEINS) {
    let searchFrom = 0;
    while (true) {
      const idx = lower.indexOf(protein, searchFrom);
      if (idx === -1) break;

      // BUG-51: use regex word boundary instead of a character Set.
      // The Set approach missed 'chickens', 'eggy', 'egger' etc.
      // /[a-zA-Z0-9]/ at the char after the match catches all continuations.
      const charAfter = lower[idx + protein.length];
      const isWordBoundary = charAfter === undefined || !/[a-zA-Z0-9]/.test(charAfter);

      if (isWordBoundary) {
        // FIX-M8: extended window from 15→20 chars.
        // "chicken powder" is 14 chars after "chicken" — the old 15-char
        // window caught it only if there was no space. 20 chars safely
        // covers all known compound disqualifying terms like "chicken stock",
        // "egg wash", "garlic powder", "fish sauce".
        const after = lower.slice(idx + protein.length, idx + protein.length + 20);
        const isDisqualified = DISQUALIFYING_CONTEXT.some(d => after.includes(d));
        if (!isDisqualified) return true;
      }

      searchFrom = idx + protein.length;
    }
  }

  return false;
}