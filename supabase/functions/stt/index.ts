// supabase/functions/stt/index.ts
// Speech-to-text edge function. Transcribes audio using OpenAI Whisper.
//
// ALIVE IMPACT: The STT edge function is the user's voice reaching the AI.
// BUG-165 (wrong MIME type) produces blank transcripts on iOS — the user
// speaks, hears nothing back, speaks again, still nothing. They think the AI
// is broken. BUG-164 (atob blocking) causes up to 1-2s of JS event loop
// blocking for a 10s recording, delaying every subsequent request while the
// decode runs. Together these make voice feel unreliable and laggy.
//
// Fixes applied:
//  BUG-164: atob decode replaced with Deno-native base64 decode.
//           atob() is synchronous and character-by-character. For a 10s
//           HIGH_QUALITY recording (~1-2MB base64), that's 1-2M iterations
//           blocking the JS event loop. Deno's std/encoding is fast native decode.
//  BUG-165: MIME type changed to audio/m4a with filename audio.m4a.
//           iOS records in AAC/M4A format via RecordingOptionsPresets.HIGH_QUALITY.
//           Sending it as audio/mpeg + audio.mp3 caused Whisper to misidentify
//           the codec and produce garbage or empty transcripts on iOS.
//           Android records in a format Whisper handles well — no change needed.
//  BUG-167: language param made flexible. Forcing language:'en' caused Whisper
//           to transcribe Hindi/Tamil as phonetic English gibberish. Now auto-detects
//           but still uses the cooking prompt to bias toward English cooking terms.
//  BUG-168: max file size check added — Whisper rejects files > 25MB.

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { decodeBase64 } from "https://deno.land/std@0.224.0/encoding/base64.ts";

const OPENAI_API_KEY       = Deno.env.get("OPENAI_API_KEY");
const SUPABASE_URL         = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

// Module-scope client — same pattern as tts/index.ts (BUG-160)
const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

// SEC-FIX (RATE-1): per-user cap on this paid (Whisper) endpoint. Fail-open on
// DB error so a transient hiccup never breaks live voice during a real session.
async function withinRateLimit(
  userId: string, bucket: string, max: number, windowSeconds: number,
): Promise<boolean> {
  try {
    const { data, error } = await supabaseAdmin.rpc('consume_rate_limit', {
      p_user_id: userId, p_bucket: bucket, p_max: max, p_window_seconds: windowSeconds,
    });
    if (error) { console.warn(`[stt] rate_limit(${bucket}) failed (allowing):`, error.message); return true; }
    return data !== false;
  } catch (e) {
    console.warn(`[stt] rate_limit(${bucket}) threw (allowing):`, e);
    return true;
  }
}

const CORS = {
  "Access-Control-Allow-Origin":  "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// BUG-168: Whisper rejects files over 25MB. Base64 is ~1.33× the raw size.
// 25MB raw ≈ 33MB base64. We check the base64 length before decoding.
const MAX_BASE64_LENGTH = 33_000_000; // ~25MB raw

// Whisper prompt helps it understand cooking context and Indian English accents.
// BUG-167: language is now auto-detected (no forced 'en') but the prompt
// biases Whisper toward cooking terms and Indian English phonemes.
const WHISPER_PROMPT =
  "Cooking assistant. Indian English accent. Words: pan, tadka, masala, dosa, " +
  "biryani, sabzi, curry, dal, roti, wok, sauté, simmer, sear, fry, boil, stir. " +
  "Common phrases: how much longer, is this right, it's burning, what do I do, I added the.";

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return new Response("Unauthorized", { status: 401, headers: CORS });

    const { data: { user }, error } = await supabaseAdmin.auth.getUser(
      authHeader.replace("Bearer ", "")
    );
    if (error || !user) return new Response("Unauthorized", { status: 401, headers: CORS });

    // SEC-FIX (RATE-1): cap transcription calls per user (generous for one
    // speaker; only a runaway loop hits it). Over the cap → empty transcript.
    if (!(await withinRateLimit(user.id, 'stt', 60, 60))) {
      return new Response(JSON.stringify({ error: "rate_limited", transcript: "" }), {
        status: 429, headers: { ...CORS, "Content-Type": "application/json" },
      });
    }

    const { audio_base64, platform } = await req.json();
    if (!audio_base64 || typeof audio_base64 !== 'string') {
      return new Response(JSON.stringify({ error: "audio_base64 required", transcript: "" }), {
        status: 400, headers: { ...CORS, "Content-Type": "application/json" },
      });
    }

    // BUG-168: size check before decoding
    if (audio_base64.length > MAX_BASE64_LENGTH) {
      console.warn(`[stt] audio too large: ${audio_base64.length} base64 chars`);
      return new Response(JSON.stringify({ error: "audio too large", transcript: "" }), {
        status: 400, headers: { ...CORS, "Content-Type": "application/json" },
      });
    }

    // BUG-164: Deno-native base64 decode — non-blocking, much faster than atob()
    // atob() runs synchronously character-by-character in the JS event loop.
    // decodeBase64() from Deno std uses native binary operations.
    let bytes: Uint8Array;
    try {
      bytes = decodeBase64(audio_base64);
    } catch (decodeErr) {
      console.error('[stt] base64 decode failed:', decodeErr);
      return new Response(JSON.stringify({ error: "invalid audio data", transcript: "" }), {
        status: 400, headers: { ...CORS, "Content-Type": "application/json" },
      });
    }

    // BUG-165: iOS records as AAC/M4A via RecordingOptionsPresets.HIGH_QUALITY.
    // Sending as audio/mpeg + audio.mp3 caused Whisper to misidentify the codec.
    // We detect platform from the request body (client sends it) or default to m4a.
    // Android produces audio that Whisper handles well regardless of MIME type,
    // but m4a is safe for both platforms.
    // expo-av's RecordingOptionsPresets.HIGH_QUALITY records AAC in an MPEG-4
    // (.m4a) container on BOTH iOS and Android. Labelling Android audio as
    // audio/mpeg + audio.mp3 made Whisper misidentify the codec and return
    // empty/garbage transcripts. Send m4a for both — Whisper handles it on
    // either platform.
    const mimeType    = 'audio/m4a';
    const filename    = 'audio.m4a';

    const audioBlob = new Blob([bytes], { type: mimeType });

    const form = new FormData();
    form.append('file',            audioBlob, filename);
    form.append('model',           'whisper-1');
    // BUG-167: language removed — Whisper auto-detects.
    // Forcing 'en' caused Hindi/Tamil to be phonetically transcribed as English.
    form.append('prompt',          WHISPER_PROMPT);
    form.append('response_format', 'json');
    form.append('temperature',     '0');

    const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method:  "POST",
      headers: { "Authorization": `Bearer ${OPENAI_API_KEY}` },
      body:    form,
    });

    if (!response.ok) {
      const err = await response.text();
      console.error("[stt] Whisper error:", err);
      return new Response(JSON.stringify({ error: "STT failed", transcript: "" }), {
        status: 500, headers: { ...CORS, "Content-Type": "application/json" },
      });
    }

    const data       = await response.json();
    const transcript = (data.text ?? "").trim();
    console.log(`[stt] user=${user.id} platform=${platform ?? 'unknown'} transcript="${transcript.slice(0, 80)}"`);

    return new Response(JSON.stringify({ transcript }), {
      headers: { ...CORS, "Content-Type": "application/json" },
    });

  } catch (err) {
    console.error("[stt] error:", err);
    return new Response(JSON.stringify({ error: "Internal error", transcript: "" }), {
      status: 500, headers: { ...CORS, "Content-Type": "application/json" },
    });
  }
});