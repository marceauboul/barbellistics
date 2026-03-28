import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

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

Deno.serve(async (req) => {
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

    // Validate endpoint to prevent SSRF — must start with /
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
    const url = `${config.baseUrl}${endpoint}`;

    let authHeaders: Record<string, string> = {};

    if (!isPublic) {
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
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
