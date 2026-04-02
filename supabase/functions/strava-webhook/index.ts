import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// Strava Webhook — handles subscription validation & deauthorization events.
// verify_jwt: false — Strava sends requests directly (no Supabase JWT).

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
    console.log("strava-webhook event:", JSON.stringify(event));

    // Strava deauthorization: object_type=athlete, aspect_type=update, updates.authorized=false
    // OR: event_type=deauthorize (older format)
    const isDeauth =
      (event.object_type === "athlete" &&
        event.aspect_type === "update" &&
        event.updates?.authorized === "false") ||
      event.event_type === "deauthorize";

    if (!isDeauth) {
      // Acknowledge non-deauth events (activity create/update/delete) — we don't need them
      return new Response("OK", { status: 200 });
    }

    const athleteId = event.owner_id || event.object_id;
    if (!athleteId) {
      console.error("strava-webhook: deauth event missing athlete ID");
      return new Response("OK", { status: 200 });
    }

    console.log(`strava-webhook: processing deauthorization for athlete ${athleteId}`);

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
      console.log(`strava-webhook: no user found for athlete ${athleteId}, skipping`);
      return new Response("OK", { status: 200 });
    }

    const userId = matched.user_id;
    console.log(`strava-webhook: deleting Strava data for user ${userId}`);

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

    console.log(`strava-webhook: successfully cleaned up Strava data for user ${userId}`);
    return new Response("OK", { status: 200 });
  } catch (err) {
    console.error("strava-webhook error:", err);
    // Always return 200 to prevent Strava from retrying indefinitely
    return new Response("OK", { status: 200 });
  }
});
