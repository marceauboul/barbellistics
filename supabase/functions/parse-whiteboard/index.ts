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

const SYSTEM_PROMPT = `You are a fitness workout parser. You will receive a photo of a gym whiteboard (CrossFit WOD, HIIT session, or similar) and optionally user comments with personal details (weights used, modifications, scaling).

Your job is to extract the exercises into a structured JSON format.

Rules:
1. Identify each distinct exercise from the whiteboard
2. Use the user's comments to fill in specific weights, reps, or modifications they mention
3. If the user says they "scaled" an exercise (e.g., "scaled pull-ups to ring rows"), use the scaled version as the exercise name
4. For AMRAP/EMOM/For Time formats, convert to sets × reps structure:
   - "21-15-9" = 3 sets (21 reps, 15 reps, 9 reps)
   - "5 rounds of 10 thrusters" = 5 sets × 10 reps
   - "EMOM 10: 5 cleans" = 10 sets × 5 reps
5. If weight is not specified by the user or on the board, use 0
6. Use standard exercise names (e.g., "Back Squat" not "squats", "Pull Up" not "pull-ups")
7. For bodyweight exercises, set weight to 0
8. Equipment should be one of: Barbell, Dumbbell, Kettlebell, Machine, Cable, Bodyweight, Band, or null
9. RPE is rarely on whiteboards — set to null unless explicitly stated

Respond with ONLY valid JSON in this exact format (no markdown, no explanation):
{
  "exercises": [
    {
      "name": "Back Squat",
      "equipment": "Barbell",
      "sets": [
        { "reps": 10, "weight": 135, "unit": "lb", "rpe": null }
      ]
    }
  ],
  "rawText": "Brief description of what you read from the whiteboard"
}`;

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

    // Verify the user's JWT
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } }
    );
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      console.error("Auth failed:", authError?.message);
      return new Response(JSON.stringify({ error: "Unauthorized", detail: authError?.message || "No user" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json();
    const { image, comments, unit } = body;

    // Reject oversized images to prevent DoS / excessive API costs (~5MB base64 limit)
    if (image && image.length > 7_000_000) {
      return new Response(JSON.stringify({ error: "Image too large (max 5MB)" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!image && !comments?.trim()) {
      return new Response(JSON.stringify({ error: "Missing image or comments" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
    if (!apiKey) {
      return new Response(JSON.stringify({ error: "AI service not configured" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Build user message with optional image + text
    const userParts: Array<Record<string, unknown>> = [];
    if (image) {
      userParts.push({
        type: "image",
        source: {
          type: "base64",
          media_type: "image/jpeg",
          data: image,
        },
      });
    }

    let textPrompt = `Parse this whiteboard photo into structured exercise data. Use ${unit || "lb"} as the weight unit.`;
    if (comments && comments.trim()) {
      textPrompt += `\n\nUser's notes about their workout:\n${comments.trim()}`;
    }
    userParts.push({ type: "text", text: textPrompt });

    // Call Claude API
    const claudeResp = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-6",
        max_tokens: 2048,
        system: SYSTEM_PROMPT,
        messages: [
          {
            role: "user",
            content: userParts,
          },
        ],
      }),
    });

    if (!claudeResp.ok) {
      const errText = await claudeResp.text();
      console.error("Claude API error:", claudeResp.status, errText);
      return new Response(JSON.stringify({ error: "AI parsing failed", details: claudeResp.status }), {
        status: 502,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const claudeData = await claudeResp.json();
    const textBlock = claudeData.content?.find((b: { type: string }) => b.type === "text");
    if (!textBlock?.text) {
      return new Response(JSON.stringify({ error: "Empty AI response" }), {
        status: 502,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Parse the JSON response from Claude
    let parsed;
    try {
      parsed = JSON.parse(textBlock.text);
    } catch {
      // Try extracting JSON from markdown code block
      const jsonMatch = textBlock.text.match(/```(?:json)?\s*([\s\S]*?)```/);
      if (jsonMatch) {
        parsed = JSON.parse(jsonMatch[1].trim());
      } else {
        console.error("parse-whiteboard: unparseable Claude response");
        return new Response(JSON.stringify({ error: "Could not parse AI response" }), {
          status: 502,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    return new Response(JSON.stringify(parsed), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  } catch (err) {
    console.error("parse-whiteboard error:", err);
    return new Response(JSON.stringify({ error: "Internal error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
