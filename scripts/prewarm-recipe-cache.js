// scripts/prewarm-recipe-cache.js
// Pre-warms the recipes table so every user gets instant session starts.
//
// WHY DIRECT ANTHROPIC CALL:
// The chef-ai edge function validates Bearer tokens via supabaseAdmin.auth.getUser().
// This expects a real user JWT — service role keys are not JWTs and always return 401.
// Instead we call the Anthropic API directly with the same prompt the edge function uses,
// then write the results to the recipes table directly via the Supabase service client.
// This is identical output to what a real user session_start produces.
//
// Needs in .env:
//   EXPO_PUBLIC_SUPABASE_URL      — your Supabase project URL
//   SUPABASE_SERVICE_ROLE_KEY     — service role key (bypasses RLS for DB writes)
//   ANTHROPIC_API_KEY             — Claude API key
//
// Run: node scripts/prewarm-recipe-cache.js
//
// Flags:
//   --skill beginner              — only warm one skill level
//   --dish butter_chicken         — only warm one dish ID
//   --force                       — overwrite existing cache entries
//   --dry-run                     — count what would run, don't call API

require('dotenv/config');
const fs   = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');

// ─── Config ───────────────────────────────────────────────────────────────────

const SUPABASE_URL      = process.env.EXPO_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY      = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;

const RATE_LIMIT_MS = 2_500;  // 2.5s between calls — gentle on the Anthropic API
const TIMEOUT_MS    = 45_000; // Claude session_start can take up to 30s on long recipes
const MAX_RETRIES   = 1;
const MODEL         = 'claude-sonnet-4-20250514';
const MAX_TOKENS    = 3000;

const SKILL_LEVELS  = ['beginner', 'intermediate', 'advanced'];

// ─── Parse CLI flags ──────────────────────────────────────────────────────────

const args      = process.argv.slice(2);
const skillFlag = args.includes('--skill')   ? args[args.indexOf('--skill')   + 1] : null;
const dishFlag  = args.includes('--dish')    ? args[args.indexOf('--dish')    + 1] : null;
const forceFlag = args.includes('--force');
const dryRun    = args.includes('--dry-run');

// ─── Validate env ─────────────────────────────────────────────────────────────

if (!SUPABASE_URL || !SUPABASE_KEY || !ANTHROPIC_API_KEY) {
  console.error(
    'Missing env vars. Need:\n' +
    '  EXPO_PUBLIC_SUPABASE_URL\n' +
    '  SUPABASE_SERVICE_ROLE_KEY\n' +
    '  ANTHROPIC_API_KEY'
  );
  process.exit(1);
}

// ─── Load dish catalog ────────────────────────────────────────────────────────

const catalogSrc = fs.readFileSync(
  path.resolve('./src/data/dishCatalog.ts'), 'utf-8'
);

function parseCatalog(src) {
  const dishes = [];
  const dishIdRe = /^    id:\s*'([^']+)'/gm;
  const dishMatches = [];
  let m;
  while ((m = dishIdRe.exec(src)) !== null) {
    dishMatches.push({ id: m[1], pos: m.index });
  }
  for (let i = 0; i < dishMatches.length; i++) {
    const start  = dishMatches[i].pos;
    const end    = i + 1 < dishMatches.length ? dishMatches[i + 1].pos : src.length;
    const block  = src.slice(start, end);
    const dishId = dishMatches[i].id;
    const variants = [];
    const vRe = /\{\s*id:\s*'([^']+)',\s*label:\s*'([^']+)',\s*region:\s*'([^']+)'(?:[^}]*?tagline:\s*'([^']*)')?\s*\}/g;
    let vm;
    while ((vm = vRe.exec(block)) !== null) {
      variants.push({ id: vm[1], label: vm[2], region: vm[3], tagline: vm[4] ?? '' });
    }
    if (variants.length > 0) dishes.push({ id: dishId, variants });
  }
  return dishes;
}

const ALL_DISHES    = parseCatalog(catalogSrc);
const totalVariants = ALL_DISHES.reduce((n, d) => n + d.variants.length, 0);

// ─── Supabase client (service role — bypasses RLS for writes) ─────────────────

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

// ─── Helpers ──────────────────────────────────────────────────────────────────

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function cacheKey(variant, skillLevel) {
  // Must match exactly: `${variant.label}__${variant.id}__${skillLevel}`
  // as used in cooking-session.tsx
  return `${variant.label}__${variant.id}__${skillLevel}`;
}

function buildPrompt(dish, variant, skillLevel) {
  const dishInfo = [
    `Dish: ${variant.label}`,
    `Region: ${variant.region}`,
    variant.tagline ? `Style: ${variant.tagline}` : '',
  ].filter(Boolean).join('\n');

  return `You are ChefAI starting a new cooking session.

${dishInfo}
Skill level: ${skillLevel}
Servings: 2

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
- Be specific to the dish variant and region -- generic steps are not acceptable.

Also generate sensory_targets: a single compact string describing what the user should look for
at key moments specific to THIS dish and variant. Cover the 2-3 most important visual/smell/texture
cues a cook actually needs mid-cook. Be specific to this dish.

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
  "ingredient_quality_note": null,
  "recipe_steps": []
}`;
}

async function callClaude(prompt, attempt = 0) {
  const controller = new AbortController();
  const timeout    = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method:  'POST',
      headers: {
        'Content-Type':      'application/json',
        'x-api-key':         ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model:      MODEL,
        max_tokens: MAX_TOKENS,
        messages:   [{ role: 'user', content: prompt }],
      }),
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status}: ${text.slice(0, 120)}`);
    }

    const data = await res.json();
    const raw  = data.content?.[0]?.text ?? '';
    const clean = raw.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
    return JSON.parse(clean);

  } catch (err) {
    clearTimeout(timeout);
    if (attempt < MAX_RETRIES && (err.name === 'AbortError' || (err.message ?? '').startsWith('HTTP 5'))) {
      console.log(`        ↩ retrying (attempt ${attempt + 1})…`);
      await sleep(4000);
      return callClaude(prompt, attempt + 1);
    }
    throw err;
  }
}

async function writeToCache(key, steps, sensoryTargets) {
  const { error } = await supabase.from('recipes').upsert({
    title:           key,
    steps,
    sensory_targets: sensoryTargets ?? null,
  }, { onConflict: 'title' });
  if (error) throw new Error(`DB write failed: ${error.message}`);
}

async function fetchExistingKeys() {
  const { data, error } = await supabase.from('recipes').select('title');
  if (error) { console.error('Failed to fetch existing cache keys:', error.message); return new Set(); }
  return new Set((data ?? []).map(r => r.title));
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  console.log('\n🍳  ChefAI recipe cache pre-warmer');
  console.log(`   Supabase  : ${SUPABASE_URL}`);
  console.log(`   Model     : ${MODEL}`);
  console.log(`   Dishes    : ${ALL_DISHES.length}`);
  console.log(`   Variants  : ${totalVariants}`);
  console.log(`   Skills    : ${skillFlag ? skillFlag : SKILL_LEVELS.join(', ')}`);
  if (dishFlag)  console.log(`   Filter    : dish = ${dishFlag}`);
  if (forceFlag) console.log(`   Force     : overwriting existing entries`);
  if (dryRun)    console.log(`   Dry run   : no API calls will be made`);

  const skills = skillFlag ? [skillFlag] : SKILL_LEVELS;
  const dishes = dishFlag ? ALL_DISHES.filter(d => d.id === dishFlag) : ALL_DISHES;

  if (dishFlag && dishes.length === 0) {
    console.error(`\nDish "${dishFlag}" not found in catalog.`); process.exit(1);
  }

  const workList = [];
  for (const dish of dishes)
    for (const variant of dish.variants)
      for (const skill of skills)
        workList.push({ dish, variant, skill, key: cacheKey(variant, skill) });

  console.log(`\n   Total jobs : ${workList.length}`);
  console.log(`   Est. cost  : ~$${(workList.length * 0.015).toFixed(2)} (Claude Sonnet)`);
  console.log(`   Est. time  : ~${Math.ceil(workList.length * RATE_LIMIT_MS / 60000)} min\n`);

  if (dryRun) {
    console.log('Dry run — first 5 jobs:');
    workList.slice(0, 5).forEach(j => console.log(`  ${j.key}`));
    return;
  }

  let existingKeys = new Set();
  if (!forceFlag) {
    process.stdout.write('Checking existing cache… ');
    existingKeys = await fetchExistingKeys();
    console.log(`${existingKeys.size} entries already cached.`);
  }

  const todo = forceFlag ? workList : workList.filter(j => !existingKeys.has(j.key));
  console.log(`Running ${todo.length} jobs (${workList.length - todo.length} already cached).\n`);

  if (todo.length === 0) {
    console.log('All recipes already cached. Use --force to regenerate.\n'); return;
  }

  let success = 0, fail = 0;
  const failures = [];

  for (let i = 0; i < todo.length; i++) {
    const { dish, variant, skill, key } = todo[i];
    const pct = Math.round(((i + 1) / todo.length) * 100);
    process.stdout.write(
      `[${String(i + 1).padStart(4)}/${todo.length}] ${pct.toString().padStart(3)}%  ` +
      `${variant.label.slice(0, 28).padEnd(28)}  ${skill.padEnd(12)}`
    );

    try {
      const prompt   = buildPrompt(dish, variant, skill);
      const response = await callClaude(prompt);
      const steps    = response?.recipe_steps;
      if (!Array.isArray(steps) || steps.length === 0)
        throw new Error('Empty or missing recipe_steps in response');
      await writeToCache(key, steps, response?.sensory_targets ?? null);
      console.log(`  ✅  (${steps.length} steps)`);
      success++;
    } catch (err) {
      const msg = (err.message ?? String(err)).slice(0, 80);
      console.log(`  ❌  ${msg}`);
      fail++;
      failures.push({ key, error: msg });
    }

    if (i < todo.length - 1) await sleep(RATE_LIMIT_MS);
  }

  console.log('\n' + '─'.repeat(60));
  console.log(`Done.  ✅ ${success} cached   ❌ ${fail} failed`);
  if (failures.length > 0) {
    console.log('\nFailed (re-run without --force to retry only these):');
    failures.forEach(f => console.log(`  ${f.key}\n    → ${f.error}`));
  }
  console.log('');
}

main().catch(err => { console.error('Fatal:', err); process.exit(1); });