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

function jsonError(
  corsHeaders: Record<string, string>,
  status: number,
  code: string,
  message: string,
  detail?: string,
) {
  return new Response(
    JSON.stringify(detail ? { error: code, message, detail } : { error: code, message }),
    { status, headers: { ...corsHeaders, "Content-Type": "application/json" } },
  );
}

const SYSTEM_PROMPT = `You extract structured lifting/conditioning data from messy user input.

Input sources (any combination):
- Photos (whiteboards, gym boards, handwritten notes, phone screenshots of workout apps)
- Raw freeform text (scribbled notes, voice-transcription-style dumps, copy-paste from chat)

You must handle all formats: AMRAP, EMOM, For Time, 21-15-9, rounds, straight sets, drop sets, supersets, rep schemes with comma-separated weights, etc.

HARD RULES:
1. Return ONE tool call to \`record_workout\` with the extracted data. Do not return plain text.
2. Extract EVERY distinct exercise. Never skip.
3. Convert all formats to a concrete sets array:
   - "21-15-9 thrusters" → 3 sets (21, 15, 9 reps)
   - "5 rounds of 10 cleans" → 5 sets × 10 reps each
   - "EMOM 10: 5 pull-ups" → 10 sets × 5 reps
   - "3×10 @ 135" → 3 sets of 10 reps at 135
   - "5/5/5/3/3 @ 225,245,265,275,285" → 5 sets with the matching rep/weight pairs
   - AMRAP/for-time: estimate total reps done per exercise if user said so; else use rounds × reps prescribed
4. Weights: if user gives a weight for an exercise in comments, use it for all sets of that exercise (unless they specified per-set). If unknown, weight = 0.
5. Units: assume the provided default unit unless the user explicitly writes kg/lb/lbs/kilos.
6. Exercise names: use canonical form — "Back Squat", "Front Squat", "Clean", "Power Clean", "Clean and Jerk", "Snatch", "Deadlift", "Bench Press", "Overhead Press", "Push Press", "Push Jerk", "Pull Up", "Chin Up", "Push Up", "Thruster", "Wall Ball", "Box Jump", "Burpee", "Kettlebell Swing", "Toes to Bar", "Ring Row", "Muscle Up", "Double Under", "Row" (Concept2), "Run", "Bike", "Ski Erg", etc.
7. Equipment: one of "Barbell" | "Dumbbell" | "Kettlebell" | "Machine" | "Cable" | "Bodyweight" | "Band" | null
8. Scaling: if user says "scaled X to Y", use Y as the exercise name.
9. RPE: null unless explicitly stated.
10. If input is truly unparseable (blank photo, nonsense text), return an empty exercises array and explain in \`rawText\`.

QUALITY:
- Prefer fewer, correctly-grouped exercises over many fragmented ones.
- "3 rounds of A, B, C" → three exercises A, B, C each with 3 sets — NOT a single mashed-up entry.
- For cardio-only items in a WOD (e.g., "400m run"), include as exercise with reps = 0 and name reflecting distance when helpful (e.g., "Run 400m").`;

const TOOL_DEFINITION = {
  name: "record_workout",
  description: "Record the structured workout extracted from the user's input.",
  input_schema: {
    type: "object",
    properties: {
      exercises: {
        type: "array",
        description: "All distinct exercises found. Empty array if input is unparseable.",
        items: {
          type: "object",
          properties: {
            name: { type: "string", description: "Canonical exercise name, e.g. 'Back Squat'" },
            equipment: {
              type: "string",
              enum: ["Barbell", "Dumbbell", "Kettlebell", "Machine", "Cable", "Bodyweight", "Band"],
              description: "Primary equipment. Omit if not applicable.",
            },
            sets: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  reps: { type: "integer", minimum: 0 },
                  weight: { type: "number", minimum: 0 },
                  unit: { type: "string", enum: ["lb", "kg"] },
                  rpe: { type: "number", minimum: 1, maximum: 10, description: "Only include if user explicitly stated RPE." },
                },
                required: ["reps", "weight", "unit"],
              },
            },
          },
          required: ["name", "sets"],
        },
      },
      rawText: {
        type: "string",
        description: "One-sentence plain-English summary of what you extracted, or why nothing could be parsed.",
      },
      confidence: {
        type: "string",
        enum: ["high", "medium", "low"],
        description: "Your confidence in the extraction. 'low' if input was ambiguous/illegible.",
      },
    },
    required: ["exercises", "rawText", "confidence"],
  },
};

type ImagePayload = { data: string; media_type?: string };

function detectMediaType(data: string, fallback: string): string {
  // Magic-byte sniff from a base64 prefix (first few chars are enough)
  if (data.startsWith("/9j/")) return "image/jpeg";
  if (data.startsWith("iVBORw0KG")) return "image/png";
  if (data.startsWith("R0lGOD")) return "image/gif";
  if (data.startsWith("UklGR")) return "image/webp";
  return fallback;
}

function isPremiumSubscription(sub: { status?: string; current_period_end?: string | null } | null): boolean {
  if (!sub) return false;
  if (sub.status === "active" || sub.status === "trialing") return true;
  if (sub.status === "past_due" && sub.current_period_end) {
    return new Date(sub.current_period_end) > new Date();
  }
  return false;
}

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonError(corsHeaders, 405, "method_not_allowed", "Method not allowed");
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return jsonError(corsHeaders, 401, "unauthorized", "Missing authorization header");
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      console.error("Auth failed:", authError?.message);
      return jsonError(corsHeaders, 401, "unauthorized", "Your session has expired. Please sign in again.", authError?.message);
    }

    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!serviceRoleKey) {
      console.error("parse-whiteboard: SUPABASE_SERVICE_ROLE_KEY not set");
      return jsonError(corsHeaders, 500, "not_configured", "Subscription verification is not configured. Please contact support.");
    }
    const serviceClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      serviceRoleKey,
    );
    const { data: subscription, error: subError } = await serviceClient
      .from("subscriptions")
      .select("status, current_period_end")
      .eq("user_id", user.id)
      .maybeSingle();
    if (subError) {
      console.error("Subscription lookup failed:", subError.message);
      return jsonError(corsHeaders, 500, "subscription_check_failed", "Could not verify your subscription. Please try again.");
    }
    if (!isPremiumSubscription(subscription)) {
      return jsonError(corsHeaders, 403, "subscription_required", "AI parsing requires an active Pro subscription.");
    }

    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch {
      return jsonError(corsHeaders, 400, "bad_request", "Malformed request body");
    }

    const comments = typeof body.comments === "string" ? body.comments.trim() : "";
    const unit = body.unit === "kg" ? "kg" : "lb";

    // Accept legacy `image` (string) or new `images` (array)
    const rawImages: ImagePayload[] = Array.isArray(body.images)
      ? (body.images as unknown[])
          .filter((x): x is ImagePayload => !!x && typeof x === "object" && typeof (x as ImagePayload).data === "string")
      : typeof body.image === "string"
      ? [{ data: body.image }]
      : [];

    if (!rawImages.length && !comments) {
      return jsonError(corsHeaders, 400, "no_input", "Add a photo or describe the workout to parse.");
    }

    if (rawImages.length > 4) {
      return jsonError(corsHeaders, 400, "too_many_images", "Maximum 4 images per request.");
    }

    const MAX_IMAGE_BYTES = 7_000_000; // ~5MB raw → ~7MB base64
    for (const img of rawImages) {
      if (img.data.length > MAX_IMAGE_BYTES) {
        return jsonError(corsHeaders, 400, "image_too_large", "Image is too large — max 5MB per photo.");
      }
    }

    const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
    if (!apiKey) {
      return jsonError(corsHeaders, 500, "not_configured", "AI service is not configured. Please contact support.");
    }

    const userParts: Array<Record<string, unknown>> = [];
    for (const img of rawImages) {
      userParts.push({
        type: "image",
        source: {
          type: "base64",
          media_type: detectMediaType(img.data, img.media_type || "image/jpeg"),
          data: img.data,
        },
      });
    }

    const hasImage = rawImages.length > 0;
    const hasText = comments.length > 0;
    let intro: string;
    if (hasImage && hasText) {
      intro = `Parse this workout. The image(s) show the prescribed workout; the user's notes fill in what they actually did (weights, scaling, rounds completed).`;
    } else if (hasImage) {
      intro = `Parse this workout from the photo(s).`;
    } else {
      intro = `Parse this workout from the user's raw description.`;
    }

    let textPrompt = `${intro}\nDefault weight unit: ${unit}.`;
    if (hasText) textPrompt += `\n\nUser notes:\n"""\n${comments}\n"""`;
    userParts.push({ type: "text", text: textPrompt });

    // Hard 25s upstream timeout — leaves headroom for the client's 30s abort.
    const upstreamCtrl = new AbortController();
    const upstreamTimer = setTimeout(() => upstreamCtrl.abort(), 25_000);

    let claudeResp: Response;
    try {
      claudeResp = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
          // On a safety decline the API retries on a fallback model inside the same call.
          "anthropic-beta": "server-side-fallback-2026-07-01",
          "content-type": "application/json",
        },
        // Sonnet 5.5 rejects a forced tool_choice; the system prompt asks for record_workout (auto).
        // Low effort keeps thinking short for the 25s budget; thinking counts toward max_tokens.
        body: JSON.stringify({
          model: "claude-sonnet-5-5",
          max_tokens: 8000,
          output_config: { effort: "low" },
          fallbacks: "default",
          system: SYSTEM_PROMPT,
          tools: [TOOL_DEFINITION],
          messages: [{ role: "user", content: userParts }],
        }),
        signal: upstreamCtrl.signal,
      });
    } catch (err) {
      clearTimeout(upstreamTimer);
      const aborted = (err as Error).name === "AbortError";
      console.error("Claude fetch failed:", err);
      return jsonError(
        corsHeaders,
        aborted ? 504 : 502,
        aborted ? "ai_timeout" : "ai_unreachable",
        aborted ? "AI took too long to respond. Try again with less input." : "Could not reach AI service. Try again.",
      );
    }
    clearTimeout(upstreamTimer);

    if (!claudeResp.ok) {
      const errText = await claudeResp.text().catch(() => "");
      console.error("Claude API error:", claudeResp.status, errText);
      if (claudeResp.status === 429) {
        return jsonError(corsHeaders, 429, "rate_limited", "AI is busy right now. Please try again in a moment.");
      }
      if (claudeResp.status === 400) {
        return jsonError(corsHeaders, 400, "bad_image", "The image couldn't be read by the AI. Try a clearer photo.", errText.slice(0, 200));
      }
      return jsonError(corsHeaders, 502, "ai_error", "AI parsing failed. Please try again.", `status=${claudeResp.status}`);
    }

    const claudeData = await claudeResp.json();
    if (claudeData.stop_reason === "refusal") {
      console.error("parse-whiteboard: model declined", JSON.stringify(claudeData.stop_details ?? null).slice(0, 300));
      return jsonError(corsHeaders, 422, "ai_declined", "The AI declined to read this input. Try a different photo or description.");
    }
    const toolUse = (claudeData.content || []).find(
      (b: { type: string; name?: string }) => b.type === "tool_use" && b.name === "record_workout",
    );

    if (!toolUse || typeof toolUse.input !== "object") {
      console.error("parse-whiteboard: no tool_use block in response", JSON.stringify(claudeData).slice(0, 500));
      return jsonError(corsHeaders, 502, "ai_bad_response", "AI returned an unexpected response. Please try again.");
    }

    const parsed = toolUse.input as {
      exercises?: unknown;
      rawText?: unknown;
      confidence?: unknown;
    };

    // Minimal shape normalization — the tool schema already enforces most of this.
    const exercises = Array.isArray(parsed.exercises)
      ? parsed.exercises.map((ex) => {
          const e = ex as Record<string, unknown>;
          const sets = Array.isArray(e.sets) ? e.sets.map((s) => {
            const ss = s as Record<string, unknown>;
            return {
              reps: Number(ss.reps) || 0,
              weight: Number(ss.weight) || 0,
              unit: ss.unit === "kg" ? "kg" : "lb",
              rpe: ss.rpe == null ? null : Number(ss.rpe),
            };
          }) : [];
          return {
            name: typeof e.name === "string" ? e.name.trim() : "",
            equipment: typeof e.equipment === "string" ? e.equipment : null,
            sets,
          };
        }).filter((e) => e.name)
      : [];

    return new Response(
      JSON.stringify({
        exercises,
        rawText: typeof parsed.rawText === "string" ? parsed.rawText : "",
        confidence: ["high", "medium", "low"].includes(parsed.confidence as string)
          ? (parsed.confidence as string)
          : "medium",
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    console.error("parse-whiteboard error:", err);
    return jsonError(corsHeaders, 500, "internal_error", "Something went wrong. Please try again.");
  }
});
