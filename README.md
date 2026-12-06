<div align="center">

<img src="public/logo-hd.png" alt="Barbellistics" width="96" height="96">

# Barbellistics Local

**Private, offline workout analytics for Mac and Windows.**

Bring your lifting, running, riding and CrossFit history from Hevy, Liftosaur, Strong, Strava and Garmin
into one library on your own computer, and see it all in one place.
Free, no account, no subscription, no cloud.

[**⬇ Download the latest release**](https://github.com/marceauboul/barbellistics/releases/latest) · [Install help](docs/local-desktop.md#first-launch-help) · [Connect your apps](docs/local-integrations.md) · [Contribute](CONTRIBUTING.md)

<br>

<img src="docs/images/readme/overview-dark.png" alt="Barbellistics Local Overview: training summary, active days, week by week and how you trained" width="900">

</div>

---

## Why Barbellistics Local

- 🏋️ **All your training in one place.** Lifting, cardio, HIIT, CrossFit and Hyrox together, merged by day so a session recorded in two apps counts once.
- 🔒 **Private by default.** Your workouts live in a SQLite database on your computer. There is no Barbellistics server, account or tracking.
- 📊 **A lot of numbers.** Estimated 1RMs, PRs, volume per muscle, training load, period comparisons, races and a year in review.
- ✈️ **Works offline.** Analytics, manual logging, backups and restores need no internet connection.
- 💸 **Free and open source.** MIT licensed, with every feature included.

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/images/readme/workout-lifting-dark.png" alt="Workout detail with muscle activation, volume by exercise and set breakdown"><br><sub><b>Workout detail</b>: muscles worked, volume by exercise, every set compared with last time</sub></td>
    <td width="50%"><img src="docs/images/readme/year-review.png" alt="Year in review with sessions, active days, busiest month and records"><br><sub><b>Year in review</b>: your year in numbers, saved as an image you can share</sub></td>
  </tr>
  <tr>
    <td><img src="docs/images/readme/progress-dark.png" alt="Strength Progress with e1RM, best set, technique guide and trend chart"><br><sub><b>Strength Progress</b>: e1RM trend, all-time bests and a technique guide for each lift</sub></td>
    <td><img src="docs/images/readme/records.png" alt="Personal Records table with best set, e1RM, 52-week change and sparklines"><br><sub><b>Personal Records</b>: every lift's best, its 52-week change and a trend line</sub></td>
  </tr>
  <tr>
    <td><img src="docs/images/readme/muscle-map.png" alt="Muscle Map with front and back body view coloured by sets"><br><sub><b>Muscle Map</b>: where your working sets went, front and back</sub></td>
    <td><img src="docs/images/readme/training-load.png" alt="Training Load chart of load and session intensity per week"><br><sub><b>Training Load</b>: minutes × effort each week, with your ratings and measured intensity</sub></td>
  </tr>
</table>

<p align="center">
  <img src="docs/images/readme/overview-light.png" alt="Overview in the light appearance" width="720"><br>
  <sub>Light, dark or follow the system, with a choice of colour palettes.</sub>
</p>

## Features

### Bring your history
| Source | How |
| --- | --- |
| **Hevy** | Personal API key (Hevy Pro) |
| **Liftosaur** | Personal API key, or JSON / history-text import |
| **Strava** | Browser sign-in using your own Strava API app; heart rate, laps and GPS routes |
| **Garmin Connect** | Official Personal API key |
| **Strong** | CSV export (lb or kg) |
| **Manual** | Log lifting, HIIT and cardio sessions offline, set by set |
| **Barbellistics export** | Import a data export from the older Barbellistics web app |

Connected apps sync automatically, and sync is read-only: Barbellistics never writes anything back to your accounts. Duplicate recordings of the same session are merged, and you can review the merge. See the [connection guide](docs/local-integrations.md).

### Analyse it
| Page | What you get |
| --- | --- |
| **Overview** | Training summary for the last 7, 28 or 84 days compared with the period before, active days, week-by-week sessions and time, how you trained, a workout calendar, and your training converted into fun comparisons |
| **Training Load** | Weekly load (minutes × session effort) and average intensity, plus your highest-load sessions |
| **All Workouts** | Search, filter and sort every session; open any one for full detail |
| **Races & Competitions** | Mark races, or confirm the ones it suggests from activity names and Strava/Garmin race flags. Multisport events are grouped (triathlon legs, competition WODs, T1/T2) and running PBs come from confirmed races |
| **Period vs Period** | Any two periods side by side |
| **Volume & Frequency** | Sets per muscle against your MEV/MRV, push/pull/legs balance and training density |
| **Muscle Map** | Front and back body views coloured by sets, with the exercises behind each muscle |
| **Personal Records** | e1RM and true-max records with 52-week trends, plus a cabinet of logged sets: heaviest weight for a given number of reps, or most reps at a given weight |
| **Strength Progress** | e1RM, max weight, volume, reps and RPE over time for each lift, with a technique guide |
| **Strength Standards** | How your lifts compare by sex, age and bodyweight |
| **HIIT · CrossFit · Hyrox** | Session frequency, hardest sessions, heart rate and duration trends (each page shows once you have that kind of training) |
| **Endurance** | Distance, moving time, elevation and running pace trends |

### In every workout
- **Session effort, 0–100**, on the session-RPE scale. It comes from your own rating, from how close your sets were to failure, or from heart-rate reserve, and the page shows which one it used.
- **Muscle activation**, volume by exercise, and a set breakdown that compares each set with the last time you did that exercise.
- **Exercise details**: your history for the lift next to a technique guide with steps, form tips and drawings ([Everkinetic](https://github.com/everkinetic/data), CC BY-SA 4.0, bundled with the app).
- **GPS route maps** coloured by pace, heart rate or elevation, linked to the charts, with an optional OpenStreetMap street map underneath.
- **Heart-rate recordings** with estimated zones; **Repeat** a lifting session to log it again today, or **Edit** one you logged.
- **PR celebrations** when a workout you save sets a verified personal record.

### Optional AI (bring your own key)
Off until you turn it on. Connect **Claude** or **OpenAI** with your own API key, or **Sign in with ChatGPT** to use your plan.
- **Fill a workout** from speech, typed text or up to four photos (a whiteboard, a screenshot). You review every draft before it is saved.
- **AI notes**: one or two sentences on Overview, Training Load and each workout, written from aggregated statistics only (never titles, notes, photos, bodyweight, age or sex). Daily limits and token usage are shown in Settings.

Details: [Optional AI](docs/local-desktop.md#optional-ai).

### Your data stays yours
- One local SQLite library, with JSON **backup and restore**: a preview, merge or replace, and an automatic safety backup before every restore.
- API keys and tokens are stored with the operating system's encrypted storage and never included in backups.
- **Free update checks** save a backup and then open the right download. [Updating keeps your library](docs/desktop-updates.md).
- **Sample data** to try everything first, kept in memory so it never touches your saved library.

## Install

Go to the [**latest release**](https://github.com/marceauboul/barbellistics/releases/latest) and download the file for your computer:

| Your computer | File to download | Install |
| --- | --- | --- |
| Mac with Apple silicon (M-series), macOS 13+ | `Barbellistics-Local-<version>-mac-arm64.dmg` | Open it and drag **Barbellistics Local** into **Applications** |
| Mac with an Intel processor, macOS 13+ | `Barbellistics-Local-<version>-mac-x64.dmg` | Open it and drag **Barbellistics Local** into **Applications** |
| Windows PC (64-bit) | `Barbellistics-Local-<version>-win-x64.exe` | Run the installer |

> [!NOTE]
> The builds are **unsigned and not notarized**. On a Mac, the first time you open the app go to **System Settings → Privacy & Security → Open Anyway**. Windows may show a SmartScreen warning. See [first-launch help](docs/local-desktop.md#first-launch-help). GitHub's **Source code** ZIP is for developers, not an installer.

Then choose **Import my history**, **Log a workout** or **Try sample data**.

## Build from source

You need Node.js 24 (the version CI uses).

```bash
git clone https://github.com/marceauboul/barbellistics.git
```

```bash
cd barbellistics && npm ci
```

```bash
npm run desktop:start
```

| Command | What it does |
| --- | --- |
| `npm run desktop:start` | Prepares the UI and runs the app in development |
| `npm run test:local` | Unit tests for the store, providers, effort, records, races and more |
| `npm run test:desktop` | Headless Playwright tests of the Electron app |
| `npm run desktop:dist` | Builds the installers into `dist-desktop/` |

The app is plain JavaScript, HTML and CSS with no framework or bundler, plus Chart.js, run in Electron with SQLite storage. Start with the [desktop guide](docs/local-desktop.md) (file map and security boundaries), [how workouts are merged and classified](docs/workout-source-of-truth.md) and the [roadmap](ROADMAP.md) for starter tasks.

## Contributing

Bug reports, ideas and pull requests are welcome. Read the [contributing guide](CONTRIBUTING.md), and report security issues privately as described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). Exercise guides are from Everkinetic under CC BY-SA 4.0. Map tiles are © OpenStreetMap contributors.
