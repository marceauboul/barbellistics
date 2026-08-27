# Development Checklist

Use this checklist before finishing work in the main Barbellistics app.

## Start Of Session

```bash
git status -sb
git branch --show-current
```

Check whether the request touches:

- frontend app behavior: `app.html`, `app.css`, `app.js`, `sw.js`
- Supabase schema: `supabase/migrations/*`
- Supabase Edge Functions: `supabase/functions/*`
- docs only: `docs/*`, `AGENTS.md`

Do not modify or stage `.claude/worktrees/`.

## Before Editing

- Read `docs/architecture-main-app.md` for main-app architecture work.
- Read `docs/frontend-refactor-plan.md` before splitting or moving frontend code.
- Inspect live files with `rg`, `sed`, and `git diff`; do not rely on stale line numbers from older docs.
- For Edge Functions, identify whether the caller is browser, Stripe, Strava, or another Edge Function.

## Local Checks

For frontend JavaScript:

```bash
node --check app.js
node --check owner.js
```

For Supabase Edge Functions:

```bash
deno check supabase/functions/sync-resend/index.ts supabase/functions/proxy-api/index.ts supabase/functions/strava-auth/index.ts supabase/functions/stripe-checkout/index.ts supabase/functions/delete-account/index.ts supabase/functions/parse-whiteboard/index.ts supabase/functions/stripe-webhook/index.ts supabase/functions/strava-webhook/index.ts supabase/functions/owner-dashboard/index.ts
```

For whitespace and patch hygiene:

```bash
git diff --check
```

For branch state:

```bash
git status -sb
git diff --stat
```

## Supabase Deploy Checklist

Before deploying:

```bash
supabase projects list
```

Confirm project ref:

```text
lazpjqivgjjafmyjmvjd
```

Deploy only the changed functions. Example:

```bash
supabase functions deploy sync-resend --project-ref lazpjqivgjjafmyjmvjd --no-verify-jwt --use-api
```

Use `--no-verify-jwt` only when the function performs its own auth check or is a server-to-server webhook that cannot provide a Supabase JWT.

After deploy:

```bash
supabase functions list --project-ref lazpjqivgjjafmyjmvjd
```

Confirm deployed functions show `ACTIVE`.

## Manual QA Checklist

Use the relevant subset for the change:

- App loads after login.
- Overview renders.
- Workouts tab filters and opens the detail overlay.
- PR table renders and mode toggle works.
- Volume tab renders primary and secondary muscle charts.
- Cardio and Hybrid tabs render when data exists.
- Settings source cards render.
- Owner-only Clients navigation stays hidden after a 403 and renders only after a successful owner check.
- Connect/disconnect flows reach the right Edge Functions.
- Export data downloads JSON.
- Delete account flow still requires confirmation.
- Stripe checkout and billing portal calls still use authenticated Edge Function requests.

## Commit And PR Checklist

Stage only intended files:

```bash
git add <specific files>
```

Do not use broad staging when unrelated files are present.

Commit with a short, descriptive message:

```bash
git commit -m "Harden edge functions and document app architecture"
```

Push the branch:

```bash
git push -u origin "$(git branch --show-current)"
```

Open a draft PR unless the user asks for ready-for-review.

PR body should include:

- what changed
- why it changed
- checks run
- deployment notes
- any remaining risks
