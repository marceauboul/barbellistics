import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// Strava Webhook — handles subscription validation & deauthorization events.
// verify_jwt: false — Strava sends requests directly (no Supabase JWT).

type DeauthVerificationResult = "confirmed_revoked" | "still_authorized" | "unknown";

async function verifyStravaDeauthorization(
  serviceClient: any,
  userId: string,
  encKey: string | undefined,
): Promise<DeauthVerificationResult> {
  if (!encKey) {
    console.error("strava-webhook: CREDENTIALS_ENCRYPTION_KEY not set; refusing destructive cleanup");
    return "unknown";
  }

  let secrets: { access_token?: string; refresh_token?: string };
  try {
    const { data: secretsRaw, error } = await serviceClient.rpc("get_decrypted_secret", {
      p_user_id: userId,
      p_service: "strava",
      p_key: encKey,
    });
    if (error || !secretsRaw) {
      console.warn("strava-webhook: could not read stored Strava secrets; refusing cleanup", error);
      return "unknown";
    }
    secrets = JSON.parse(secretsRaw);
  } catch (err) {
    console.warn("strava-webhook: failed to parse stored Strava secrets; refusing cleanup", err);
    return "unknown";
  }

  if (secrets.access_token) {
    try {
      const check = await fetch("https://www.strava.com/api/v3/athlete", {
        headers: { Authorization: `Bearer ${secrets.access_token}` },
      });
      if (check.ok) return "still_authorized";
      if (![401, 403].includes(check.status)) {
        console.warn("strava-webhook: Strava token check was inconclusive; refusing cleanup", check.status);
        return "unknown";
      }
    } catch (err) {
      console.warn("strava-webhook: Strava token check failed; refusing cleanup", err);
      return "unknown";
    }
  }

  const STRAVA_CID = Deno.env.get("STRAVA_CLIENT_ID");
  const STRAVA_CSECRET = Deno.env.get("STRAVA_CLIENT_SECRET");
  if (!secrets.refresh_token || !STRAVA_CID || !STRAVA_CSECRET) {
    console.warn("strava-webhook: cannot refresh Strava token to confirm deauth; refusing cleanup");
    return "unknown";
  }

  try {
    const refreshRes = await fetch("https://www.strava.com/oauth/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: STRAVA_CID,
        client_secret: STRAVA_CSECRET,
        refresh_token: secrets.refresh_token,
        grant_type: "refresh_token",
      }),
    });

    if (refreshRes.ok) {
      const tokenData = await refreshRes.json();
      await serviceClient.rpc("store_encrypted_secret", {
        p_user_id: userId,
        p_service: "strava",
        p_secrets: JSON.stringify({
          access_token: tokenData.access_token,
          refresh_token: tokenData.refresh_token,
        }),
        p_key: encKey,
      });
      return "still_authorized";
    }

    const refreshText = await refreshRes.text().catch(() => "");
    let refreshError = "";
    let refreshErrorIsRevoked = false;
    try {
      const parsed = JSON.parse(refreshText);
      refreshError = String(parsed.error || parsed.message || parsed.errors?.[0]?.code || "");
      refreshErrorIsRevoked = parsed.error === "invalid_grant" ||
        (parsed.errors || []).some((e: { resource?: string; field?: string; code?: string }) =>
          /refresh/i.test(String(e.resource || e.field || "")) &&
          /invalid|revoked/i.test(String(e.code || ""))
        );
    } catch {
      refreshError = refreshText;
    }

    if ([400, 401, 403].includes(refreshRes.status) && (refreshErrorIsRevoked || /invalid_grant|revoked/i.test(refreshError))) {
      return "confirmed_revoked";
    }

    console.warn("strava-webhook: Strava refresh check was inconclusive; refusing cleanup", refreshRes.status, refreshError.slice(0, 120));
    return "unknown";
  } catch (err) {
    console.warn("strava-webhook: Strava refresh check failed; refusing cleanup", err);
    return "unknown";
  }
}

// Individual activity deletion. Strava fires object_type=activity,
// aspect_type=delete when a user deletes an activity. We mirror that locally so
// workouts removed on Strava disappear from Barbellistics without a full resync.
// Blast radius is a single row (the matching activity), and a resync can always
// restore it, so — unlike deauth — this does not need token-based verification.
async function handleStravaActivityDelete(event: {
  owner_id?: number;
  object_id?: number | string;
}): Promise<void> {
  const athleteId = event.owner_id;
  const activityId = event.object_id;
  if (!athleteId || activityId == null) return;

  const serviceClient = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  // Map Strava athlete id -> Barbellistics user via connected_services.credentials.athlete.id
  const { data: rows, error: findError } = await serviceClient
    .from("connected_services")
    .select("user_id, credentials")
    .eq("service", "strava");

  if (findError) {
    console.error("strava-webhook: error querying connected_services for activity delete:", findError);
    return;
  }

  const matched = (rows || []).find(
    (r: { credentials: { athlete?: { id?: number } } }) =>
      r.credentials?.athlete?.id === athleteId ||
      r.credentials?.athlete?.id === Number(athleteId),
  );

  if (!matched) {
    console.log(`strava-webhook: activity delete for unknown athlete ...${String(athleteId).slice(-6)}, skipping`);
    return;
  }

  // workouts.source_id for Strava rows is always the activity id as a string.
  const { error: deleteError, count } = await serviceClient
    .from("workouts")
    .delete({ count: "exact" })
    .eq("user_id", matched.user_id)
    .eq("source", "strava")
    .eq("source_id", String(activityId));

  if (deleteError) {
    console.error("strava-webhook: error deleting workout for activity delete:", deleteError);
    return;
  }
  console.log(`strava-webhook: activity delete removed ${count ?? 0} workout(s) for activity ${activityId}, user ...${String(matched.user_id).slice(-8)}`);
}

Deno.serve(async (req) => {
  // ── GET: Strava webhook subscription validation ──
  // Strava sends: GET ?hub.mode=subscribe&hub.challenge=xxx&hub.verify_token=yyy
  if (req.method === "GET") {
    const url = new URL(req.url);
    const mode = url.searchParams.get("hub.mode");
    const challenge = url.searchParams.get("hub.challenge");
    const verifyToken = url.searchParams.get("hub.verify_token");

    const expectedToken = Deno.env.get("STRAVA_WEBHOOK_VERIFY_TOKEN");
    if (mode === "subscribe" && verifyToken === expectedToken && challenge) {
      return new Response(JSON.stringify({ "hub.challenge": challenge }), {
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response("Forbidden", { status: 403 });
  }

  // ── POST: Strava event notifications ──
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  try {
    const event = await req.json();

    // Strava deauthorization: object_type=athlete, aspect_type=update, updates.authorized=false
    // OR: event_type=deauthorize (older format)
    const isDeauth =
      (event.object_type === "athlete" &&
        event.aspect_type === "update" &&
        event.updates?.authorized === "false") ||
      event.event_type === "deauthorize";

    if (!isDeauth) {
      // Propagate individual activity deletions; acknowledge everything else
      // (activity create/update) — we don't need those.
      if (event.object_type === "activity" && event.aspect_type === "delete" && event.object_id != null) {
        await handleStravaActivityDelete(event);
      }
      return new Response("OK", { status: 200 });
    }

    const athleteId = event.owner_id || event.object_id;
    if (!athleteId) {
      console.error("strava-webhook: deauth event missing athlete ID");
      return new Response("OK", { status: 200 });
    }

    console.log(`strava-webhook: processing deauthorization for athlete ${String(athleteId).slice(-6)}`);

    // Service-role client to access all tables
    const serviceClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );
    const ENC_KEY = Deno.env.get("CREDENTIALS_ENCRYPTION_KEY");

    // Find the user by their Strava athlete ID stored in connected_services.credentials.athlete.id
    const { data: rows, error: findError } = await serviceClient
      .from("connected_services")
      .select("user_id, credentials")
      .eq("service", "strava");

    if (findError) {
      console.error("strava-webhook: error querying connected_services:", findError);
      return new Response("OK", { status: 200 });
    }

    // Match athlete ID from credentials JSONB
    const matched = (rows || []).find(
      (r: { credentials: { athlete?: { id?: number } } }) =>
        r.credentials?.athlete?.id === athleteId ||
        r.credentials?.athlete?.id === Number(athleteId)
    );

    if (!matched) {
      console.log(`strava-webhook: no user found for athlete ${String(athleteId).slice(-6)}, skipping`);
      return new Response("OK", { status: 200 });
    }

    const userId = matched.user_id;

    // Strava POST webhooks are unsigned. Treat any inconclusive verification as
    // non-destructive: stale Strava data is safer than attacker-triggered deletion.
    const deauthStatus = await verifyStravaDeauthorization(serviceClient, userId, ENC_KEY);
    if (deauthStatus === "still_authorized") {
      console.warn(`strava-webhook: deauth for athlete ${athleteId} but token still valid — ignoring`);
      return new Response("OK", { status: 200 });
    }
    if (deauthStatus !== "confirmed_revoked") {
      console.warn(`strava-webhook: could not confirm deauth for athlete ${athleteId} — ignoring`);
      return new Response("OK", { status: 200 });
    }

    console.log(`strava-webhook: confirmed deauth, cleaning up for user ${userId.slice(-8)}`);

    // 1. Delete encrypted secrets
    if (ENC_KEY) {
      await serviceClient.rpc("delete_encrypted_secret", {
        p_user_id: userId,
        p_service: "strava",
      });
    }

    // 2. Delete connected_services entry
    await serviceClient
      .from("connected_services")
      .delete()
      .eq("user_id", userId)
      .eq("service", "strava");

    // 3. Delete all Strava-sourced workouts for this user
    const { error: deleteWorkoutsError } = await serviceClient
      .from("workouts")
      .delete()
      .eq("user_id", userId)
      .eq("source", "strava");

    if (deleteWorkoutsError) {
      console.error("strava-webhook: error deleting workouts:", deleteWorkoutsError);
    }

    console.log(`strava-webhook: successfully cleaned up Strava data for user ...${userId.slice(-8)}`);
    return new Response("OK", { status: 200 });
  } catch (err) {
    console.error("strava-webhook error:", err);
    // Always return 200 to prevent Strava from retrying indefinitely
    return new Response("OK", { status: 200 });
  }
});
