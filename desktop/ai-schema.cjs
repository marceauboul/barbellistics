// Workout extraction contract ported from the hosted parse-whiteboard function.
// Keep the existing exercise/set schema so local and hosted analytics agree.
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

module.exports = { SYSTEM_PROMPT, TOOL_DEFINITION };
