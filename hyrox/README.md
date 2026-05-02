# Cindy's Hyrox — Mini App

Single-page training app, custom-built for Cindy's first Hyrox attempt
(mid-August 2026). Repeating one-week schedule (3 lifts + 2 runs),
password gate, all progress stored in `localStorage`.

- **URL:** `/hyrox/`
- **Password:** `Chapou` (case-sensitive). Once entered, the browser stays
  unlocked until the user clears site data.
- **Storage:** everything (auth, progress, set logs, adjustments, video
  cache, theme) lives in `localStorage` under `hyrox-*` keys.
- **No backend, no build step.** Open `index.html` and it runs.
- **Units:** weights are in **lbs**. Distances stay in km/m to match
  Hyrox race spec.
- **Built for a home gym** with: pull-up bar, BB + plates, squat rack,
  adjustable DBs, 20 lb KB, single-side cable, rower, treadmill —
  basement constraint (no overhead pressing, no box step-ups). The
  PLAN never programs anything that needs equipment outside this list.

## Home-gym substitutions

Stock Hyrox programming uses wall balls, SkiErg, sandbag lunges, sled
push/pull, and overhead presses. Cindy's home gym + basement ceiling
ruled most of those out. The PLAN already has substitutions baked in:

| Race exercise | Home swap | Reason |
|---|---|---|
| Wall balls | Heavy DB goblet squats | Same squat pattern, no overhead component |
| SkiErg | Rower | Same full-body cardio family — both already on the equipment list |
| Sandbag lunge | DB front-rack lunge | Same loaded-lunge stimulus, basement-safe |
| Push press / overhead press | DB bench press (or floor press) | Basement ceiling won't allow overhead lockout |
| Air bike (warm-ups, recovery) | Rower or treadmill | No air bike on the equipment list |

If Cindy ever gets to a commercial gym, the *About → What we sub for
the home gym* section recommends prioritizing 10 min of real wall
balls, 5 min on a SkiErg, and 50 m of sled push — even one rep of
each makes race day less of a surprise.

## Navigating weeks

Above the day-of-week pills there's a `← Apr 27 – May 3 →` strip.

- **← / →** jump to the previous / next ISO week (Mon-anchored). You
  can navigate as far in either direction as you want — the plan
  repeats every week, so the right week's *workout* is always the same;
  what changes is the **dates on the pills** and which week's
  **progress / set logs** the app shows.
- **Tap the date label** to snap back to today (also re-selects the
  current day-of-week).
- The label shows `THIS WEEK` (highlighted) for the current week,
  `FUTURE · TAP FOR TODAY` for upcoming weeks, `PAST · TAP FOR TODAY`
  for past weeks. The "today" pill highlight only appears when you're
  viewing the current week.

Progress is keyed by ISO week, so logging a set on May 4–10 doesn't
contaminate Apr 27–May 3.

## Editing the plan

The whole plan is one `PLAN` constant near the top of the `<script>`
block in `index.html`. To change it, either edit the file directly or
ask Claude.

### Day shape

```js
{
  id: 'mon',                                // unique slug (mon|tue|wed|thu|fri|sat|sun)
  name: 'Monday',
  label: 'Squat heavy + compromised cardio',// tagline shown under the day name
  types: ['lift'],                          // any combination of 'lift' | 'run' | 'rest'
  est_min: 75,                              // shown in the day-hero TIME stat
  summary: '…',                             // 1-2 sentences in the hero card
  motivation: 'Squat day, Cindy. …',        // optional one-liner shown in a "For Cindy" card under the summary; omit to hide
  rationale: 'The squat builds…',           // optional longer reasoning shown in the About screen ("Why each day looks the way it does"); omit to hide that day's rationale card
  blocks: [ /* see below */ ],
  adjustments: [ /* per-day toggles, see below */ ],
}
```

### Block shape

```js
{
  name: 'A · Strength — Lower Heavy',       // shown as block header (the "A · " prefix is stripped)
  kind: 'lift',                             // 'warmup' | 'lift' | 'run' | 'circuit' | 'cooldown' | 'mobility'
  rest_sec: 150,                            // OR duration_min: 12 — shown as a small chip
  exercises: [ /* see below */ ],
}
```

`kind: 'run'` switches the set logger to a distance + duration logger.
`kind: 'circuit'` skips the set grid (just the checkbox + notes).

### Exercise shape

```js
{
  name: 'Back Squat',
  target: '5 × 5 @ 75% 1RM',                // simple targets
  // OR multi-intensity targets (overrides `target`):
  targets: {
    easy:     '5 × 5 @ 70% 1RM',
    standard: '5 × 5 @ 75% 1RM',
    hard:     '5 × 5 @ 80% 1RM',
  },
  sets: 5,                                  // creates a 5-row set logger grid
  reps: 5,                                  // shown as placeholder in the reps cell
  chips: [                                  // small uppercase pills under the name
    { label: 'Sets', value: '5' },
    { label: 'Reps', value: '5' },
    { label: 'RPE',  value: '7-8' },
  ],
  notes: 'Pause 1s in the hole on rep 1…',  // accent-bordered note shown when expanded
  search: 'form',                           // 'form' | 'hyrox' — biases the YouTube lookup
  kind: 'run',                              // optional — forces the run logger for a single exercise
}
```

### Per-day adjustments

Each day can declare toggles that the user can flip in the Adjustments
panel. Three are currently wired to actually skip blocks:

| Day | Toggle id          | Effect                       |
|-----|--------------------|------------------------------|
| mon | `skip_finisher`    | Hides the "C · Hyrox Finisher" block |
| wed | `skip_carries`     | Hides the "C · Hyrox Carries" block  |
| sat | `skip_finisher_sat`| Hides the "Optional Finisher" block  |

Other toggles render but are informational (e.g. "Add 20 min Z2 run").
To wire a new toggle to actually change rendering, find the
`renderBlocks()` function and add a check to the `skipped` set.

```js
{
  id: 'add_run',
  kind: 'toggle',
  name: 'Add easy Z2 run after lift',
  detail: '+20-30 min, conversational pace',
}
```

### Plan-level intensity

The "Intensity" segmented control (Easy / Standard / Hard) is global
per day — it picks which key to read from any exercise's `targets`
object. Default is `standard`. Stored in
`localStorage["hyrox-adjustments-v1"]` per day id.

## Race date

`PLAN.meta.target_date` (ISO date) drives the "Race in N days" countdown
and the stats footer. Update it if the race moves.

## YouTube lookup

Same approach as the PDF viewer mini app:

1. Query the Piped API (a privacy-friendly YouTube proxy) for
   `<exercise> hyrox technique` (or `… form technique` if `search: 'form'`).
2. Rank results — channels matching `hyrox|functional|crossfit|conditioning`
   (or `form|technique|tutorial|how to|coaching`) bubble to the top with a green
   "✓" pill.
3. Embed the picked video via `youtube-nocookie.com`.
4. Cache `{ picked, alternatives }` per `exerciseName|hint` in
   `localStorage["hyrox-video-cache-v2"]`.
5. The "Wrong video?" toggle lets the user pick an alternative thumbnail
   and persists the choice.

## localStorage keys

| Key                       | Purpose                                       |
|---------------------------|-----------------------------------------------|
| `hyrox-auth-v1`           | Unlock flag (any value = unlocked)            |
| `hyrox-started-at-v1`     | First unlock timestamp (drives "weeks training") |
| `hyrox-progress-v1`       | `{ [isoWeek]: { [dayId]: { exercises, completed, completedAt } } }` |
| `hyrox-adjustments-v1`    | `{ [dayId]: { intensity, [toggleId]: bool } }` |
| `hyrox-theme-v1`          | `'light'` or `'dark'`                         |
| `hyrox-video-cache-v2`    | `{ [exerciseName + '|' + hint]: { picked, alternatives } }` |
| `hyrox-expanded-v1`       | Array of expanded exercise ids (UI memory)    |

To reset everything: open DevTools → Application → Local Storage →
clear all `hyrox-*` keys.

## Adding a new day or block

To add a new day, append to `PLAN.days`. The day-of-week pill nav
reads from this array in order, so keep them in Mon–Sun order.

To add a new block to an existing day, append to that day's `blocks`
array. Blocks render in declaration order with letters A, B, C…

To add a new adjustment toggle that hides a block, edit the `skipped`
logic in `renderBlocks()` (currently three lines, just below
`day.id === 'mon' …`).

## The "About" screen

Tap the **ⓘ** button in the header to open a full-screen overview:

- **What is Hyrox?** — race format, station list, first-timer goal.
- **The week at a glance** — auto-generated 7-day grid colored by
  type (lift / run / lift+run / rest), with each day's est. minutes
  and a totals line. The grid hydrates dynamically from `PLAN.days`.
- **Why each day looks the way it does** — one rationale card per day,
  rendered from each day's `rationale` field. Skipped if the field is
  missing.
- **How intensity scales** — static table showing the Easy / Standard /
  Hard targets for the headline lifts/runs.
- **The home stretch** — static 15-week-out → race-day timeline.
- **What success looks like** — 4-bullet behavior checklist.
- **Love signature** at the bottom.

Open / close: header **ⓘ** to open, ← in the about-bar to go back, or
press **Esc**. The About screen overlays the main app — your scroll
position and selected day are preserved.

## Celebration animation

Marking an exercise done, a set done, or the whole workout done fires
a small confetti burst from the tapped checkbox. The dots are
inline-styled `span` elements appended to `<body>`, animated via the
`confettiPop` keyframe, and removed after 750 ms.

- Single set check → 6-dot, 60% scale burst.
- Whole exercise check → 8-dot, 100% scale burst.
- All sets done (auto-marks exercise) → bonus 8-dot burst from the
  parent exercise check.
- "Mark workout complete" → 14-dot, 180% scale burst plus a CTA
  pulse / glow.

Honors `prefers-reduced-motion: reduce` (no confetti, near-instant
state change).

To tweak intensity / colors, edit `CONFETTI_PALETTE` and the
`celebrate()` function — both live in the script section near the
toast helper.

## Asking Claude to edit the plan

Examples that work well:

- "Bump Monday's back squat to 5×3 at 85% on the hard intensity."
- "Add a Wednesday optional bike finisher: 3×5 min @ 200W with 1 min rest."
- "Move Tuesday intervals to 6×800m on the easy intensity."
- "Add a new day-level toggle on Friday for substituting the 200m
  farmer carry with a 300m row."
- "Replace Saturday long run with a 90-min trail-style run on hard."
- "Make Monday's motivation note shorter."
- "Swap all wall ball weights to 14 lb on every intensity."
- "Rewrite Wednesday's rationale to focus on grip and forearms."

The whole plan is just JSON-shaped data inside one constant — Claude
can rewrite specific entries without touching the surrounding code.
