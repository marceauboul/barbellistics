import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const ALLOWED_ORIGINS = [
  "https://barbellistics.com",
  "https://www.barbellistics.com",
];

function getCorsHeaders(req: Request) {
  const origin = req.headers.get("Origin") || "";
  const allowed = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}

async function stripePost(secretKey: string, endpoint: string, params: Record<string, string>, idempotencyKey?: string) {
  const headers: Record<string, string> = {
    "Authorization": `Bearer ${secretKey}`,
    "Content-Type": "application/x-www-form-urlencoded",
  };
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
  const resp = await fetch(`https://api.stripe.com/v1/${endpoint}`, {
    method: "POST",
    headers,
    body: new URLSearchParams(params).toString(),
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(`Stripe API error: ${data.error?.message || resp.statusText}`);
  }
  return data;
}

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    // ── JWT auth (identical to existing functions) ──
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Missing authorization" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let reqBody: Record<string, unknown>;
    try {
      reqBody = await req.json();
    } catch {
      return new Response(JSON.stringify({ error: "Invalid JSON body" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { action, price_id } = reqBody;
    const STRIPE_SECRET_KEY = Deno.env.get("STRIPE_SECRET_KEY")!;

    // Use service role to read/write subscriptions table (bypasses SELECT-only RLS)
    const serviceClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    // Get or create Stripe customer
    const { data: sub } = await serviceClient
      .from("subscriptions")
      .select("stripe_customer_id, status")
      .eq("user_id", user.id)
      .single();

    let stripeCustomerId: string;

    if (sub?.stripe_customer_id) {
      stripeCustomerId = sub.stripe_customer_id;
    } else {
      const customer = await stripePost(STRIPE_SECRET_KEY, "customers", {
        email: user.email!,
        "metadata[supabase_user_id]": user.id,
      });
      stripeCustomerId = customer.id;
      await serviceClient.from("subscriptions").upsert({
        user_id: user.id,
        stripe_customer_id: stripeCustomerId,
        status: "inactive",
        updated_at: new Date().toISOString(),
      }, { onConflict: "user_id" });
    }

    // ── Action: create_checkout ──
    if (action === "create_checkout") {
      // Prevent duplicate active subscriptions (local DB check)
      if (sub?.status === "active" || sub?.status === "trialing") {
        return new Response(JSON.stringify({ error: "You already have an active subscription" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Double-check Stripe directly for non-terminal subscriptions (active, trialing, past_due, unpaid).
      // Catches edge cases where the DB status is stale but Stripe already has one —
      // including the trialing case (webhook query at status=active used to miss these).
      const existingSubs = await fetch(
        `https://api.stripe.com/v1/subscriptions?customer=${stripeCustomerId}&status=all&limit=20`,
        { headers: { Authorization: `Bearer ${STRIPE_SECRET_KEY}` } }
      );
      const existingSubsData = await existingSubs.json();
      const LIVE_STATUSES = new Set(["active", "trialing", "past_due", "unpaid"]);
      const liveSubs = (existingSubsData.data || []).filter((s: { status: string }) => LIVE_STATUSES.has(s.status));
      if (liveSubs.length > 0) {
        return new Response(JSON.stringify({ error: "You already have an active subscription" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Validate price_id against server-side allowlist
      const ALLOWED_PRICES = [
        Deno.env.get("STRIPE_PRICE_MONTHLY")!,
        Deno.env.get("STRIPE_PRICE_YEARLY")!,
      ];
      if (!price_id || !ALLOWED_PRICES.includes(price_id as string)) {
        return new Response(JSON.stringify({ error: "Invalid price" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const origin = ALLOWED_ORIGINS.includes(req.headers.get("Origin") || "")
        ? req.headers.get("Origin")!
        : ALLOWED_ORIGINS[0];

      // Idempotency key bucketed per hour: same user + same price within the hour
      // returns the same checkout session instead of creating a duplicate subscription.
      const hourBucket = Math.floor(Date.now() / (1000 * 60 * 60));
      const idempotencyKey = `checkout:${user.id}:${price_id}:${hourBucket}`;

      const session = await stripePost(STRIPE_SECRET_KEY, "checkout/sessions", {
        customer: stripeCustomerId,
        "line_items[0][price]": price_id as string,
        "line_items[0][quantity]": "1",
        mode: "subscription",
        success_url: `${origin}/app.html?subscription=success`,
        cancel_url: `${origin}/app.html?subscription=canceled`,
        allow_promotion_codes: "true",
        "subscription_data[trial_period_days]": "7",
      }, idempotencyKey);

      return new Response(JSON.stringify({ url: session.url }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ── Action: create_portal ──
    if (action === "create_portal") {
      const origin = ALLOWED_ORIGINS.includes(req.headers.get("Origin") || "")
        ? req.headers.get("Origin")!
        : ALLOWED_ORIGINS[0];

      const portalSession = await stripePost(STRIPE_SECRET_KEY, "billing_portal/sessions", {
        customer: stripeCustomerId,
        return_url: `${origin}/app.html`,
      });

      return new Response(JSON.stringify({ url: portalSession.url }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ error: "Invalid action" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  } catch (err) {
    console.error("stripe-checkout error:", err);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
