# Barbellistics: End-of-Project Audit & Remediation Plan

## Context

Barbellistics is a single-file PWA fitness analytics SaaS (~8100 lines in `index.html`) with a Supabase backend and Cloudflare Workers deployment. Originally built as a single HTML file with no build step, the app has evolved into a full SaaS product with OAuth integrations (Strava), multi-source data (Liftosaur, Hevy, Strava), and cloud persistence. This audit identifies redundant/legacy code, security vulnerabilities, and scalability bottlenecks that need addressing as the product matures.

**Overall Production Readiness: ~65/100** -- functional MVP, but critical security gaps and growing architectural debt.

---

## Phase 0: Dead Code Cleanup (~3-4 hours, zero risk)

Pure deletions and renames with no behavioral change. Reduces cognitive load before real work.

| Item | Lines | Action | Effort |
|------|-------|--------|--------|
| Duplicate `fmtDuration` | 3166 & 6424 | Rename line 6424 to `fmtStravaDuration`, restore line 3166 as general-purpose. Audit all call sites to route to correct version. | 1h |
| Dead `activityTypeIcon` | 6445 | Delete entirely (never called; `activityIcon` at 2201 is the real one) | 5m |
| Stubbed `showLoadingBanner`/`hideLoadingBanner` | 6176-6177 | Delete (empty bodies, zero callers, migration to `showActivityBar` is done) | 5m |
| Abandoned `handleGoogleSignIn` + HTML button | 1729, 804 | Delete function and button (no Google OAuth configured in Supabase) | 15m |
| `epley1RM` thin wrapper | 2911 | Replace all 5 call sites with `calc1RM()` directly, delete wrapper | 20m |
| `dispUnit()` wrapper | 2022 | Keep `dispUnit()` as public API, remove `getPrefUnit()` (or vice versa) to eliminate redundancy | 30m |
| Legacy comment marker | 8008 | Delete comment `// Legacy disconnectStrava removed...` | 2m |

**Audit corrections** (findings that were inaccurate):
- `_settingsPreviousView` is NOT unused -- actively read in popstate handler (lines 5424, 5438). Do NOT delete.
- Effort scoring is NOT O(n^2) -- uses Array.sort() (O(n log n)). Real bottleneck only at 50k+ workouts.
- Charts DO have a destroy lifecycle via `upsertChart` (line 1879) -- not a leak per se, but inactive tab charts stay in memory.

**Files**: `index.html` only

---

## Phase 1: Security Fixes (~10-13 hours, SaaS BLOCKERS)

Must be resolved before accepting paying customers.

### 1.1 CRITICAL: OAuth CSRF -- Add `state` parameter to Strava flow
- **Problem**: `connectStrava()` (line 5705) redirects to Strava OAuth without a `state` parameter. Attacker can trick users into linking the attacker's Strava account.
- **Fix**: Generate `crypto.randomUUID()`, store in `sessionStorage`, append to OAuth URL, verify in `handleStravaCallback` (line 5708).
- **Effort**: 1-2 hours
- **Files**: `index.html` lines ~5700-5735

### 1.2 CRITICAL: XSS via inline `onclick` handlers
- **Problem**: Date strings interpolated into inline onclick handlers at lines 3741 and 6563: `onclick="gotoWorkout('${ds}')"`
- **Actual risk**: LOW (dates come from internal `localDateStr()` producing `YYYY-MM-DD`), but fragile pattern.
- **Fix**: Replace with `data-date` attributes + delegated event listener. Approx 5 locations.
- **Effort**: 2-3 hours
- **Files**: `index.html`

### 1.3 HIGH: Add password reset flow
- **Problem**: Zero password reset functionality. Users who forget passwords are locked out permanently.
- **Fix**: Add "Forgot password?" link calling `_sbClient.auth.resetPasswordForEmail()`. Handle redirect and new password form.
- **Effort**: 3-4 hours
- **Files**: `index.html` (auth section ~lines 793-810, 1687-1728)

### 1.4 MEDIUM: Client-side rate limiting + operation timeouts
- **Problem**: Sync functions fire unlimited API calls. Pagination loops (line 1841, 7104) have no timeout and can hang indefinitely.
- **Fix**:
  1. Add simple token-bucket rate limiter (~20 lines)
  2. Add exponential backoff on 429/5xx responses
  3. Add 30-second timeout with `AbortController` on pagination loops
  4. Add `MAX_PAGES = 100` safety cap on all pagination while-loops
- **Effort**: 3-4 hours
- **Files**: `index.html`

### 1.5 LOW: Add SRI hashes to CDN script tags
- **Problem**: Chart.js and Supabase SDK loaded from jsdelivr without integrity checks.
- **Fix**: Generate SHA-384 hashes, add `integrity` attribute to script tags (lines 15-16).
- **Effort**: 30 minutes
- **Files**: `index.html`

---

## Phase 2: Scalability & Data Layer (~8-10 hours)

Important as user count and per-user data volume grow.

### 2.1 Add missing database index
- **Problem**: `loadWorkoutsFromCloud` filters by `(user_id, source)` but only index is on `(user_id, workout_date)`.
- **Fix**: New migration `004_add_source_index.sql`:
  ```sql
  CREATE INDEX idx_workouts_user_source_date ON workouts(user_id, source, workout_date DESC);
  ```
- **Effort**: 15 minutes
- **Files**: `supabase/migrations/004_add_source_index.sql` (new)

### 2.2 Cursor-based pagination for DB fetch
- **Problem**: Offset-based pagination (`PAGE = 1000`, `.range(from, from + PAGE - 1)`) becomes expensive at scale.
- **Fix**: Switch to cursor-based using `workout_date` as cursor, reduce page size to 100-200.
- **Effort**: 2 hours
- **Files**: `index.html` (line ~1841)
- **Dependency**: 2.1

### 2.3 Eliminate N+1 on connected_services
- **Problem**: `connected_services` fetched twice: once for all services (line 1781), once for a single service (line 1811).
- **Fix**: Batch into single query on auth, distribute to `_creds` object client-side.
- **Effort**: 1 hour

### 2.4 Persist Strava rate limit to localStorage
- **Problem**: `_stravaRateLimitUntil` (line 1670) is session-scoped. Refreshing during rate limit resets countdown.
- **Fix**: Store expiry timestamp in `localStorage`, check on page load.
- **Effort**: 1 hour

### 2.5 Add global error boundary
- **Problem**: Auth state change handler (line 7003) has no try-catch. If `loadPreferencesFromCloud()` throws, app shows blank screen.
- **Fix**: Wrap init sequence in try-catch, add `window.addEventListener('unhandledrejection')`, show user-friendly error state.
- **Effort**: 1-2 hours

### 2.6 Parallel source loading
- **Problem**: Three `loadWorkoutsFromCloud` calls (lines ~7044-7046) run sequentially.
- **Fix**: `Promise.all([load('liftosaur'), load('hevy'), load('strava')])`.
- **Effort**: 30 minutes

---

## Phase 3: Architecture & SaaS Maturity (weeks-months, when scale demands)

### 3.1 Extract inline JS to external file(s) (2-3 hours)
- Move `<script>` content to `app.js`
- Update service worker precache list
- Remove `'unsafe-inline'` from CSP in `_headers`, add hash-based or nonce-based CSP
- **Prerequisite for**: real XSS protection, testability, code splitting

### 3.2 Centralize state management (2-3 days)
- Group 60+ global variables into a single `State` object with getters/setters
- Add automatic cache invalidation on state changes
- Eliminates scattered `invalidateRenderCache()` calls and manual `_statsCache = {}` resets
- **When**: When adding features requires touching >50% of state variables

### 3.3 Add IndexedDB for offline data (1-2 weeks)
- Load from IndexedDB on app start, sync from Supabase in background
- Eliminates "loading spinner on every visit"
- Note: README claims IndexedDB but only `localStorage` is used (iOS A2HS flag only)

### 3.4 Add GDPR data export endpoint
- `delete-account` edge function exists (CASCADE deletes), but no data export
- Add `/export-user-data` endpoint returning user's full dataset as JSON

### 3.5 Per-tenant rate limiting in edge functions
- Add rate limiting by `user_id` in `proxy-api` to prevent one user from exhausting API quotas

---

## What NOT to Do

1. **Do NOT migrate to React/Vue/Svelte** -- The single-file vanilla JS approach is a feature for a solo developer. Zero build time, zero dependency management, directly debuggable in production.
2. **Do NOT add TypeScript without a build step** -- JSDoc annotations are better incrementally.
3. **Do NOT split into multiple HTML files** -- PWA architecture is built around single entry point.
4. **Do NOT preemptively optimize effort scoring** -- O(n log n) sort is fine until 50k+ workouts.
5. **Do NOT add a framework for state management** -- A simple object + pub/sub pattern is sufficient.

---

## Security Strengths (Already Done Right)

- `escapeHtml()` used consistently across all user-data DOM insertions
- Credentials (Strava client_secret, API keys) stored server-side in Supabase, never exposed to client
- RLS policies correctly configured on all 3 tables (`user_preferences`, `connected_services`, `workouts`)
- SSRF prevention in `proxy-api` via URL validation against whitelisted base URLs
- Comprehensive security headers in `_headers` (HSTS, X-Frame-Options, CSP, Permissions-Policy)
- No `eval()`, `new Function()`, or string-interpolated queries anywhere
- Edge functions all validate JWT before data access
- `delete-account` properly uses service role with CASCADE deletes
- Strava token response sanitized (only `access_token`, `expires_at`, `athlete` returned to client)

---

## Verification Plan

After implementing each phase, verify with:

### Phase 0 (Dead Code)
- Global search for deleted function names -- zero matches
- Full app walkthrough: overview, workouts, volume, PRs, cardio, settings tabs
- Strava sync + Liftosaur sync still functional
- Effort badges still display correctly

### Phase 1 (Security)
- Test OAuth CSRF: verify redirect without matching `state` is rejected
- Test inline onclick removal: calendar day click, PR row click still navigate
- Test password reset: request reset email, set new password, login
- Test rate limiter: rapid-fire sync button clicks don't spawn unlimited requests
- Test pagination timeout: mock a slow API, verify timeout fires

### Phase 2 (Scalability)
- Run `EXPLAIN ANALYZE` on workouts queries to verify new index is used
- Load test with 5000+ workouts: verify no UI freeze
- Refresh during Strava rate limit: verify countdown persists
- Kill network mid-init: verify error boundary shows friendly message

### Phase 3 (Architecture)
- After JS extraction: verify CSP blocks inline scripts
- After state refactor: all charts update correctly on period/filter change
- After IndexedDB: app loads instantly on revisit, then syncs in background

---

## Priority Summary

| Priority | Item | Effort | SaaS Blocker? |
|----------|------|--------|---------------|
| **P0** | Dead code cleanup (0.1-0.7) | 3-4h | No |
| **P1** | OAuth CSRF fix (1.1) | 1-2h | **YES** |
| **P1** | Inline onclick sanitization (1.2) | 2-3h | **YES** |
| **P1** | Password reset (1.3) | 3-4h | **YES** |
| **P2** | Rate limiting + timeouts (1.4) | 3-4h | Soft yes |
| **P2** | DB index + cursor pagination (2.1-2.2) | 2-3h | At scale |
| **P2** | Error boundary (2.5) | 1-2h | Soft yes |
| **P2** | Parallel source loading (2.6) | 30m | Nice perf win |
| **P3** | N+1 fix + rate limit persist (2.3-2.4) | 2h | Nice to have |
| **P3** | Extract JS for CSP (3.1) | 2-3h | Nice to have |
| **P4** | IndexedDB, state mgmt, build step | Weeks | Future |

**Total estimated effort for P0-P2**: ~25-35 hours
**Total all phases**: ~60-80 hours
