# Barbellistics Local — desktop preview

The desktop edition runs the existing Barbellistics analytics on a single
computer. Core analytics and manual logging need no Barbellistics login,
subscription, Supabase project, API key, terminal, Docker installation, or
internet connection. Optional AI parsing uses your own Anthropic API key
and an internet connection. Optional workout connections also need internet access
and the credentials required by each provider.

## What works

- All existing analytics tabs, with no subscription locks.
- Read-only Hevy, Liftosaur, Strava and official Garmin Personal API connections.
  See [provider setup, requirements and limits](local-integrations.md).
- Liftosaur JSON/history-text import and Strong CSV import (choose lb or kg).
- Import of existing Barbellistics cloud data exports, including stored Hevy,
  Strava, manual, Strong and Liftosaur history.
- Manual lifting, HIIT and cardio logging, including sets, reps, weight, optional
  RPE, duration, distance and notes. No AI service is involved.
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
5. Review the draft. **Use these exercises** adds it to editable exercise rows,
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

The app currently provides **unsigned preview installers**, not a published stable
release. Windows/macOS can show security warnings for these downloads.
Do not tell users to disable their computer's security settings.

The `Local desktop app` GitHub Actions check builds Mac and Windows installers.
Open the successful workflow run and download the matching preview artifact:

- Mac with Apple silicon: the `mac-arm64.dmg` file.
- Mac with an Intel processor: the `mac-x64.dmg` file.
- Windows on an Intel/AMD PC: the `win-x64.exe` installer.

Open the Mac disk image and drag the app to Applications. On Windows, run the
installer. Open **Barbellistics Local** and choose **Import my history**, **Log a
workout**, or **Try sample data**. The installed app includes its runtime and
charts; users do not install development tools.

The free release workflow tests and builds the installers, then attaches them to
a draft GitHub Release for review. Test installation/replacement on clean
machines before publishing it. Signing/notarization is an optional future
improvement; the chosen free flow uses update notifications and manual app
replacement. A GitHub Release is the download page for a numbered app version.
Public releases do not require users to compile the source. See
[desktop updates](desktop-updates.md) for user instructions, data protections,
and the maintainer's draft-release workflow. Publishing a desktop release does
not deploy the website, change subscriptions or remove the hosted service.

## Desktop interface

The sidebar keeps your workout library, analytics and settings within reach.
Use its toolbar button or the View menu to hide it when you want more room.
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
npm run test:desktop
npm run desktop:pack
npm run desktop:dist -- --mac --arm64 --publish never
# On a Windows build machine:
npm run desktop:dist -- --win --x64 --publish never
```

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
provider pages, and Strava authorization opens its fixed official OAuth endpoint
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
