# Barbellistics Local — first milestone

The desktop edition runs the existing Barbellistics analytics on a single
computer. No Barbellistics login, subscription, Supabase project, API key,
terminal, Docker installation, or internet connection is needed to use it.

## What works

- All existing analytics tabs, with no subscription locks.
- Liftosaur JSON/history-text import and Strong CSV import (choose lb or kg).
- Import of existing Barbellistics cloud data exports, including stored Hevy,
  Strava, manual, Strong and Liftosaur history.
- Manual lifting, HIIT and cardio logging, including sets, reps, weight, optional
  RPE, duration, distance and notes. No AI service is involved.
- Local preferences, workout deletion, portable JSON backup and restore.
- Restore preview, merge/replace choices, native confirmation and automatic
  safety backups. A failed database write rolls back the whole restore.
- Demo data stays in memory and never replaces saved workout history.
- A desktop sidebar and toolbar, system/light/dark appearance, native application
  menus and keyboard shortcuts. Mac builds use the real window controls and
  sidebar vibrancy; Windows keeps its standard window frame.
- The Barbellistics barbell icon in the installed app, Dock/taskbar and About
  panel. The development launcher also sets the Barbellistics Dock icon.

Live provider connections, AI parsing, email, automatic cross-device sync,
mobile distribution and automatic application updates are later milestones.
Imported history retains its original source and existing merge rules.

## Proposed AI milestone

AI parsing is **not implemented in this local preview**. The recommended next
step is optional **bring your own API key**, starting with Anthropic/Claude:
the hosted photo/text workout parser already uses that provider. The core app,
manual logging and analytics should remain usable without AI or an account.

The proposed user flow is Settings → AI → add key → test connection, then
submit a workout photo or description, review the extracted exercises, and
save locally. The user supplies their own provider account and API credits;
Barbellistics does not ship a shared key or pay for everyone's requests.
API billing is separate from the Claude chat product, though some plans include
claimable API credits. See [Anthropic's billing explanation](https://support.claude.com/en/articles/9876003-why-is-claude-api-usage-billed-separately-from-my-paid-claude-plan).

Contributor implementation requirements:

- Store credentials separately from workout data using OS-backed encryption
  (Mac Keychain-backed storage / Windows protected storage). Never include them
  in exports, backups, logs or renderer-readable preferences. Provide Test and
  Remove actions. See [Electron's safeStorage guidance](https://www.electronjs.org/docs/latest/api/safe-storage).
- Make provider requests from the desktop main process through a narrow parsing
  operation. Keep the UI's network restrictions; allow only the intended HTTPS
  provider endpoint and do not forward credentials across redirects.
- Explain that submitting sends the selected photo/text to the provider. Do not
  upload the full training library or send requests automatically.
- Reuse the existing structured workout schema and validate responses before
  displaying a review. Add input limits, timeouts, cancellation, output limits
  and clear credential/quota/network errors. A failed parse must not change data.
- Show provider/model and usage when available. Any cost estimate must be
  labelled approximate; provider billing remains authoritative.

Additional providers and local models can follow behind the same small adapter
interface. Local inference is an advanced option: model downloads, hardware
requirements and image support need their own installation and quality checks.
This proposal does not enable network access or add credential storage today.

## Installing a preview

This branch creates **unsigned preview installers**, not a published stable
release. Until they are signed, Windows/macOS can show security warnings.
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

The public-release step is to sign the installers, notarize the Mac app, test
installation on clean machines, and attach the approved installers to a GitHub
Release. A GitHub Release is the download page for a numbered app version.
Public releases do not require users to compile the source. This workflow does
not publish a release, make the repository public, deploy the website, change
subscriptions or remove the hosted service.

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
different source records on the same date, using the existing app rules.

## Where the data lives

- macOS: `~/Library/Application Support/Barbellistics Local/`
- Windows: `%APPDATA%\Barbellistics Local\`

`barbellistics.sqlite` is the local database. Backups are JSON files inside
`backups/`; Settings → Data → Open automatic backups opens that folder. Backups
are taken at startup, shutdown, before deletion and before restore. The most
recent 30 are kept. Save a portable backup to a separate disk/location for
protection against loss of the computer. Backups contain private workout data
and are not encrypted. Disk/account security is provided by the operating system.

Normal application updates retain this data folder. Windows uninstall does not
delete it. To restore an automatic backup, use the same Import / restore action.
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
- `desktop/main.cjs`: application window, native menus/branding/appearance, native
  file dialogs, a local-only resource protocol, and explicit IPC handlers.
- `desktop/preload.cjs`: narrow operations connecting UI and desktop storage.
- `desktop/prepare.mjs`: reproducible UI/reference-data assembly; generated files
  are not committed.

The window is sandboxed with Node integration off and context isolation on.
Renderer network calls are denied by CSP and Electron's request filter. No
web server/port is opened. Popups, permissions and remote navigation are denied.
The UI cannot run SQL, select arbitrary filesystem paths through IPC, execute
commands, access production secrets, or invoke arbitrary Electron methods.
Native dialogs choose backup paths, and restore tokens are single-use. Inline
handlers remain temporarily to preserve the existing app; they do not receive
Node access. The database is never replaced automatically if a future schema
version is encountered.

Native menu commands travel to the UI through a fixed command channel. A command
chosen while the Mac window is closed waits for the replacement window to finish
loading history. The preload bridge forwards only command/state payloads, never
Electron event objects or generic IPC access.

## Before a public release

Configure publisher signing/notarization credentials outside the repository,
verify clean-machine installs and upgrades on both operating systems, check
asset/dependency attribution and repository history for public distribution,
and publish a reviewed version with installer checksums and release notes.
The MIT license follows the license already declared in the original README.
