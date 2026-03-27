# Barbellistics

**Your fitness data, beautifully analyzed.**

Barbellistics is a privacy-first, single-file web app that turns your workout history into actionable insights. Import data from Liftosaur, Hevy, or Strava and get 25+ interactive charts, PR tracking, muscle balance analysis, effort scoring, and more — all running entirely in your browser.

No accounts. No servers. No tracking. Your data never leaves your device.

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

1. Open `index.html` in a browser (or host it anywhere — it's a single file)
2. Click **Connect your data** in the settings panel and enter your API keys
3. Or click **Try with sample data** to explore with demo workouts

The app is installable as a PWA — add it to your home screen on iOS/Android for a native-like experience.

## Tech Stack

- **Single HTML file** — vanilla JS, no build step, no framework
- **Chart.js 4.4.0** — all visualizations
- **IndexedDB + localStorage** — client-side persistence
- **Service Worker** — offline support and caching

## Privacy

Barbellistics is 100% client-side. API keys and workout data are stored locally in your browser's IndexedDB and localStorage. Nothing is sent to any server beyond the direct API calls to Liftosaur, Hevy, or Strava that you explicitly configure.

## License

MIT
