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
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Missing authorization" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // User-scoped client (for auth + connected_services metadata)
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } }
    );

    // Service-role client (for encrypted service_secrets table)
    const serviceClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );
    const ENC_KEY = Deno.env.get("CREDENTIALS_ENCRYPTION_KEY");
    if (!ENC_KEY) {
      console.error("strava-auth: CREDENTIALS_ENCRYPTION_KEY not set");
      return new Response(JSON.stringify({ error: "Server misconfigured" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Shared Strava app credentials from environment
    const STRAVA_CID = Deno.env.get("STRAVA_CLIENT_ID");
    const STRAVA_CSECRET = Deno.env.get("STRAVA_CLIENT_SECRET");
    if (!STRAVA_CID || !STRAVA_CSECRET) {
      console.error("strava-auth: STRAVA_CLIENT_ID or STRAVA_CLIENT_SECRET not set");
      return new Response(JSON.stringify({ error: "Server misconfigured" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();
    if (userError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let reqBody: Record<string, unknown>;
    try {
      reqBody = await req.json();
    } catch (parseErr) {
      console.error(
        "Failed to parse request body:",
        parseErr instanceof Error ? parseErr.message : parseErr
      );
      return new Response(
        JSON.stringify({ error: "Invalid JSON body" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    const { code, grant_type, redirect_uri } = reqBody;
    console.log("strava-auth called with grant_type:", grant_type);

    // ── Delete credentials ──
    if (grant_type === "delete_credentials") {
      const { error: deleteError } = await serviceClient.rpc("delete_encrypted_secret", {
        p_user_id: user.id,
        p_service: "strava",
      });
      if (deleteError) {
        console.error("strava-auth delete_encrypted_secret error:", deleteError);
      }
      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ── Authorization code exchange (initial connect) ──
    if (grant_type === "authorization_code") {
      if (!code) {
        return new Response(JSON.stringify({ error: "Missing authorization code" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const tokenBody: Record<string, string> = {
        client_id: STRAVA_CID,
        client_secret: STRAVA_CSECRET,
        code: code as string,
        grant_type: "authorization_code",
      };
      if (redirect_uri) tokenBody.redirect_uri = redirect_uri as string;

      const tokenRes = await fetch("https://www.strava.com/oauth/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(tokenBody),
      });

      const tokenData = await tokenRes.json();

      if (!tokenRes.ok) {
        return new Response(JSON.stringify({ error: tokenData }), {
          status: tokenRes.status,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Store only tokens (no client credentials) encrypted per-user
      await serviceClient.rpc("store_encrypted_secret", {
        p_user_id: user.id,
        p_service: "strava",
        p_secrets: JSON.stringify({
          access_token: tokenData.access_token,
          refresh_token: tokenData.refresh_token,
        }),
        p_key: ENC_KEY,
      });

      // Store non-sensitive metadata in connected_services (user-readable)
      await supabase
        .from("connected_services")
        .upsert(
          {
            user_id: user.id,
            service: "strava",
            credentials: {
              expires_at: tokenData.expires_at,
              athlete: tokenData.athlete,
            },
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,service" }
        );

      return new Response(
        JSON.stringify({
          access_token: tokenData.access_token,
          expires_at: tokenData.expires_at,
          athlete: tokenData.athlete,
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // ── Refresh token ──
    if (grant_type === "refresh_token") {
      // Fetch stored refresh_token from encrypted secrets
      const { data: decryptedRow, error: decryptError } = await serviceClient.rpc(
        "get_decrypted_secret",
        { p_user_id: user.id, p_service: "strava", p_key: ENC_KEY }
      );

      if (decryptError || !decryptedRow) {
        console.error("strava-auth decrypt error:", decryptError);
        return new Response(
          JSON.stringify({ error: "Strava not connected", reauth: true }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const creds = JSON.parse(decryptedRow);

      if (!creds.refresh_token) {
        return new Response(
          JSON.stringify({ error: "No refresh token found", reauth: true }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const tokenRes = await fetch("https://www.strava.com/oauth/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client_id: STRAVA_CID,
          client_secret: STRAVA_CSECRET,
          refresh_token: creds.refresh_token,
          grant_type: "refresh_token",
        }),
      });

      const tokenData = await tokenRes.json();

      if (!tokenRes.ok) {
        console.error("strava-auth refresh failed:", tokenData);
        return new Response(
          JSON.stringify({ error: "Token refresh failed", reauth: true }),
          { status: tokenRes.status, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      // Update stored tokens
      await serviceClient.rpc("store_encrypted_secret", {
        p_user_id: user.id,
        p_service: "strava",
        p_secrets: JSON.stringify({
          access_token: tokenData.access_token,
          refresh_token: tokenData.refresh_token,
        }),
        p_key: ENC_KEY,
      });

      // Fetch existing athlete info to preserve it
      const { data: existing } = await supabase
        .from("connected_services")
        .select("credentials")
        .eq("user_id", user.id)
        .eq("service", "strava")
        .maybeSingle();

      const existingAthlete = existing?.credentials?.athlete;

      await supabase
        .from("connected_services")
        .upsert(
          {
            user_id: user.id,
            service: "strava",
            credentials: {
              expires_at: tokenData.expires_at,
              athlete: tokenData.athlete || existingAthlete,
            },
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,service" }
        );

      return new Response(
        JSON.stringify({
          access_token: tokenData.access_token,
          expires_at: tokenData.expires_at,
          athlete: tokenData.athlete || existingAthlete,
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    return new Response(JSON.stringify({ error: "Invalid grant_type" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("strava-auth error:", err);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
