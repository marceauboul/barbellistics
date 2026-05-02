import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const RESEND_API = "https://api.resend.com";
const ALLOWED_ORIGINS = [
  "https://barbellistics.com",
  "https://www.barbellistics.com",
  "http://localhost:8787",
];

function getCorsHeaders(req: Request) {
  const origin = req.headers.get("Origin") || "";
  const allowed = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}

function jsonResponse(
  data: unknown,
  status: number,
  corsHeaders: Record<string, string>
) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function bearerToken(authHeader: string): string {
  const [scheme, token] = authHeader.split(" ");
  return scheme?.toLowerCase() === "bearer" ? token || "" : "";
}

function isServiceRoleRequest(authHeader: string): boolean {
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  return !!serviceRoleKey && bearerToken(authHeader) === serviceRoleKey;
}

// Contact properties that must be registered in Resend before use.
// ensureContactProperties() is idempotent — duplicates return 409 which we ignore.
const CONTACT_PROPS = [
  { key: "tier", type: "string", fallback_value: "free" },
  { key: "signup_date", type: "string", fallback_value: "" },
  { key: "sources", type: "string", fallback_value: "none" },
  { key: "workout_count", type: "string", fallback_value: "0" },
  { key: "last_synced", type: "string", fallback_value: "" },
];

async function ensureContactProperties(resendKey: string) {
  await Promise.allSettled(
    CONTACT_PROPS.map((p) =>
      fetch(`${RESEND_API}/contact-properties`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(p),
      })
    )
  );
}

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405, corsHeaders);
  }

  try {
    const body = await req.json().catch(() => ({}));
    const action = body.action === "delete" ? "delete" : "upsert";
    const authHeader = req.headers.get("Authorization") || "";

    // ── Resolve user identity ──
    let userId: string;
    let userEmail: string;

    if (body.user_id) {
      // Internal calls from other edge functions may target a specific user,
      // but only when authenticated with the service-role key. Browser callers
      // must always resolve identity from their own JWT below.
      if (!isServiceRoleRequest(authHeader)) {
        return jsonResponse({ error: "Forbidden" }, 403, corsHeaders);
      }
      if (typeof body.user_id !== "string") {
        return jsonResponse({ error: "Invalid user_id" }, 400, corsHeaders);
      }
      userId = body.user_id;
      const serviceClient = createClient(
        Deno.env.get("SUPABASE_URL")!,
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
      );
      const {
        data: { user },
      } = await serviceClient.auth.admin.getUserById(userId);
      if (!user?.email) {
        return jsonResponse({ error: "User not found" }, 404, corsHeaders);
      }
      userEmail = user.email;
    } else {
      // Browser call — extract user from JWT
      if (!authHeader) {
        return jsonResponse({ error: "Missing authorization" }, 401, corsHeaders);
      }
      const anonClient = createClient(
        Deno.env.get("SUPABASE_URL")!,
        Deno.env.get("SUPABASE_ANON_KEY")!,
        { global: { headers: { Authorization: authHeader } } }
      );
      const {
        data: { user },
        error: userError,
      } = await anonClient.auth.getUser();
      if (userError || !user?.email) {
        return jsonResponse({ error: "Unauthorized" }, 401, corsHeaders);
      }
      userId = user.id;
      userEmail = user.email;
    }

    const resendKey = Deno.env.get("RESEND_API_KEY");
    const audienceId = Deno.env.get("RESEND_AUDIENCE_ID");
    if (!resendKey || !audienceId) {
      console.error("sync-resend: RESEND_API_KEY or RESEND_AUDIENCE_ID not set");
      return jsonResponse({ error: "Server misconfigured" }, 500, corsHeaders);
    }

    // ── DELETE ──
    if (action === "delete") {
      const res = await fetch(
        `${RESEND_API}/contacts/${encodeURIComponent(userEmail)}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${resendKey}` },
        }
      );
      console.log("sync-resend: delete user", userId.slice(-8), "status", res.status);
      return jsonResponse({ success: true }, 200, corsHeaders);
    }

    // ── UPSERT ──
    // Ensure custom contact properties are registered (idempotent, ignores 409)
    await ensureContactProperties(resendKey);

    const serviceClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const [subResult, servicesResult, workoutCountResult, userResult] =
      await Promise.all([
        serviceClient
          .from("subscriptions")
          .select("status, plan_type")
          .eq("user_id", userId)
          .maybeSingle(),
        serviceClient
          .from("connected_services")
          .select("service")
          .eq("user_id", userId),
        serviceClient
          .from("workouts")
          .select("id", { count: "exact", head: true })
          .eq("user_id", userId),
        serviceClient.auth.admin.getUserById(userId),
      ]);

    // Determine tier
    const sub = subResult.data;
    let tier = "free";
    if (sub) {
      if (sub.status === "trialing") tier = "trialing";
      else if (sub.status === "active" && sub.plan_type === "monthly")
        tier = "premium_monthly";
      else if (sub.status === "active" && sub.plan_type === "yearly")
        tier = "premium_yearly";
      else if (sub.status === "past_due") tier = "past_due";
    }

    const properties: Record<string, string> = {
      tier,
      signup_date:
        userResult.data?.user?.created_at?.split("T")[0] || "",
      sources:
        (servicesResult.data || []).map((s) => s.service).join(",") || "none",
      workout_count: String(workoutCountResult.count || 0),
      last_synced: new Date().toISOString(),
    };

    // Try update first (contact may already exist)
    const patchRes = await fetch(
      `${RESEND_API}/contacts/${encodeURIComponent(userEmail)}`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ properties }),
      }
    );

    if (!patchRes.ok) {
      // Contact doesn't exist — create it
      const createRes = await fetch(`${RESEND_API}/contacts`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: userEmail,
          audience_id: audienceId,
          properties,
        }),
      });

      if (!createRes.ok) {
        const err = await createRes.text();
        console.error("sync-resend: create failed", createRes.status, err);
        return jsonResponse(
          { error: "Failed to create contact", detail: err },
          500,
          corsHeaders
        );
      }
      console.log("sync-resend: created user", userId.slice(-8), "tier", tier);
    } else {
      console.log("sync-resend: updated user", userId.slice(-8), "tier", tier);
    }

    return jsonResponse({ success: true, tier }, 200, corsHeaders);
  } catch (err) {
    console.error("sync-resend error:", err);
    return jsonResponse(
      { error: err instanceof Error ? err.message : "Internal server error" },
      500,
      corsHeaders
    );
  }
});
