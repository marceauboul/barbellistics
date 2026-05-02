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

const ALLOWED_SERVICES: Record<string, { baseUrl: string; authHeader: (key: string) => Record<string, string> }> = {
  liftosaur: {
    baseUrl: "https://www.liftosaur.com/api/v1",
    authHeader: (key) => ({ Authorization: `Bearer ${key}` }),
  },
  hevy: {
    baseUrl: "https://api.hevyapp.com/v1",
    authHeader: (key) => ({ "api-key": key }),
  },
};

// Only these endpoints are allowed without an API key when public: true
const PUBLIC_ENDPOINTS: Record<string, string[]> = {
  liftosaur: ["/exercises"],
  hevy: [],
};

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
      console.error("proxy-api: CREDENTIALS_ENCRYPTION_KEY not set");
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

    const { service, endpoint, method = "GET", body, public: isPublic, action } = await req.json();

    if (!service || !ALLOWED_SERVICES[service]) {
      return new Response(
        JSON.stringify({ error: "Invalid service. Use 'liftosaur' or 'hevy'." }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // ── Delete credentials action ──
    if (action === "delete_credentials") {
      const { error: deleteError } = await serviceClient.rpc("delete_encrypted_secret", {
        p_user_id: user.id,
        p_service: service,
      });
      if (deleteError) {
        console.error("proxy-api delete_encrypted_secret error:", deleteError);
      }
      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ── Store credentials action ──
    if (action === "store_credentials") {
      const apiKey = body?.api_key;
      if (!apiKey || typeof apiKey !== "string") {
        return new Response(
          JSON.stringify({ error: "Missing or invalid api_key" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      // Store encrypted secret via service_role
      const { error: secretError } = await serviceClient.rpc("store_encrypted_secret", {
        p_user_id: user.id,
        p_service: service,
        p_secrets: JSON.stringify({ api_key: apiKey }),
        p_key: ENC_KEY,
      });
      if (secretError) {
        console.error("proxy-api store_encrypted_secret error:", secretError);
        return new Response(JSON.stringify({ error: "Failed to store credentials" }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Store non-sensitive connection metadata (user-readable)
      const { error: upsertError } = await supabase
        .from("connected_services")
        .upsert(
          {
            user_id: user.id,
            service,
            credentials: { connected: true },
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,service" }
        );
      if (upsertError) {
        console.error("proxy-api metadata upsert error:", upsertError);
      }

      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!endpoint) {
      return new Response(JSON.stringify({ error: "Missing endpoint" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Validate endpoint to prevent SSRF — must start with / and resolve within baseUrl
    if (!endpoint.startsWith("/")) {
      return new Response(
        JSON.stringify({ error: "Endpoint must start with /" }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const config = ALLOWED_SERVICES[service];
    // Strip leading slash so new URL() resolves relative to baseUrl path, not origin root
    const relEndpoint = endpoint.startsWith("/") ? endpoint.slice(1) : endpoint;
    const resolved = new URL(relEndpoint, config.baseUrl + "/");
    if (!resolved.href.startsWith(config.baseUrl)) {
      return new Response(
        JSON.stringify({ error: "Invalid endpoint" }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }
    const url = resolved.href;

    let authHeaders: Record<string, string> = {};

    // Only allow public (no API key) requests for specific whitelisted endpoints
    const allowedPublic = PUBLIC_ENDPOINTS[service] || [];
    const isPublicAllowed = isPublic && allowedPublic.some((p) => endpoint.startsWith(p));

    if (!isPublicAllowed) {
      // Fetch user's API key from encrypted service_secrets
      const { data: decryptedRow, error: decryptError } = await serviceClient.rpc(
        "get_decrypted_secret",
        { p_user_id: user.id, p_service: service, p_key: ENC_KEY }
      );

      if (decryptError || !decryptedRow) {
        return new Response(
          JSON.stringify({ error: `${service} not connected. Add your API key first.` }),
          {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      const secrets = JSON.parse(decryptedRow);
      const apiKey = secrets.api_key;
      if (!apiKey) {
        return new Response(
          JSON.stringify({ error: `No API key found for ${service}` }),
          {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      authHeaders = config.authHeader(apiKey);
    }

    const fetchOpts: RequestInit = {
      method,
      headers: {
        ...authHeaders,
        "Content-Type": "application/json",
      },
    };

    if (body && method !== "GET") {
      fetchOpts.body = JSON.stringify(body);
    }

    const upstream = await fetch(url, fetchOpts);
    const data = await upstream.text();

    return new Response(data, {
      status: upstream.status,
      headers: {
        ...corsHeaders,
        "Content-Type": upstream.headers.get("Content-Type") || "application/json",
      },
    });
  } catch (err) {
    console.error("proxy-api error:", err);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
