# Contributing to Barbellistics

Contributions are welcome: code, documentation, accessibility improvements,
synthetic import examples, translations and Mac/Windows testing all help.
Be respectful, explain the problem you are solving, and keep changes focused.
The project is currently a desktop preview alongside an existing hosted app.
Start with the [README](README.md) and [roadmap](ROADMAP.md).

## Run the local edition

Development needs Git, Node.js 24+ and npm on macOS or Windows. Internet access
is needed to download development dependencies; the installed desktop app
works offline. You do not need Supabase, Stripe, provider API keys or real
workout data to contribute to this milestone.

1. Fork this repository on GitHub. A fork is a copy under your own account.
2. Clone your fork onto your computer, replacing `YOUR-USERNAME` below.
3. Create a branch for your change. A branch keeps the work separate until it
   is reviewed and merged.

```bash
git clone https://github.com/YOUR-USERNAME/barbellistics.git
cd barbellistics
git switch -c improve-my-feature
npm ci
npm exec -- install-electron --no
npm run desktop:start
```

`npm ci` installs the dependency versions recorded in `package-lock.json`.
`desktop:start` assembles the shared interface and opens Electron. Use **Try
sample data** to explore; sample workouts do not replace saved desktop data.

See the [desktop guide](docs/local-desktop.md) for platform packaging, storage
locations, backup recovery and the security boundary.

## Find the right files

| Area | Files / guide |
| --- | --- |
| Shared interface and analytics | `app.html`, `app.css`, `app.js` |
| Local workout integrations | `desktop/providers.cjs`, `desktop/strava-oauth.cjs`, `js/local-integrations.js`, [provider guide](docs/local-integrations.md) |
| Desktop onboarding and manual logging | `js/local-edition.js`, `js/local-edition.css` |
| Desktop window, dialogs and permitted operations | `desktop/main.cjs`, `desktop/preload.cjs` |
| Local database, validation and recovery | `desktop/store.cjs` |
| Reproducible desktop assembly | `desktop/prepare.mjs` |
| Desktop tests | `desktop/tests/` |
| Hosted browser regression tests | `tests/ui/` |
| Hosted backend | `supabase/functions/`, `supabase/migrations/` |
| Architecture and safe refactoring | [Architecture](docs/architecture-main-app.md), [refactor plan](docs/frontend-refactor-plan.md) |

Read [AGENTS.md](AGENTS.md) and the [development checklist](docs/dev-checklist.md)
before changing app architecture. Keep the vanilla JavaScript approach. Discuss
framework changes, new runtime dependencies, database format changes and large
refactors in an issue before implementing them. Pure documentation edits do
not require running the app tests.

## Validate a code change

For desktop behavior or persistence:

```bash
npm run test:local
npm run test:desktop
```

For the shared frontend, also run:

```bash
npm run install:ui-browsers
npm run test:ui
node --check app.js
git diff --check
```

The browser suite uses test doubles for cloud services; it does not need a
production account. One older custom-exercise test optionally reads a local
Liftosaur export from Downloads and skips when absent. Do not upload a real
export to make it run. Prefer synthetic fixtures that everyone can use.

If you change Edge Functions, install Deno and run the commands in the
[development checklist](docs/dev-checklist.md). Do not deploy to the production
Supabase project as part of a community PR. If code changes, refresh the graph
with `graphify update .` as described in AGENTS.md; this AST-only command does
not need an API key. If graphify is unavailable, note that in the PR so a
maintainer can refresh it.

Useful manual checks: start with an empty profile, import a small synthetic
file, log a workout, restart, change lb/kg, inspect the relevant charts, then
back up and restore. Test the operation you changed and report your OS and app
version. Never test destructive operations on your only copy of real data.

## Open a pull request

1. Keep generated `desktop/ui/`, installers, local databases, API keys and
   personal workout exports out of your commit. Check `git status` and the diff.
2. Commit your change, then push it to your fork. A commit records a checkpoint;
   a push uploads it to GitHub.
3. Open a **draft pull request targeting `main`**. A PR proposes adding your
   branch to the project; it does not merge or deploy it automatically.
4. Explain the problem, what changes for users, tests run, and any migration or
   deployment impact. Add screenshots for interface changes, using fake data.
5. Respond to review feedback. A maintainer decides when to merge or release.

The GitHub checks run for PRs aimed at `main`. The shared frontend also serves
the hosted app, so reviewers need to consider both editions. Passing a desktop
test does not demonstrate that a hosted workflow still works, or vice versa.

For bug reports and feature ideas, use the repository's issue templates. Look
for a related issue first. For a larger task, describe the scope in an issue
before starting so contributors do not duplicate work. Do not post private
workout data or security vulnerabilities in public issues; see [SECURITY.md](SECURITY.md).

Contributions use the project's [MIT license](LICENSE). Only contribute work
and assets you have permission to share under that license. This is a community
project; review and release timing depend on maintainer availability.
