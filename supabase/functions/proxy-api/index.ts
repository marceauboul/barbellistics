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

    const { service, endpoint, method = "GET", body, public: isPublic } = await req.json();

    if (!service || !ALLOWED_SERVICES[service]) {
      return new Response(
        JSON.stringify({ error: "Invalid service. Use 'liftosaur' or 'hevy'." }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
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
      // Fetch user's API key from connected_services
      const { data: svc, error: svcError } = await supabase
        .from("connected_services")
        .select("credentials")
        .eq("user_id", user.id)
        .eq("service", service)
        .single();

      if (svcError || !svc) {
        return new Response(
          JSON.stringify({ error: `${service} not connected. Add your API key first.` }),
          {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      const apiKey = svc.credentials.api_key;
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
