# Roadmap

This is a direction for contributions, not a promise of dates. Open an issue to
discuss a task before a large implementation. Maintainers can add a `good first
issue` label to suitably scoped issues; this document does not mean those
issues or labels have already been created.

## First milestone: independent local desktop preview

Implemented in [PR #293](https://github.com/marceauboul/barbellistics/pull/293):

- Local SQLite workouts and preferences, without account or subscription checks.
- Existing analytics and reference data bundled for offline use.
- Liftosaur/Strong imports and migration from Barbellistics data exports.
- Direct offline lifting, HIIT and cardio logging.
- Backup/restore preview, merge/replace, rollback and automatic safety backups.
- Mac and Windows installer configuration, automated tests and MIT license.

This remains an unsigned preview until the release work below is complete.
See the [desktop guide](docs/local-desktop.md) for exact supported formats and
limitations.

## Optional AI desktop milestone

Implemented in [PR #295](https://github.com/marceauboul/barbellistics/pull/295): user-supplied Claude keys in protected OS
storage, explicit photo/text submission, validated drafts, editable review before
saving, cancellation, and backup exclusion. No Barbellistics AI subscription or
shared provider key. Since then: OpenAI API keys, Sign in with ChatGPT, voice
logging in New workout and opt-in AI notes on Overview, Training Load and workout
detail. Edit-by-voice and local models remain later milestones. See the
[desktop guide](docs/local-desktop.md#optional-ai).

## Local workout connections milestone

Read-only Hevy and Liftosaur API-key sync, Strava browser authorization using
user-owned application credentials, and Garmin's official Personal API activity
sync. Strong retains its supported CSV workflow. Keys use protected OS storage;
imports are atomic and manual. See [setup and limits](docs/local-integrations.md).
Live account validation and protected-storage testing on release builds remain
release checks.

## Free desktop update milestone

Settings and the native menu check official GitHub Releases. A new version opens
the matching download after saving an update backup; app replacement stays
manual. The release workflow builds all supported downloads and prepares a draft
for maintainer review. Data stays in its existing folder, with transactional
migrations and snapshots for future schema changes. No paid certificate is
required. See [user and contributor instructions](docs/desktop-updates.md).

## Before a public release

- Complete the [public release checklist](docs/public-release-checklist.md).
- Verify the Mac/Windows CI results and test clean installs and upgrades.
- Explain unsigned installation warnings and verify protected credential storage.
- Publish reviewed installers, checksums and release notes on GitHub Releases.

## Small ways to contribute

- Improve setup instructions after following them on a clean computer.
- Report or fix a keyboard-navigation or accessibility issue in a named screen.
- Add a synthetic import fixture for a specific format/date/unit edge case.
- Improve validation messages for one invalid import or restore case.
- Test backup recovery on Mac or Windows and document reproducible problems.
- Identify a small pure helper to extract from `app.js` with behavior preserved.

## Later milestones to discuss

1. **Integration improvements:** live-account validation, easier Strava onboarding,
   large-history incremental sync, and a separate Garmin recovery/health design.
   Never embed a shared provider secret in a distributed app.
2. **Local AI and voice edits:** a local Mac model (installation, memory, image
   extraction quality) and editing a saved workout by voice. Edits stay local;
   nothing is written back to the source apps. Keep review before saving.
3. **Automatic installation:** evaluate free authenticated updater options and
   optional publisher signing; retain backups and safe migrations.
4. **Optional sync or self-hosting:** a separate design for access across devices;
   the local database is not automatically a shared server.

The source parsers, normalization, analytics and rendering remain vanilla
JavaScript. A framework rewrite is not a prerequisite for these milestones.
