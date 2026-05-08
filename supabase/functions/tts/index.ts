// supabase/functions/tts/index.ts
// Text-to-speech Edge Function using Google Cloud TTS Neural2.
// Same GCP project and API key as the STT function — no extra setup.
//
// Receives: { text: string }
// Returns:  raw MP3 bytes (application/octet-stream)
// Client:   calls res.arrayBuffer() then writes to a temp file and plays it

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// ─── Secrets ──────────────────────────────────────────────────────────────────

const SUPABASE_URL        = Deno.env.get("SUPABASE_URL");
const SUPABASE_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const GOOGLE_API_KEY      = Deno.env.get("GOOGLE_TTS_API_KEY");

if (!SUPABASE_URL)         throw new Error("Missing: SUPABASE_URL");
if (!SUPABASE_SERVICE_KEY) throw new Error("Missing: SUPABASE_SERVICE_ROLE_KEY");
if (!GOOGLE_API_KEY)       throw new Error("Missing: GOOGLE_TTS_API_KEY");

// ─── CORS ─────────────────────────────────────────────────────────────────────

const CORS = {
  "Access-Control-Allow-Origin":  "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// ─── Handler ──────────────────────────────────────────────────────────────────

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS });
  }

  try {

    // ── Auth ──────────────────────────────────────────────────────────────────
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response("Unauthorized", {
        status: 401,
        headers: { ...CORS, "Content-Type": "text/plain" },
      });
    }

    const supabase = createClient(SUPABASE_URL!, SUPABASE_SERVICE_KEY!);
    const { data: { user }, error } = await supabase.auth.getUser(
      authHeader.replace("Bearer ", "")
    );
    if (error || !user) {
      return new Response("Unauthorized", {
        status: 401,
        headers: { ...CORS, "Content-Type": "text/plain" },
      });
    }

    // ── Parse body ────────────────────────────────────────────────────────────
    let body: any;
    try {
      body = await req.json();
    } catch {
      return new Response(
        JSON.stringify({ error: "Invalid JSON" }),
        { status: 400, headers: { ...CORS, "Content-Type": "application/json" } }
      );
    }

    const { text } = body;

    if (!text || typeof text !== "string" || !text.trim()) {
      return new Response(
        JSON.stringify({ error: "text is required" }),
        { status: 400, headers: { ...CORS, "Content-Type": "application/json" } }
      );
    }

    // Truncate very long text — TTS has a 5000 byte limit
    const truncated = text.slice(0, 4500);

    // ── Call Google Cloud TTS ─────────────────────────────────────────────────
    const ttsRes = await fetch(
      `https://texttospeech.googleapis.com/v1/text:synthesize?key=${GOOGLE_API_KEY}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          input: {
            text: truncated,
          },
          voice: {
            // en-IN-Neural2-A — warm, natural Indian English female voice
            // Change to en-IN-Neural2-B for male voice
            languageCode: "en-IN",
            name: "en-IN-Neural2-A",
          },
          audioConfig: {
            audioEncoding: "MP3",
            speakingRate: 0.95,   // slightly slower than default — clearer for kitchen
            pitch: 0.0,
            volumeGainDb: 1.0,    // slight boost — kitchens are noisy
          },
        }),
      }
    );

    if (!ttsRes.ok) {
      const errText = await ttsRes.text();
      console.error(`Google TTS error ${ttsRes.status}:`, errText);
      return new Response(
        JSON.stringify({ error: "TTS failed" }),
        { status: 500, headers: { ...CORS, "Content-Type": "application/json" } }
      );
    }

    const ttsData = await ttsRes.json();
    const audioContent: string = ttsData.audioContent;

    if (!audioContent) {
      console.error("Google TTS returned no audioContent");
      return new Response(
        JSON.stringify({ error: "No audio content" }),
        { status: 500, headers: { ...CORS, "Content-Type": "application/json" } }
      );
    }

    // ── Decode base64 → binary → return as raw bytes ──────────────────────────
    // Client calls res.arrayBuffer() — must return raw bytes, not JSON.
    const binaryString = atob(audioContent);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }

    return new Response(bytes.buffer, {
      headers: {
        ...CORS,
        "Content-Type": "audio/mpeg",
        "Content-Length": String(bytes.length),
      },
    });

  } catch (err) {
    console.error("TTS unhandled error:", err);
    return new Response(
      JSON.stringify({ error: "Internal error" }),
      { status: 500, headers: { ...CORS, "Content-Type": "application/json" } }
    );
  }
});