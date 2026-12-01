# Barbellistics Main App Architecture

Updated 2026-11-30. This document covers the logged-in Barbellistics app only: `app.html`, `app.css`, `app.js`, Supabase migrations, and Supabase Edge Functions. It intentionally ignores marketing pages and WOD mini pages.

## Plain-English Summary

Barbellistics is a browser app with a Supabase backend. The browser owns the user experience and analytics rendering. Supabase owns identity, cloud storage, subscriptions, encrypted service secrets, and server-side calls to third-party APIs.

The most important boundary is this: the browser may hold a user's Supabase session token, but it must not hold service-role keys, Stripe secrets, Strava client secrets, Resend keys, or saved Liftosaur/Hevy API keys. Those sensitive values live behind Edge Functions and encrypted database storage.

## Main Files

| File | Role |
| --- | --- |
| `app.html` | Logged-in app shell and static DOM containers. Loads Chart.js, Supabase SDK, `app.css`, and `app.js`. |
| `app.css` | App styling, responsive layout, PWA-safe areas, overlays, tabs, charts, workout cards. |
| `app.js` | Main application logic: auth boot, cloud sync, source parsing, workout merge, chart rendering, settings, subscriptions, Strava push, manual/AI workout flows. |
| `sw.js` | PWA service worker. Network-first for HTML/API calls, cache-first for static assets. |
| `supabase/migrations/*.sql` | Database schema, RLS policies, indexes, encrypted secrets, subscriptions, standards data. |
| `supabase/functions/*/index.ts` | Edge Functions for protected third-party and admin operations. |

## Runtime Flow

1. The user opens `app.html`.
2. `app.js` checks the Supabase session.
3. `initApp()` starts several requests in parallel:
   - preferences
   - connected-service metadata
   - subscription status
   - strength standards
   - recent workouts from the last 12 months
4. The app renders the recent dashboard first for fast first paint.
5. Older workout history loads in the background.
6. Source arrays are merged by `buildAllWorkouts()`.
7. Charts and tabs render from the merged `allWorkouts` list.
8. Optional auto-reload syncs external sources if the user's settings allow it.

## Data Model

| Table | Purpose | Browser Access |
| --- | --- | --- |
| `user_preferences` | Theme, units, bodyweight, goals, chart/settings preferences. | User can CRUD own row through RLS. |
| `connected_services` | Non-sensitive connection metadata, such as `connected: true`, Strava athlete metadata, and `last_sync_at`. | User can CRUD own rows through RLS. |
| `service_secrets` | Encrypted service API keys and OAuth tokens. | No browser access. Edge Functions use service role plus helper functions. |
| `workouts` | Cloud-synced workout records, source id, source name, workout date, JSON workout data. | User can CRUD own rows through RLS. |
| `subscriptions` | Stripe customer/subscription state. | User can read own row. Edge Functions update using service role. |
| `strength_standards`, `age_multipliers` | Reference data for strength comparisons. | Read by app for comparison features. |

## Source Data Flow

### Liftosaur and Hevy

The browser sends a request to `proxy-api`. The Edge Function verifies the Supabase user, loads the user's encrypted API key from `service_secrets`, validates the requested endpoint against an allowlist, and calls the external API server-side.

This keeps API keys out of the browser while still letting the browser control the user workflow.

### Strong

Strong is imported from CSV in the browser. Parsed workouts are normalized into the same workout shape and synced to Supabase as `source = 'strong'`.

### Strava

Strava OAuth goes through `strava-auth`. Access and refresh tokens are encrypted in `service_secrets`; non-sensitive athlete metadata is stored in `connected_services`.

Strava activities are normalized into cardio, HIIT, or weightlifting records. Strava can enrich a lifting workout on the same day with heart rate, duration, distance, and calorie data.

### Manual and AI-Parsed Workouts

Manual workouts are saved as `source = 'manual'`. Whiteboard parsing is handled by `parse-whiteboard`, which verifies the Supabase user and calls the AI provider from the server side.

## Merge Model

`buildAllWorkouts()` is the central normalization point. It takes the per-source arrays:

- `workouts`
- `hevyWorkouts`
- `strongWorkouts`
- `stravaActivities`
- `manualWorkouts`

Then it creates `allWorkouts`.

The derived list now uses `js/workout-model.js` for classification and session
matching across lifting apps, Strava, manual records and local Garmin activities.
It does not merge by calendar day or classify an app's entire history as lifting.
Source-priority settings choose exercise details and individual activity metrics
independently; ambiguous records stay separate. Lists and activity charts use the
same canonical sessions. Raw imports stay in their source arrays and storage.

See [Workout source of truth](workout-source-of-truth.md) for exact matching
thresholds, defaults, manual corrections, provenance and hosted deployment needs.

## Edge Functions

| Function | External caller | Auth model | Purpose |
| --- | --- | --- | --- |
| `proxy-api` | Browser | Internal JWT check | Proxy Liftosaur/Hevy API calls and encrypted API keys. |
| `strava-auth` | Browser | Internal JWT check | Strava OAuth code exchange, refresh, disconnect. |
| `strava-webhook` | Strava | Verify token on setup; deauth validation in function | Handle Strava deauthorization cleanup. |
| `stripe-checkout` | Browser | Internal JWT check | Create Stripe checkout and billing portal sessions. |
| `stripe-webhook` | Stripe | Stripe signature verification | Reconcile subscription state. |
| `owner-dashboard` | Owner browser only | Internal JWT check plus exact owner UUID allowlist | Return read-only client identity and billing health with minimal PII. |
| `delete-account` | Browser | Internal JWT check | Delete Supabase auth user and cascade user data. |
| `parse-whiteboard` | Browser | Internal JWT check | Parse workout images/text via AI provider. |
| `sync-resend` | Browser or internal Edge Function | Browser JWT or service-role internal call | Sync/delete Resend contacts. |

Several functions are deployed with Supabase gateway JWT verification disabled. That is intentional for this app because the functions perform their own auth checks and browser CORS preflight requests must not be rejected by the gateway before function code runs.

## Stability Assessment

Strong areas:

- User data is protected by RLS.
- Sensitive service credentials are separated from user-readable metadata.
- Third-party secrets stay server-side.
- Workout syncing is chunked and has timeout protection in key paths.
- Initial dashboard load is optimized by fetching recent history first.
- Edge Functions now type-check with `deno check`.

Risk areas:

- `app.js` is a large frontend monolith with many global variables.
- Rendering, state management, source sync, parsing, and subscriptions all live together.
- Many UI interactions use inline HTML event handlers, which increases coupling.
- The app relies on manual render invalidation and cache resets.
- There is no automated browser regression test suite.
- Historical docs are stale and should not be treated as current architecture.

## Safe Change Strategy

For near-term work, avoid a rewrite. Prefer small extraction steps that keep behavior unchanged:

1. Extract pure helper modules first.
2. Keep global function names temporarily if inline HTML still calls them.
3. Add tests around pure functions before moving high-risk logic.
4. Move state only after the source and render boundaries are clearer.
5. Deploy Edge Function changes independently from frontend refactors.

## Local desktop edition (first milestone)

The shared vanilla frontend also runs in Electron with an explicit local storage
bridge, SQLite persistence and bundled reference data. The hosted startup and
Supabase paths remain the default in browsers. Desktop builds include their own
Chart.js, deny renderer network requests, bypass Barbellistics accounts/billing,
and add offline manual entry plus portable backup/restore. Optional Claude parsing
uses a narrow desktop-process HTTPS client and OS-encrypted user-supplied keys;
AI output is an unsaved draft until reviewed and saved locally. See [local-desktop.md](local-desktop.md) for
installation, data migration, security boundaries and release limitations.

Desktop update checks use a fixed GitHub Releases HTTPS endpoint in the desktop
process. The UI offers the matching installer after saving a separate workout
backup; users quit and replace the app manually. Application files and the
existing data folder have separate locations. Database changes use ordered,
transactional migrations with a consistent SQLite snapshot before changes.
The hosted app has no update bridge and retains its existing startup/storage
behavior. See [desktop-updates.md](desktop-updates.md) for release workflow and
contributor entry points.
