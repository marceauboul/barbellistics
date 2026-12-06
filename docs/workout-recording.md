# Workout heart-rate recordings

Open a workout with a Strava recording to see HR, speed, elevation, power and
cadence charts when samples exist. Touch/hover shows values over elapsed time.
**Load splits & extra stats** separately loads device name, HR, moving/elapsed
time, calories, power, kilometre splits and laps when supplied. The panel also
works inside sessions matched to Garmin or a lifting app. It shows Strava's
recording and does not change canonical source priorities, totals or effort.
Cadence displays the provider's rpm, without assuming a running step multiplier.

This preview uses synthetic data:

![Workout recording and estimated zones](images/workout-heart-rate.png)

## Estimated zones

Enter your known maximum HR to calculate zones below 60%, 60–70%, 70–80%,
80–90% and at least 90% of that maximum. This device-local, account-scoped
setting is never guessed from age or the workout's peak. Garmin may use
different personalized thresholds.

Durations use timestamps, not sample counts. Invalid/missing HR, gaps over
30 seconds and the interval after the final sample are excluded. Percentages
describe the displayed covered duration. Charts break at gaps; long chart
series keep extremes and gaps. Zone calculations use all available samples.
Summary averages/maxima come from the provider, not simplified chart points.

## Strava API budget

- One streams request on first opening; one optional activity-details request
  after clicking the extra-stats button. Neither runs during sync or backfill.
- A 500 ms delay avoids requests for fleeting workouts during navigation.
  Requests are queued/coalesced; Web Locks coordinate tabs where supported.
- Successful responses, including empty recordings, are cached in IndexedDB.
  Reopening, changing chart/zone controls and restarting the app reuse them.
  The cache holds up to 200 responses, separate from portable workout backups.
- **Refresh recording** is explicit, has a one-minute cooldown and uses the same
  budgets. A failed refresh leaves the previous graph available.
- Available quota headers reserve five short-window reads and twenty daily
  reads for normal sync, using the stricter overall/read limits. An additional
  local ceiling allows 20 detail requests per natural 15-minute window and
  100 per UTC day even when headers are unavailable.
- A `429` pauses new detail requests without automatic retries. Reported daily
  exhaustion pauses until midnight UTC; short-window exhaustion until the next
  quarter-hour. A longer `Retry-After` wins. Without headers, `429` pauses until
  at least the next quarter-hour. Other failures have a one-minute cooldown.

Actual quotas belong to the Strava API application and may be shared with other
users/devices. The hosted browser only sees headers exposed by Strava through
CORS; local ceilings still apply if headers are unavailable. These controls
limit this feature's consumption and cannot reserve capacity against unrelated
clients. See [Strava rate limits](https://developers.strava.com/docs/rate-limits/).

## Security, availability and deployment

Hosted caches are separated by Barbellistics user ID; desktop caches belong to
the local app profile. Cached details and maximum-HR settings are device-local,
not included in workout exports/backups. The PWA does not place authenticated
Strava responses in its shared static cache. Responses and request deadlines
are bounded.

Desktop HTTPS uses a narrow bridge: an already-saved numeric Strava activity ID
and either `streams` or `summary`. Hosts/paths are fixed; tokens stay in protected
storage. The hosted app discards GPS, maps and coordinates. The desktop app keeps the
full Strava route (`latlng` and `distance` streams, the activity polyline, nothing trimmed)
because it never leaves the computer, and draws it as an SVG map without map tiles: coloured by
pace/speed, heart rate or elevation, with km marks and a hover cursor linked to the chart.
Recordings cached before this change refresh once in the background to fetch the route.
Both editions discard photos and athlete profiles. Missing values remain missing.

Garmin-only imports retain summary stats. This feature does not download Garmin
FIT files or add sleep/HRV/Body Battery/recovery. A Garmin timeline needs the same
recording synced to Strava with HR sharing enabled and linked by existing workout
matching. Sensor recordings, sharing permissions and upstream availability matter.

No Supabase migration, Edge Function deployment or new authorization scope is
needed. Hosted users need the static frontend update; desktop users need a new
app build. Tests do not deploy or release either edition.

## Contributor map and checks

- `js/workout-activity-data.js`: pure timestamp, chart, zone and quota helpers.
- `js/workout-activity.js`: cache, on-demand reads and shared panel.
- `desktop/strava-details.cjs`: data allowlist and quota interpretation.
- `desktop/providers.cjs`: fixed authenticated reads and persisted API budgets.

Run `npm run test:local`,
`npm run test:ui -- tests/ui/workout-recording.spec.js` and
`npm run desktop:prepare` followed by
`npx playwright test --config desktop/playwright.config.mjs desktop/tests/providers.spec.mjs`.
Tests use real Chart.js with synthetic sessions/responses, exercising gaps,
quota persistence, cache/restart, refresh, account separation and navigation.
They spend no live Strava quota and do not verify a real account.
