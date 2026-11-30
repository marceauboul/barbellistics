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

Live provider connections, AI parsing, email, automatic cross-device sync,
mobile distribution and automatic application updates are later milestones.
Imported history retains its original source and existing merge rules.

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
- `js/local-edition.js` / `.css`: local onboarding, file import controls, backup
  UI and direct manual entry. Dormant in the hosted app.
- `desktop/store.cjs`: SQLite, input validation, atomic restore and safety backups.
- `desktop/main.cjs`: application window, native file dialogs, a local-only
  resource protocol, and explicit IPC handlers.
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

## Before a public release

Configure publisher signing/notarization credentials outside the repository,
verify clean-machine installs and upgrades on both operating systems, check
asset/dependency attribution and repository history for public distribution,
and publish a reviewed version with installer checksums and release notes.
The MIT license follows the license already declared in the original README.
