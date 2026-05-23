// supabase/functions/revenuecat-webhook/index.ts
// Handles RevenueCat subscription lifecycle events.
// Called by RevenueCat whenever a purchase, renewal, or cancellation happens.
//
// FIX-C5/H6: This function was never written. Without it:
//  - Purchasing a plan creates nothing in the DB
//  - refreshSubscription finds no row → user permanently locked out of sessions
//  - Renewals couldn't reset session counts for the new period
//
// Fixes for original BUG-151/BUG-152:
//  BUG-151 (RENEWAL): was updating ALL rows for a user, not just the current one.
//           Now uses the specific subscription id from the event.
//  BUG-152 (UNCANCELLATION): was resetting sessions_used to 0 (giving free sessions).
//           Now restores is_active=true without touching sessions_used.

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL         = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const REVENUECAT_WEBHOOK_SECRET = Deno.env.get("REVENUECAT_WEBHOOK_SECRET");

// Module-scope client — one per cold start
const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

const CORS = {
  "Access-Control-Allow-Origin":  "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
};

// RevenueCat plan identifiers → our plan names
const PLAN_MAP: Record<string, { plan: string; sessions_limit: number }> = {
  'chefai_normal_monthly': { plan: 'normal', sessions_limit: 12 },
  'chefai_pro_monthly':    { plan: 'pro',    sessions_limit: 40 },
  // Add more product identifiers here as you create them
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  try {
    // Verify webhook secret if configured
    if (REVENUECAT_WEBHOOK_SECRET) {
      const authHeader = req.headers.get("authorization");
      if (authHeader !== REVENUECAT_WEBHOOK_SECRET) {
        console.warn("[webhook] invalid authorization header");
        return new Response("Unauthorized", { status: 401, headers: CORS });
      }
    }

    const body = await req.json();
    const { event } = body;

    if (!event) {
      return new Response("missing event", { status: 400, headers: CORS });
    }

    const {
      type,
      app_user_id,
      product_id,
      period_type,
      purchased_at_ms,
      expiration_at_ms,
      store_transaction_id,
    } = event;

    console.log(`[webhook] event=${type} user=${app_user_id} product=${product_id}`);

    // app_user_id is the Supabase user UUID (set via Purchases.logIn(userId))
    const userId = app_user_id;
    if (!userId) {
      console.warn("[webhook] missing app_user_id");
      return new Response("missing app_user_id", { status: 400, headers: CORS });
    }

    const planConfig = PLAN_MAP[product_id] ?? { plan: 'normal', sessions_limit: 12 };
    const periodStart = purchased_at_ms  ? new Date(purchased_at_ms).toISOString()  : new Date().toISOString();
    const periodEnd   = expiration_at_ms ? new Date(expiration_at_ms).toISOString() : null;

    switch (type) {

      // ── New purchase ────────────────────────────────────────────────────────
      case 'INITIAL_PURCHASE':
      case 'NON_RENEWING_PURCHASE': {
        // Deactivate any existing subscriptions for this user
        await db.from('subscriptions')
          .update({ is_active: false })
          .eq('user_id', userId);

        // Create a fresh active subscription
        const { error } = await db.from('subscriptions').insert({
          user_id:                userId,
          plan:                   planConfig.plan,
          sessions_limit:         planConfig.sessions_limit,
          sessions_used:          0,
          is_active:              true,
          period_start:           periodStart,
          period_end:             periodEnd,
          revenuecat_customer_id: store_transaction_id ?? userId,
        });
        if (error) console.error("[webhook] INITIAL_PURCHASE insert failed:", error.message);
        else console.log(`[webhook] subscription created: ${planConfig.plan} for ${userId}`);
        break;
      }

      // ── Renewal ─────────────────────────────────────────────────────────────
      // BUG-151 FIX: only update the most recent active subscription for this user,
      // not ALL subscriptions. If someone had a previous expired sub, it stays untouched.
      case 'RENEWAL': {
        // Find the current active sub id first
        const { data: currentSub } = await db
          .from('subscriptions')
          .select('id')
          .eq('user_id', userId)
          .eq('is_active', true)
          .order('created_at', { ascending: false })
          .limit(1)
          .single();

        if (currentSub?.id) {
          // Renew the specific row — reset sessions_used for the new billing period
          const { error } = await db.from('subscriptions')
            .update({
              sessions_used: 0,           // fresh period = fresh sessions
              period_start:  periodStart,
              period_end:    periodEnd,
              is_active:     true,
            })
            .eq('id', currentSub.id);     // BUG-151 FIX: target by id, not user_id+is_active
          if (error) console.error("[webhook] RENEWAL update failed:", error.message);
          else console.log(`[webhook] subscription renewed for ${userId}`);
        } else {
          // No active sub found — treat as new purchase
          await db.from('subscriptions').insert({
            user_id:                userId,
            plan:                   planConfig.plan,
            sessions_limit:         planConfig.sessions_limit,
            sessions_used:          0,
            is_active:              true,
            period_start:           periodStart,
            period_end:             periodEnd,
            revenuecat_customer_id: store_transaction_id ?? userId,
          });
          console.log(`[webhook] RENEWAL created new sub for ${userId} (none found)`);
        }
        break;
      }

      // ── Cancellation ─────────────────────────────────────────────────────────
      // Mark as inactive — user still has access until period_end
      case 'CANCELLATION':
      case 'EXPIRATION': {
        const { data: currentSub } = await db
          .from('subscriptions')
          .select('id')
          .eq('user_id', userId)
          .eq('is_active', true)
          .order('created_at', { ascending: false })
          .limit(1)
          .single();

        if (currentSub?.id) {
          const { error } = await db.from('subscriptions')
            .update({ is_active: false })
            .eq('id', currentSub.id);
          if (error) console.error("[webhook] CANCELLATION update failed:", error.message);
          else console.log(`[webhook] subscription cancelled/expired for ${userId}`);
        }
        break;
      }

      // ── Uncancellation (user resubscribed before period ended) ───────────────
      // BUG-152 FIX: restore is_active=true WITHOUT resetting sessions_used.
      // The old code reset sessions_used to 0, effectively giving the user
      // free sessions they didn't earn.
      case 'UNCANCELLATION': {
        const { data: mostRecentSub } = await db
          .from('subscriptions')
          .select('id')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(1)
          .single();

        if (mostRecentSub?.id) {
          const { error } = await db.from('subscriptions')
            .update({
              is_active:  true,
              period_end: periodEnd,  // extend to new end date
              // BUG-152 FIX: sessions_used intentionally NOT reset here
            })
            .eq('id', mostRecentSub.id);
          if (error) console.error("[webhook] UNCANCELLATION update failed:", error.message);
          else console.log(`[webhook] subscription uncancelled for ${userId}`);
        }
        break;
      }

      // ── Subscription paused (Android only) ──────────────────────────────────
      case 'SUBSCRIPTION_PAUSED': {
        const { data: currentSub } = await db
          .from('subscriptions')
          .select('id')
          .eq('user_id', userId)
          .eq('is_active', true)
          .limit(1)
          .single();
        if (currentSub?.id) {
          await db.from('subscriptions')
            .update({ is_active: false })
            .eq('id', currentSub.id);
        }
        break;
      }

      default:
        console.log(`[webhook] unhandled event type: ${type}`);
    }

    // Log the raw event for audit
    db.from('trigger_logs').insert({
      user_id:      userId,
      trigger_type: `webhook:${type}`,
      urgency:      'none',
      response_len: 0,
      response_mode:'webhook',
      pan_detected: null,
    }).catch(() => {});

    return new Response(JSON.stringify({ received: true }), {
      headers: { ...CORS, "Content-Type": "application/json" },
    });

  } catch (err) {
    console.error("[webhook] error:", err);
    return new Response(JSON.stringify({ error: "Internal error" }), {
      status: 500, headers: { ...CORS, "Content-Type": "application/json" },
    });
  }
});