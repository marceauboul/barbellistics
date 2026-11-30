# Barbellistics

**Your fitness data, beautifully analyzed.**

Barbellistics analyzes workout history from Liftosaur, Hevy, Strong and Strava with interactive charts, PR tracking, muscle balance analysis and effort scoring.

**Barbellistics Local** is the new free, offline desktop edition for Mac and Windows. It stores workouts on your computer, needs no account, and includes all analytics. See the [desktop installation and development guide](docs/local-desktop.md). The hosted SaaS edition continues to use Supabase accounts, cloud storage and subscriptions; the two editions have separate data.

## Features

### Multi-Source Import

- **Liftosaur** — API key sync, file upload (.txt/.liftosaur), or paste
- **Hevy** — API key sync with incremental or full re-sync
- **Strava** — OAuth 2.0 connection for cardio, HIIT, and CrossFit activities (configurable load period: 3 months to all-time)
- Workouts from all sources are merged by date into a unified timeline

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
- Per-source auto-reload toggle
- Sample data loader for trying the app without connecting anything

## Getting Started

For the local desktop edition, follow the [local desktop guide](docs/local-desktop.md). This first milestone provides preview installers, file imports, offline manual logging, local persistence and backup/restore. Live integrations and automatic updates are later milestones.

For hosted-app development, read [the main-app architecture](docs/architecture-main-app.md) and [development checklist](docs/dev-checklist.md). Opening `index.html` alone does not create a working SaaS backend.

## Tech Stack

- Vanilla JavaScript, HTML and CSS; no frontend framework or bundler.
- Chart.js for visualization (bundled locally in desktop builds).
- Desktop: Electron, SQLite and native backup dialogs.
- Hosted: Supabase Auth, Postgres and Edge Functions, with Stripe billing.

## Privacy

The local desktop edition operates without network access. Workouts and preferences stay on the computer unless the user saves a backup elsewhere. Local databases and JSON backups are not encrypted by the app.

The hosted edition stores user data in Supabase and calls external services through authenticated server functions. See the architecture documentation for its credential boundary.

## License

MIT
