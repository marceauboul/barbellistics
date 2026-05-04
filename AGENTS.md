# AGENTS.md

Instructions for Codex and other AI coding agents working in this repository.

## User Context

The owner is experienced in IT/IS, SaaS, and go-to-market, but is returning to hands-on coding after many years. Explain code changes in plain English. Do not assume modern frontend, Supabase, GitHub, or deployment concepts are obvious.

Also explain Git and GitHub workflow concepts like branches, commits, pushes, PR target branches, checks, merges, and deploy triggers in beginner-friendly terms when they come up. Prefer short ELI5 explanations tied to the current action, for example "this check runs because the PR is aimed at `main`" or "merging to `main` is what triggers the frontend deploy."

When making a technical change, include the "why" and the user impact, not only the files changed.

## Scope Of The Main App

The main logged-in Barbellistics app is:

- `app.html`
- `app.css`
- `app.js`
- `sw.js`
- `supabase/migrations/*`
- `supabase/functions/*`

Ignore marketing pages, WOD mini pages, and landing-page work unless the user explicitly asks about them.

Before changing main-app architecture, read:

- `docs/architecture-main-app.md`
- `docs/frontend-refactor-plan.md`
- `docs/dev-checklist.md`

`docs/audit-plan.md` is historical and may be stale. Do not treat its file names or line numbers as current without checking the live code.

## Working Rules

- Start with `git status -sb`.
- Do not touch or stage `.claude/worktrees/`.
- Do not revert user changes unless the user explicitly asks.
- Keep changes scoped to the user's request.
- Prefer small, behavior-preserving changes over broad rewrites.
- For larger work, use a branch and a draft PR.
- Explain beginner-relevant code concepts briefly in the final answer.

## Supabase Rules

The production Supabase project used by the app is:

- project name: `barbellistics`
- project ref: `lazpjqivgjjafmyjmvjd`

Before deploying, confirm the target project ref. Never deploy to a guessed project.

For Supabase Edge Functions:

- Run `deno check` on changed functions.
- Keep service-role keys and third-party secrets out of browser code.
- Browser-facing functions may be deployed with Supabase gateway JWT verification disabled only when they perform their own internal auth checks and need CORS preflight support.
- Internal calls that pass `body.user_id` must verify the caller is service-role authenticated.
- Stripe webhooks must verify Stripe signatures.
- Strava webhooks must not require a Supabase user JWT because Strava calls them server-to-server.

## Frontend Rules

The app is intentionally vanilla JavaScript. Do not introduce React, Vue, Svelte, TypeScript build tooling, or a bundler unless the user explicitly asks and understands the tradeoff.

`app.js` is currently a large monolith. Refactor gradually:

1. Extract pure helper functions first.
2. Preserve global function names until inline event handlers are removed.
3. Do not change state shape and rendering behavior in the same PR.
4. Treat `buildAllWorkouts()`, `syncWorkoutsToCloud()`, `upsertChart()`, and `initApp()` as high-coupling areas.

If adding new static JS/CSS files, update:

- `app.html`
- `sw.js` cache list and cache version

## Required Checks

Use the checklist in `docs/dev-checklist.md`.

Minimum checks for most app changes:

```bash
node --check app.js
deno check supabase/functions/sync-resend/index.ts supabase/functions/proxy-api/index.ts supabase/functions/strava-auth/index.ts supabase/functions/stripe-checkout/index.ts supabase/functions/delete-account/index.ts supabase/functions/parse-whiteboard/index.ts supabase/functions/stripe-webhook/index.ts supabase/functions/strava-webhook/index.ts
git diff --check
```

If Deno fetches remote type dependencies and network is blocked, rerun with appropriate approval rather than skipping the check silently.

## PR Expectations

Draft PRs should include:

- Summary of what changed.
- Why it changed.
- User/developer impact.
- Deployment notes, if any.
- Validation commands run.

If Supabase functions were deployed before the PR, say exactly which functions and which project ref.

## graphify

This project has a graphify knowledge graph at graphify-out/.

Rules:
- Before answering architecture or codebase questions, read graphify-out/GRAPH_REPORT.md for god nodes and community structure
- If graphify-out/wiki/index.md exists, navigate it instead of reading raw files
- For cross-module "how does X relate to Y" questions, prefer `graphify query "<question>"`, `graphify path "<A>" "<B>"`, or `graphify explain "<concept>"` over grep — these traverse the graph's EXTRACTED + INFERRED edges instead of scanning files
- After modifying code files in this session, run `graphify update .` to keep the graph current (AST-only, no API cost)
