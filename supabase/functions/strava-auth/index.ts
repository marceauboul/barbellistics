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

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } }
    );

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

    // For initial setup, client_id and client_secret are passed to store them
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
      const { error: upsertError } = await supabase
        .from("connected_services")
        .upsert(
          {
            user_id: user.id,
            service: "strava",
            credentials: { client_id, client_secret },
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,service" }
        );
      if (upsertError) {
        console.error("strava-auth upsert error:", upsertError);
        return new Response(JSON.stringify({ error: "Failed to store credentials" }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Fetch stored Strava credentials
    const { data: service, error: serviceError } = await supabase
      .from("connected_services")
      .select("credentials")
      .eq("user_id", user.id)
      .eq("service", "strava")
      .single();

    if (serviceError || !service) {
      return new Response(
        JSON.stringify({ error: "Strava not connected. Store credentials first." }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const creds = service.credentials;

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

    // Save updated tokens to connected_services
    const updatedCreds = {
      ...creds,
      access_token: tokenData.access_token,
      refresh_token: tokenData.refresh_token,
      expires_at: tokenData.expires_at,
      athlete: tokenData.athlete || creds.athlete,
    };

    await supabase
      .from("connected_services")
      .upsert(
        {
          user_id: user.id,
          service: "strava",
          credentials: updatedCreds,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,service" }
      );

    // Return only safe data to frontend (no client_secret)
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
