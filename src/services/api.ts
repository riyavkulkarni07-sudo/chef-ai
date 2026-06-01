// src/services/api.ts
// Client-side API layer for the chef-ai Edge Function.
//
// Fixes applied (all previous) + streaming improvements:
//  STREAM-1: callChefAIStreaming() — new function for real-time cooking triggers.
//            Accepts onSentence callback. Parses SSE as it arrives and fires the
//            callback on each complete sentence so TTS can start immediately.
//            Full JSON response still returned for state updates.
//  STREAM-2: Sentence splitter handles multi-sentence responses naturally —
//            splits on '. ', '! ', '? ' boundaries so TTS gets natural phrases.
//  BUG-36/37/38/39/40: all previous fixes preserved.

const SUPABASE_URL    = process.env.EXPO_PUBLIC_SUPABASE_URL;
// LATENCY-FIX: was 8s — 12s covers Supabase cold-start (4-6s) + GPT-4o p95
const CALL_TIMEOUT_MS  = 12_000;
// LATENCY-FIX: was 15s — cold start already happened on first attempt
const RETRY_TIMEOUT_MS = 4_000;

// ─── Sentence splitter ────────────────────────────────────────────────────────
// Splits accumulated text into complete sentences for streaming TTS.
// Returns [completeSentences, remainder] so the caller can keep accumulating.

// FIX-7: protect known abbreviations before splitting on periods so that
// "Add 1 tbsp. oil" doesn't get cut into "Add 1 tbsp." + "oil".
// Placeholder swap: replace abbrev periods with a rare Unicode char, split,
// then restore. This is invisible to TTS which reads the final string.
const ABBREV_PATTERN = /\b(approx|tbsp|tsp|oz|lbs?|mins?|hrs?|temp|no|vs|etc|fig|dept|est|avg|max|min|vol|wt|qty)\./gi;
const ABBREV_PLACEHOLDER = '\u2060'; // word-joiner — zero-width, ignored by TTS
// Module-level restore regex — avoids creating a new RegExp on every call/match
const ABBREV_RESTORE_RE = new RegExp(ABBREV_PLACEHOLDER, 'g');

function extractSentences(text: string): [string[], string] {
  // Protect abbreviation periods before splitting
  const protected_ = text.replace(ABBREV_PATTERN, (m) => m.slice(0, -1) + ABBREV_PLACEHOLDER);

  const sentences: string[] = [];
  const pattern = /[^.!?]+[.!?]+(?:\s|$)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(protected_)) !== null) {
    // Restore abbreviation periods and trim
    const sentence = match[0].replace(ABBREV_RESTORE_RE, '.').trim();
    if (sentence.length > 3) sentences.push(sentence);
    lastIndex = match.index + match[0].length;
  }

  // Restore placeholder in remainder too
  const remainder = protected_.slice(lastIndex).replace(ABBREV_RESTORE_RE, '.');
  return [sentences, remainder];
}

// ─── Stream parser (non-streaming path, unchanged) ────────────────────────────

export async function parseAnthropicStream(
  response: Response,
): Promise<Record<string, unknown> | null> {
  if (!response.body) return null;

  const reader    = response.body.getReader();
  const decoder   = new TextDecoder();
  let buffer      = '';
  let accumulated = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      // BUG-36: normalize \r\n before splitting
      const chunk = decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
      buffer += chunk;

      const events = buffer.split('\n\n');
      buffer = events.pop() ?? '';

      for (const event of events) {
        for (const line of event.split('\n')) {
          if (!line.startsWith('data: ')) continue;
          const raw = line.slice(6).trim();
          if (raw === '[DONE]') continue;

          let parsed: any;
          try { parsed = JSON.parse(raw); } catch { continue; }

          if (
            parsed.type === 'content_block_delta' &&
            parsed.delta?.type === 'text_delta' &&
            typeof parsed.delta.text === 'string'
          ) {
            accumulated += parsed.delta.text;
            continue;
          }

          if (
            Array.isArray(parsed.choices) &&
            typeof parsed.choices[0]?.delta?.content === 'string'
          ) {
            accumulated += parsed.choices[0].delta.content;
          }
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  if (!accumulated) return null;

  const cleaned = accumulated.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    console.error(
      '[api] parseAnthropicStream: JSON parse failed\n' +
      `  raw (first 200): ${accumulated.slice(0, 200)}\n` +
      `  cleaned (first 200): ${cleaned.slice(0, 200)}`
    );
    return null;
  }
}

// ─── Streaming parser with sentence callback ──────────────────────────────────
// STREAM-1: parses SSE in real-time, fires onSentence for each complete
// sentence so TTS can start while the rest of the response is still arriving.
// Returns the full parsed JSON object once the stream completes.

async function parseStreamingWithCallback(
  response: Response,
  onSentence: (sentence: string) => void,
): Promise<Record<string, unknown> | null> {
  if (!response.body) return null;

  const reader    = response.body.getReader();
  const decoder   = new TextDecoder();
  let buffer      = '';
  let accumulated = '';       // full response text (for JSON parse / __meta detection)
  // FIX-6: track count of sentences already fired (not a boolean) so that
  // multi-sentence responses don't re-fire sentence[1..N] on every subsequent delta.
  let sentencesFired = 0;
  // __meta: if the edge function sends a final SSE event with __meta: true,
  // use that as the authoritative parsed response (server has already run
  // safetyFilter + enforceWordLimit + trigger logging on it).
  let metaResponse: Record<string, unknown> | null = null;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      const chunk = decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
      buffer += chunk;

      const events = buffer.split('\n\n');
      buffer = events.pop() ?? '';

      for (const event of events) {
        for (const line of event.split('\n')) {
          if (!line.startsWith('data: ')) continue;
          const raw = line.slice(6).trim();
          if (raw === '[DONE]') continue;

          let parsed: any;
          try { parsed = JSON.parse(raw); } catch { continue; }

          // __meta detection FIRST — this event has no delta field so it must
          // be checked before the `if (!delta) continue` guard below.
          // The edge function sends this as the final SSE event after the stream
          // closes, containing the full server-filtered parsed JSON.
          if (parsed.__meta === true) {
            const { __meta: _, ...rest } = parsed;
            metaResponse = rest as Record<string, unknown>;
            continue;
          }

          let delta = '';

          // Claude SSE format
          if (
            parsed.type === 'content_block_delta' &&
            parsed.delta?.type === 'text_delta' &&
            typeof parsed.delta.text === 'string'
          ) {
            delta = parsed.delta.text;
          }

          // GPT SSE format
          if (
            Array.isArray(parsed.choices) &&
            typeof parsed.choices[0]?.delta?.content === 'string'
          ) {
            delta = parsed.choices[0].delta.content;
          }

          if (!delta) continue;
          accumulated += delta;

          // FIX-6: fire only new sentences (by index) so multi-sentence responses
          // don't re-fire sentence[1..N] on every subsequent delta.
          const responseMatch = accumulated.match(/"response"\s*:\s*"((?:[^"\\]|\\.)*)"/);
          if (responseMatch) {
            const responseText = responseMatch[1].replace(/\\n/g, '\n').replace(/\\"/g, '"');
            const [sentences] = extractSentences(responseText);
            for (let i = sentencesFired; i < sentences.length; i++) {
              onSentence(sentences[i]);
            }
            sentencesFired = sentences.length;
          }
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  // Prefer the __meta response (server-filtered, server-word-limited) over
  // trying to JSON.parse the accumulated raw stream text.
  if (metaResponse) return metaResponse;

  if (!accumulated) return null;
  const cleaned = accumulated.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    console.error('[api] parseStreamingWithCallback: JSON parse failed:', accumulated.slice(0, 200));
    return null;
  }
}

// ─── callChefAI (non-streaming, unchanged) ────────────────────────────────────

export async function callChefAI(
  payload: Record<string, unknown>,
  sessionToken: string,
): Promise<Record<string, unknown> | null> {
  if (!SUPABASE_URL) {
    console.error('[api] callChefAI: EXPO_PUBLIC_SUPABASE_URL is not set');
    return null;
  }
  if (!sessionToken || sessionToken.length === 0) {
    console.error('[api] callChefAI: sessionToken is empty or missing');
    return null;
  }
  return attemptCall(payload, sessionToken, false);
}

// ─── callChefAIStreaming (new) ────────────────────────────────────────────────
// STREAM-1: streaming version for real-time cooking triggers.
// onSentence fires as each sentence arrives — TTS starts immediately.
// Returns full parsed response for state updates (same shape as callChefAI).
//
// BUG-1 FIX: The edge function currently returns plain JSON, not SSE.
// callChefAIStreaming now detects Content-Type:
//   - application/json  → parse directly, fire onSentence on the response text,
//                         return the parsed object. No sentence-split needed.
//   - text/event-stream → true streaming path (future edge function upgrade).
// This means streaming degrades gracefully today and will auto-upgrade when
// the edge function adds SSE support without any client-side code change.

export async function callChefAIStreaming(
  payload: Record<string, unknown>,
  sessionToken: string,
  onSentence: (sentence: string) => void,
): Promise<Record<string, unknown> | null> {
  if (!SUPABASE_URL) {
    console.error('[api] callChefAIStreaming: EXPO_PUBLIC_SUPABASE_URL is not set');
    return null;
  }
  if (!sessionToken || sessionToken.length === 0) {
    console.error('[api] callChefAIStreaming: sessionToken is empty or missing');
    return null;
  }

  const controller = new AbortController();
  const timeout    = setTimeout(() => {
    controller.abort();
    console.error(`[api] callChefAIStreaming: timed out after ${CALL_TIMEOUT_MS / 1000}s (trigger: ${payload.trigger_type})`);
  }, CALL_TIMEOUT_MS);

  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/chef-ai`, {
      method:  'POST',
      headers: {
        'Content-Type':  'application/json',
        'Authorization': `Bearer ${sessionToken}`,
      },
      body:   JSON.stringify({ ...payload, stream: true }),
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (!res.ok) {
      // FIX: on 5xx, retry once via the non-streaming path (same as callChefAI).
      // Previously returned null immediately — a cold-start 500 silently dropped
      // the trigger with no retry. Fire onSentence on the fallback response so
      // cooking-session still marks the call as "streamed" and skips TTS.
      if (res.status >= 500) {
        console.warn(`[api] callChefAIStreaming: HTTP ${res.status} — retrying without streaming (trigger: ${payload.trigger_type})`);
        const fallback = await attemptCall(payload, sessionToken, true);
        if (fallback) {
          const responseText = (fallback?.response as string) ?? '';
          if (responseText && responseText.length > 4 &&
              !responseText.startsWith('{') && !responseText.startsWith('"')) {
            onSentence(responseText);
          }
        }
        return fallback;
      }
      console.error(`[api] callChefAIStreaming: HTTP ${res.status} for trigger: ${payload.trigger_type}`);
      return null;
    }

    // BUG-1 FIX: Check Content-Type before assuming SSE.
    // Edge function currently returns application/json — handle it directly.
    // When the edge function is upgraded to return text/event-stream, the
    // streaming path below will be used automatically.
    const contentType = res.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      // Plain JSON response — parse it, fire onSentence on the response text,
      // and return the object. Functionally identical to callChefAI but fires
      // onSentence so cooking-session marks the call as "streamed".
      const parsed = await res.json() as Record<string, unknown>;
      const responseText = (parsed?.response as string) ?? '';
      if (responseText && responseText.length > 4 &&
          !responseText.startsWith('{') && !responseText.startsWith('"')) {
        onSentence(responseText);
      }
      return parsed;
    }

    // True SSE streaming path (edge function returning text/event-stream)
    return await parseStreamingWithCallback(res, onSentence);

  } catch (err: any) {
    clearTimeout(timeout);
    if (err.name === 'AbortError') {
      console.error('[api] callChefAIStreaming: timed out');
      return null;
    }
    console.warn('[api] callChefAIStreaming: network error, falling back to non-streaming:', err.message);
    return attemptCall(payload, sessionToken, true);
  }
}

// ─── attemptCall (internal) ───────────────────────────────────────────────────

async function attemptCall(
  payload: Record<string, unknown>,
  sessionToken: string,
  isRetry: boolean,
): Promise<Record<string, unknown> | null> {
  const controller = new AbortController();
  const timeoutMs  = isRetry ? RETRY_TIMEOUT_MS : CALL_TIMEOUT_MS;

  const timeout = setTimeout(() => {
    controller.abort();
    console.error(
      `[api] callChefAI: timed out after ${timeoutMs / 1000}s` +
      ` (trigger: ${payload.trigger_type}, isRetry: ${isRetry})`
    );
  }, timeoutMs);

  let res: Response;
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/chef-ai`, {
      method:  'POST',
      headers: {
        'Content-Type':  'application/json',
        'Authorization': `Bearer ${sessionToken}`,
      },
      body:   JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (err: any) {
    clearTimeout(timeout);

    if (err.name === 'AbortError') {
      console.error('[api] callChefAI: request timed out');
      return null;
    }

    if (!isRetry) {
      console.warn('[api] callChefAI: network error, retrying once:', err.message);
      await new Promise(r => setTimeout(r, 200));
      return attemptCall(payload, sessionToken, true);
    }

    console.error('[api] callChefAI: network error (retry exhausted):', err.message);
    return null;
  }

  clearTimeout(timeout);

  if (!res.ok) {
    console.error(`[api] callChefAI: HTTP ${res.status} for trigger: ${payload.trigger_type}`);
    return null;
  }

  if (payload.stream === true) {
    return parseAnthropicStream(res);
  }

  try {
    return await res.json();
  } catch (err) {
    console.error('[api] callChefAI: failed to parse response JSON:', err);
    return null;
  }
}