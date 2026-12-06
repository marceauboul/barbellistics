# Free desktop updates

Barbellistics uses **release notifications and manual app replacement** on Mac
and Windows. No Apple Developer membership or publisher certificate is needed
for this flow. Downloads are unsigned and not Apple-notarized, so the operating
system can show security warnings. Do not disable system security protections.

## For people using the app

Open **Settings → Updates**, or **Check for Updates…** in the native application
menu (Help on Windows). Installed apps also check 30 seconds after startup and
every six hours while open. **Check automatically** turns background checks off;
manual checks still work. Source/development and automated-test launches do not
check in the background.

1. Choose **Download update**. The app saves a backup of the saved library and
   preferences first, then opens the correct official GitHub download in your
   browser. A failed backup stops this action.
2. Save any edits and quit Barbellistics.
3. On Mac, open the downloaded DMG, drag **Barbellistics Local** into Applications
   and choose **Replace**. Choose arm64 for Apple silicon or x64 for Intel.
   On Windows, run the downloaded x64 installer using the existing location.
   Uninstalling first is unnecessary.
4. Reopen the app. Settings → Updates shows the installed version.

The app does not run the installer, quit itself, or replace itself. Your browser
handles download progress. **View releases** opens the official release page if
you want to read the notes or download a file yourself. Until a release has been
published, the app explains that no published releases exist; it does not claim
that an update is available. Older previews without the Updates screen need one
manual download to gain this feature.

## What happens to your data

The application and its data are separate. Replacement changes the application;
these folders stay in place:

- Mac: `~/Library/Application Support/Barbellistics Local/`
- Windows: `%APPDATA%\Barbellistics Local\`

`barbellistics.sqlite` contains all imported/manual records and preferences,
including source priorities, category corrections and duplicate decisions.
The application identity `com.barbellistics.local` and data-folder name must stay
stable across releases. The Windows installer retains application data on
uninstall as an additional protection.

Update backups are portable JSON files under `backups/updates/`. They include
every stored source record and supported preferences. They are separate from the
30 rotating routine backups and are not automatically pruned. **Open backups**
opens their parent folder. Restore a JSON backup through Settings → Sources →
Import Barbellistics export. Backups contain private workout data in plaintext;
keep a copy on another disk if you need protection against losing the computer.

Saved API keys and OAuth tokens remain in OS-protected credential files, outside
SQLite and JSON backups. Replacing the app does not delete them. An unsigned Mac
build may ask for Keychain permission again; reconnect a provider if the operating
system cannot unlock an old credential. Portable backups intentionally exclude
credentials, so moving to a different computer requires entering them again.

Versions 0.2.0 and 0.2.1 keep database schema 1. Future schema changes must append an ordered
migration in `desktop/migrations.cjs`. Before changing an existing database, the
app takes a consistent SQLite snapshot under `migration-backups/`, including
committed WAL data. A failed backup blocks migration; a failed migration rolls
back its schema/data changes. An app encountering a newer database schema refuses
to open it rather than overwriting it. Do not solve that error by deleting data;
install the newer app. Do not copy only the main SQLite file while the app runs.

## For maintainers: prepare a downloadable release

Merging code into `main` updates the repository. **It does not publish a desktop
release.** A GitHub Release is a numbered download page; installed apps only see
published, stable releases. No release credentials need to be added to the repo.

1. Make the changes and version bump in a PR. Use a new stable version such as
   `0.2.2` in `package.json` and `package-lock.json` (`npm version 0.2.2
   --no-git-tag-version`). Merge after the normal checks pass.
2. In GitHub, open **Actions → Prepare desktop release → Run workflow**, select
   `main`, and run it. This manually triggered workflow freezes one source commit,
   tests the app, builds Mac arm64/x64 and Windows x64 downloads, and creates a
   **draft** release. It never publishes automatically.
3. Review the draft's release notes and download the actual installers. Test clean
   installation, replacement of the previous version, saved workouts/preferences,
   and OS-protected credentials on Mac and Windows. Do not put real workout data
   or keys in test fixtures or screenshots.
4. Publish the reviewed draft in GitHub. Installed apps then see it on their next
   successful check. Never overwrite assets for a published version; increment
   the version and prepare another draft for fixes. The README links to
   `releases/latest`, so it needs no change; update the desktop installation
   guide after publishing.

The workflow uses GitHub's temporary repository token only in its draft-creation
job. Build jobs do not receive a publishing credential. No Apple enrollment,
notarization, third-party update service, private signing key, or paid certificate
is configured. The Mac build remains ad-hoc signed by the build tooling where
needed; that does not provide a verified publisher identity.

The draft must contain these five nonempty files plus `SHA256SUMS`:

```text
Barbellistics-Local-VERSION-mac-arm64.dmg
Barbellistics-Local-VERSION-mac-x64.dmg
Barbellistics-Local-VERSION-mac-arm64.zip
Barbellistics-Local-VERSION-mac-x64.zip
Barbellistics-Local-VERSION-win-x64.exe
```

The release script refuses missing/extra installer files and reused version tags.
Checksums help compare downloads with the published files; they do not establish
a separate publisher identity. A failed workflow leaves the installed app and
published releases alone. Fix the failure and rerun; an existing draft/tag needs
maintainer review before another run with the same version.

## Contributor entry points and validation

- `desktop/updates.cjs`: fixed GitHub endpoint, stable-version and exact OS/CPU
  asset selection, 15-second deadline, bounded responses, backup before browser
  download. No installation or command execution.
- `desktop/main.cjs` / `preload.cjs`: fixed update operations, native menu and
  persisted background-check preference; the renderer cannot provide a URL/path.
- `js/local-updates.js`: desktop-only Settings screen and sidebar notification.
  Release notes are displayed as text. Opening Updates from the native menu does
  not discard a workout being edited.
- `desktop/store.cjs` / `migrations.cjs`: update backups, schema snapshots and
  transactional migrations.
- `.github/workflows/desktop-release.yml` / `scripts/desktop-release.mjs`:
  reproducible builds from one commit and reviewed draft releases.

```bash
npm run test:local
npm run test:desktop
npm run test:ui
node scripts/desktop-release.mjs validate
npm run desktop:pack -- --mac --arm64 --publish never
```

Tests use temporary synthetic libraries and mocked release responses. They cover
multiple sources, backup failure, feed failure, wrong/foreign assets, missing
releases, timeouts, interrupted responses, preference persistence and migration
rollback. They never publish a release or use real credentials. Manual update
checks send the app version in the User-Agent to GitHub; no workouts, API keys or
GitHub token are sent. The renderer retains its existing offline network policy.
