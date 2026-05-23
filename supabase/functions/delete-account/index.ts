// supabase/functions/delete-account/index.ts
// Deletes all user data in the correct FK dependency order.
// Called from the client-side deleteAccount.ts utility.
//
// FIX-L8: This function was never written. The client-side deleteAccount.ts
// was fixed (BUG-56-59) but without this edge function it just hits a 404.

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL         = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

// Service-role client to bypass RLS and delete any user's data
const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

const CORS = {
  "Access-Control-Allow-Origin":  "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401, headers: { ...CORS, "Content-Type": "application/json" },
      });
    }

    // Verify the user's JWT — they must be authenticated to delete their own data
    const { data: { user }, error: authError } = await db.auth.getUser(
      authHeader.replace("Bearer ", "")
    );

    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401, headers: { ...CORS, "Content-Type": "application/json" },
      });
    }

    const userId = user.id;
    console.log(`[delete-account] deleting account for user ${userId}`);

    // Delete in FK dependency order — children before parents
    const deletionSteps = [
      { table: 'analytics_events',  column: null },           // no user_id column (anonymous)
      { table: 'trigger_logs',      column: 'user_id' },
      { table: 'cooking_history',   column: 'user_id' },
      { table: 'recipes',           column: null },           // shared cache, leave it
      { table: 'subscriptions',     column: 'user_id' },
      { table: 'user_profiles',     column: 'id' },
    ];

    for (const step of deletionSteps) {
      if (!step.column) continue; // skip tables without user_id
      const { error } = await db
        .from(step.table)
        .delete()
        .eq(step.column, userId);
      if (error) {
        console.error(`[delete-account] error deleting ${step.table}:`, error.message);
        // Continue — best effort, don't abort full deletion on one table failure
      } else {
        console.log(`[delete-account] deleted from ${step.table}`);
      }
    }

    // Finally, delete the auth user itself — this is irreversible
    const { error: deleteAuthError } = await db.auth.admin.deleteUser(userId);
    if (deleteAuthError) {
      console.error("[delete-account] failed to delete auth user:", deleteAuthError.message);
      return new Response(JSON.stringify({
        success: false,
        message: "Could not delete account. Please contact support@chefai.app.",
      }), {
        status: 500, headers: { ...CORS, "Content-Type": "application/json" },
      });
    }

    console.log(`[delete-account] account fully deleted: ${userId}`);
    return new Response(JSON.stringify({ success: true }), {
      headers: { ...CORS, "Content-Type": "application/json" },
    });

  } catch (err) {
    console.error("[delete-account] unhandled error:", err);
    return new Response(JSON.stringify({ error: "Internal error" }), {
      status: 500, headers: { ...CORS, "Content-Type": "application/json" },
    });
  }
});