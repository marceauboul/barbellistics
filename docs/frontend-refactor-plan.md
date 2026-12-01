# Frontend Refactor Plan

This plan is for the main logged-in Barbellistics app. The goal is not to rewrite the app or add a framework. The goal is to make the existing vanilla JavaScript easier to understand, safer to change, and easier to test.

## Guiding Principles

- Keep the app working after every small step.
- Move pure logic before moving DOM-heavy logic.
- Do not change behavior during extraction unless a bug fix is explicitly scoped.
- Preserve current global function names until inline `onclick` handlers are removed.
- Prefer beginner-readable modules over clever abstractions.

## Phase 4A: Create Low-Risk Helper Modules

Start with functions that do not need DOM access and do not mutate global app state.

Suggested first modules:

| New file | Move from `app.js` | Why first |
| --- | --- | --- |
| `js/formatters.js` | date, duration, number, distance, pace, speed formatting | Pure functions, easy to test. |
| `js/units.js` | weight unit normalization/conversion, bodyweight volume helpers | Isolated domain logic. |
| `js/exercise-classification.js` | built-in exercise DB, muscle mapping, `guessGroup()`, `getMuscleGroup()` | High business value, mostly pure. |
| `js/effort.js` | `_rawEffort()`, `computeEffortScores()`, `_effortTooltip()` | Central analytics logic, testable with sample workouts. |

Definition of done:

- Existing UI still loads.
- Exported functions are attached to `window` only where old inline handlers still need them.
- `node --check app.js` passes.
- New helper files are added to `app.html` and `sw.js`.

## Phase 4B: Extract Source Parsers and Normalizers

Move source-specific parsing and normalization out of the main app file.

Suggested modules:

| New file | Responsibility |
| --- | --- |
| `js/sources/liftosaur.js` | Parse Liftosaur history and normalize workouts. |
| `js/sources/hevy.js` | Parse Hevy API responses and normalize workouts. |
| `js/sources/strong.js` | Parse Strong CSV exports and normalize workouts. |
| `js/sources/strava.js` | Strava classification, activity formatting, GPS stripping, Strava-specific helpers. |
| `js/workout-model.js` (implemented) | Pure classification/session matching behind `buildAllWorkouts()`. |

Important note: `buildAllWorkouts()` should be one of the last items in this phase, because many charts depend on its exact output shape.

Definition of done:

- Same sample data produces the same `allWorkouts` shape before and after extraction.
- Source connect/import workflows still work.
- Workout list, PRs, volume, progress, cardio, and comparison tabs still render.

## Phase 4C: Extract Supabase and Edge Function Clients

Move network calls behind explicit client functions.

Suggested modules:

| New file | Responsibility |
| --- | --- |
| `js/supabase-client.js` | Supabase constants, client creation, session helpers. |
| `js/cloud-sync.js` | Preferences, credentials metadata, workout sync/load/delete/export. |
| `js/edge-functions.js` | `proxy-api`, `strava-auth`, `parse-whiteboard`, `sync-resend`, checkout helpers. |

Why this matters:

Right now, app logic calls Supabase directly in many places. A thin client layer makes it easier to add retries, timeouts, clearer errors, and tests later.

Definition of done:

- No user-facing workflow changes.
- Browser calls still use user JWTs.
- No service-role or secret keys appear in browser code.
- Edge Function calls have consistent error handling.

## Phase 4D: Remove Inline Event Handlers

Move from inline HTML like `onclick="switchTab('overview')"` to event listeners.

Recommended order:

1. Static tab and settings buttons.
2. Period filter controls.
3. Workout list/detail controls.
4. Dynamically rendered chart and table controls.

Why later:

Inline handlers are coupled to global functions. Removing them too early makes module extraction harder unless all event wiring is redesigned at once.

Definition of done:

- `app.html` has no inline `onclick`, `onchange`, or `onkeydown` handlers for app behavior.
- CSP can be tightened later because inline script behavior is gone.

## Phase 4E: Introduce a Small State Container

After the modules are clearer, group the main globals into a single plain object.

Example shape:

```js
const AppState = {
  session: null,
  prefs: {},
  credentials: {},
  sources: {
    liftosaur: [],
    hevy: [],
    strong: [],
    strava: [],
    manual: [],
  },
  derived: {
    allWorkouts: [],
    filteredWorkouts: [],
  },
  ui: {
    activePeriod: 365,
    activeTab: 'overview',
  },
};
```

Keep this simple. Do not add Redux, MobX, or a frontend framework just to manage state.

Definition of done:

- State changes go through named helper functions.
- Cache invalidation happens in predictable places.
- Render functions receive explicit inputs where practical.

## Suggested First PR

The first refactor PR should be intentionally boring:

1. Add `docs/architecture-main-app.md`.
2. Add this refactor plan.
3. Add risk-marker comments in `app.js`.
4. Do not move runtime code yet.

That gives the project a map before changing the roads.

## Manual QA Checklist For Each Extraction

- Login and app boot.
- Overview renders.
- Workouts tab filters and opens detail overlay.
- PR table renders and mode toggle works.
- Volume tab renders primary and secondary muscle charts.
- Cardio/Hybrid tabs render when data exists.
- Settings source cards render.
- Connect/disconnect flows for sources still reach the right Edge Functions.
- Export data still downloads JSON.
- Service worker cache version is bumped if new static files are added.

