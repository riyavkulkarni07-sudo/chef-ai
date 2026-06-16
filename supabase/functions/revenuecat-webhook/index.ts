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

// SEC-FIX (WH-1): constant-time string comparison for the shared webhook secret,
// so the auth check doesn't leak the secret via response-time differences.
function safeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab  = enc.encode(a);
  const bb  = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) diff |= ab[i] ^ bb[i];
  return diff === 0;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  try {
    // Verify webhook secret. FAIL CLOSED: if the secret is not configured we
    // reject every request rather than skipping auth — an unset secret must
    // never become an open door that lets anyone forge a purchase and be
    // granted Pro. Operators MUST set REVENUECAT_WEBHOOK_SECRET.
    if (!REVENUECAT_WEBHOOK_SECRET) {
      console.error("[webhook] REVENUECAT_WEBHOOK_SECRET not set — rejecting all webhook calls (fail closed)");
      return new Response("Webhook not configured", { status: 503, headers: CORS });
    }
    const authHeader = req.headers.get("authorization");
    if (!authHeader || !safeEqual(authHeader, REVENUECAT_WEBHOOK_SECRET)) {
      console.warn("[webhook] invalid authorization header");
      return new Response("Unauthorized", { status: 401, headers: CORS });
    }

    const body = await req.json();
    const { event } = body;

    if (!event) {
      return new Response("missing event", { status: 400, headers: CORS });
    }

    const {
      id:                eventIdRaw,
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

    // SEC-FIX (WH-2): an unrecognized product_id must NOT silently grant a plan.
    // planConfig is undefined for unknown products; the purchase/renewal-create
    // paths below explicitly skip (and log) rather than entitle a default 'normal'.
    const planConfig = PLAN_MAP[product_id];
    const periodStart = purchased_at_ms  ? new Date(purchased_at_ms).toISOString()  : new Date().toISOString();
    const periodEnd   = expiration_at_ms ? new Date(expiration_at_ms).toISOString() : null;

    // B2 (idempotency) — SEC-FIX (WH-3): atomic claim. RevenueCat retries on any
    // non-2xx and can fire CONCURRENT retries, so de-duping with a check-then-act
    // read is racy (two retries can both pass the read before either marks it).
    // Instead we INSERT the event id FIRST and rely on the primary-key conflict:
    // the first request wins and processes; a duplicate/concurrent retry hits a
    // unique violation (23505) and no-ops. If processing then fails we RELEASE the
    // claim below, so a failed run is never marked done (RevenueCat re-processes)
    // and a successful run is never applied twice (which would refill sessions).
    const eventId: string | null =
      eventIdRaw ? String(eventIdRaw)
      : store_transaction_id ? `tx:${store_transaction_id}:${type}`
      : null;
    if (eventId) {
      const { error: claimErr } = await db
        .from('webhook_events')
        .insert({ event_id: eventId });
      if (claimErr) {
        if ((claimErr as { code?: string }).code === '23505') {
          console.log(`[webhook] duplicate event ${eventId} — already claimed, skipping`);
          return new Response(JSON.stringify({ received: true, duplicate: true }), {
            headers: { ...CORS, "Content-Type": "application/json" },
          });
        }
        // Non-conflict DB error: we can't guarantee idempotency, so fail and let
        // RevenueCat retry rather than risk processing without a claim.
        console.error("[webhook] claim insert failed:", claimErr.message);
        return new Response(JSON.stringify({ error: "claim failed" }), {
          status: 500, headers: { ...CORS, "Content-Type": "application/json" },
        });
      }
    }

    try {
    switch (type) {

      // ── New purchase ────────────────────────────────────────────────────────
      case 'INITIAL_PURCHASE':
      case 'NON_RENEWING_PURCHASE': {
        // SEC-FIX (WH-2): refuse to entitle an unrecognized product.
        if (!planConfig) {
          console.error(`[webhook] unknown product_id '${product_id}' for ${type} — not granting`);
          break;
        }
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
        // SEC-FIX (WH-4): a failed write must THROW so the catch below releases
        // the event claim and we return 500 → RevenueCat retries. Without the
        // throw the claim stuck and the purchase was silently never applied.
        if (error) { console.error("[webhook] INITIAL_PURCHASE insert failed:", error.message); throw error; }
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
          // SEC-FIX (WH-4): throw on a failed write so the claim is released and RC retries.
          if (error) { console.error("[webhook] RENEWAL update failed:", error.message); throw error; }
          else console.log(`[webhook] subscription renewed for ${userId}`);
        } else {
          // No active sub found — treat as new purchase
          if (!planConfig) {
            console.error(`[webhook] RENEWAL for unknown product_id '${product_id}' and no active sub — not granting`);
            break;
          }
          // SEC-FIX (WH-4): capture + throw so a failed write releases the claim and RC retries.
          const { error: renewalInsertErr } = await db.from('subscriptions').insert({
            user_id:                userId,
            plan:                   planConfig.plan,
            sessions_limit:         planConfig.sessions_limit,
            sessions_used:          0,
            is_active:              true,
            period_start:           periodStart,
            period_end:             periodEnd,
            revenuecat_customer_id: store_transaction_id ?? userId,
          });
          if (renewalInsertErr) { console.error("[webhook] RENEWAL insert failed:", renewalInsertErr.message); throw renewalInsertErr; }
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
          // SEC-FIX (WH-4): throw on a failed write so the claim is released and RC retries.
          if (error) { console.error("[webhook] CANCELLATION update failed:", error.message); throw error; }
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
          // SEC-FIX (WH-4): throw on a failed write so the claim is released and RC retries.
          if (error) { console.error("[webhook] UNCANCELLATION update failed:", error.message); throw error; }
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
          // SEC-FIX (WH-4): capture + throw so a failed write releases the claim and RC retries.
          const { error: pausedErr } = await db.from('subscriptions')
            .update({ is_active: false })
            .eq('id', currentSub.id);
          if (pausedErr) { console.error("[webhook] SUBSCRIPTION_PAUSED update failed:", pausedErr.message); throw pausedErr; }
        }
        break;
      }

      default:
        console.log(`[webhook] unhandled event type: ${type}`);
    }
    } catch (procErr) {
      // SEC-FIX (WH-3): processing failed AFTER we claimed the event id. Release
      // the claim so RevenueCat's retry re-processes it, then bubble to the 500
      // handler below. (The claim was inserted up front, not here.)
      if (eventId) {
        await db.from('webhook_events').delete().eq('event_id', eventId).then(() => {}, () => {});
      }
      throw procErr;
    }

    // Log the raw event for audit.
    // FIX: the Supabase query builder is a thenable, not a Promise — it has no
    // .catch(). The previous `.catch(() => {})` threw a TypeError synchronously,
    // which (after the subscription write had already succeeded) turned every
    // webhook into a 500, causing RevenueCat to retry and RE-APPLY the purchase
    // (refilling sessions). Use .then(onFulfil, onReject) like the rest of the code.
    void db.from('trigger_logs').insert({
      session_id:   crypto.randomUUID(),
      user_id:      userId,
      trigger_type: `webhook:${type}`,
      payload:      { event_type: type, source: 'revenuecat' },
    }).then(() => {}, () => {});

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