# HIIT, CrossFit and Hyrox tabs (desktop)

Three Conditioning tabs, desktop only. **HIIT** takes the app's HIIT charts (frequency, effort,
heart rate, duration) for every high-intensity session, like Endurance does for cardio, and
ends with **Hybrid balance** (the old Hybrid Balance tab's stats, training split and weekly
modality charts: how HIIT fits with strength and endurance). There is no separate Hybrid Balance
tab on the desktop; `switchTab('cardio')` and `?tab=cardio` open HIIT. It follows the
conditioning visibility preference. **CrossFit** and **Hyrox** are the
sport-specific tabs below. The hosted app and the PWA cache are unchanged
(`app.js` only gained the `CONDITIONING_TABS` list and an `isConditioningTabVisible()`
hook, which keep the hosted behaviour as before).

| File | Role |
| --- | --- |
| `js/local-benchmarks.js` | Pure data and helpers: catalog, levels, HYROX references, score maths, title parsing, suggestions, Auto detection. No DOM. |
| `js/local-sport-analysis.js` | Pure analysis: movement matching (M/G/W), training balance, movement and station coverage, running vs strength, compromised runs, HYROX splits, strength levels. No DOM. |
| `js/local-sports.js` | Tabs, suggestions card, benchmark board and detail, races table, record/edit sheet, Settings section. |
| `js/local-sports.css` | Layout only; type and controls come from `local-design-system.css`. |
| `desktop/store.cjs` | `sportResults()` validation, `mergeSportResults()` for backup merges. |

## What each tab shows

- **CrossFit** (replaces "CrossFit / HIIT"), top to bottom: results suggested from session
  titles; tiles (latest result, latest PR, benchmarks done, results logged); **Training
  balance** (selected period); **Movement coverage**; **Strength levels**; and last, because it
  is long, the **benchmark board**
  (Done / Not yet / All, Girls or Heroes, search) with a detail sheet per benchmark.
- **Hyrox**: suggested races; tiles (personal best vs typical, latest race, races, standing in
  your age group); the races table (a race opens its detail and splits); **Station coverage**;
  **Running and strength**; **Compromised runs**; **Reference times** for your own sex and age
  group. All time, so the period
  picker is hidden on this tab.

## Analysis cards

- **Movements.** About 45 movements, each cardio (M), gymnastics (G) or weightlifting (W)
  after CrossFit's 2003 template. Exercise names (after the athlete's own links under
  Settings → Exercises) are matched by keyword plus equipment ("Squat" with a barbell is a
  back squat, without one an air squat). Strava/Garmin runs, rides, rows and swims count as
  that movement. A saved benchmark adds the movements of its prescription to its session.
- **Training balance.** Share of the period's sessions that include M, G and W (one session
  can count in several) as one split bar, the one/two/three-modality mix, and a weekly (monthly past 26 weeks)
  chart. Sessions without sets, a known activity type or a saved benchmark are counted as
  "no detail", never guessed. A note appears when a modality is under 15%.
- **Movement coverage.** Per modality, each movement done at least once shows an 8-week strip
  (one square per week, darker for more sessions) and how long ago it was last done; movements
  never logged fold into one line. "Not lately" lists movements done twice or more this year but
  not in 6 weeks.
- **Strength levels.** Best estimated 1RM (the athlete's formula; sets of 10 reps or fewer, 3
  for cleans and snatches; barbell only) as a multiple of bodyweight, against "Athletic Skill
  Levels I–IV" (CrossFit Seattle, 2007), drawn as a bar with a tick per level. Pull-ups, muscle-ups and HSPU use most reps in a set.
  Without a bodyweight, lifts show without levels and the card links to Settings.
- **Station coverage.** The 8 stations from exercise names, rowing activities and saved races
  (a race counts for every station), as 8 tiles in race order with the same 8-week strip. When
  the exact station isn't logged, related work is shown (any lunge, burpees, thrusters).
- **Running and strength.** Last 12 weeks of runs, run km, strength sessions and station
  sessions. The ratio uses the last four complete weeks against the 1:1–2:1 norm from HYROX
  training guides (not an official rule). HIIT sessions without station work count on
  neither side.
- **Compromised runs.** Runs starting within 30 minutes of the end of a lifting or HIIT session
  (10 minutes of overlap allowed), last 12 months, recorded start times only. Pace is compared
  with fresh runs of similar length (half to twice the distance, nothing in the 3 hours before)
  once there are 3 or more of each.
- **Race splits.** Optional on each race: 8 runs, 8 stations (each up to 60 min) and an
  optional Roxzone total; all 16 or none. The race sheet shows running / stations / Roxzone
  shares vs HyroxDataLab's 52 / 40 / 8%, fastest and slowest run, runs 5–8 vs 1–4, a run chart,
  and a lap-by-lap table (run, then station) against Rox Lyfe's elite and ~90-minute references (men per station, women
  totals only, none for doubles, mixed and relay). Without a Roxzone split, the rest of the
  finish time is shown as Roxzone.

- **Opening sessions.** Every filled week square (movements, stations) and every bar of the
  training balance and running/strength charts opens the sessions behind it in the workout
  detail, newest first, with previous/next. A point on a benchmark's attempts chart opens its
  session. The analysis returns the record keys (`weekKeys`, `weeks[].keys`) next to each count.
- **Workout detail.** Opening any session shows a "CrossFit · Hyrox" strip at the top when the
  session has a signal, otherwise nothing:
  - results saved for it (score, standard, PR / first attempt / best, change since the last
    equivalent attempt, level; a race's time vs typical, standing and splits) with View
    benchmark / View race;
  - a benchmark or race named in its titles but not saved yet, with Record as … (the record
    sheet, prefilled; the detail redraws in place after the save);
  - CrossFit modalities and movements for HIIT sessions and benchmarks (not for HYROX races);
  - HYROX stations hit, with related work;
  - "Tired legs" when a run started within 30 minutes of lifting or HIIT;
  - links to the CrossFit and Hyrox tabs when they are shown.
  A tab set to Always hide leaves its part out. `B.classify(workout, store)` returns the saved
  results and what the titles name (`B.readTitles`, shared with the suggestions).
- **Reference times.** Open races compare with the athlete's age group: the sex comes from the
  race's division, the age from the profile (Settings). Each band has a fastest-10% cut, a
  typical time and a slowest-10% cut; standing is Top 10%, Faster than typical, Slower than
  typical or Slowest 10%. The card shows only the athlete's own sex (from the profile), their
  band as a range with their best Open time on it, every band behind "All age groups", and the
  other divisions' medians for that sex in one line. Without a profile sex it shows the division
  medians and links to Settings. Pro, Doubles and Relay races keep the division median.

## Settings

Under Settings, "CrossFit & Hyrox tabs": each tab is Auto / Always show / Always hide,
plus the athlete's HYROX division. Auto shows CrossFit after 10 HIIT sessions, a
CrossFit or WOD session title, or a saved benchmark; Hyrox when a title mentions HYROX,
a HYROX station is logged (sled push/pull, SkiErg, burpee broad jump, sandbag lunge),
or a race is saved. Anyone who had hidden all conditioning tabs (`show_hybrid_tab:
false`) keeps CrossFit hidden until they choose otherwise.

## Storage and limits

Preferences `crossfit_tab`, `hyrox_tab` (`auto|on|off`), `hyrox_division` and
`sport_results`:

```json
{ "version": 1,
  "results": [{ "id": "<uuid>", "kind": "crossfit", "workout": "fran", "date": "2026-03-01",
                "score": { "seconds": 250 }, "rx": "rx", "vest": false, "note": "", "session": "strava:123" },
              { "id": "<uuid>", "kind": "hyrox", "division": "doubles_mixed", "date": "2026-08-15",
                "score": { "seconds": 4350 } }],
  "dismissed": ["strava:123#fran", "strava:456#hyrox"] }
```

- A score is exactly one of `{seconds}`, `{rounds, reps}`, `{reps}` or `{value, unit}`
  (load kept as typed, at most 1,000 kg). HYROX scores are always seconds.
- A race may carry `splits: { runs: [8], stations: [8], roxzone? }` in whole seconds (1 to
  3,600 each). Splits cannot add up to more than the finish time plus one minute.
- Dates are real calendar days from 1990 to two days from now. Notes up to 500
  characters. `session` is a record key (`source:id`). Unknown fields are rejected.
- At most 5,000 results, 10,000 dismissals and 3 MB. A merge that would pass the
  result limit fails with a message and changes nothing.
- Results travel in exports and backups. **Restore → merge** keeps both sides once
  (same id, or same session + benchmark/division + date + score). Merging an older
  backup can bring back a result deleted since. **Replace** takes the backup as is.
- Sample data never shows or records saved results.

## Suggestions from titles

Nothing is saved without a click. Titles are read from every merged record
(`_records[].title`), so a Strava name survives a merge with Garmin. A benchmark name
counts when it is distinctive (Fran, Murph...), when the title has a CrossFit word
(WOD, benchmark, Rx, AMRAP...), or when it is a HIIT session with a score. Variants
(half, partner, mini, team...) never match. HYROX titles must not look like training
(simulation, class, post-, workout...). Save appears only when the score is certain
(and the vest for Murph, Luce, Severin; the division for HYROX); otherwise Review.
A recorded session's duration is shown but never used as the score, as it includes
the warm-up.

## Sources

- Catalog: the 33 Girls and 44 best-known Hero WODs from CrossFit's official lists.
- CrossFit levels: WODprep benchmark standards for 9 Girls (Rx, one scale).
- HYROX age groups: RoxHype's analysis of 277,545 Open finishes in the 2025/26 season (fastest
  10%, typical, slowest 10%, finishers per band); its typical times match Kracey's medians for the
  same season.
- HYROX division medians: Boxlife Magazine's analysis of about 700,000 results (to 2025/26).
- HYROX Open levels: Rox Lyfe. Pro, Doubles and Relay have no level bands.
- Modalities: Glassman, "A Theoretical Template for CrossFit's Programming" (CFJ, 2003).
- Strength levels: "Athletic Skill Levels I–IV" (Dave Werner, CrossFit Seattle, 2007).
- HYROX split references: Rox Lyfe, "From average to elite" (2022). Typical shares:
  HyroxDataLab, season 8. Run-to-strength band and compromised-run pace: HYROX coaching guides
  (Fast Talk Labs, Red Bull, the5krunner).

Not yet: custom benchmarks, simulations, a next-race countdown.

Validation:

```sh
node --test desktop/tests/local-benchmarks.test.mjs desktop/tests/sport-results-store.test.mjs desktop/tests/local-sport-analysis.test.mjs
npx playwright test --config desktop/playwright.headless.config.mjs desktop/tests/sports-headless.spec.mjs
```
