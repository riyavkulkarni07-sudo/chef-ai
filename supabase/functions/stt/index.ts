// supabase/functions/stt/index.ts
// Speech-to-text Edge Function using Google Cloud STT v1.
// Same GCP project and API key as the TTS function — no new credentials needed.
// Just enable "Cloud Speech-to-Text API" in the Google Cloud Console.
//
// Receives: base64 LINEAR16 audio @ 16kHz (4 seconds from VoiceEngine)
// Returns:  { transcript: string }

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// ─── Secrets ──────────────────────────────────────────────────────────────────

const SUPABASE_URL       = Deno.env.get("SUPABASE_URL");
const SUPABASE_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const GOOGLE_API_KEY     = Deno.env.get("GOOGLE_TTS_API_KEY"); // same key as TTS

if (!SUPABASE_URL)        throw new Error("Missing: SUPABASE_URL");
if (!SUPABASE_SERVICE_KEY) throw new Error("Missing: SUPABASE_SERVICE_ROLE_KEY");
if (!GOOGLE_API_KEY)      throw new Error("Missing: GOOGLE_TTS_API_KEY");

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
        JSON.stringify({ transcript: "" }),
        { status: 400, headers: { ...CORS, "Content-Type": "application/json" } }
      );
    }

    const {
      audio_base64,
      encoding    = "LINEAR16",
      sample_rate = 16000,
    } = body;

    if (!audio_base64) {
      return new Response(
        JSON.stringify({ transcript: "" }),
        { headers: { ...CORS, "Content-Type": "application/json" } }
      );
    }

    // ── Call Google Cloud STT ─────────────────────────────────────────────────
    const sttRes = await fetch(
      `https://speech.googleapis.com/v1/speech:recognize?key=${GOOGLE_API_KEY}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          config: {
            encoding,
            sampleRateHertz:          sample_rate,
            languageCode:             "en-IN",       // Indian English primary
            alternativeLanguageCodes: ["en-US", "en-GB"],
            model:                    "command_and_search", // optimised for short voice commands
            enableAutomaticPunctuation: false,
          },
          audio: {
            content: audio_base64,
          },
        }),
      }
    );

    if (!sttRes.ok) {
      const errText = await sttRes.text();
      console.error(`Google STT error ${sttRes.status}:`, errText);
      return new Response(
        JSON.stringify({ transcript: "" }),
        { status: 500, headers: { ...CORS, "Content-Type": "application/json" } }
      );
    }

    const sttData = await sttRes.json();
    const transcript: string =
      sttData?.results?.[0]?.alternatives?.[0]?.transcript ?? "";

    return new Response(
      JSON.stringify({ transcript }),
      { headers: { ...CORS, "Content-Type": "application/json" } }
    );

  } catch (err) {
    console.error("STT unhandled error:", err);
    return new Response(
      JSON.stringify({ transcript: "" }),
      { status: 500, headers: { ...CORS, "Content-Type": "application/json" } }
    );
  }
});