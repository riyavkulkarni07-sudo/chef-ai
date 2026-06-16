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
// LATENCY-FIX: was 55s — 8s matches GPT-4o p95 latency for cooking context.
// Kept as the EMERGENCY timeout: emergency triggers must fail fast so the app
// can fall back to the local reflex line instead of waiting on the network.
const CALL_TIMEOUT_MS  = 8_000;
// LATENCY-FIX: was 15s — cold start already happened on first attempt.
const RETRY_TIMEOUT_MS = 4_000;

// P0-3: on real kitchen Wi-Fi an 8s ceiling silently drops normal guidance
// calls mid-cook. Non-emergency triggers get a relaxed window (first attempt /
// retry) so a slow-but-alive response completes instead of being aborted.
// Emergency triggers deliberately keep the tight values above. Purely additive.
const CALL_TIMEOUT_LONG_MS  = 15_000;
const RETRY_TIMEOUT_LONG_MS = 8_000;

// session_start generates the full structured recipe plan via Sonnet (non-
// streamed, up to 3000 tokens), which routinely runs 15-25s once edge-function
// cold start is added. It gets its own generous window so it isn't aborted
// mid-generation. This is the reliability net; prefetching the plan during dish
// setup is what actually makes startup feel instant.
const SESSION_START_TIMEOUT_MS = 30_000;

// P0-3: pick the timeout for a trigger. Emergency stays fast; everything else
// gets the relaxed window. `isRetry` selects the (shorter) retry value.
function timeoutForTrigger(triggerType: unknown, isRetry: boolean): number {
  if (triggerType === 'emergency') return isRetry ? RETRY_TIMEOUT_MS : CALL_TIMEOUT_MS;
  if (triggerType === 'session_start') return SESSION_START_TIMEOUT_MS;
  return isRetry ? RETRY_TIMEOUT_LONG_MS : CALL_TIMEOUT_LONG_MS;
}

// ─── Sentence splitter ────────────────────────────────────────────────────────
// Splits accumulated text into complete sentences for streaming TTS.
// Returns [completeSentences, remainder] so the caller can keep accumulating.

function extractSentences(text: string): [string[], string] {
  const sentences: string[] = [];
  // Match sentence-ending punctuation followed by space or end of string
  const pattern = /[^.!?]+[.!?]+(?:\s|$)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    const sentence = match[0].trim();
    if (sentence.length > 3) sentences.push(sentence); // skip noise like "..."
    lastIndex = match.index + match[0].length;
  }

  return [sentences, text.slice(lastIndex)];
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
  let accumulated = '';       // full response text (for JSON parse at end)
  let textBuffer  = '';       // partial sentence accumulator for TTS
  // BUG-15 FIX: track how many complete sentences from the "response" field we
  // have already fired. extractSentences() re-parses the whole response string
  // on every delta, so without this counter each already-spoken sentence would
  // be re-fired on subsequent deltas (duplicate TTS) once SSE is enabled.
  let firedSentenceCount = 0;
  // STREAM (hybrid): when the edge function uses the clean SSE protocol it sends
  // a single {"type":"final","payload":{...}} event carrying the authoritative,
  // server-finalised structured response. We capture it here and return it in
  // preference to re-parsing the raw text, so the caller always gets the payload
  // that went through the server's safety filter / word-limit / caching path.
  let finalPayload: Record<string, unknown> | null = null;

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

          // STREAM (hybrid): clean protocol from the chef-ai edge function.
          //   {"type":"sentence","text":"..."} → speak it now (already
          //                                       safety-filtered server-side)
          //   {"type":"final","payload":{...}} → authoritative structured result
          // Handled first; if neither matches we fall through to the raw-delta
          // parsing below (kept as a fallback for a raw model SSE passthrough).
          if (parsed && parsed.type === 'sentence' && typeof parsed.text === 'string') {
            const s = parsed.text.trim();
            if (s) onSentence(s);
            continue;
          }
          if (parsed && parsed.type === 'final' && parsed.payload && typeof parsed.payload === 'object') {
            finalPayload = parsed.payload as Record<string, unknown>;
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
          textBuffer  += delta;

          // Extract complete sentences and fire TTS callback
          // Only fire on the "response" field content, not JSON boilerplate.
          // We detect we're inside the response string by looking for
          // the "response": " prefix in the accumulated text.
          const responseMatch = accumulated.match(/"response"\s*:\s*"((?:[^"\\]|\\.)*)"/);
          if (responseMatch) {
            const responseText = responseMatch[1].replace(/\\n/g, '\n').replace(/\\"/g, '"');
            const [sentences, remainder] = extractSentences(responseText);
            // BUG-15 FIX: fire only sentences past the ones already fired.
            for (let i = firedSentenceCount; i < sentences.length; i++) {
              onSentence(sentences[i]);
            }
            firedSentenceCount = sentences.length;
            textBuffer = remainder;
          }
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  // STREAM (hybrid): prefer the server's authoritative final payload.
  if (finalPayload) return finalPayload;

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
// Detects Content-Type and handles both transports:
//   - text/event-stream → real SSE from the edge function. Sentences arrive as
//                         {type:"sentence"} events (TTS starts while the model is
//                         still generating); the authoritative structured result
//                         arrives as a single {type:"final"} event. See
//                         parseStreamingWithCallback.
//   - application/json  → non-streaming reply (e.g. the Claude fallback path, or
//                         any trigger the server chose not to stream). Parsed
//                         directly; onSentence still fires per sentence so TTS
//                         pipelines and cooking-session marks the call "streamed".
// Either way the caller gets the same object shape, so the transport is
// transparent to cooking-session.

export async function callChefAIStreaming(
  payload: Record<string, unknown>,
  sessionToken: string,
  onSentence: (sentence: string) => void,
  // P0-3: optional — fired when the first attempt times out / drops and we are
  // about to retry, so the UI can show a visible "reconnecting…" state instead
  // of going silent mid-cook. Optional, so every existing caller is unchanged.
  onReconnecting?: () => void,
): Promise<Record<string, unknown> | null> {
  if (!SUPABASE_URL) {
    console.error('[api] callChefAIStreaming: EXPO_PUBLIC_SUPABASE_URL is not set');
    return null;
  }
  if (!sessionToken || sessionToken.length === 0) {
    console.error('[api] callChefAIStreaming: sessionToken is empty or missing');
    return null;
  }

  // P0-3: relaxed timeout for non-emergency triggers (emergency stays fast).
  const streamTimeoutMs = timeoutForTrigger(payload.trigger_type, false);
  const controller = new AbortController();
  const timeout    = setTimeout(() => {
    controller.abort();
    console.error(`[api] callChefAIStreaming: timed out after ${streamTimeoutMs / 1000}s (trigger: ${payload.trigger_type})`);
  }, streamTimeoutMs);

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
      console.error(`[api] callChefAIStreaming: HTTP ${res.status} for trigger: ${payload.trigger_type}`);
      return null;
    }

    // Detect transport. The edge function streams realtime GPT triggers as
    // text/event-stream; the Claude fallback and any non-streamed trigger still
    // come back as application/json, which we handle inline below.
    const contentType = res.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      // Plain JSON response — parse it, fire onSentence on the response text,
      // and return the object. Functionally identical to callChefAI but fires
      // onSentence so cooking-session marks the call as "streamed".
      const parsed = await res.json() as Record<string, unknown>;
      const responseText = (parsed?.response as string) ?? '';
      // STREAM-1 (improved): the edge function returns the full JSON in one shot,
      // so there is no network-level streaming to ride. But TTS audio is generated
      // per speak() call and synthesis time scales with text length — so firing
      // onSentence once per sentence lets the FIRST sentence's audio generate and
      // begin playing while later sentences are still being synthesised, instead
      // of waiting on a single large synthesis for the whole paragraph. Falls back
      // to firing the whole string when no sentence boundary is found, preserving
      // the prior behaviour for short / punctuation-less replies (never drop a line).
      if (responseText && responseText.length > 4 &&
          !responseText.startsWith('{') && !responseText.startsWith('"')) {
        const [sentences, remainder] = extractSentences(responseText);
        if (sentences.length === 0) {
          onSentence(responseText);
        } else {
          for (const sentence of sentences) onSentence(sentence);
          const tail = remainder.trim();
          if (tail.length > 4) onSentence(tail);
        }
      }
      return parsed;
    }

    // True SSE streaming path (edge function returning text/event-stream)
    return await parseStreamingWithCallback(res, onSentence);

  } catch (err: any) {
    clearTimeout(timeout);
    // P0-3: a timeout (AbortError) used to return null here — a silent drop that
    // stalled the session on flaky Wi-Fi. Now it behaves like any other transient
    // failure: surface a "reconnecting…" state and retry once over the
    // non-streaming path. attemptCall does NOT take onSentence, so the retry
    // cannot double-speak; cooking-session handles the returned payload as usual.
    if (err.name === 'AbortError') {
      console.warn('[api] callChefAIStreaming: timed out — reconnecting and retrying once');
    } else {
      console.warn('[api] callChefAIStreaming: network error, reconnecting and retrying once:', err.message);
    }
    onReconnecting?.();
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
  // P0-3: emergency stays fast; non-emergency triggers get the relaxed window.
  const timeoutMs  = timeoutForTrigger(payload.trigger_type, isRetry);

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