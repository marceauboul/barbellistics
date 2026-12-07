# Session Log

Short notes from each coding session. Keep entries brief: date, goal, changes, gotchas.

---

## 2026-12-07 — KPI motion and one chart finish (desktop)
- New `js/local-motion.js` + `.css` (desktop only, loaded last by `desktop/prepare.mjs`). KPI tiles (`.stat-card .value`, Overview metrics, Period vs Period summaries) roll their digits in like an odometer: on a tile's first showing, and digit-by-digit from the old value when it changes. Same value on re-render = no motion. Keyed by tab + tile label.
- Active Days ring: the number is a seven-segment LED display (SVG, faint unlit segments, warm glow) that flickers then locks in; the ring fills from empty when the value is new (`@property --glance-progress`).
- Chart.js plugin `barbellisticsFinish`: category gridlines off, dashed value gridlines, no axis lines/tick marks; bars rounded (6, stacked 4) with `maxBarThickness` 44; filled line charts fade to the baseline; index-mode crosshair on line charts; bars/points grow in one after another on first draw; dark tooltip. Weekly Volume, Workouts per Week, Hybrid weekly, CrossFit frequency and Training Load highlight the latest week/month with a column and its total.
- `prefers-reduced-motion`: no roll, LED shown lit, chart animation duration 0. Guarded by `desktop/tests/motion-headless.spec.mjs`.
- **Gotcha**: a digit stays in the DOM as transparent text under a CSS strip (`::before`), so `textContent`/`innerText` are always the real value (tests, AI notes, screen readers).
- **Gotcha**: at `beforeInit`, Chart.js has already merged its defaults into `config.options.scales`, so "only if unset" checks never fire; set scale options outright.
- KPI tiles are scoreboards (follow-up): dark warm tiles in light and dark mode, the number in Big Shoulders Display 700 (`@fontsource/big-shoulders-display`, OFL, copied to `desktop/ui/vendor/fonts` by `prepare.mjs`; CSP `default-src 'self'` covers it). Tile chrome lives in `local-design-system.css` (`--ds-score-*`). `local-motion.js` sets units smaller (`.kpi-unit`: "hr", "/ 28", "lb"), turns "+2 vs previous period" into a green/red `.kpi-delta` chip (sign kept as hidden text), and prepends a label icon chosen by keyword.
- **Gotcha**: label icon rules are first-match; "record" matched "Sessions recorded" as a PR star, so the star rule only takes "personal record".
- Softer chart colours (follow-up): `local-motion.js` replaces `MUSCLE_COLORS` / `CHART_COLORS` entries with getters returning muted warm tones (light and dark sets), so pills and legends that read them change too. The chart plugin maps hard-coded bright hexes (Material/Tailwind blue, green, purple, amber, cyan, red, slate, keeping any alpha suffix) to the same tones; Strava `#FC5200` is left alone. Top 10 Exercises is one hue fading by rank. Stacked bars get a hairline gap, doughnuts a ring in the card colour. Desktop `--blue/--green/--purple` (and `--cat-cardio/--cat-hiit`) muted, with text contrast up from 3.7 to 4.1:1.
- HIIT / CrossFit / Hyrox charts (`js/local-sports.js`) had `animation: false` on all four charts; they now use the shared animation, and `drawChart` turns it off when a re-render brings identical data (the charts are destroyed and rebuilt every render).
- **Gotcha**: `MUSCLE_COLORS` and `CHART_COLORS` are top-level `const`s in `app.js`; another classic script can reach them by name and redefine their properties, but not reassign them.
- Scoreboard follows the Settings colour palette: `--ds-score-*` has an ocean, forest and plum set in `local-design-system.css` (orange is the default). The Active Days LED digits, ring label, inner circle and "Year in review" button on the Overview hero follow it too (`local-personalization.css`).
- **Gotcha**: the LED digits sit in a `<span>` inside `.glance-orbit`, so `.glance-orbit span { color }` (the ring label) coloured them; they now inherit from their `strong`.
- Bug fix: "View on Strava" / "Hevy ↗" in a workout did nothing on desktop, because the window refused every new-window request. `setWindowOpenHandler` now hands a link to the default browser only when `sourcePage()` (`desktop/providers.cjs`) accepts it: https, exactly `www.strava.com/activities/<id>` or `hevy.com/workout/<id>`, no credentials, port, query or hash. Everything else is still refused and logged. Unit test in `providers.test.mjs`.
- Version bump to **0.2.18** (also ships #337, #338 and #339, merged without a bump).

## 2026-12-07 — AI on Claude Sonnet 5.5 / Opus 5.5, cost estimate, AI notes on the analysis tabs, detailed workout analysis
- `desktop/ai.cjs` and hosted `parse-whiteboard`: `claude-sonnet-4-6` → `claude-sonnet-5-5`. Forced `tool_choice` removed (400 on Sonnet 5.5): `auto` plus the prompt's "one record_workout call", one retry on desktop when no call comes back. `output_config.effort: 'low'`, `max_tokens` raised (thinking counts toward it; the old 300-token note cap could return an empty note). Server-side refusal fallback (`server-side-fallback-2026-07-01`, `fallbacks: 'default'`); `stop_reason: 'refusal'` becomes a readable error.
- Workout detail: "Ask about this workout" (2-sentence note) replaced by an on-request analysis on `claude-opus-5-5` (JSON schema via `output_config.format`, effort medium): headline, session takeaways, per-exercise notes, next-session suggestions. Sends every set (with RPE), each exercise's last 5 sessions, best before, and the long-term summary. OpenAI uses a strict schema, ChatGPT JSON-in-text. Cached in `localStorage` `barbellistics-ai-analysis-v1`; counts toward the daily note limit.
- `NoteBudget` records cost (millionths of a dollar, list prices) for notes, analyses and workout reading; OpenAI API calls count as unpriced, ChatGPT plan calls as $0. Settings → AI shows "≈ $" today and this month.
- Note eyebrows name the model (e.g. "AI NOTE · Claude Sonnet 5.5").
- New `js/local-ai-tabs.js` (desktop): one AI note on Strength Progress, Personal Records, Volume & Frequency, Muscle Map, Strength Standards, Endurance, Period vs Period and HIIT, under each tab's summary numbers. Facts are aggregates (weeks/months ago, never a workout's date); Standards sends levels and progress to the next level only, no loads, and its context has no lifts, so nothing hints at bodyweight. New `NOTE_KINDS` and per-kind `contextFor` fields. Only the tab on screen asks; opening a tab refreshes its note (cached when nothing changed). No sidebar AI label.
- Follow-up: the per-minute note guard (`PER_MINUTE`, set when only two tabs had notes) went from 6 to 15; opening several tabs in a row hit it and left an error with no Retry. A note refused by that guard now keeps loading and asks again every 15 s, up to 4 times.
- **Gotcha**: `paintNote` rewrites a slot's `className`, so per-slot styling goes on a data attribute (`[data-tab-note]`). Render functions also run for tabs that are not on screen; tab notes check the tab is active first or they spend requests nobody sees.
- **Gotcha**: with Sonnet 5.5 / Opus 5.5, thinking is on by default and billed as output; size `max_tokens` for it, and never send `tool_choice: any/tool`.

## 2026-12-06 — Auto-combine catches obvious duplicates (real library: 44 → 6 review pairs)
- `js/workout-model.js` same-app copies (`sameRecording`, Strava/Garmin only): one sport (or the same provider type, so a "CrossFit" title can't split a WeightTraining twin), start ≤150 s, the shorter recording ≥90% inside the longer, durations within max(5 min, 10%). Distance ignored indoors (Virtual*, trainer, Garmin indoor/treadmill) or on an identical clock (≤2 s, ≤5 s); otherwise ≤1%.
- Cross-app matching counts evidence from every folded copy (links point at the representative, deduped). A watch copy that starts 2 min early no longer hides an exact Strava match.
- Indoor pairs skip the 5% distance check. Pool swims with elapsed time within 5 s and distance within 3% combine with a start shifted by up to 10 min (old Strava swims). The match and grouping windows are 10 min.
- Real library: 1,746 → 1,686 workouts. 48 new groups were audited and all are the same session; several had been silently counted twice (same-source copies are never badged). Still for review: 5 JEFIT/Hevy lifts (Hevy 25–30% shorter) and one Peloton ride (Garmin has no distance).
- Overview training calendar (weekly cells and tooltips): a session with no `name` (Hevy-titled merged CrossFit) fell back to the raw type "HighIntensityIntervalTraining". `activityTypeLabel()` in `app.js` now shows the HIIT label ("Crossfit") and spaced names for other types ("Virtual ride").
- **Gotcha**: same-source twins never get a "Possible duplicate" badge (review skips same-source pairs), so missed copies are invisible double counts. Audit them with an overlap scan, not the badge count.

## 2026-12-06 — Strength Progress technique card and workout detail order
- Technique card: guides without drawings get `.no-frames`, so steps and tips fill the row instead of the steps landing in the 170px drawing column. The drawing column is `auto` now (side-by-side crops are 260px).
- Technique card has a Hide/Show button (`.ex-guide-progress-toggle`), remembered in `localStorage` `barbellistics_technique_collapsed` across exercises and launches.
- Sets per Session y axis: `precision: 0`, `beginAtZero`, so no 0.5 ticks.
- Workout detail (lifting): the muscle-group pills moved to the bottom, before the footer; the desktop Ask AI slot follows `.wd-set-breakdown` instead of the hero.
- **Gotcha**: `upsertChart()` only carries scale `min`/`max` on update; static tick options like `precision` must be in the first config.

## 2026-12-06 — Races: no double-counted multisport, more suggestions; broader workout search
- `js/local-races.js`: an event member whose recorded window covers ≥2 other members (Garmin multisport around Strava legs, one long recording around WODs) moves to `event.combined`: not counted in workouts/distance/time, its calories used only when the legs have none, shown as "Also recorded as one activity", marked together with the event. Ironman 70.3 Muskoka: 4 → 3 workouts, 227 → 113 km.
- Detection reads every recording title (`_records[].title`), not just the shown one: Garmin "Indoor Running" + Strava "First HYROX" is now found. `raceTitle()` names events from the matching or user-written title (device names like "HIIT", "<City> Multisport", "Morning Run" lose). HYROX in a title beats a Run type.
- New: ≥3 separate (non-overlapping) HIIT sessions in a day → suggested competition. CrossFit Open "yy.n" names count only in Feb–Apr of that year (December "23.1 redo" is training). Real library: 5 → 17 events.
- Search (`app.js` `_workoutSearchText`, shared with web): all recording titles and notes, workout and exercise notes, accent/case-insensitive, every word must match. `workout-model.js` keeps each recording's `note` in `_records`.
- **Gotcha**: the Workouts tab opens on a recent period; headless search tests need `setPeriod(null)` first.

## 2026-12-06 — Desktop: OpenStreetMap street map under GPS routes
- `desktop/map-tiles.cjs`: the desktop process serves `barbellistics://app/map-tiles/z/x/y.png` (same origin, so CSP and the network gate stay as they were). Tiles come from tile.openstreetmap.org (app User-Agent, 2 parallel downloads, one download per tile), are kept in `userData/map-tiles` for 30 days (stale served offline), capped at 200 MB oldest-first. Off → 403, nothing fetched.
- Preference `map_tiles` (boolean; missing means on, `false` turns it off); `store.getPreference()` reads it with `json_extract` so each tile doesn't parse the whole preferences document.
- `workout-route.js`: `tiles(view)` picks the zoom whose pixels are at least as fine as the view (≤40 tiles, max z19) using the layout's own Mercator numbers; `svg()` draws them under the route (greyed, inverted in dark mode) with a "Street map" toggle and the required "© OpenStreetMap contributors" credit (opens the copyright page through `local:map:page`). Workout and race course maps redraw via `onStreetMap()`.
- **Gotcha**: Playwright `page.route` doesn't intercept `file://` requests, so the headless spec checks tile hrefs; tile serving is covered by `map-tiles.test.mjs`.

## 2026-12-05 — Workout detail: one bar on top; AI notes full width
- `BarbellisticsWorkoutSources.parts()` splits the detail into review (possible duplicates only), compact decisions ("Combined by you · Undo combine", "Kept separate from …") and the Category & sources disclosure; the web `detail()` output is unchanged.
- Desktop (`js/local-sports.js`) replaces `detail()` with `#wd-meta-bar`: Category & sources · CrossFit/Hyrox group (`#sport-wd`, inline chips, tab link) · decisions, on one row. Opening the sources takes its own row; benchmark/race cards wrap below via `display: contents`. Under 768px the groups stack.
- AI notes: no max-width; Overview note uses the dark hero's ink (the `#athlete-overview p` muted rule used to win).
- **Gotcha**: headless tests read `desktop/ui/`, so run `npm run desktop:prepare` after CSS edits before a single spec.

## 2026-12-05 — Smarter AI notes with fewer requests
- `athleteContext()` (memoized) summarizes the whole library: 12 months, 12 weeks + streak, top 8 lifts, recent bests, weekly sets per muscle vs MEV/MRV, top cardio sports. Overview gets all of it, Training Load a subset, workout notes per-exercise history (last 3 sessions, all-time best) instead.
- Main validates the context (allowlisted keys, 6 KB) and sends `<athlete_context>` + `<facts>` as data; the note prompt ties the screen to the long-term picture.
- Fewer tokens: cache key includes the summary's week only, workout notes are on demand (Ask button), Overview needs 3 sessions, `NoteBudget` in main (daily limit 10/30/60/100, 6 a minute, usage in `ai-usage.json`, shown in Settings with a preview of what is sent).
- **Gotcha**: the Retry-hiding regex must match only the budget's own messages; a broad `/limit reached/` also swallowed provider plan-limit errors.

## 2026-12-05 — Desktop AI: OpenAI, Sign in with ChatGPT, voice, AI notes
- Provider layer: `LocalAI` coordinator (interactive + notes lanes, one request each) over `ClaudeProvider`, `OpenAIProvider` (Responses API strict schema, `gpt-transcribe`) and `ChatGPTProvider` (PKCE loopback sign-in, JWKS-verified ID token, rotating refresh, SSE). Fixed-host `ai-http.cjs`.
- New workout: mic in the text box (MediaRecorder webm, 3:00 cap, level meter, ⌘↩ sends); Mac dictation hint without an OpenAI key. Microphone is the only permission, app-page audio only; mac entitlement + usage string.
- AI notes (off by default): Overview, Training Load, workout detail. Page sends numbers and exercise names only; validated in main; cached by facts hash; ⋯ menu.
- **Gotcha**: the preload-key guard in `ai.spec.mjs` rejects names matching `request`, so the mic bridge is `allowMicrophone`. `.local-ai-mic:hover:not(:disabled)` outranks `.is-recording`, so the recording style repeats the hover selector.
## 2026-12-05 — Exercise details with technique (desktop)
- New `js/local-exercise-guide.js` + `.css` (desktop-only, injected by `prepare.mjs`): each Set Breakdown exercise gets a **Details** toggle (MutationObserver on `#wd-content`) that expands an inline panel with history (from `allWorkouts` via `analyticsExerciseKey`) and an Everkinetic technique guide. A first version used a modal `<dialog>`; replaced by the inline panel on feedback (felt detached). Strength Progress gets `#progress-technique` after `#progress-stats` (wraps `renderProgressChart`).
- Data: `desktop/build-exercise-guide.mjs` turns a pinned Everkinetic checkout into `desktop/exercise-guide/{data.js,LICENSE.md,img/NNNN-[12].webp}` (288 guides, plain text only, WebP re-encoded under 60 KB). Lazy-loaded with a script tag on first open. `local:guide:page` IPC opens only the licence/source URLs.
- Matcher: token sets with phrase rewrites (rdl, ohp, pulldown...), a modifier list (a guide that adds a variation is rejected), niche-implement and posture guards (no seated guide for a standing press), explicit aliases/blocks. Real library: 49 of 140 names, 711 of 1098 exercise entries.
- Gotcha: the Write tool turned `\uXXXX` regex escapes into literal characters (U+2028 broke the script); build such strings with an escaped backslash.
- Gotcha: a `<dialog>`'s `close` event fires a task after `close()`; reopening quickly let the old event wipe the new content (moot now that the panel is inline, but true for any dialog).
- Gotcha: Everkinetic's per-exercise `relaxation`/`tension` PNGs are tight crops (the deadlift loses feet and plates); `src/images-web/<slug>-1/-2.png` are the full drawings (236 of 289), so the build prefers them. Neither set has a reliable start/end order (bench web-1 is bar-at-chest, deadlift web-1 is standing), so the UI shows no Start/End labels. Pairs whose shapes differ by ≥0.25 aspect get `side: true` and show side by side instead of cross-fading.
- Gotcha: wrangler serves the whole repo, so `.assetsignore` lists `desktop/exercise-guide/` to keep the 5 MB bundle off the hosted site.

## 2026-12-05 — Races & Competitions (desktop)
- New `js/local-races.js` + `.css` (desktop-only, injected by `prepare.mjs`): race detector, Races & Competitions page (sidebar, after All Workouts), and a race row above Session effort in the workout detail (wraps `_buildEffortCard`).
- Marks: `race_annotations` preference `{ "<source>:<id>": "race" | "not_race" }`, validated in `store.cjs`, merged on restore. Suggestions only count once confirmed; PBs use confirmed races only.
- `providers.cjs` now keeps the race flag (Strava `workout_type` 1/11, Garmin `eventType.typeKey === 'race'` → 1). Older stored rows don't have it until re-imported.
- Events: `collect()` groups confirmed/suggested rows by `day:kind`; other same-day workouts join as suggestions. Multisport time is start-to-finish when every gap is under 1 h. Event page replaces the list inside `#tab-races`.
- Routes: new `js/workout-route.js` (polyline decode, Mercator SVG, colour buckets). Strava `latlng`/`distance` streams and polylines are now kept (desktop only, full data by user choice); `route_requested` marks recordings fetched with the route so older caches refresh once.
- Workout view: race control is a header toggle (`#local-race-toggle`, next to Edit / Repeat, wraps `openWorkoutDetail`); a slim banner leads the view only for suggestions and multi-workout events (wraps `BarbellisticsWorkoutSources.detail`). Plain workouts show no race card.
- Gotcha: never make a table `<td>` `display:flex` (status buttons overflowed the card); use an inner wrapper.
- Gotcha: tuned on the real library (46 → 34 suggestions); training phrases (`post-Hyrox`, `next week duathlon`, `half the time`, `Metcon finisher`) are explicit exclusions in the tests.

## 2026-12-05 — Hybrid balance inside the HIIT tab (desktop)
- `js/local-sports.js` moves `#hybrid-section` to the end of `#tab-hiit` with a visible "Hybrid balance" heading; the HIIT render also calls `renderHybridSection()`. The Hybrid Balance nav entry is gone and a `switchTab` wrapper sends `cardio` to `hiit`, so old links still land.
- **Gotcha**: the taller detail/tab pages exposed a race in `dropdowns-headless` (list repositions on the next frame after a scroll); the check now polls.

## 2026-12-05 — Workout detail: CrossFit · Hyrox strip (desktop)
- `B.readTitles` (shared by suggestions) and `B.classify(workout, store)`: results saved for a session plus what its titles name when not saved yet.
- `js/local-sports.js` wraps `_buildWDLifting` / `_buildWDStrava` to put a strip first in the detail: saved benchmark (PR / first attempt / change / level) or race (vs typical, standing, splits), unsaved title matches with Record as …, M/G/W chips and movements, HYROX stations, tired-legs runs, tab links. Hidden when no signal or when the tab is set to Always hide; a failure logs and draws nothing.
- Saving from the detail redraws it in place (`redrawDetail` after `mutate`).
- **Gotcha**: HYROX races are HIIT sessions, so CrossFit modalities are skipped when a race is saved or named; `getByRole('dialog', { name: 'Fran' })` also matches the detail overlay, so use `exact: true`.

## 2026-12-05 — Desktop HIIT tab, age-group HYROX references, clickable weeks
- **HIIT tab** (desktop only): the app's HIIT charts (`#crossfit-section`) move from CrossFit into a new `hiit` tab (Conditioning, before CrossFit), visible like Endurance. CrossFit and Hyrox are now sport-specific.
- **Hyrox reference times** by sex and age group: `B.HYROX_AGE` (RoxHype, 277,545 Open finishes 2025/26), `hyroxAgeBand`, `hyroxAgeReference(division, age)`, `hyroxPosition`. Open races compare with the age group (sex from the division, age from the profile); other divisions keep the Boxlife median. The card shows only the profile's sex, the age band as a range with the athlete's best, and the other bands collapsed.
- **Clickable weeks**: coverage and station squares, training-balance and running/strength bars, and benchmark attempt points open their sessions in the workout detail (`openSessions` → `openEvidence`, newest first). Analysis carries `weekKeys` / `weeks[].keys`.
- **Training balance**: one split bar instead of three meters.
- **Gotcha**: tests that reached the HIIT charts through the CrossFit nav (`hig-headless`, `local.spec`) now use `data-desktop-nav="hiit"`. Cross-realm `deepEqual` on objects from the vm-loaded module needs a JSON round trip.

## 2026-12-05 — CrossFit and Hyrox cards: calmer layout
- **Movement coverage**: three columns with a count per modality; each movement shows an 8-week strip (`weeks[8]` from `coverage()`) and a short age ("6d", "4w"); never-logged movements fold into one muted line.
- **Strength levels**: one row per lift (name + set, big e1RM + × bodyweight, level bar with I–IV ticks, level badge, "15 lb to IV"), replacing the five-column table.
- **Station coverage**: 4×2 tiles in race order with the same strip (`weeks[8]` from `stationCoverage()`); 2 columns under 900px.
- **Race splits**: one row per lap (run, then station) instead of 16 segment rows; totals kept.
- **Tables**: `.sport-table` headers in sentence case at 11px; row labels no longer inherit the app-wide uppercase `th`.
- **Gotcha**: the app-wide `th` rule (uppercase, letter-spacing, 2px border) also hits `tbody th`, so any new table needs the `.sport-table` overrides.

## 2026-12-05 — Desktop CrossFit and Hyrox tabs (phases 2 and 3)
- **Goal**: what the athlete trains, not only benchmark results; benchmark board moved to the bottom of CrossFit.
- **Changes**: new pure `js/local-sport-analysis.js` (movement matching into M/G/W, balance, coverage, station coverage, run vs strength, compromised runs, split analysis, Athletic Skill Levels). CrossFit gains Training balance, Movement coverage and Strength levels above the HIIT charts; the board renders into `#sport-crossfit-board` after `#crossfit-section`. Hyrox gains Station coverage, Running and strength, Compromised runs, and a race detail with optional splits (validated in `desktop/store.cjs`).
- **Gotcha**: e1RM from high-rep cleans inflates the level (185 lb × 9 read as 241 lb), so Olympic lifts use triples or less. Chart.js canvases keep their old width for a frame after a resize, so `.sport-chart canvas` is capped at 100%.

## 2026-12-05 — Desktop CrossFit and Hyrox tabs (phase 1)
- **Goal**: CrossFit and Hyrox tabs under Conditioning, each switchable in Settings; benchmark and race results the athlete confirms.
- **Changes**: `js/local-benchmarks.js` (77 Girls/Heroes, WODprep levels, HYROX medians and Open levels, title parsing), `js/local-sports.js` + `.css` (suggestions, benchmark board and detail, races, record sheet, Settings), `sport_results`/`crossfit_tab`/`hyrox_tab`/`hyrox_division` prefs validated and merged in `desktop/store.cjs`. "CrossFit / HIIT" becomes "CrossFit" on desktop with HIIT charts kept below. `_records[].title` keeps each source's session name after a merge. Details in `docs/local-sports.md`.
- **Gotcha**: merged sessions show the Garmin name ("HIIT"), so title parsing must read every record's title; "post-Hyrox" and "Hyrox simulation" must not become races; the shared dropdown has no optgroups, so groups are disabled header options.

## 2026-12-05 — Desktop review pass (Overview, Training Load, Records, detail)
- **Overview**: the sync strip is one 40px line inside the Training Summary banner (status, source chips, "+N new", Sync now; full detail kept in hidden text + `title`). Container queries drop chip times <760px, chips/result <560px, and the kicker <600px. "Training reimagined" moved directly under the KPIs. `balanceRecent()` trims Recent workouts (up to 10) to the Balance-your-wins card height. Long calendars get a range label ("Sep – Dec 2026 · 9 months earlier"), ‹ › buttons and edge fades; in windows ≤720px the nav takes its own row.
- **Training Load**: top 5 highest-load sessions; clicking a weekly/monthly bar filters the list to that bucket (click again or "Show whole period" to reset).
- **Workout detail**: Muscle Activation uses the Muscle Map body figure and colours (secondary = half) instead of the radar; radar stays only when no sets map.
- **Period vs Period**: clicking a day opens that day's workouts (current period, else previous). `setCmpExerciseFilter` now keeps the period start dates.
- **Records**: trend window toggle 1 year (52 wks, default) / All time, persisted in `bb_pr_trend_range`. Hosted stays 12 weeks.
- **Charts/controls**: goal-line pill text vertically centred; MEV/MRV labels flip below the line near the top; every desktop select gets 30px right padding.
- **Gotcha**: `.local-edition :is(select, input:is([type=...]))` scores (0,2,1) because `:is()` takes its most specific argument, so it silently beat `.local-edition select` (0,1,1) and reset select padding; scoped the select rule as `select:not([multiple])`.

## 2026-12-04 — Desktop UI consistency pass
- **Goal**: one look for every text, field, chip, toggle, tile and card header across desktop tabs; same control placement everywhere.
- **Design system** (`js/local-design-system.css`, injected last by `desktop/prepare.mjs`): tokens for 7 type sizes (page 30, section 17, card 15, sub 13, label 12, meta 11, eyebrow 10), 32px fields/buttons, 28px chips, 26px segmented toggles, 12px card radius. Module CSS files (`local-edition`, `local-overview`, `local-records`, `local-training-visuals`, `local-personalization`) now only describe layout; ~duplicated visual rules removed. Deleted unused `js/local-hybrid.css`.
- **Placement**: page headers (Glance, Muscle Map) put title left and their dropdown right; card headers use `.chart-hdr` + `.chart-hdr-actions` (title left, controls right) — Strength Progression metric + range, Volume muscle select, Training load checkbox, PR toggle. Period vs Period chart now sits in a card; % badges sit on their own line.
- **Design challenge** (One Page Love metrics references): numbers use one ink and colour carries meaning, so desktop stat values are now `--text` (deltas, effort level and Hybrid category counts keep colour). Volume's floating Primary/Secondary toggle became a `.section-bar` row: "Muscle groups" heading left, toggle right.
- **Shared markup**: `app.html` inline-styled settings fields → `.field-input`; inline section h3s → `.section-heading`. SW cache `v81` → `v82`.
- **One page title**: the desktop toolbar title is the only page title. Removed the in-page titles on Overview ("Your training story" + SAMPLE LIBRARY; the sample banner already says it), Training Load, Muscle Map (eyebrow + h2; region keeps `aria-label`); hosted headings that restate the tab (Crossfit, Endurance Activities, Training mix) carry `.tab-heading` and are hidden on desktop. The Strength Progress chart card is now "Trend by session". `page-titles-headless.spec.mjs` checks every tab.
- **One dropdown**: every desktop `<select>` (incl. the toolbar time filter) now looks and opens like the Strength Progress exercise picker. `js/local-select.js` replaces the system menu with the shared `.combo-list` (fixed-position, flips above near the bottom, keyboard + type-ahead, dispatches `input`/`change` so inline `onchange` still runs); the select stays the source of truth, so `selectOption()` in tests and programmatic `.value` keep working.
- **Overview calendar**: the plain orange "Days you showed up" grid is gone; Overview hosts the shared Workout Calendar card again (type colours, effort shading, Lifting/Cardio/HIIT/Mixed filter), full width under the activity cards. Clicking or pressing Enter on a day stays on Overview (one workout opens, several show a picker). Shared fixes: weekly header now aligns with its columns (the hidden label cell kept its column), week labels read "Nov 23–29", "Last 7 days" uses the weekly view, and calendar days are focusable buttons.
- **Later fixes**: Strength Progress exercise search is a compact 220px field with quick picks scrolling on one row; Muscle Map table hover covers the whole row (`tr:hover > th`); Year in review close works over the window drag area (open popups set `-webkit-app-region: no-drag`) and its buttons have visible hover.
- **Gotchas**: Electron drag regions (`-webkit-app-region: drag` on the toolbar/sidebar) win over overlays drawn on top, so every open popup must set `no-drag`; headless Chromium can't click-test this, but the computed `-webkit-app-region` can be asserted. ID-scoped module rules (`#athlete-overview p`) beat `.local-edition :is(...)`, so edit those in place. A `<header>` element picks up the global `header{}` chrome from app.css — use a div. Full-page Playwright screenshots catch Chart.js mid-resize (charts look squashed left); check chart element positions or take a viewport screenshot before calling it a bug.

## 2026-12-02 — Fold identical same-source copies
- **Bug**: Strava often holds two uploads of the same Garmin recording. The merge refuses two records from one provider in a session, and `unambiguous()` needs exactly one partner per source, so the Garmin record and both Strava copies were each flagged "Possible duplicate" instead of merged.
- **Fix** (`js/workout-model.js`, shared by hosted and desktop): `sameRecording()` folds a Strava or Garmin record into an earlier one from the same provider when both have recorded instant start times within 1 s, durations within 5 s, the same type and sport, and distances within max(10 m, 0.5%). Copies are left out of matching, then rejoin their original's group; the earliest copy keeps the provider ID. Hevy/manual duplicates, day-precision records, `keepSeparate` and `separatePairs` never fold. SW cache `v78` → `v79`.
- **Gotcha**: different same-source recordings (e.g. 40 s apart) still never merge into one session; only identical uploads fold.

## 2026-12-02 — Desktop session effort model
- **Goal**: replace the desktop's rating-only effort (almost always empty) with a score for every workout, without the web app's percentile ranking.
- **Model** (`js/local-effort.js`): session RPE (CR-10) intensity + load = minutes × intensity. Rated → measured (sets: proximity to failure; cardio/mixed: %HRR) → rough (activity prior). Ratings calibrate each evidence type with shrinkage (n/(n+3)).
- **Desktop UI** (`js/local-edition.js`): `effortScore` = intensity × 10 again, so effort sort, avg-effort stat, comparison and CrossFit distribution are back on desktop. New workout effort card with input tiles, weekly/monthly training-load chart, resting/max HR settings (`resting_hr`, `max_hr` prefs in `desktop/store.cjs`).
- **Gotcha**: e1RM from straight sets makes every repeat of that weight look like failure. e1RM now counts reps in reserve (10 − RPE, or 2 when unrated).

## 2026-12-02 — Desktop usability pass (review → four parallel fix branches)
- **Goal**: review Barbellistics Local 0.2.5 against `local-app-direction.md` and fix every finding. Four subagents worked in separate worktrees (first run, logging, analytics, settings), then their branches were merged here.
- **First run**: sample data is now shifted by whole weeks to end 1–3 days before today (`sampleDateShift`). Sample mode adds in-memory demo effort ratings and a demo Strength Standards profile; neither is ever saved. "Import my history" opens a "Where are your workouts now?" picker that leads with file exports. The Strava card is labelled "Advanced · about 10 minutes". Locked sidebar items explain themselves. The sidebar fits at 800px tall and becomes an icon rail below 1000px. Returning to saved data now lands on Welcome with a matching title.
- **Logging**: one card per exercise with a set table, exercise autocomplete from your own history, **Edit** for workouts you logged yourself (same `_sourceId`, upserted), **Repeat** for any workout with sets, and km/mi distance. The Weight field width bug is fixed.
- **Analytics**: one colour token per category (`--cat-*`); line charts use monotone interpolation; e1RM headlines leave out machine and isolation lifts and mark e1RMs from more than 10 reps with "~". `periodTrend()` compares 4-week medians instead of first vs last session. Session effort is a compact line below the workout content. All Workouts uses a summary strip. The calendar snaps to month boundaries. Fixed the "activityies" typo.
- **Settings**: desktop preferences save as you edit (only fields the user edited); the "Local profile" card is gone; sex, age and bodyweight can be entered on Strength Standards; new labelled **Back up** button with "Last backup" in the sidebar (`getBackupStatus` bridge call, `backup-status.json`); offline badge; Preferences is the first and default Settings tab. SW cache bumped `v77` → `v78`.
- **Strength tabs ignore the toolbar period**: Personal Records are all-time, and the change/trend columns use the last 12 weeks (`allLiftWorkouts`, `recentExerciseHistory`). Strength Progress has its own 3M / 1Y / All range (default All, saved in localStorage). Strength Standards compares the best of the last 12 months with the 12 months before, or all time vs a year ago (`strengthStandardsWindows`). `body[data-active-tab]` hides the period filter and footer on these tabs.
- **Standards cards open Strength Progress**: each lift card carries `data-ex-key` (the exercise behind its number, or its all-time best when the window is empty) and opens `gotoStrengthProgress(key, metric)` on Est. 1RM or Max Weight to match the card. Delegated click + Enter/Space, no inline handlers; widens the Progress range to All if the lift has nothing in the saved range. Lifts never logged stay plain cards.
- **Sidebar usable over an open workout**: the desktop detail pane no longer marks `#desktop-sidebar` / `#app-header` inert (`aria-modal=false`); `switchTab` closes an open workout only when the tab actually changes, so hash back/forward between workouts is untouched. Lifting detail now renders the heart-rate recording after Set Breakdown; cardio keeps it at the top.
- **HIIT Effort Distribution back on desktop**: #308 hid it with CSS because desktop empties the shared percentile `effortScore`. `local-edition.js` now wraps `renderCrossfitCharts` and fills the doughnut from `BarbellisticsLocalEffort.estimate` (your rating, else estimate; a "Not rated" slice when needed). Hosted fix: the Avg HR card hidden by a period without HR is shown again when data returns (it used to stay `display:none` forever).
- **Gotcha**: when merging branches that all append to `js/local-edition.css`, check for leftover conflict markers before committing (`git grep -n '^<<<<<<<'`). A blocked shell command once let a file with conflict markers get committed. Also, the ecc `block-no-verify` hook rejects any command that contains `git commit` plus a `-n`-like flag (even `grep -n`), so run git commits as their own command.

## 2026-06-25 — Fix Liftosaur import from file / paste
- **Bug**: "Import from file / paste" failed for users who uploaded their Liftosaur export. Liftosaur's *Settings → Export data* downloads a JSON file (`liftosaur-YYYYMMDD.json` = the full `IStorage` object), but `loadData()` only ran `parseLiftoHistory()`, which understands the Liftoscript *text* history format. JSON in → `[]` out → "No workout data found" alert. Pasting the text format worked; uploading the real file did not.
- **Fix** (`app.js`): Added `parseLiftosaurExport(text)` router that JSON-detects (`{`/`[` prefix) and routes to a new `parseLiftosaurJSON(storage)`; otherwise falls back to the text parser. `parseLiftosaurJSON` walks `storage.history[].entries[]`, emitting the same unified shape as the text path (`completedReps`/`completedWeight` win over planned values, unilateral reps summed, `isCompleted:false` sets dropped, duration from `endTime-startTime`).
- **Builtin names**: full Liftosaur builtin id→name map embedded (`LIFTO_BUILTIN_NAMES`, 182 entries, snapshot of their `allExercisesList`) so builtin ids never surface verbatim.
- **Custom exercises** (follow-up): custom exercises have random ids (`xwjkbkwg`) — without resolution they showed mangled ("Xwjkbkwg") and fell into "Other". Now `parseLiftosaurJSON` builds a map from `settings.exercises` (id→def): name = custom def name → inlined `entry.exercise.name` → builtin map. Muscle group for customs comes from their own `meta.targetMuscles`/`synergistMuscles` via `MUSCLE_TO_GROUP` (`liftoMuscleFromMeta`) — authoritative over `guessGroup()`. Deleted/unrecoverable customs (id-only, gone from `settings.exercises`) are labeled "Custom exercise" rather than a fake-titlecased id.
- **Never fail silently**: wrapped the cloud sync in `loadData` in try/catch (was an unhandled rejection swallowed by the global handler); added `reader.onerror` to `readFile`; `loadData` now returns a success boolean.
- **Copy**: updated the import card hint + drop-zone subtitle to say it takes the `.json` export.
- **Tests**: `tests/ui/liftosaur-import.spec.js` (text regression, JSON import, bad-JSON error) + `tests/ui/liftosaur-custom-exercises.spec.js` (runs against a real 261-workout export in `~/Downloads`, self-skips if absent — asserts zero mangled names, customs classified by meta). SW cache bumped to `barbellistics-v53`.
- **Gotcha**: app JS now lives in `app.js` (split from `app.html`); top-level `let workouts` is a lexical global, NOT a `window` property — read it by bare name in `page.evaluate`, not `window.workouts`. (CLAUDE.md still says "everything in app.html" — stale.)

## 2026-06-25 — Disconnect no longer deletes historical workout data
- **Bug**: Disconnecting any source (`disconnectLiftosaur/Hevy/Strava`, app.js) hard-deleted all of that source's `workouts` rows via `deleteWorkoutsFromCloud()` — silent, irreversible data loss with no confirmation. Reported after a user disconnected Liftosaur (stopped paying for API key) and lost their entire lifting history.
- **Fix**: Disconnect now only removes the credential (`deleteCredentialFromCloud`) and stops syncing — it keeps both the in-memory arrays and the cloud `workouts` rows. Removed the `deleteWorkoutsFromCloud` + array-clear from all three disconnect functions.
- **New explicit delete path**: Added confirm-gated `deleteLiftosaurData/deleteHevyData/deleteStravaData/deleteStrongData` that delegate to the existing low-level `clear*Data()` functions. Wired them to: (a) new "Delete synced data" buttons on each source card's connected-state row, and (b) the pre-existing Data-management "Clear" buttons (which previously deleted with NO confirm).
- **Orphan affordance**: After disconnect the card flips to the auth form, so added `.orphan-data-notice` ("Your N imported … workouts are still saved. Reconnect above to resume syncing." + Delete button), toggled by new `_updateOrphanNotice(source, connected, count)` from the three `update*UI` functions.
- **Also**: `clearAllCloudData()` ("Clear all workout data") now confirms once; `clearStravaData()` now calls `updateHybridTabVisibility()`. Bumped SW cache `barbellistics-v50` → `v51`.
- **Gotcha**: `clear*Data()` are the shared low-level deleters used by `clearAllCloudData` — keep the `confirm()` in the `delete*Data` wrappers, NOT in `clear*Data`, or bulk-clear would prompt 4×.
- **Recovery note for already-lost data**: hard DELETE = gone from table; only recoverable via Supabase backup / PITR from before the disconnect.

## 2026-04-02 — Strava API branding compliance & deauthorization
- **Branding (Commit 1)**: Replaced custom OAuth button with official "Connect with Strava" SVG (48px, #FC5200); changed links to "View on Strava"; added "Compatible with Strava" badge
- Updated Strava brand color from `#FC4C02` to official `#FC5200`, replaced hardcoded values with `var(--strava)` CSS variable
- **Deauthorization (Commit 2)**: Created `strava-webhook` edge function to handle athlete deauth events: queries `athlete_id` in `service_secrets`, deletes credentials + `connected_services` entry + all Strava workouts
- Added "Powered by Strava" attribution on cardio tab and workout card footers (required by Strava API guidelines)
- Updated privacy policy with Strava section: single-user access, no reselling, no AI training, automatic deauth deletion, no GPS storage
- Gotchas: (1) Strava brand guidelines require exact color + official button design; (2) Deauth webhook must handle missing user gracefully (athlete may not have used Barbellistics before)

## 2026-04-02 — Settings layout redesign + GDPR export
- Redesigned settings sub-nav: left sidebar (desktop), horizontal pills (mobile)
- Consolidated Weight Unit, Profile, Bodyweight into single "Body & Units" card
- Added unified "Save Preferences" button (`saveAllPreferences()`) — single batch cloud save
- Removed scattered inline onchange/onkeydown save handlers; unit toggle stays instant
- Added GDPR data export: `downloadAllUserData()` with paginated workout fetch + JSON download
- Gotcha: Supabase caps queries at 1000 rows — must paginate workout export

## 2026-04-02 — MEV/MRV volume guidelines feature
- **Database (Migration 010)**: Added `mev` (INTEGER, default 10) and `mrv` (INTEGER, default 20) columns to `user_preferences` table, range 1-50
- **Settings UI**: New "Volume Guidelines" field in Body & Units card with two labeled number inputs (MEV, MRV in sets/week)
- Values persist to Supabase via existing `saveAllPreferences()` batch save
- **Chart updates**: "Avg Weekly Sets per Muscle Group" chart now dynamically uses user's values:
  - Bar colors: orange (below MEV), green (in range), red (above MRV)
  - Dashed reference lines with labels: `MEV (12)`, `MRV (18)` (example values)
  - Subtitle updates: "Guidelines: MEV ≥12 · MRV ≤18 sets/week"
  - Chart info tooltip explains MEV/MRV definition + settings link
- Gotcha: Default fallback (10/20) needed in JS for users before migration; test with fresh + existing accounts

## 2026-04-02 — Full-screen workout detail overlay
- **UI**: New "Full Details" button on workout card footer → slides in full-screen detail view from right
- **Lifting workouts**: Hero stats grid (volume, sets, duration, RPE, top lift, HR, calories), muscle activation radar chart (sets vs volume normalized), exercise volume bars, set intensity chips (RPE-opacity), muscle group pills
- **Cardio/Strava workouts**: Distance, duration, pace, HR, power, elevation, suffer score, calories + activity badge + splits/efforts tables
- **Responsive**: Full mobile viewport (with safe area insets for notch), max-width 900px centered on desktop; sticky header with back arrow + title + effort badge
- **Interactions**: Close via back button, Escape key, or backdrop click; body scroll locked while open; all charts (radar, bar) use `maintainAspectRatio: false`
- **Gotchas**: (1) Radar chart requires 3+ muscle groups or won't render (avoids sparse data); (2) Fixed positioning needs explicit `overflow: hidden` on body during modal open; (3) Sticky header needs top anchor on detail-body scroll, not document; (4) Lazy chart instantiation saves memory vs pre-creating for all workouts

## 2026-04-02 — Workout detail refinements: charts layout, set history, button prominence
- **Charts layout (desktop)**: Radar chart + Volume by Exercise now side-by-side on desktop using `.wd-charts-row` grid; stacks vertically on mobile (≤768px)
- **Set Breakdown overhaul**: Revamped cell design with full-width flexbox layout (no grey gaps); each set chip now shows weight delta vs previous workout (+10 green, -5 red, or "new" for extra sets); exercise header displays "Last: 3s × 135lbs" for quick historical comparison
- **"View Full Details" button**: Moved to full-width accent-bordered row between exercise table and source attribution line; much more visible with hover-to-fill animation; hidden inside detail overlay footer (passes null idx to avoid duplicate button)
- **Pattern discovered**: Multi-chart responsive layout benefits from CSS Grid with `auto-fit` to handle varying sizes while maintaining alignment; chart sidebar scrolls independently on mobile
- **Gotcha**: Set history comparison requires fetching previous workout's sets by exercise name — must handle missing/renamed exercises gracefully (show "new" indicator if no match found)

## 2026-04-02 — Strength standards attribution cleanup
- Removed generic attribution text from comparison tab ("Percentile data from StrengthLevel...") to clean up UI density
- **Pattern**: Third-party attribution requirements vary — Strava requires prominent branding (CVS buttons, "View on Strava" links), while StrengthLevel attribution can be implicit (standard data sourcing)
- **Gotcha**: Verify attribution requirements with each API provider's ToS before removing; some require explicit text, others don't. Document decisions in code comments when non-obvious

## 2026-04-02 — Mobile responsiveness optimizations (480px and 768px)
- **Workout cards (480px)**: Muscle pills capped at 3 with overflow indicator (e.g., `Core Legs Back +1`); activity badges truncated at 110px with ellipsis; pills row capped at 22px height
- **PR table (480px)**: Date and Sparkline columns hidden entirely, leaving Exercise, Best Set, Est. 1RM, Period Change; "Best Set" format shortened from `405lb × 2 reps` to `405lb ×2`
- **PR table (768px)**: Sparkline column hidden; all cells forced to `nowrap` to prevent text wrapping; tighter padding and smaller font sizes
- **Pattern discovered**: Mobile view optimization often requires hiding non-essential columns (date, charts) and abbreviating labels to fit constrained widths; test thoroughly at 480px and 768px breakpoints
- **Gotcha**: Pills overflow indicators need manual counting (if count > 3 show "+N"); ellipsis truncation works best with fixed-width containers and `white-space: nowrap`

## 2026-04-03 — PR table Period Change colors & Est. 1RM/True Max toggle
- **Period Change coloring**: Switched from amber badge backgrounds to inline text colors (green for positive improvement, red for negative regression); simpler, more consistent cross-device
- **Est. 1RM / True Max toggle**: Added toggle buttons in PR table header to switch between estimated 1RM (via formula) and actual max weight lifted; toggle persists to localStorage
- **Implementation**: Leverage existing `getAllTrueMaxes()` function (already existed); store mode in `_prMode` state variable; `setPRMode()` updates chart and row values dynamically
- **Pattern**: Metric/source toggle logic decoupled from color logic — always determine color by delta direction (positive/negative), not by metric type
- **Gotcha**: None discovered; straightforward data source swap since both `getAllPRs()` and `getAllTrueMaxes()` return same data shape

## 2026-04-03 — Remove activity badge from merged workout cards
- **Context**: "Lifting + WeightTraining" badge appears on merged workouts (lifting data source + Strava combined on same day); redundant since muscle group pills (Core, Legs, Back, Arms, etc.) already indicate workout type
- **Change**: Removed `typeBadgeHtml` append in merged workout card pills row rendering — badge no longer displays on merged cards
- **Rationale**: Muscle pills are clearer and more informative than generic activity type badge; saves precious horizontal space on mobile (480-768px) where cards are cramped
- **No gotchas**: Lifting-only workouts still display "Lifting" badge as expected; only merged workout display changed

## 2026-04-03 — Mobile PWA polish: scrollbars, inputmode, 100dvh
- **Scrollbar hiding**: Added `::-webkit-scrollbar { display: none }` + `scrollbar-width: none` for CSS to hide native scrollbars on iOS/Android, creating cleaner native app feel
- **Input keyboard optimization**: Added `inputmode="numeric"` to integer inputs (age, MEV, MRV, goals) and `inputmode="decimal"` to bodyweight field — mobile browsers now show numeric keyboard instead of full QWERTY
- **Keyboard resize handling**: Changed `100vh` to `100dvh` (dynamic viewport height) throughout app + manifest, with `100vh` fallback for older browsers — fixes issue where mobile keyboard opening resizes layout awkwardly
- **Verification**: All PWA polish already in place (6/8 of best practices): overscroll-behavior bounce prevention, tap-highlight removal, input zoom prevention (font-size: 16px), manifest standalone + portrait, `-webkit-overflow-scrolling: touch`, safe area insets throughout
- **Skipped**: "App Shell" strategy (fixed body, internal scroll container) not worth refactor since current fixed header/fixed bottom bar + normal body scroll already works well with existing overscroll-behavior prevention
- **Gotchas**: `100dvh` degrades to `100vh` in fallback, still works fine; mobile device logical width often 360-375px (not 480px), test with actual device or DevTools mobile emulation
- **Patterns discovered**: (1) Mobile PWA optimization is cumulative — each small win (scrollbar, keyboard, viewport units) compounds into more native feel; (2) Vendor prefixes still critical for cross-browser mobile support (`-webkit-*` for iOS, Android Chrome); (3) Feature parity check (already-done vs new-to-add) prevents redundant work and identifies quick wins

## 2026-04-03 — PR tab toggle: stats and sparklines now respect mode switch
- **Bug**: Est. 1RM / True Max toggle buttons existed but didn't affect sparkline charts or the stat cards (Highest, Improving/Declining, Avg Change) — toggle only updated the table row values
- **Root causes**:
  1. `sparklineSVG()` always plotted `h.maxE1RM` regardless of mode — should use `h.maxWeight` when in true max mode
  2. `renderPRStats()` always used `getAllPRs()` and `maxE1RM` for stat calculations — should respect `_prMode`
  3. `setPRMode()` didn't call `renderPRStats()` — stat cards were never re-rendered on toggle
- **Fix**: (1) Updated `sparklineSVG()` to check `_prMode` and use `maxWeight` for true max trend; (2) Updated `renderPRStats()` to use active mode for all calculations (Highest, trend analysis, avg change); (3) Added `renderPRStats()` call in `setPRMode()` to refresh stats immediately on toggle
- **Pattern**: UI state changes (toggles, filters) must refresh ALL dependent render functions, not just the primary table/chart — audit dependent calculations to ensure consistent mode propagation
- **Gotcha**: Trend sparkline SVG caches data at initialization — must explicitly pass the correct metric (maxE1RM vs maxWeight) to avoid stale charts on mode switch; calling `sparklineSVG()` during `renderPRStats()` ensures freshness

## 2026-04-20 — Muscle classification reclassification & secondary muscle groups
- **Primary muscle reclassification (major overhaul)**:
  - All deadlift variations (conventional, RDL, stiff-leg, trap bar, sumo, deficit, single-leg) → **Legs** primary (was Back)
  - Hip-hinge movements (good morning, kettlebell swing) → **Legs** primary (was Back)
  - Olympic lifts (clean, clean & jerk, snatch, hang clean) → **Legs** primary (was Back)
  - All above movements get **Back** as secondary muscle group
  - **Rationale**: Deadlifts and Olympic lifts are primarily leg-driven movements with significant back involvement; classification now reflects primary driver of movement
- **Secondary muscle groups (new feature)**:
  - Added `secondaryMuscleGroups` array to 50+ compound exercises (structured as `[{ name: 'Arms', weight: 1 }, ...]`)
  - Examples: Bench press → Arms + Shoulders; Pull-up → Arms; Squat → Core; Overhead press → Arms; Bent-over row → Arms, etc.
  - Secondary muscles count at **50% weight** in all charts (configurable via `SECONDARY_WEIGHT` constant = 0.5)
  - Pills and card displays remain primary-only for clean visual presentation (no clutter with secondary badges)
- **PPL chart fix**: New `armsPPLCategory()` classifier routes tricep exercises (pushdowns, skullcrushers, dips) → **Push** and bicep exercises (curls) → **Pull** (previously all Arms were bucketed as Pull, distorting PPL balance)
- **Improved data sourcing**:
  - `refreshHevyExerciseDB()` now fetches Hevy's exercise templates API for muscle data (more comprehensive than manual mapping)
  - `refreshExerciseDBFromAPI()` reads `synergistMuscles` from Liftosaur (in addition to `targetMuscles[0]`), capturing secondary muscle data from source APIs
  - `guessGroup()` regex expanded: improved deadlift/RDL detection, better coverage for pull-ups, chin-ups, pushdowns, sit-ups, etc.
- **Data migration**: Existing workouts loaded from Supabase are automatically enriched with current classifications (reclassified primaries + new secondaries) — no manual re-sync required
- **Patterns discovered**:
  1. Muscle classification affects downstream analytics (PPL splits, volume-by-muscle charts, muscle frequency) — centralize classifier logic in one place (`guessGroup()`) and test extensively
  2. Compound exercises have secondary muscle synergy patterns that correlate with exercise mechanics (hip hinge → back, pressing → arms) — mapping these improves analytics accuracy without complicating UI
  3. Secondary weight parameter (50%) balances contribution to volume charts without overwhelming primary muscle metrics — allows nuance while keeping signals readable
- **Gotchas**:
  1. Changing primary muscle on historical data requires re-processing all workouts — leverage automatic enrichment during load, but verify PPL/volume charts reflect new classification
  2. PPL classification requires understanding tricep-vs-bicep distinction (curl = pull, pushdown = push) — regex-based classifier can be ambiguous; test with actual exercise names from Liftosaur/Hevy
  3. Secondary muscle weight (50%) is a design choice, not a discovered value — if future analytics show different balance (e.g., 33% or 60%), update constant and re-render charts
  4. Muscle reclassification (especially deadlifts Legs → back) may surprise users with sudden chart changes on first load — no UI warning implemented, but changes are factually correct and improve classification accuracy


## 2026-04-03 — Volume & Frequency tab layout restructure
- **Layout reorganization**:
  1. **Volume by Muscle Group** — full-width card (primary metric)
  2. **Duration + Density** — side-by-side row (complementary metrics showing time efficiency)
  3. **Avg Weekly Sets per Muscle** — full-width card (frequency detail)
  4. **Training Frequency + Volume Change** — side-by-side row (session frequency + trend)
  5. **PPL Balance** — full-width card (periodization overview)
  6. **Monthly Volume by Muscle** — full-width card (historical trend)
- **Rationale**: Original layout had Duration and Density as separate full-width cards, creating vertical scrolling fatigue. Pairing Duration (time per session) with Density (reps or tonnage per minute) as side-by-side cards emphasizes their relationship: density answers "am I training smarter in less time?" while duration answers "how long am I spending per session?"
- **CSS approach**: Used `.volume-row-2col` grid (same pattern as existing rows) with `grid-template-columns: 1fr 1fr` and `gap: 16px`; stacks to single-column on mobile (≤768px) via media query
- **Chart dimensions**: Both Duration and Density charts fit within 50% width on desktop (no overlap); mobile stacking handled by media query without chart resize needed
- **UX pattern**: Full-width cards used for "big picture" metrics (total volume, PPL splits, trends); side-by-side cards for related metrics that answer complementary questions (time vs intensity, session count vs volume change)
- **No gotchas**: Straightforward HTML restructuring; no state changes needed; charts render correctly at both 50% and 100% widths due to responsive container queries in chart library

## 2026-04-20 — Chart info tooltip & export button refinements
- **Tooltip width increase**: Expanded `.chart-info-tooltip` `min-width` from 200px to 280px for better text wrapping and readability on inline help text
- **Save Image button layout**: Changed `.chart-save-btn` from `inline-flex` to `flex` with `width: 100%` to place button on its own line below description text (was previously cramped inline with tooltip content)
- **Context**: Chart info 3-dot menu tooltips contain help descriptions + export button; refinements improve mobile affordance and layout clarity
- **No gotchas**: CSS-only changes; tested on mobile and desktop viewports

## 2026-04-03 — Doughnut chart display fixes (Volume & Frequency tab PPL chart)
- **Problem**: PPL doughnut chart in 240px container was rendering at natural size (180px tall) with ~30px whitespace below, not filling container height
- **Fixes applied**:
  1. Changed `maintainAspectRatio: false` → `true` — lets Chart.js calculate appropriate height based on chart's natural aspect ratio instead of forcing canvas to stretch
  2. Added `tall` class to chart wrapper (300px height instead of 240px) — matches Muscle Group Distribution chart container height for visual consistency
  3. Added `doughnutOuterLabels: { enabled: false }` to chart plugin config — matches Muscle chart's plugin settings
- **Root cause**: `maintainAspectRatio: false` doesn't force content to fill container; it only tells Chart.js to ignore aspect ratio when sizing canvas. The doughnut itself sizes based on available space and radius settings.
- **Gotcha**: Changing `maintainAspectRatio` may cause slight height variance — test on all data ranges (empty/small/large datasets) to ensure no overflow. Doughnut charts with fixed containers need this setting paired with appropriate wrapper heights.
- **Pattern**: Default to `maintainAspectRatio: true` for dashboard charts; use `false` only with explicit sizing logic or full-screen overlays

## 2026-04-20 — About page creation & marketing site expansion
- **Created `about.html`**: Standalone About page (responsive, dark mode) with same design system as landing page
- **Page sections**:
  1. Hero — "Built by a lifter who couldn't find the right dashboard"
  2. The Gap — 4-card grid explaining problem: endurance has TrainingPeaks/Garmin, lifting has great loggers but no analytics, hybrid has nothing
  3. Meet the Founder — Photo placeholder (left) + bio (right) covering 15 years in SaaS, data/AI for gym GTM, fitness journey from running → Ironman 70.3 → CrossFit → lifting; includes tag pills for background
  4. Photo grid — Two side-by-side placeholder slots for training + race/outdoor photos
  5. Montreal section — Built with love in Montreal, QC; highlights outdoor culture, fitness community, world-class athletes; Quebec flag + banner card
  6. CTA — "Ready to see your data?" with Get Started button
- **Index.html update**: Added "About" link in footer under new "Company" column
- **Photo implementation**: Placeholder divs use `<div class="placeholder-text">...</div>` — replace with `<img src="public/photos/your-image.jpg" alt="...">` for real photos
- **No gotchas**: Straightforward HTML/CSS; design consistent with index.html; responsive at all breakpoints

## 2026-04-03 — Remove sample data banner from landing page hero
- **Change**: Removed "Try free with sample data · No credit card required" badge from hero section of `index.html`
- **CSS removal**: Deleted `.hero-badge` styles and `@keyframes slideDown` animation that powered the banner fade-in effect
- **Rationale**: Sample data messaging may confuse new users or undermine trust in real analytics; cleaner hero without promotional badge
- **No gotchas**: Straightforward removal; no dependent UI elements or state changes needed

## 2026-12-04 — Year in review, record markers, Period vs Period gap (desktop 0.2.10)
- **Year in review** (`js/local-year-review.js/.css`, desktop only): Overview hero button, View menu ⌘⇧Y. Sessions, time, tonnage, months, streak, favorite day, heaviest week, all-time bests, biggest e1RM gains, go-to lifts, conditioning, fun comparisons.
- **Share images**: "Summary" (1080×1350) and "Full stats" (1080×tall) PNGs via `local:image:save` IPC → native dialog defaulting to Downloads; PNG signature + 20 MB cap + atomic write.
- **Strength Progress**: rings on every new all-time best, filled dot on the best ever, "★ New all-time best" tooltip line.
- **Period vs Period**: crosshair plugin (`bbCrosshair`) with live green/red gap and "ahead/behind" tooltip.
- **Removed** the "record cabinet" panel and `js/local-records.css`; pure record helpers kept for the save-time PR celebration.
- **Gotcha**: bodyweight lifts are excluded from % gains (added load ≠ total load gives +550% nonsense). Charts that moved to Volume/Training Load tabs needed tests to switch tab first.

## 2026-12-04 — Desktop sync: automatic, visible, one-click (desktop only)
- **Real-account probe (installed 0.2.10, download only)**: Hevy 223 workouts in 2s, Garmin 1,600 in 6.5s, Strava 1,680 in 30s. All three connections work; Strava's full re-download was the slow part.
- **Automatic sync**: on launch, on returning to the window, and every 10 min check; the desktop process (`providers.autoDue`) decides what is due (older than 1 h), backs off after failures (15 min doubling, max 24 h; rate limits honour Retry-After/budget), and stops on a refused key until reconnect. Toggle in Settings → Sources (`auto_sync` pref).
- **Strava quick sync**: routine syncs read `after = latest saved − 30 days` (one request instead of nine); a full pass runs weekly or via "Re-download full history".
- **What was loaded**: `store.saveWorkouts` returns added / updated / unchanged + newest names; kept in new SQLite table `sync_state` (migration 2, non-secret, never exported). `status()` no longer decrypts keys every poll.
- **UI**: Overview sync strip (state, per-app chips, last result with the new workouts, Sync now / Cancel / Open Sources), toolbar sync button with error badge, File → Sync Now (⌘R), Settings cards show last sync, counts and retry time. Connecting now downloads history immediately.
- **Fixes**: rotated Strava refresh token is saved even if the sync is canceled; commit no longer rewrites the vault (could overwrite newer tokens); a "busy" refusal no longer cancels the running sync; duplicate IDs from shifting pages are skipped instead of failing; errors no longer show "Error invoking remote method…"; background syncs don't jump to Settings and wait for an open workout sheet/detail to close before reloading.
- **Gotcha**: schema 2 means 0.2.10 refuses a database opened by this build ("newer version") — expected for an upgrade, but never point a dev build at the real profile.
- **Real-account run of the new build (profile copy)**: a source-run Electron can't read the installed app's keys (its Keychain item is "Electron Safe Storage"); the packaged build asks macOS for "Barbellistics Local Safe Storage" because the app is ad-hoc signed, so every update shows that Keychain dialog. Auto-sync started 4s after launch on the real library. Fixes from this run: an unreadable key is "locked" (not "provider refused access"), the first status read no longer blocks on the Keychain, the strip says "Checking your connected apps…" before status arrives, and progress says "Unlocking your saved key…" while macOS waits.
- **Real-account result (packaged build, profile copy)**: auto-sync started 4s after launch and finished in 32s with 1 new Hevy workout (223 Hevy / 1,680 Strava / 1,600 Garmin checked, every request HTTP 200). Sync now then took 5.1s; Strava quick mode made 1 request (`after` = Nov 4, 25 activities) instead of 9. Strava renewed its token during the test, so the renewed `strava.enc` was copied back to the real profile (old file kept as a scratch backup); the installed 0.2.10 reads it without error.

## 2026-12-06 — README rewritten around Barbellistics Local
- README now covers only the desktop app: hero screenshot, gallery of 8 sample-data screenshots (`docs/images/readme/`), all current features (races, GPS/OSM maps, exercise technique, year in review, AI fill/notes, auto sync), install and build-from-source.
- Download links point to `releases/latest` with the asset name pattern, so they no longer go stale each release; `docs/desktop-updates.md` and `docs/local-desktop.md` updated to match.
- GitHub About description and topics changed to the local app.
- Gotcha: screenshots come from **Try sample data** in a temp profile (`BARBELLISTICS_TEST_DATA_DIR`), never the real library, since the README is public. Sample data has no races or Strava recordings, so those pages make weak shots.

## 2026-12-06 — Race course maps: Garmin GPS fills legs without a route
- Garmin's Personal API has no route endpoint; the only GPS source is `download-service/files/activity/{id}` (original ZIP with one FIT file). New `desktop/garmin-route.cjs` unzips it (central directory, deflate or stored) and reads record messages (timestamp, position_lat/long; compressed timestamps, both endiannesses, developer fields skipped). Only times and coordinates cross the bridge; the file is never saved.
- `providers.garminRoute(id)` accepts saved Garmin IDs only; the renderer caches the timed route in the recordings IndexedDB under `local:garmin:<id>:route`, so each file is downloaded once (404 → cached as empty).
- Races course map: each leg tries its own saved route, then any Garmin recording of the event (multisport parent or the leg's own Garmin copy) cut to the leg's start → start + elapsed. Every leg is now in the legend; a leg with no GPS says "no GPS" with the reason underneath.
- **Gotcha**: V8-serialized IndexedDB blobs don't contain property names as plain strings, so `strings | grep latlng` gives false "no GPS" results. Ask the page (`indexedDB` in an Electron probe) instead. The Muskoka bike did have 11,061 GPS points.
- **Gotcha**: copying a profile while its preview is running copies `Singleton*` locks; a second Electron on that copy quits at once until they are deleted.
- Workout pages use the same Garmin route: a Garmin-only outdoor workout gets a "Workout recording" section with its own route, and a Strava recording without GPS falls back to its Garmin copy or the shortest Garmin activity covering its time span (route titled "Route · Garmin · <name>", still linked to Strava's chart). Indoor/gym types (`INDOOR` regex, Strava `trainer`) never trigger a download.
