import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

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
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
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
      console.error("Failed to parse request body:", parseErr.message);
      return new Response(
        JSON.stringify({ error: "Invalid JSON body" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    const { code, grant_type, refresh_token, client_id, client_secret, redirect_uri } = reqBody;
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

    // ── Store credentials (initial setup) ──
    if (grant_type === "store_credentials") {
      if (!client_id || !client_secret) {
        return new Response(
          JSON.stringify({ error: "Missing client_id or client_secret" }),
          {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      // Store encrypted secrets via service_role
      const { error: secretError } = await serviceClient.rpc("store_encrypted_secret", {
        p_user_id: user.id,
        p_service: "strava",
        p_secrets: JSON.stringify({ client_id, client_secret }),
        p_key: ENC_KEY,
      });
      if (secretError) {
        console.error("strava-auth store_encrypted_secret error:", secretError);
        return new Response(JSON.stringify({ error: "Failed to store credentials" }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Store non-sensitive metadata in connected_services (user-readable)
      const { error: upsertError } = await supabase
        .from("connected_services")
        .upsert(
          {
            user_id: user.id,
            service: "strava",
            credentials: { client_id },
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,service" }
        );
      if (upsertError) {
        console.error("strava-auth metadata upsert error:", upsertError);
        return new Response(JSON.stringify({ error: "Failed to store credentials" }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ── Fetch encrypted Strava secrets ──
    const { data: decryptedRow, error: decryptError } = await serviceClient.rpc(
      "get_decrypted_secret",
      { p_user_id: user.id, p_service: "strava", p_key: ENC_KEY }
    );

    if (decryptError || !decryptedRow) {
      console.error("strava-auth decrypt error:", decryptError);
      return new Response(
        JSON.stringify({ error: "Strava not connected. Store credentials first." }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const creds = JSON.parse(decryptedRow);

    // Build token exchange request
    const tokenBody: Record<string, string> = {
      client_id: creds.client_id,
      client_secret: creds.client_secret,
    };

    if (grant_type === "authorization_code") {
      tokenBody.code = code;
      tokenBody.grant_type = "authorization_code";
      if (redirect_uri) tokenBody.redirect_uri = redirect_uri;
    } else if (grant_type === "refresh_token") {
      tokenBody.refresh_token = refresh_token || creds.refresh_token;
      tokenBody.grant_type = "refresh_token";
    } else {
      return new Response(JSON.stringify({ error: "Invalid grant_type" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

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

    // Save updated tokens: encrypted secrets + non-sensitive metadata
    const updatedSecrets = {
      ...creds,
      access_token: tokenData.access_token,
      refresh_token: tokenData.refresh_token,
    };
    await serviceClient.rpc("store_encrypted_secret", {
      p_user_id: user.id,
      p_service: "strava",
      p_secrets: JSON.stringify(updatedSecrets),
      p_key: ENC_KEY,
    });

    await supabase
      .from("connected_services")
      .upsert(
        {
          user_id: user.id,
          service: "strava",
          credentials: {
            client_id: creds.client_id,
            expires_at: tokenData.expires_at,
            athlete: tokenData.athlete || creds.athlete,
          },
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,service" }
      );

    // Return only safe data to frontend (no client_secret, no refresh_token)
    return new Response(
      JSON.stringify({
        access_token: tokenData.access_token,
        expires_at: tokenData.expires_at,
        athlete: tokenData.athlete || creds.athlete,
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (err) {
    console.error("strava-auth error:", err);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
