# CLAUDE.md - Barbellistics Project Memory

> **Session logging rules:** Do NOT append histories/change logs here. Keep under 350 lines. Log sessions in `docs/session-log.md` (date, goal, bullet changes, key gotcha). This file is **evergreen reference only**.

## Working Principles

### Before Implementing Anything Non-Trivial
Spin up parallel agents to explore the solution space first:
- **Architect agent** — data flow, component boundaries, edge cases, trade-offs
- **Security agent** — attack surface, input validation, auth paths, data exposure risks
- **UI/UX agent** — athlete perspective: does it feel fast, beautiful, data-rich?

Only proceed to implementation once all three angles are resolved. For simple bug fixes, inline reasoning is fine.

### The User: An Athlete Who Loves Data
Every UI decision should be judged through this lens:
- **Data density matters** — athletes want numbers, not empty states; show context (vs. last week, vs. PR)
- **Beautiful by default** — charts should be polished, consistent, export-worthy
- **Speed is a feature** — perceived performance (skeleton states, instant feedback) is as important as actual perf
- **Mobile-first** — most logging happens on a phone at the gym

### Never Fail Silently
- All `catch` blocks must log or surface a human-readable error — never `catch(e) {}`
- Edge function errors must return `{ error: string, detail: string }` — never a bare 4xx with no body
- Client-side: show a toast/banner on failure; don't leave the UI in a broken state
- Async operations (sync, parse, export) need loading + error states in the UI

### Security Non-Negotiables
- `escapeHtml()` on **all** user-supplied strings before DOM insertion
- No API keys or secrets in client-side code — edge functions only
- Always validate and sanitize at system boundaries (user input, external API responses)
- OAuth CSRF: `crypto.randomUUID()` state param + sessionStorage validation on every OAuth flow
- RLS enforced on every Supabase table — test that users cannot read other users' rows
- Before adding any new data collection: ask "do we need this? how long do we keep it?"

### Test Before You Ship
- Manually verify the happy path AND at least one failure path before marking done
- For any auth/payment flow: test with an expired session, a network error, and a malformed response
- For UI changes: check at 480px, 768px, and desktop; check light and dark mode

### Code Quality
- Prefer correct, complete implementations over minimal ones.
- Use appropriate data structures and algorithms — don't brute-force what has a known better solution.
- When fixing a bug, fix the root cause, not the symptom.
- If something I asked for requires error handling or validation to work reliably, include it without asking.

## Project Overview

**Barbellistics** — single-file PWA fitness analytics dashboard. Everything in `app.html` (~8,000 lines): HTML, CSS, vanilla JS, no build step. Backend: Supabase (auth, Postgres, edge functions). Deployed via Cloudflare Workers.

- **Stack**: Vanilla JS, Chart.js 4.4.0, Supabase SDK, localStorage. No framework, no bundler, no tests.
- **Files**: `index.html` (landing/auth), `about.html` (founder), `privacy.html` → redirects to `security.html`, `security.html` (privacy+security policy), `app.html` (PWA dashboard)
- **Auth flow**: `/` → auto-redirect to `/app.html` if session; `/app.html` → redirect to `/` if no session

---

## Code Layout (app.html)

| Section | Lines (approx) | Description |
|---------|----------------|-------------|
| CSS variables & themes | 17-67 | Light/dark theme via `[data-theme]` |
| Global styles | 68-640 | Cards, charts, header, stats grid, breakpoints |
| Tab HTML | ~1300-1800 | Overview, Workouts, Volume, PRs, Comparison, etc. |
| State variables | 1873-1930 | Global arrays, page counters, observers |
| Parsing (Liftosaur/Hevy) | ~2100-2350 | Parse API responses into unified format |
| Multi-source merge | 2222-2334 | Group by day, merge Strava + lifting |
| Effort scoring | 3026-3154 | Percentile-based 0-100, by workout type |
| Muscle mapping | 2594-2736 | MUSCLE_TO_GROUP, BUILTIN_EXERCISE_DB |
| Workout list JS | 4608-4938 | Filter, sort, paginate, render cards |
| Workout detail overlay | 5175-5450 | Full-screen detail view, radar chart |
| Strava OAuth & sync | 5623-6404 | Auth flow, token refresh, incremental fetch |

---

## Architecture Notes

### Data Flow
1. User connects Liftosaur/Hevy/Strong API key or Strava OAuth
2. Data fetched via Supabase edge function proxy (`proxy-api`) — never direct from client
3. Parsed into unified workout objects, merged by calendar day (`buildAllWorkouts()`)
4. Stored in Supabase `workouts` table (JSONB `data` column)
5. Rendered client-side with infinite scroll (IntersectionObserver, 30/page)

### Supabase Tables
- `user_preferences` — theme, units, bodyweight, sex, age, orm_formula, bw_volume_enabled, mev, mrv, workout_goal_monthly/weekly (20 cols)
- `connected_services` — non-sensitive connection metadata per service (liftosaur, hevy, strava, strong)
- `service_secrets` — encrypted credentials (BYTEA via pgcrypto); RLS enabled, no policies (service_role only); auto-deleted via trigger on connected_services DELETE
- `workouts` — source, source_id, workout_date, data (JSONB); unique on (user, source, source_id)
- `subscriptions` — Stripe subscription status, period dates (current_period_start/end)
- `strength_standards` — 304 rows (19 exercises × 2 sexes × 8 weight classes), P25/P50/P75/P100
- `age_multipliers` — 12 rows (2 sexes × 6 age bands)

### Edge Functions
| Function | Auth | Purpose |
|----------|------|---------|
| `proxy-api` | JWT | Proxies Liftosaur/Hevy APIs with SSRF protection |
| `strava-auth` | None | Strava OAuth token exchange (client secret server-side) |
| `strava-webhook` | None (`verify_jwt: false`) | Strava deauth events (cascades deletes) + per-activity `delete` events (removes the single matching workout row) |
| `stripe-checkout` | Internal (`verify_jwt: false`) | Creates Stripe checkout sessions |
| `stripe-webhook` | HMAC-SHA256 | Processes Stripe subscription events |
| `delete-account` | JWT | Account deletion |
| `parse-whiteboard` | JWT | Proxies whiteboard photos to Claude Vision API |
| `sync-resend` | JWT | Syncs user contact to Resend (tier, sources, workout count) |

CORS: all functions allow `https://www.barbellistics.com`, `https://barbellistics.com`, `http://localhost:8787`

### Stripe
- Monthly `price_1TGSkUDN3pZmqVutVx8A0ITp` ($2.99), Yearly `price_1TGSkUDN3pZmqVutZ3WFvmrY` ($24.99), 7-day trial
- Premium tabs: Progress, Cardio, Comparison. Free: Overview, Workouts, PRs, Volume & Frequency
- `isPremium()` gates features; update 3 places when changing tiers: tab HTML `data-premium`, `switchTab()` array, pricing page

### Strava
- OAuth scope: `read,activity:read_all,activity:write`; client secret server-side only
- Token auto-refresh when <60s from expiry; rate limiting persisted to localStorage
- Branding required: "Connect with Strava" (SVG 48px), "View on Strava" links, "Powered by Strava" on data screens
- Brand color: `#FC5200` (CSS var `--strava`) — **never use for app UI, only Strava-labeled elements**
- Deauth webhook: `strava-webhook` matches `athlete_id` → cascades deletes credentials → services → workouts; returns 200 OK always (idempotent)
- Activity-delete webhook: `object_type=activity` + `aspect_type=delete` → maps `owner_id` → user via `connected_services.credentials.athlete.id` → deletes the `workouts` row where `source='strava'` AND `source_id=object_id` (Strava `source_id` is always the activity id). No token verification (single-row blast radius, restorable by resync). Sync is otherwise append/upsert-only and never prunes.

### Workout Merge & Classification
- **Source priority**: Liftosaur > Hevy > Strong > Strava (hardcoded)
- **Types**: Lifting sources always `'weightlifting'`; Strava uses `classifyStravaActivity()`: HIIT set (CrossFit, Workout, Boxing...) → `'hiit'`; ~30 cardio types → `'cardio'`; `'WeightTraining'` → `'weightlifting'`
- **Effort scoring**: weightlifting = `volume × RPE_mult × density`; HIIT = `duration × HR × 1.2`; cardio = `duration × HR × terrain`; percentile 0-100 within type
- **Muscle resolution**: 7-level lookup: `_exerciseDB[name+equip]` → `_exerciseDB[name]` → `BUILTIN_EXERCISE_DB` → `MUSCLE_MAP` → `guessGroup()` regex fallback
- **Secondary muscles**: `SECONDARY_WEIGHT = 0.5`; contribute 50% to volume charts; triceps→Push, biceps→Pull via `armsPPLCategory()`

---

## Key Variables & Functions

**CSS Variables**: `--accent: #2563eb`, `--surface/--surface2`, `--border`, `--text/--muted`, `--red/--green/--blue/--purple`, `--strava: #FC5200`, `--hevy: #7c3aed`

**Core JS**:
- `buildAllWorkouts()` — merges all sources; called inside `showDashboard()` (don't call twice)
- `_buildWorkoutCard(w,i)` / `_buildWDLifting(w)` / `_buildStravaBody(w)` — list card + full-screen detail renderers. Clicking a list card opens the detail overlay directly (no inline expansion).
- `filterWorkoutsList()` — search + type + source + muscle filters + sort
- `workoutVolume(w)` / `effectiveSetWeight(name, weight, unit)` — volume calculations
- `toDisplayWeight(weight, srcUnit)` / `calc1RM(weight, reps)` — unit conversion, 1RM
- `fmtDuration(s)` (ceiling "1h 2m") / `fmtPreciseDuration(s)` ("HH:MM:SS")
- `switchTab(name)` — unified tab nav (desktop + mobile sync via `syncMobBar()`)
- `isPremium()` — subscription gate; `shareChart(chartId)` — PNG export
- `ageBandFromAge(age)`, `loadStrengthStandards()`, `upsertChart(id, data, opts, plugins)`
- `guessGroup(name)` — regex exercise classifier; `armsPPLCategory()` — PPL routing for arms
- `saveAllPreferences()` — batches all prefs into one cloud call
- `downloadAllUserData()` — GDPR export (paginated, JSON download)

**State**: `_wlFiltered[]` / `_wlPage` / `_wlObserver` (workout list pagination); `_sortField` / `_sortDesc`; `_activeMuscleFilters` (Set); `_prMode` ('est1rm'|'true_max', persisted to localStorage); `_cmpMetric` / `_cmpFilter`; `_includeSecondary` (global secondary muscle toggle)

**BW exercises**: `BW_MULTIPLIER` maps exercise → body fraction (Pull Up=1.0, Push Up=0.64). When `bw_volume_enabled`, volume adds `bodyweight × multiplier`.

---

## Critical CSS Patterns

**Safe area (notch)**: Every `header { padding }` override MUST use `padding-top: calc(env(safe-area-inset-top, 0px) + Npx)`. Never use `max()` or shorthand.

**Breakpoints**: 900px (single-col charts), 768px (bottom tab bar, mobile cards, hidden sparklines), 480px (2-col stats, overflow pills, hidden date cols)

**Mobile nav (≤768px)**: Fixed bottom 4-tab bar (Overview, Workouts, PRs, More) + bottom sheet for secondary tabs. Desktop: standard horizontal tab bar.

**Overflow pills (≤480px)**: Cap muscle pills at 3 with `+N` indicator. Activity badges truncated at 110px with ellipsis. PR table hides Date + Sparkline cols entirely.

**Responsive buttons**: `width: 100%; max-width: 320px; margin: 0 auto; display: block` — full-width mobile, centered desktop.

**Full-screen overlays**: `position: fixed; inset: 0; z-index: 1000`. Slide in `translate(-100%,0)→(0,0)`. Lock body scroll (`document.body.style.overflow='hidden'`). Close on Escape, back button, `.detail-overlay-close`. Max-width 900px centered on desktop.

**One page title (desktop)**: the toolbar title (`#desktop-toolbar-title`) is the page title. Tab content never repeats it: no in-page h1/h2, eyebrow + page heading, or heading/card title that restates the tab name. Open on a description, controls or the first card; cards keep h3. Hosted-only headings that restate the tab name get `.tab-heading` (hidden on desktop). Guarded by `desktop/tests/page-titles-headless.spec.mjs`.

**Dropdowns (desktop)**: use a plain `<select>`; `js/local-select.js` draws every one like the Strength Progress exercise picker (same field + ▼, same `.combo-list` list, keyboard, Escape closes only the list). Don't build one-off dropdowns or restyle a select's arrow/height. Guarded by `desktop/tests/dropdowns-headless.spec.mjs`.

**KPI motion and chart finish (desktop)**: `js/local-motion.js` animates every KPI value (odometer roll, LED Active Days), dresses tiles (small units, delta chips, label icons) and styles every Chart.js chart through one plugin. KPI tiles are dark scoreboards with Big Shoulders Display numbers (`--ds-score-*` in `local-design-system.css`, one set per Settings colour palette). Don't add per-chart gridline/radius/tooltip styling or one-off number animations; extend that file. Guarded by `desktop/tests/motion-headless.spec.mjs`.

**Chart headers**: 3-dot menu inline in h3 (`position: relative`, not absolute). SVG 14px, `--text` at 45% opacity. All chart legends: `usePointStyle:true, pointStyle:'circle', font.size:11`.

**Chart.js gotchas**:
- `maintainAspectRatio: false` only when you control container height explicitly (use for bar/radar charts in fixed wrappers; use `true` for doughnuts to avoid whitespace)
- Plugin options (goalLine, animation callbacks) **don't propagate on `chart.update()`** — must merge via `chart.options.plugins = {...chart.options.plugins, ...plugins}` every update. Use `upsertChart()` helper.

**PWA mobile**: `::-webkit-scrollbar { display: none }` + `scrollbar-width: none`. `inputmode="numeric"` on integer inputs, `"decimal"` on weight. Use `100dvh` with `100vh` fallback.

---

## Key Gotchas

- **DOM stability**: Use `getElementById()` with explicit IDs, not fragile `querySelector` chains
- **proxy-api URLs**: Strip leading slash — `new URL(endpoint.slice(1), baseUrl + "/")`
- **Supabase**: `.maybeSingle()` when row may not exist; `.single()` throws 406 on zero rows
- **Raw fetch vs SDK**: Use raw `fetch()` for user-facing ops (payments, syncs) to get real HTTP status
- **JWT + CORS**: `verify_jwt: true` → gateway blocks preflight (no CORS headers on 401). Use `verify_jwt: false` + internal validation for CORS endpoints. Always refresh session token before each authenticated edge function call.
- **Double render**: `buildAllWorkouts()` is called inside `showDashboard()` — don't call it separately before
- **State toggle propagation**: When a toggle affects multiple visualizations, explicitly call ALL dependent render functions (table rows, stat cards, sparklines). `sparklineSVG()` caches data — must be explicitly re-called with fresh data.
- **Schema parity**: Supabase silently ignores unknown columns on upsert. Run migrations before deploying code referencing new columns.
- **Service worker**: Bump cache version on every deploy. Current: `barbellistics-v4` in `sw.js`
- **`guessGroup()` regex order**: Legs pattern runs before Arms — `nordic` must be in Legs to avoid Arms `\bcurl\b` match. Prefix patterns like `lat ` are too broad (catches "Lat Raise" as Back).
- **Frequency chart dedup**: Dedup per-session (not per-week) — `hitInSession` resets inside workout loop, not week loop.
- **Workout loading**: `loadWorkoutsFromCloud(source, { since, until })` — paginated Supabase query with optional date range. Init loads last 12 months first for fast first paint, then background-fetches older history and re-renders. No local cache (removed to avoid multi-device staleness). `dedupWorkoutsBySourceId()` guards the background merge.

---

## Migrations Applied

| # | File | Purpose |
|---|------|---------|
| 005 | `add_subscriptions.sql` | Subscriptions table + RLS |
| 006 | `add_show_hybrid_tab.sql` | Hybrid tab visibility preference |
| 007 | `add_sex_age_band.sql` | Sex (TEXT) + age (INTEGER) on user_preferences |
| 008 | `strength_standards.sql` | 304 strength standards + 12 age multipliers |
| 009 | `encrypt_credentials.sql` | service_secrets + pgcrypto + helper functions |
| 010 | `add_mev_mrv.sql` | MEV/MRV columns on user_preferences |
| 011 | `add_workout_goals.sql` | workout_goal_monthly/weekly on user_preferences |
| 012 | `adjust_strength_standards.sql` | Corrected benchmarks for 6 exercises |
| 013 | `schema_alignment.sql` | Add 'strong' to CHECK constraints, RLS perf `(select auth.uid())`, function search_path fix, missing index+columns |
| 014 | `add_last_sync_at.sql` | `connected_services.last_sync_at` — cross-device cooldown source of truth |

---

## Code Review Protocol

1. **Database**: Query efficiency, proper indexes, data integrity, credential security
2. **UI/UX**: Mobile-first (320px–1024px+), touch targets ≥44px, dark mode parity, safe area handling
3. **Architecture**: Single-file organization, no unnecessary abstractions, pagination/lazy-loading, service worker cache version bumped
4. **Security**: `escapeHtml()` on user data, no inline onclick, OAuth state params, CORS allowlist, SSRF protection
5. **Personas**: powerlifter (heavy/low-rep), CrossFitter (mixed), runner (Strava-primary), bodybuilder (high volume), casual lifter
