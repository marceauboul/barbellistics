# Barbellistics Local — desktop preview

The desktop edition runs the existing Barbellistics analytics on a single
computer. Core analytics and manual logging need no Barbellistics login,
subscription, Supabase project, API key, terminal, Docker installation, or
internet connection. Optional AI parsing uses your own Anthropic API key
and an internet connection. Optional workout connections also need internet access
and the credentials required by each provider.

## What works

- All existing analytics tabs, with no subscription locks.
- Personal Records adds a logged-set cabinet: choose an exercise/equipment,
  find the heaviest set for an exact rep count or the most reps at a logged
  weight, and open the source workout. Choose all time or the last 90 days,
  independently of the toolbar period. These are weighted work sets with known
  lb/kg units, not estimated rep maxes; existing 1RM records stay below.
- **Races & Competitions**: mark any workout as a race with the flag toggle in its header; suggestions appear as a banner at the top of the workout. The page lists
  confirmed and suggested races across all history (not the toolbar period): timed races with
  distance, elapsed time, pace, heart rate and effort, competitions with top lifts, and running
  personal bests (5K, 10K, half, marathon) from confirmed races only. Suggestions come from
  activity names in English and French ("Paris Marathon", "15km du Mont Saint Hilaire",
  "CrossFit Open 26.1", "HYROX") and from Strava/Garmin race flags kept on new syncs; training
  names such as "race pace" or "post-Hyrox" are skipped. Same-day workouts of the same kind are
  grouped into one event (a triathlon's swim, bike and run; a CrossFit competition's WODs) and
  suggested together; a multi-workout event opens its own page with totals, a timeline with
  transitions (T1/T2), the combined course map and per-workout add/remove controls. Marks are
  stored in the `race_annotations` preference (`race` / `not_race` per recording) and travel
  with backups.
- **GPS route maps**: Strava workouts show their full route in the workout view, drawn locally
  as SVG (no map tiles), coloured by pace, heart rate or elevation and linked to the chart.
- **Exercise details**: every exercise in a workout's Set Breakdown has a **Details** button
  (clicking the name works too) that opens a panel inside the workout, no popup: your history
  for it (best e1RM vs this workout, heaviest set, sessions, last done, e1RM trend, recent
  sessions that open on click) next to a
  technique guide: steps, form tips, muscles and two drawings of the movement that
  cross-fade (side by side with reduced motion, or when the two drawings differ in shape). Bodyweight lifts show reps instead of load. Strength
  Progress shows the same technique card for the selected exercise, between the stats
  and the trend chart. Guides come
  from [Everkinetic](https://github.com/everkinetic/data) (CC BY-SA 4.0), bundled in
  `desktop/exercise-guide/` and loaded the first time a guide is shown; nothing is fetched. A
  barbell guide shown for a dumbbell lift says so; names with no close match (standing
  overhead press, hip thrust, kipping and ring work, Olympic lifts) show history only.
  Rebuild with `node desktop/build-exercise-guide.mjs <checkout>` (instructions at the top
  of the script; needs `cwebp`). `.assetsignore` keeps the bundle out of the hosted site.
- Read-only Hevy, Liftosaur, Strava and official Garmin Personal API connections.
  See [provider setup, requirements and limits](local-integrations.md).
- Liftosaur JSON/history-text import and Strong CSV import (choose lb or kg).
- Import of existing Barbellistics cloud data exports, including stored Hevy,
  Strava, manual, Strong and Liftosaur history.
- Manual lifting, HIIT and cardio logging: one card per exercise with a row per set
  (reps, weight, lb/kg, optional RPE), exercise-name suggestions from your history,
  duration, distance (km or mi) and notes. No AI service is involved.
- **Edit** workouts you logged here, and **Repeat** any lifting workout from its
  detail view (prefilled for today). Imported workouts stay read-only.
- Optional photo/text workout extraction with your own Claude API key, reviewed
  and edited before saving.
- Local preferences, workout deletion, portable JSON backup and restore.
- Restore preview, merge/replace choices, native confirmation and automatic
  safety backups. A failed database write rolls back the whole restore.
- Demo data stays in memory and never replaces saved workout history.
- A desktop sidebar and toolbar, system/light/dark appearance, native application
  menus and keyboard shortcuts. Mac builds use the real window controls and
  sidebar vibrancy; Windows keeps its standard window frame.
- The Barbellistics barbell icon in the installed app, Dock/taskbar and About
  panel. The development launcher also sets the Barbellistics Dock icon.
- Free update checks, a native Updates screen, and backup before opening the
  correct GitHub download. [App replacement is manual](desktop-updates.md).

Email, automatic cross-device sync, mobile distribution and automatic
update installation are later milestones. Provider sync is manual and read-only.
Imported history retains its original source and source-priority decisions.

## Athlete Overview

Overview starts with a read-only summary of your canonical workout library (so
combined recordings count once). Choose the last 7, 28 or 84 calendar days,
including today, compared with the immediately preceding equal window. Session
counts describe recorded history; missing history is never treated as proof of
no training. Recorded minutes show how many sessions have a duration.

The improvement panel compares the best loaded set for the same exercise,
equipment and rep count (1–12 reps) between those windows, excluding assisted
exercises. It normalizes lb/kg and shows up to three higher recorded loads.
These are observed set results, not all-time records, estimated strength gains,
or an explanation of what caused progress. Each result opens its exact previous
or current workout; opening evidence switches the library period to all history.

Attention highlights missing durations, lifting sessions without sets and
categories needing review. It does not infer recovery, sleep, pain or readiness.
The existing calendar and charts remain below the summary and follow the toolbar
training period independently. Sample summaries are labeled and never saved.

## Session effort

Every workout gets one effort score on the session RPE scale (Foster CR-10,
0 = rest, 10 = maximal, shown ×10) and a **load** = minutes × intensity. The
code is `js/local-effort.js` (desktop only; the hosted app still uses its
percentile score). Each workout uses the best evidence it has:

1. **Your rating** of the whole session always wins.
2. **Measured.** Strength sessions: how close each set was to failure, from
   logged set RPE or from reps in reserve against the exercise's best estimated
   1RM over the previous 180 days. That 1RM assumes unrated sets stopped about
   2 reps short of failure. The score is the hardest half of the sets, adjusted
   for the number of hard sets. Cardio and mixed sessions: heart-rate reserve
   between resting and maximum heart rate (Settings → Preferences → Heart rate
   for effort; otherwise the highest recorded max HR, the age estimate
   208 − 0.7 × age, or 190), adjusted for duration.
3. **Rough.** A typical value for the activity type when neither exists.

Ratings calibrate later estimates of the same kind (sets, heart rate, rough),
shrunk toward no correction until there are several ratings. Strength sessions
never use average heart rate, and a first session for an exercise has no
reference, so it is not treated as maximal.

## Workout connections

Use **Settings → Sources → Connected apps** to connect your own accounts. Hevy
and Liftosaur use personal API keys, Strava uses browser authorization with your
own developer application, Garmin uses its official Personal API, and Strong
uses CSV exports. See the [complete connection guide](local-integrations.md).

## Optional AI workout parsing

1. Open **Settings → AI**. Use **Get an API key** to open the official Claude
   Console if you need an Anthropic key. Set API billing/spending limits there.
2. Paste the key and choose **Save and test key**. The input clears immediately.
   The app verifies key/model access before saving it. An unsuccessful replacement
   keeps the previous key. **Test saved key** checks access again without sending
   a workout or generating a completion; it does not prove credits are available.
3. Open **New workout** and expand **Fill exercises from a photo or text with AI**.
   Add a description, choose up to four photos, or paste a photo into the text box.
   Photos must be JPG/PNG/WebP; export HEIC to JPG first.
4. Read the disclosure and click **Send to Claude**. This sends only the submitted
   text/photos and extraction instructions directly to Anthropic, using your own
   API credits. Nothing is uploaded automatically; the saved library is not sent.
5. Review the draft. **Use these exercises** adds one editable card per exercise,
   preserving individual sets and lb/kg units. Fill in date, type, duration and
   other details, correct mistakes, and click **Save workout** to persist it.
   Closing the form before saving discards the draft.

The model is **Claude Sonnet 4.6**, matching the hosted parser. The review shows
model, confidence and token usage when supplied. Anthropic billing is authoritative;
Barbellistics does not estimate a guaranteed price or ship a shared provider key.
API billing is separate from the Claude chat product, though some plans include
claimable API credits. See [Anthropic's billing explanation](https://support.claude.com/en/articles/9876003-why-is-claude-api-usage-billed-separately-from-my-paid-claude-plan).

**Remove key** removes the saved credential and cancels a pending AI operation;
your saved workouts remain. Cancellation stops waiting for a result, but Anthropic
may still bill a request it already received. The app never automatically retries
paid parsing requests.

Credentials live in `credentials/claude.enc` inside the app's data folder, separate
from SQLite and JSON backups. Electron's asynchronous `safeStorage` encrypts them
using Mac Keychain-backed / Windows protected storage. If protected storage is
unavailable, setup fails instead of storing plaintext. The key is never returned
to the renderer after entry. See [Electron's safeStorage guidance](https://www.electronjs.org/docs/latest/api/safe-storage).
Unsigned Mac builds may prompt for Keychain access again after replacement;
see [free updates and credential retention](desktop-updates.md).

Photos are resized to at most 1600 pixels on the long edge and re-encoded as JPEG,
removing original file metadata. Original files and photo payloads are not saved
in workout records. Parsing accepts at most 10,000 text characters, four encoded
photos of at most 5 MB each, 40 exercises and 400 total sets. A request has a
45-second deadline and 4096 output-token cap. Invalid/incomplete responses produce
an error without changing data. Closing the sheet cancels pending work and ignores
late results.

The following setup screenshot uses synthetic test credentials and a mocked
connection response; no real API key is displayed:

![Optional Claude setup](images/desktop-ai-settings.png)

Local models and additional providers are future work. Contributors can add an
adapter behind the existing narrow parse operation without giving the UI arbitrary
network or secret access. Keep the structured exercise/set contract and review step.

## Installing a preview

Download version 0.2.8 from the [official release page](https://github.com/marceauboul/barbellistics/releases/tag/v0.2.8)
or use the [direct downloads in the README](../README.md#download-and-install).
The app is a free **unsigned desktop preview**. A GitHub account, terminal,
Node.js, Docker and development tools are not needed to install it.

| Computer | File to choose |
| --- | --- |
| Mac with Apple silicon, macOS 13+ | `Barbellistics-Local-0.2.8-mac-arm64.dmg` |
| Mac with an Intel processor, macOS 13+ | `Barbellistics-Local-0.2.8-mac-x64.dmg` |
| Windows on an Intel/AMD PC (64-bit) | `Barbellistics-Local-0.2.8-win-x64.exe` |

On Mac, Apple menu → About This Mac shows a **Chip** for Apple silicon or a
**Processor** identifying Intel. The ZIP archives on the release page contain
the Mac app as an alternative to the disk image. GitHub's automatically added
**Source code** downloads contain development files, not an installer.

Open the Mac disk image and drag the app to Applications. On Windows, run the
installer. Open **Barbellistics Local** and choose **Import my history**, **Log a
workout**, or **Try sample data**. The installed app includes its runtime and
charts; users do not install development tools. For an existing installation,
quit first and replace the app; the separate library folder stays in place.

### First-launch help

These builds have no verified publisher certificate and are not Apple-notarized.
Mac bundles use a free ad-hoc signature to keep their code/resources internally
consistent; it does not establish a trusted publisher identity.
Operating systems can block them or ask for additional confirmation. Only proceed
if you trust the official download from `marceauboul/barbellistics`.

**Mac:** Try to open Barbellistics Local from Applications. For an unidentified
developer or cannot-verify alert, open **System Settings → Privacy & Security**
and look for **Open Anyway** for Barbellistics Local. Confirm the app name and
open it if you choose to trust this download. This creates an exception for this
app. See [Apple's first-launch guidance](https://support.apple.com/en-us/102445).
Do not disable Gatekeeper or run terminal commands to remove security checks.
If macOS reports malware or a damaged app, stop and report the exact message;
do not treat that as the same warning.

**Windows:** Run the downloaded installer. SmartScreen may call it an unrecognized
app with an unknown publisher. If the normal warning offers **More info → Run
anyway**, review the file and proceed only if you trust this official download.
Managed PCs or Windows 11 Smart App Control can block unsigned apps without an
exception; this preview may not install under those restrictions. Keep Defender
and Smart App Control enabled. See [Microsoft's unsigned-app guidance](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation).

If installation fails, [open an issue](https://github.com/marceauboul/barbellistics/issues/new/choose)
with your OS version, Mac chip/PC architecture, download filename and exact error.
Never attach your workout database, backup, API key or credential files.

### Preview checks and future releases

Mac and Windows builds run the local and desktop tests before packaging. The
Mac workflow verifies both application bundles' signatures before upload. It
retains hardened runtime with the JIT and library-validation entitlements needed
by this ad-hoc Electron build, without camera/location permissions.
The release includes `SHA256SUMS` for checking file integrity. Automated tests and
synthetic-profile checks do not replace testing every OS version, managed-device
policy or real provider/Keychain setup. These downloads have no Apple notarization
or paid publisher signing.

The free release workflow tests and builds the installers, then attaches them to
a draft GitHub Release for review. Test installation/replacement on clean
machines before publishing it. Signing/notarization is an optional future
improvement; the chosen free flow uses update notifications and manual app
replacement. A GitHub Release is the download page for a numbered app version.
Public releases do not require users to compile the source. Contributors can
also download development artifacts from successful `Local desktop app` workflow
runs; ordinary users should use the public release downloads above. See
[desktop updates](desktop-updates.md) for user instructions, data protections,
and the maintainer's draft-release workflow. Publishing a desktop release does
not deploy the website, change subscriptions or remove the hosted service.

## Desktop interface

The sidebar keeps your workout library, analytics and settings within reach.
Use its toolbar button or the View menu to hide it when you want more room.
Below 1000 pixels of window width it becomes an icon rail; hover an icon for its
name. With an empty library, views that need workouts are disabled and the
sidebar explains how to unlock them.

**Import my history** (also ⌘O / Ctrl+O and the toolbar import button) opens a
short picker: choose where your workouts are now (Strong, Hevy, Liftosaur,
Strava, Garmin, a Barbellistics export, or logging by hand). Each choice shows
the easiest path first, usually a file export with plain steps, and offers the
API connection as an advanced option to keep the history synced.

Sample data is shifted by whole weeks so its newest session is a few days old.
In sample mode, Strength Standards uses a demo profile (male, 30, 180 lb) and the
effort history shows demo ratings. Both stay in memory and are never saved.
Arrow keys move focus between sidebar items; Enter opens the focused view.
Workout entry is a focused sheet: Tab stays inside it, and Escape closes it.
Closed sheets and the hosted subscription teaser are hidden from assistive
technology in the desktop edition.

Appearance starts with **Follow system**. Change it under Settings → Preferences
→ Appearance to choose Light or Dark. Native menus and window materials follow
the same appearance. Follow system stores a null theme in the existing
preference field; automatic OS changes do not overwrite that preference.
Reduced transparency, increased contrast and reduced motion preferences are
respected by the desktop interface.

Settings opens on **Preferences**, its first tab. Every preference saves as you
change it: menus and switches immediately, typed numbers after a short pause or
when you leave the field. A **Saved ✓** note appears beside the section title.
Out-of-range values (for example an age outside 10–120, or an MEV above the MRV)
are highlighted and are not saved until corrected; other changes still save.
If a save fails, the section shows **Couldn't save** and a notice gives the reason.
Strength Standards asks for sex, age (optional) and bodyweight directly on the
page; **Edit** beside the profile summary reopens the same fields. They share the
Settings values.

The toolbar's **Back up** button (⇧⌘S / Ctrl+Shift+S) saves a portable backup.
The sidebar shows when you last saved one, or **No backup saved yet**, with a
reminder once your library has 20 workouts or the last backup is over 30 days
old. Automatic safety backups don't count toward this. When the computer is
offline, a toolbar chip explains that everything still works and that provider
syncs and AI parsing need internet.

| Action | Mac | Windows |
| --- | --- | --- |
| New workout | ⌘N | Ctrl+N |
| Import workouts | ⌘O | Ctrl+O |
| Save a backup | ⇧⌘S | Ctrl+Shift+S |
| Find a workout | ⌘F | Ctrl+F |
| Settings | ⌘, | Ctrl+, |
| Show/hide sidebar | ⌘B | Ctrl+B |
| Open library/insight views | ⌘1 through ⌘7 | Ctrl+1 through Ctrl+7 |

The installed Mac application has its own bundle name and icon. `desktop:start`
runs through the Electron development launcher; its process/menu name may still
say Electron, even though the Dock icon is set to Barbellistics. Preview the
packaged `.app` to check the final Finder, Dock, app-switcher and About branding.
The icon source is `public/logo-hd.png`; the packager creates the platform icon
resources and also includes a PNG for native runtime/About use.

The following screenshots contain synthetic sample workouts:

![Desktop overview in light appearance](images/desktop-overview-light.png)

![Desktop overview in dark appearance](images/desktop-overview-dark.png)

## Bring your existing Barbellistics history

1. In the hosted app, open Settings → Data → Export My Data.
2. In the local app, open Settings → Sources → Import Barbellistics export.
3. Review the source counts. Choose Merge or Replace and confirm.

Only workouts and supported preferences are imported. Accounts, subscription
data, API keys, OAuth tokens and connection metadata are excluded. The older
cloud export format `1.0` and local format `local-1` are supported; newer unknown
formats are rejected without modifying your database.

Merge updates records with the same **source and source ID**, and preserves
unrelated records. Replace removes the current workouts and preferences before
restoring the chosen file. Repeated file imports update existing IDs rather
than creating duplicate saved records. The analytics may still combine
different source records when their timestamps and activity details indicate the
same session, using the [source priorities and duplicate rules](workout-source-of-truth.md).

## Where the data lives

- macOS: `~/Library/Application Support/Barbellistics Local/`
- Windows: `%APPDATA%\Barbellistics Local\`

`barbellistics.sqlite` is the local database. Backups are JSON files inside
`backups/`; Settings → Data → Open automatic backups opens that folder. Backups
are taken at startup, shutdown, before deletion and before restore. The most
recent 30 are kept. Save a portable backup to a separate disk/location for
protection against loss of the computer. Backups contain private workout data
and are not encrypted. Disk/account security is provided by the operating system.

`backup-status.json` records only the time of your last portable backup, for
the sidebar reminder; the chosen file location is not stored.

Normal application replacement retains this data folder. The Updates screen
saves a separate backup under `backups/updates/` before opening the download;
these update backups are not part of routine pruning. Windows uninstall does not
delete the data folder. To restore a backup, use the same Import / restore action.
Don't copy a live SQLite file on its own: it can have companion WAL files.

## Development

Use Node 24+ and npm. The UI remains vanilla JavaScript, without a frontend
framework or bundler. From the repository:

```bash
npm ci
npm exec -- install-electron --no
npm run desktop:start
```

Run validation and build installers:

```bash
npm run test:local
npm run test:desktop          # headless browser checks, with the desktop bridge mocked
npm run test:desktop:native   # full Electron checks; windows stay hidden
npm run desktop:pack
npm run desktop:dist -- --mac --arm64 --publish never
# On a Windows build machine:
npm run desktop:dist -- --win --x64 --publish never
```

Run locally, the native suite keeps its Electron windows hidden (`BARBELLISTICS_HIDE_WINDOWS=1`, honoured only with an isolated `BARBELLISTICS_TEST_DATA_DIR`); run it with `BARBELLISTICS_HIDE_WINDOWS=0` to watch the windows. CI (`CI` set) shows them, because hidden windows on Windows can stop producing animation frames and stall Playwright's click checks. The default desktop UI checks run headlessly and require Playwright's Chromium
headless shell (`npx playwright install chromium --only-shell` once). The native
suite checks Electron, the database bridge, operating-system integration and
installation behavior; release workflows continue to run that full suite.

AI tests use synthetic credentials, an encryption stand-in and mocked HTTPS
responses. They exercise the real bridge, validation, review and persistence
paths without Keychain prompts or paid requests. Before a public release, test
OS-protected storage on the actual Mac/Windows release builds and perform a live parse with
a maintainer's own development API key entered in the app, never in a fixture.

Builds go to `dist-desktop/` (ignored by Git). `desktop:prepare` assembles the UI
from the shared app and installs a pinned, local copy of Chart.js. It also
generates local strength-standard/age reference tables from migrations 008 and
012. No live Supabase database is read. Chart.js attribution ships with the app;
Electron's distribution includes its third-party license notices.

## Architecture and security boundaries

- `app.js`: unchanged workout state shape and calculations; explicit local
  branches in storage/startup helpers preserve the hosted Supabase path.
- `js/local-edition.js` / `.css`: desktop navigation and materials, appearance,
  local onboarding, file import controls, backup UI and direct manual entry.
  Dormant in the hosted app.
- `js/local-settings.js`: desktop-only preference auto-save and validation, the
  inline Strength Standards profile, last-backup status and the offline chip.
  Only the desktop build loads it; the hosted app keeps its Save Preferences
  button. Saves start only from user input events, so values filled in by code
  are never persisted.
- `desktop/store.cjs`: SQLite, input validation, atomic restore and safety backups.
- `desktop/migrations.cjs`: ordered transactional migrations and consistent
  pre-migration SQLite snapshots; refuses newer database schemas.
- `desktop/updates.cjs` / `js/local-updates.js`: fixed GitHub release checks,
  backup before download, native menu and desktop Updates screen. Installation
  stays manual; see [release instructions](desktop-updates.md).
- `desktop/credentials.cjs`: shared OS-protected storage for provider and AI keys.
- `desktop/providers.cjs` / `strava-oauth.cjs`: fixed provider requests, token
  refresh, paginated sync, cancellation and temporary loopback authorization.
- `js/local-integrations.js`: connection cards and local Garmin record storage.
- `js/workout-model.js` / `workout-source-settings.js`: shared session matching,
  exercise-based categories, source priorities and user corrections. See
  [Workout source of truth](workout-source-of-truth.md).
- `desktop/ai.cjs` / `ai-schema.cjs`: fixed AI HTTPS operations, input/output
  limits and the hosted extraction contract. No database writes.
- `js/local-ai.js`: optional key setup and draft review in the manual workout form.
- `desktop/main.cjs`: application window, native menus/branding/appearance, native
  file dialogs, a local-only resource protocol, and explicit IPC handlers.
- `desktop/preload.cjs`: narrow operations connecting UI and desktop storage.
- `desktop/prepare.mjs`: reproducible UI/reference-data assembly; generated files
  are not committed.

The window is sandboxed with Node integration off and context isolation on.
Renderer network calls are denied by CSP and Electron's request filter. Only
Strava authorization opens a temporary loopback callback port; no persistent
web server is started. Popups, permissions and remote navigation are denied.
The UI cannot run SQL, select arbitrary filesystem paths through IPC, execute
commands, access production secrets, or invoke arbitrary Electron methods.
Native dialogs choose backup paths, and restore tokens are single-use. Inline
handlers remain temporarily to preserve the existing app; they do not receive
Node access. Desktop AI, release-check and workout-provider modules make outbound HTTPS requests
to fixed official endpoints; redirects are not followed. Setup help opens fixed
provider pages, the exercise guide opens only the CC BY-SA licence and Everkinetic source pages, and Strava authorization opens its fixed official OAuth endpoint
in the system browser. Updates only open exact matching downloads from the
official repository; no renderer-supplied URL or executable is accepted. The database is
never replaced automatically if a future schema version is encountered.

Native menu commands travel to the UI through a fixed command channel. A command
chosen while the Mac window is closed waits for the replacement window to finish
loading history. The preload bridge forwards only command/state payloads, never
Electron event objects or generic IPC access.

## Before a public release

Verify clean-machine installs and replacements on both operating systems, check
asset/dependency attribution and repository history for public distribution,
and publish a reviewed version with installer checksums and release notes.
The chosen release flow is free and unsigned; paid signing/notarization remains
optional. Explain OS warnings accurately without disabling security protections.
The MIT license follows the license already declared in the original README.
