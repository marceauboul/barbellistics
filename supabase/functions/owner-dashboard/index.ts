import {
  createClient,
  type SupabaseClient,
} from "https://esm.sh/@supabase/supabase-js@2";

const ALLOWED_ORIGINS = new Set([
  "https://barbellistics.com",
  "https://www.barbellistics.com",
  "http://127.0.0.1:4173",
  "http://localhost:4173",
]);

type SubscriptionRow = {
  user_id: string;
  status: string;
  plan_type: "monthly" | "yearly" | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean | null;
};

type AuditSummary = {
  observed?: boolean;
  first_recorded_at?: string | null;
  counts?: Record<string, number>;
};

function corsHeaders(origin: string) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "600",
    "Vary": "Origin",
  };
}

function jsonResponse(
  origin: string,
  body: Record<string, unknown>,
  status = 200,
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders(origin),
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "private, no-store, max-age=0",
      "Pragma": "no-cache",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

async function listAllUsers(adminClient: SupabaseClient<any, any, any, any, any>) {
  const users = [];
  const perPage = 1000;
  const maxPages = 10;
  let truncated = false;

  for (let page = 1; page <= maxPages; page += 1) {
    const { data, error } = await adminClient.auth.admin.listUsers({ page, perPage });
    if (error) throw new Error("Could not read Auth users");
    users.push(...data.users);
    if (data.users.length < perPage) return { users, truncated };
    if (page === maxPages) truncated = true;
  }

  return { users, truncated };
}

async function listAllSubscriptions(adminClient: SupabaseClient<any, any, any, any, any>) {
  const subscriptions: SubscriptionRow[] = [];
  const pageSize = 1000;
  const maxPages = 10;

  for (let page = 0; page < maxPages; page += 1) {
    const from = page * pageSize;
    const { data, error } = await adminClient
      .from("subscriptions")
      .select("user_id, status, plan_type, current_period_end, cancel_at_period_end")
      .range(from, from + pageSize - 1);

    if (error) throw new Error("Could not read subscriptions");
    subscriptions.push(...((data || []) as SubscriptionRow[]));
    if (!data || data.length < pageSize) break;
  }

  return subscriptions;
}

async function anonymousClientLabel(ownerId: string, userId: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`barbellistics-owner:${ownerId}:${userId}`),
  );
  const suffix = Array.from(new Uint8Array(digest).slice(0, 4))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
  return `Client ${suffix}`;
}

function clientDisplayName(authUser: {
  user_metadata?: Record<string, unknown>;
}) {
  const metadata = authUser.user_metadata || {};
  const candidates = [metadata.full_name, metadata.name, metadata.display_name];
  for (const candidate of candidates) {
    if (typeof candidate !== "string") continue;
    const value = candidate.trim();
    if (value) return value.slice(0, 120);
  }
  return null;
}

function clientEmail(authUser: { email?: string }) {
  const value = authUser.email?.trim();
  return value ? value.slice(0, 254) : null;
}

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin") || "";

  if (!ALLOWED_ORIGINS.has(origin)) {
    return new Response("Forbidden", {
      status: 403,
      headers: {
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }
  if (req.method !== "POST") {
    return jsonResponse(origin, { error: "Method not allowed" }, 405);
  }

  const ownerId = Deno.env.get("OWNER_USER_ID")?.trim();
  if (!ownerId) {
    console.error("owner-dashboard: OWNER_USER_ID is not configured");
    return jsonResponse(origin, { error: "Owner console is not configured" }, 503);
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return jsonResponse(origin, { error: "Unauthorized" }, 401);
  }

  try {
    const userClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: { user }, error: userError } = await userClient.auth.getUser();

    if (userError || !user) {
      return jsonResponse(origin, { error: "Unauthorized" }, 401);
    }
    if (user.id !== ownerId) {
      console.warn("owner-dashboard: denied non-owner request");
      return jsonResponse(origin, { error: "Forbidden" }, 403);
    }

    let action = "dashboard";
    try {
      const body = await req.json();
      if (body && typeof body.action === "string") action = body.action;
    } catch {
      // An empty body keeps the backward-compatible dashboard action.
    }

    // The app uses this minimal response to decide whether to reveal its private
    // Clients navigation. No client or billing data is queried for non-owners or
    // during this access check.
    if (action === "access-check") {
      return jsonResponse(origin, {
        owner: true,
        read_only: true,
        contains_client_data: false,
      });
    }
    if (action !== "dashboard") {
      return jsonResponse(origin, { error: "Invalid action" }, 400);
    }

    // The privileged client is created only after the caller has been
    // authenticated and matched to the exact configured owner UUID.
    const adminClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { autoRefreshToken: false, persistSession: false } },
    );

    const [usersResult, subscriptions, auditResult] = await Promise.all([
      listAllUsers(adminClient),
      listAllSubscriptions(adminClient),
      adminClient.rpc("get_owner_dashboard_login_counts"),
    ]);

    const subscriptionByUser = new Map(
      subscriptions.map((subscription) => [subscription.user_id, subscription]),
    );

    let auditSummary: AuditSummary = {
      observed: false,
      first_recorded_at: null,
      counts: {},
    };
    if (auditResult.error) {
      console.warn("owner-dashboard: audit count helper unavailable");
    } else if (auditResult.data && typeof auditResult.data === "object") {
      auditSummary = auditResult.data as AuditSummary;
    }

    const clientUsers = usersResult.users
      .filter((authUser) => authUser.id !== ownerId)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    const clients = await Promise.all(clientUsers.map(async (authUser) => {
      const subscription = subscriptionByUser.get(authUser.id);
      const status = subscription?.status || "free";
      const recordedLoginCount = Number(auditSummary.counts?.[authUser.id] || 0);

      return {
        client_label: await anonymousClientLabel(ownerId, authUser.id),
        client_name: clientDisplayName(authUser),
        client_email: clientEmail(authUser),
        joined_at: authUser.created_at || null,
        last_sign_in_at: authUser.last_sign_in_at || null,
        recorded_login_count: Number.isFinite(recordedLoginCount) ? recordedLoginCount : 0,
        plan_type: subscription?.plan_type || null,
        status,
        current_period_end: subscription?.current_period_end || null,
        cancel_at_period_end: Boolean(subscription?.cancel_at_period_end),
      };
    }));

    const paying = clients.filter((clientAccount) => clientAccount.status === "active");
    const needsAttention = clients.filter((clientAccount) =>
      clientAccount.status === "past_due" || clientAccount.status === "unpaid"
    );

    return jsonResponse(origin, {
      generated_at: new Date().toISOString(),
      read_only: true,
      contains_limited_pii: true,
      truncated: usersResult.truncated,
      summary: {
        clients: clients.length,
        paying: paying.length,
        monthly: paying.filter((clientAccount) => clientAccount.plan_type === "monthly").length,
        yearly: paying.filter((clientAccount) => clientAccount.plan_type === "yearly").length,
        trials: clients.filter((clientAccount) => clientAccount.status === "trialing").length,
        needs_attention: needsAttention.length,
      },
      audit_logs: {
        observed: Boolean(auditSummary.observed),
        first_recorded_at: auditSummary.first_recorded_at || null,
      },
      clients,
    });
  } catch (error) {
    console.error(
      "owner-dashboard: failed to load owner account data",
      error instanceof Error ? error.message : "unknown error",
    );
    return jsonResponse(origin, { error: "Owner console unavailable" }, 500);
  }
});
