// src/services/api.ts
// Client-side API layer for the chef-ai Edge Function.
//
// Option B streaming: Claude always returns JSON. On the streaming path,
// the client accumulates ALL SSE text deltas into a single string, then
// parses the complete JSON once the stream ends. This means:
//   - No SENTENCE_END regex (was the source of the infinite loop bug)
//   - callChefAI always returns a parsed JSON object or null
//   - All action fields (proceed_to_next, emergency, etc.) are always available
//   - The streaming path no longer blocks step advancement

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
if (!SUPABASE_URL) throw new Error('Missing env: EXPO_PUBLIC_SUPABASE_URL');

// ─── parseAnthropicStream ────────────────────────────────────────────────────
// Reads Anthropic SSE stream, accumulates ALL text deltas, returns parsed JSON.
// Never flushes mid-stream — waits for message_stop before parsing.

export async function parseAnthropicStream(
  response: Response
): Promise<Record<string, unknown> | null> {
  if (!response.body) return null;

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';         // raw SSE byte buffer across chunks
  let textAccumulator = ''; // accumulated text deltas — full JSON when done

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      // SSE events are separated by double newline
      const events = buffer.split('\n\n');
      // Keep the last (possibly incomplete) event in buffer
      buffer = events.pop() ?? '';

      for (const event of events) {
        for (const line of event.split('\n')) {
          if (!line.startsWith('data: ')) continue;
          const raw = line.slice(6).trim();
          if (raw === '[DONE]') continue;

          let parsed: any;
          try { parsed = JSON.parse(raw); } catch { continue; }

          // Accumulate text deltas — build the full JSON response
          if (
            parsed.type === 'content_block_delta' &&
            parsed.delta?.type === 'text_delta' &&
            typeof parsed.delta.text === 'string'
          ) {
            textAccumulator += parsed.delta.text;
          }
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  // Parse the fully accumulated JSON — same logic as non-streaming path
  const cleaned = textAccumulator.replace(/```json|```/g, '').trim();
  if (!cleaned) return null;

  try {
    return JSON.parse(cleaned);
  } catch {
    console.error('parseAnthropicStream: failed to parse accumulated JSON',
      cleaned.slice(0, 100));
    return null;
  }
}

// ─── callChefAI ──────────────────────────────────────────────────────────────
// Calls the chef-ai Edge Function.
// Always returns a parsed JSON object or null — never a stream handle.
// Both streaming and non-streaming paths converge on the same return type.

export async function callChefAI(
  payload: Record<string, unknown>,
  sessionToken: string
): Promise<Record<string, unknown> | null> {
  if (!sessionToken) {
    console.error('callChefAI: no session token');
    return null;
  }

  let res: Response;
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/chef-ai`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${sessionToken}`,
      },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    console.error('callChefAI: network error', err);
    return null;
  }

  if (!res.ok) {
    console.error(`callChefAI: HTTP ${res.status}`);
    return null;
  }

  // Streaming path — accumulate and parse full JSON
  if (payload.stream === true) {
    return parseAnthropicStream(res);
  }

  // Non-streaming — direct JSON parse
  try {
    return await res.json();
  } catch (err) {
    console.error('callChefAI: failed to parse response JSON', err);
    return null;
  }
}