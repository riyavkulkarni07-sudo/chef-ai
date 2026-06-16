// supabase/functions/tts/index.ts
// Text-to-speech edge function.
// Converts text to audio using OpenAI TTS (nova voice). Returns raw MP3.
//
// ALIVE IMPACT: TTS is the AI's voice. A clipped word mid-sentence ("make sure
// the onions are gol") or a hung OpenAI fetch that never resolves both produce
// a silent AI. BUG-161 (truncation at character boundary) makes the AI sound
// cut-off. BUG-163 (no OpenAI timeout) means a slow OpenAI cold start blocks
// the edge function for up to 150s, freezing the entire TTS queue.
//
// Fixes applied:
//  BUG-160: Supabase admin client created at module scope (cold-start once,
//           reused across all requests). Was recreated per-request — wasted
//           ~50ms per TTS call on connection setup.
//  BUG-161: text.slice(0, MAX_CHARS) replaced with word-boundary-aware truncation.
//           "make sure the onions are golden" truncated to "make sure the onions
//           are gol" and spoken aloud as a clipped, confusing instruction.
//  BUG-163: AbortController with 10s timeout added to the OpenAI TTS fetch.
//           OpenAI TTS cold starts can take 3-8s. Without a timeout, a hung
//           request blocks the edge function for the full Deno timeout (150s on
//           the free Supabase plan), freezing every TTS call in the queue.

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const OPENAI_API_KEY       = Deno.env.get("OPENAI_API_KEY");
const SUPABASE_URL         = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

// BUG-160: module-scope client — created once per cold start, reused across requests.
// The old per-request createClient() added ~50ms of connection overhead to every
// TTS call. At 3-5 TTS calls per cooking step, that's 150-250ms of unnecessary
// latency per step — noticeable as a delay between the AI deciding to speak and
// the user actually hearing anything.
const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

// SEC-FIX (RATE-1): per-user cap on this paid (OpenAI TTS) endpoint. Fail-open on
// DB error so a transient hiccup never silences the AI during a real session.
async function withinRateLimit(
  userId: string, bucket: string, max: number, windowSeconds: number,
): Promise<boolean> {
  try {
    const { data, error } = await supabaseAdmin.rpc('consume_rate_limit', {
      p_user_id: userId, p_bucket: bucket, p_max: max, p_window_seconds: windowSeconds,
    });
    if (error) { console.warn(`[tts] rate_limit(${bucket}) failed (allowing):`, error.message); return true; }
    return data !== false;
  } catch (e) {
    console.warn(`[tts] rate_limit(${bucket}) threw (allowing):`, e);
    return true;
  }
}

// BUG-163: OpenAI fetch timeout
const OPENAI_TIMEOUT_MS = 10_000;

const CORS = {
  "Access-Control-Allow-Origin":  "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// Character limit to control cost on runaway calls
const MAX_CHARS = 300;

// BUG-161: truncate at the last word boundary before MAX_CHARS.
// "make sure the onions are golden" → "make sure the onions are golden" (fits)
// "a very long instruction that exceeds the limit somewhere in the middle" →
//   "a very long instruction that exceeds the limit somewhere in the" (last full word)
function truncateAtWordBoundary(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const truncated = text.slice(0, maxChars);
  // Find the last space before the limit — don't cut mid-word
  const lastSpace = truncated.lastIndexOf(' ');
  return lastSpace > 0 ? truncated.slice(0, lastSpace) : truncated;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return new Response("Unauthorized", { status: 401, headers: CORS });

    // BUG-160: using module-scope supabaseAdmin instead of per-request createClient
    const { data: { user }, error } = await supabaseAdmin.auth.getUser(
      authHeader.replace("Bearer ", "")
    );
    if (error || !user) return new Response("Unauthorized", { status: 401, headers: CORS });

    // SEC-FIX (RATE-1): cap speech calls per user. 120/min is well above any real
    // cooking cadence but stops a runaway loop on the paid endpoint.
    if (!(await withinRateLimit(user.id, 'tts', 120, 60))) {
      return new Response(JSON.stringify({ error: "rate_limited" }), {
        status: 429, headers: { ...CORS, "Content-Type": "application/json" },
      });
    }

    const { text } = await req.json();
    if (!text || typeof text !== 'string') {
      return new Response(JSON.stringify({ error: "text required" }), {
        status: 400, headers: { ...CORS, "Content-Type": "application/json" },
      });
    }

    // BUG-161: word-boundary-aware truncation
    const clampedText = truncateAtWordBoundary(text, MAX_CHARS);

    if (clampedText !== text) {
      console.log(`[tts] truncated from ${text.length} to ${clampedText.length} chars`);
    }

    // BUG-163: AbortController timeout for OpenAI fetch
    const controller = new AbortController();
    const timeoutId  = setTimeout(() => {
      controller.abort();
      console.error('[tts] OpenAI TTS request timed out after', OPENAI_TIMEOUT_MS / 1000, 's');
    }, OPENAI_TIMEOUT_MS);

    let response: Response;
    try {
      response = await fetch("https://api.openai.com/v1/audio/speech", {
        method: "POST",
        headers: {
          "Content-Type":  "application/json",
          "Authorization": `Bearer ${OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model:           "tts-1",
          input:           clampedText,
          voice:           "nova",   // warm, natural, clear — best for kitchen guidance
          speed:           1.05,     // slightly faster feels more natural
          response_format: "mp3",
        }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeoutId);
    }

    if (!response.ok) {
      const err = await response.text();
      console.error("[tts] OpenAI error:", err);
      return new Response(JSON.stringify({ error: "TTS failed" }), {
        status: 500, headers: { ...CORS, "Content-Type": "application/json" },
      });
    }

    const audioBuffer = await response.arrayBuffer();
    return new Response(audioBuffer, {
      headers: {
        ...CORS,
        "Content-Type":   "audio/mpeg",
        "Content-Length": audioBuffer.byteLength.toString(),
      },
    });

  } catch (err: any) {
    if (err?.name === 'AbortError') {
      console.error("[tts] request aborted (timeout)");
      return new Response(JSON.stringify({ error: "TTS timeout" }), {
        status: 504, headers: { ...CORS, "Content-Type": "application/json" },
      });
    }
    console.error("[tts] error:", err);
    return new Response(JSON.stringify({ error: "Internal error" }), {
      status: 500, headers: { ...CORS, "Content-Type": "application/json" },
    });
  }
});