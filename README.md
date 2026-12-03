# Barbellistics

**Your fitness data, beautifully analyzed.**

Barbellistics analyzes workout history from Liftosaur, Hevy, Strong and Strava with interactive charts, PR tracking, muscle balance analysis and effort scoring.

**Barbellistics Local** is the new free, offline desktop edition for Mac and Windows. It stores workouts on your computer, needs no account, and includes all analytics. See the [desktop installation and development guide](docs/local-desktop.md). The hosted SaaS edition continues to use Supabase accounts, cloud storage and subscriptions; the two editions have separate data.

## Download and install

**[Download Barbellistics Local 0.2.6](https://github.com/marceauboul/barbellistics/releases/tag/v0.2.6)** — free desktop preview. No coding, terminal, account or subscription needed.

| Your computer | Download | Install |
| --- | --- | --- |
| Mac with Apple silicon (M-series) | [Mac Apple silicon `.dmg`](https://github.com/marceauboul/barbellistics/releases/download/v0.2.6/Barbellistics-Local-0.2.6-mac-arm64.dmg) | Open the disk image and drag **Barbellistics Local** into **Applications**. |
| Mac with an Intel processor | [Mac Intel `.dmg`](https://github.com/marceauboul/barbellistics/releases/download/v0.2.6/Barbellistics-Local-0.2.6-mac-x64.dmg) | Open the disk image and drag **Barbellistics Local** into **Applications**. |
| Windows PC (Intel/AMD, 64-bit) | [Windows `.exe` installer](https://github.com/marceauboul/barbellistics/releases/download/v0.2.6/Barbellistics-Local-0.2.6-win-x64.exe) | Run the installer, then open **Barbellistics Local**. |

These downloads are **unsigned and not Apple-notarized**. On Mac, after trying
to open the app, you may need **System Settings → Privacy & Security → Open
Anyway** for this app. Windows may show an unknown-publisher/SmartScreen warning.
See [first-launch help and installation limits](docs/local-desktop.md#first-launch-help).
Managed computers and some Windows security configurations may block unsigned
apps. Keep system protections enabled.

Open the app and choose **Import my history**, **Log a workout**, or **Try sample
data**. Your workouts stay on your computer. [Updates preserve your library](docs/desktop-updates.md).
Use the app downloads above; GitHub's **Source code** ZIP is for development.

## Start here

- **Install the app:** [Downloads](#download-and-install) and [first-launch help](docs/local-desktop.md#installing-a-preview)
- **Build the desktop app from source:** [Development guide](docs/local-desktop.md#development)
- **Update the desktop app or prepare a release:** [Free updates and data safety](docs/desktop-updates.md)
- **Contribute code, documentation or testing:** [Contributing guide](CONTRIBUTING.md)
- **Find something to work on:** [Roadmap and starter tasks](ROADMAP.md)
- **Understand the code:** [Main-app architecture](docs/architecture-main-app.md) and [desktop file map](docs/local-desktop.md#architecture-and-security-boundaries)
- **Report a security issue privately:** [Security policy](SECURITY.md)
- **Prepare the repository for public access:** [Public release checklist](docs/public-release-checklist.md)

## Features

### Multi-Source Import

| Source | Local desktop preview | Hosted edition |
| --- | --- | --- |
| Liftosaur | Personal API key sync; JSON/history-text import | File import and API sync |
| Strong | CSV import, with lb/kg selection | CSV import |
| Hevy | Personal API key sync (Hevy Pro) | API sync |
| Strava | OAuth with your own Strava application | OAuth connection and API sync |
| Garmin | Official Personal API activity sync | Not available |
| Manual | Offline entry; optional Claude photo/text parsing with your own API key | Existing manual/AI-assisted flow |

Imported workouts feed the same unified timeline and analytics. See the
[local connection setup guide](docs/local-integrations.md) for requirements and
limits. The desktop Updates screen checks GitHub and opens the correct download
after saving a backup; installation is manual. Email is a later desktop milestone. Charts that require heart rate, GPS, segments or other optional
fields can only show those metrics when the imported data contains them.

### Tabs & Analysis

| Tab | What you get |
|-----|-------------|
| **Overview** | Activity stats, weekly volume/frequency charts, effort trend, calendar heatmap, top exercises, muscle distribution |
| **Strength Progress** | Searchable exercise selector with Est. 1RM (Epley), max weight, volume, reps, RPE, rep range, and weight frequency charts |
| **PRs & Records** | Strength PRs with sparkline trends, running/cycling distance records, Strava segment PRs |
| **Volume & Frequency** | MEV/MRV reference lines, muscle-specific volume tracking, push/pull/legs balance, training density, week-over-week change |
| **CrossFit** | Session frequency, most intense sessions leaderboard, HR trend, duration trend |
| **Hybrid Training** | Training split breakdown, weekly modality distribution, distance/elevation trends, run pace, Strava segments |
| **Workouts** | Full workout list with search, type/muscle/source filters, and sort by date, effort, volume, sets, time, or avg BPM |

### Effort Scoring (0–100)

Every workout gets a percentile-based effort score comparing it against your personal history:

- **Weightlifting** — based on total volume, RPE, and training density (sets per minute)
- **Cardio** — based on duration, heart rate intensity, and elevation gain
- **HIIT/CrossFit** — based on duration and HR with a 1.2× intensity multiplier

Hover over any effort badge to see the full formula breakdown for that specific workout.

### Interactive Charts

- Click any legend item to **isolate** a single series (click again to restore all)
- Donut charts show **percentage labels** inside each slice
- Click data points on the effort trend chart to **jump to that workout**
- Calendar days show workout details and effort scores on hover

### Settings & Preferences

- Light / dark theme
- Weight unit toggle (lb / kg) with auto-conversion
- Customizable HIIT label (CrossFit, Hyrox, etc.)
- Per-source auto-reload toggle in the hosted edition
- Sample data loader for trying the app without connecting anything

## Getting Started

For the local desktop edition, follow the [local desktop guide](docs/local-desktop.md). The preview provides installers, file imports, optional provider connections and Claude parsing, offline manual logging, local persistence and backup/restore. [Free update notifications](docs/desktop-updates.md) preserve your library when you manually replace the app.

For hosted-app development, read [the main-app architecture](docs/architecture-main-app.md) and [development checklist](docs/dev-checklist.md). Opening `index.html` alone does not create a working SaaS backend.

## Tech Stack

- Vanilla JavaScript, HTML and CSS; no frontend framework or bundler.
- Chart.js for visualization (bundled locally in desktop builds).
- Desktop: Electron, SQLite and native backup dialogs.
- Hosted: Supabase Auth, Postgres and Edge Functions, with Stripe billing.

## Privacy

The local desktop edition works offline for analytics and manual logging. Optional AI parsing sends only the photo/text you submit directly to Anthropic using your own API key. Keys use OS-backed encrypted storage and are excluded from workout backups. Local workout databases and JSON backups are not encrypted by the app.

The hosted edition stores user data in Supabase and calls external services through authenticated server functions. See the architecture documentation for its credential boundary.

## License

[MIT](LICENSE). Contributions are made under the same license. See the
[contributing guide](CONTRIBUTING.md) for the workflow and expectations.

Workout classification, duplicate handling, source priorities and contributor
entry points are explained in [Workout source of truth](docs/workout-source-of-truth.md).
