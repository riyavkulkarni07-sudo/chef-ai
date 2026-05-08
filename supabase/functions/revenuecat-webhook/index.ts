// supabase/functions/revenuecat-webhook/index.ts
// Handles RevenueCat subscription lifecycle events.
// Resets sessions_used on renewal, updates is_active on cancellation/expiry.
// This is the ONLY thing that resets the monthly session counter.
//
// Setup in RevenueCat dashboard:
//   Project → Integrations → Webhooks → Add webhook
//   URL: https://your-project.supabase.co/functions/v1/revenuecat-webhook
//   Secret: set REVENUECAT_WEBHOOK_SECRET in Supabase Secrets, paste same value here

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// ─── Secrets ──────────────────────────────────────────────────────────────────

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const WEBHOOK_SECRET = Deno.env.get("REVENUECAT_WEBHOOK_SECRET")!;

if (!SUPABASE_URL) throw new Error("Missing: SUPABASE_URL");
if (!SUPABASE_SERVICE_KEY) throw new Error("Missing: SUPABASE_SERVICE_ROLE_KEY");
if (!WEBHOOK_SECRET) throw new Error("Missing: REVENUECAT_WEBHOOK_SECRET");

// ─── Plan → session limits ────────────────────────────────────────────────────
// Must match the product identifiers created in App Store Connect / Play Console.

const PLAN_LIMITS: Record<string, { plan: string; sessions_limit: number }> = {
  'com.chefai.normal.monthly': { plan: 'normal', sessions_limit: 12 },
  'com.chefai.pro.monthly':    { plan: 'pro',    sessions_limit: 40 },
};

// ─── CORS ─────────────────────────────────────────────────────────────────────

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// ─── Handler ──────────────────────────────────────────────────────────────────

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  // ── Verify webhook secret ──────────────────────────────────────────────────
  // RevenueCat sends the secret in the Authorization header.
  const authHeader = req.headers.get("Authorization") ?? "";
  if (authHeader !== WEBHOOK_SECRET) {
    console.warn("RevenueCat webhook: invalid secret");
    return new Response("Unauthorized", { status: 401, headers: CORS });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return new Response("Bad request", { status: 400, headers: CORS });
  }

  const event = body.event;
  if (!event) {
    return new Response("No event", { status: 400, headers: CORS });
  }

  const {
    type,
    app_user_id,          // Supabase user UUID — set via Purchases.logIn(userId)
    product_id,           // e.g. "com.chefai.pro.monthly"
    expiration_at_ms,     // epoch ms — period end
    purchased_at_ms,      // epoch ms — period start
  } = event;

  console.log(`RevenueCat webhook: ${type} for user ${app_user_id}, product ${product_id}`);

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

  // ── Validate user exists ───────────────────────────────────────────────────
  // app_user_id must be a valid Supabase UUID — if the app set it correctly
  // via Purchases.logIn(supabaseUserId) this will always match.
  const { data: userExists } = await supabase
    .from("user_profiles")
    .select("id")
    .eq("id", app_user_id)
    .single();

  if (!userExists) {
    console.warn(`RevenueCat webhook: user ${app_user_id} not found in user_profiles`);
    // Return 200 so RevenueCat doesn't retry — the user may have deleted their account.
    return new Response("OK", { status: 200, headers: CORS });
  }

  const planConfig = PLAN_LIMITS[product_id];
  const periodStart = purchased_at_ms ? new Date(purchased_at_ms).toISOString() : new Date().toISOString();
  const periodEnd = expiration_at_ms ? new Date(expiration_at_ms).toISOString() : null;

  try {
    switch (type) {

      // ── New subscription purchased ─────────────────────────────────────────
      case "INITIAL_PURCHASE": {
        if (!planConfig) {
          console.warn(`Unknown product_id: ${product_id}`);
          break;
        }

        // Deactivate any existing subscriptions for this user first
        await supabase
          .from("subscriptions")
          .update({ is_active: false })
          .eq("user_id", app_user_id);

        // Insert new active subscription
        const { error } = await supabase.from("subscriptions").insert({
          user_id: app_user_id,
          plan: planConfig.plan,
          sessions_limit: planConfig.sessions_limit,
          sessions_used: 0,
          period_start: periodStart,
          period_end: periodEnd,
          revenuecat_customer_id: app_user_id,
          is_active: true,
        });

        if (error) throw error;
        console.log(`Created subscription for ${app_user_id}: ${planConfig.plan}`);
        break;
      }

      // ── Subscription renewed ───────────────────────────────────────────────
      // This is the critical event — resets sessions_used to 0 for the new period.
      case "RENEWAL": {
        if (!planConfig) {
          console.warn(`Unknown product_id on RENEWAL: ${product_id}`);
          break;
        }

        const { error } = await supabase
          .from("subscriptions")
          .update({
            sessions_used: 0,              // ← the monthly reset
            sessions_limit: planConfig.sessions_limit,
            plan: planConfig.plan,
            period_start: periodStart,
            period_end: periodEnd,
            is_active: true,
          })
          .eq("user_id", app_user_id)
          .eq("revenuecat_customer_id", app_user_id);

        if (error) throw error;
        console.log(`Renewed subscription for ${app_user_id}: sessions_used reset to 0`);
        break;
      }

      // ── Plan changed (upgrade/downgrade) ──────────────────────────────────
      case "PRODUCT_CHANGE": {
        if (!planConfig) break;

        const { error } = await supabase
          .from("subscriptions")
          .update({
            plan: planConfig.plan,
            sessions_limit: planConfig.sessions_limit,
            // Do NOT reset sessions_used on plan change mid-period
            period_end: periodEnd,
            is_active: true,
          })
          .eq("user_id", app_user_id);

        if (error) throw error;
        console.log(`Plan changed for ${app_user_id} to ${planConfig.plan}`);
        break;
      }

      // ── Subscription cancelled (still active until period end) ─────────────
      case "CANCELLATION": {
        // Don't deactivate yet — user paid through period end.
        // EXPIRATION event handles the actual lock-out.
        // Just log it.
        console.log(`Subscription cancelled for ${app_user_id} — active until ${periodEnd}`);
        break;
      }

      // ── Subscription expired (period ended, no renewal) ────────────────────
      case "EXPIRATION": {
        const { error } = await supabase
          .from("subscriptions")
          .update({ is_active: false })
          .eq("user_id", app_user_id);

        if (error) throw error;
        console.log(`Subscription expired for ${app_user_id}`);
        break;
      }

      // ── Billing issue (payment failed) ────────────────────────────────────
      case "BILLING_ISSUE": {
        // RevenueCat will retry the charge. Keep is_active: true for now —
        // RevenueCat will send EXPIRATION if all retries fail.
        // Log for monitoring.
        console.warn(`Billing issue for ${app_user_id} — product ${product_id}`);
        break;
      }

      // ── Subscription restored ─────────────────────────────────────────────
      case "SUBSCRIPTION_RESTORED":
      case "UNCANCELLATION": {
        if (!planConfig) break;

        const { error } = await supabase
          .from("subscriptions")
          .update({
            is_active: true,
            period_end: periodEnd,
            plan: planConfig.plan,
            sessions_limit: planConfig.sessions_limit,
          })
          .eq("user_id", app_user_id);

        if (error) throw error;
        console.log(`Subscription restored for ${app_user_id}`);
        break;
      }

      // ── Refund ────────────────────────────────────────────────────────────
      case "REFUND": {
        const { error } = await supabase
          .from("subscriptions")
          .update({ is_active: false, sessions_used: 0 })
          .eq("user_id", app_user_id);

        if (error) throw error;
        console.log(`Refund processed for ${app_user_id}`);
        break;
      }

      default:
        // Unhandled event types — log and ignore
        console.log(`Unhandled RevenueCat event type: ${type}`);
    }

    return new Response("OK", { status: 200, headers: CORS });

  } catch (err) {
    console.error("RevenueCat webhook error:", err);
    // Return 500 — RevenueCat will retry the webhook.
    return new Response("Internal error", { status: 500, headers: CORS });
  }
});