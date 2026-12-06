# Connect workout apps to Barbellistics Local

Open **Settings → Sources → Connected apps**. Connections are optional: imported
history, manual logging and analytics continue working offline. There is no
Barbellistics account or central integration server. Each user connects their
own provider account.

| App | Connection | Provider requirement |
| --- | --- | --- |
| Hevy | Personal API key | Hevy Pro |
| Liftosaur | Personal API key | Liftosaur Premium |
| Strava | Browser authorization using your own API application's credentials | One-time developer application setup |
| Garmin Connect | Official Personal API key | Accept Garmin's personal API terms and create a key |
| Strong | CSV file import | Export from the Strong mobile app |

The setup screen below uses synthetic credentials and controlled test responses.

![Connected apps in the desktop edition](images/desktop-connected-apps.png)

## Hevy

1. Choose **Setup help**, sign in to Hevy's official developer site, and create
   your personal API key. Hevy requires Pro for personal API access.
2. Paste the key into the Hevy card and choose **Save and test key**.
3. Choose **Sync workouts**. Workouts retain their Hevy IDs. Working sets use kg;
   warm-up sets stay separate and do not inflate working-set volume.

See [Hevy authentication](https://developers.hevy.com/authentication) and the
[official API schema](https://developers.hevy.com/openapi.json).

## Liftosaur

1. In Liftosaur, open **Settings → API Keys → Create API Key**. This requires
   Premium. Copy the key beginning with `lftsk_`.
2. Paste it into the Liftosaur card and choose **Save and test key**.
3. Choose **Sync workouts**. The app reads the paginated history API and uses
   the same history parser as file imports, preserving sets, warm-ups and units.

Liftosaur's existing date/session/program identity is retained so the same
history imported from a file can update matching records. Renaming a historical
session/program can change that identity; review the timeline after such edits.

See [Liftosaur's official API documentation](https://www.liftosaur.com/doc/api).

## Strava

Strava requires an application Client ID and Client Secret for authorization.
A public desktop download cannot safely contain a shared secret. This first
local integration therefore uses each user's own Strava API application.
It requires more setup than the other connections; no coding is needed.

1. Choose **Setup help** to open [My API Application](https://www.strava.com/settings/api).
2. Create an application for your personal use. Give it a name such as
   `My Barbellistics`, set **Website** to `https://www.barbellistics.com`, and set
   **Authorization Callback Domain** to `127.0.0.1`. Complete any other required
   fields on Strava's form.
3. Copy the **Client ID** and **Client Secret** into the local Strava card.
4. Choose **Connect in browser** and authorize access to your activities,
   including private activities. Return to Barbellistics after authorization.
5. Choose **Sync workouts**. Expired access tokens are refreshed automatically
   when you sync; rotated refresh tokens are saved before downloading activities.

Only `activity:read_all` is requested. This integration does not upload, edit,
delete or push exercise descriptions to Strava. Normal sync reads activity
summaries. Opening a workout can separately load its sample recording; an
explicit button loads splits, laps and extra stats. Details are cached locally
and guarded by Strava quota limits. The GPS route is kept in full on this computer
(sync keeps each activity's summary polyline; opening a workout caches the full
`latlng` stream) and is drawn without map tiles, so no map server sees it.
Segments and photographs are not imported. See [Workout heart-rate
recordings](workout-recording.md) for request counts, caching and zone estimates.
The browser callback briefly opens an OS-assigned port bound to `127.0.0.1`,
with an unpredictable callback path and state. It closes on completion,
cancellation or after three minutes. There is no persistent local web server.

See [Strava's official authorization documentation](https://developers.strava.com/docs/authentication/).

## Garmin Connect

Garmin now offers an official **Personal API**, separate from the business
integration program. Barbellistics uses this API directly, without asking for
your Garmin password or impersonating the Garmin mobile app.

1. Choose **Setup help** to open [Garmin's Personal API key settings](https://connect.garmin.com/app/settings/personalApiToken).
2. Read and accept Garmin's terms yourself, then create a key for your own data.
   Choose an expiry; reconnect with a new key when it expires or is revoked.
3. Paste the key into the Garmin card, select **Global** or **China** to match
   your Garmin account, then choose **Save and test key**.
4. Choose **Sync workouts**.

This milestone imports activity summaries: activity type, UTC start time,
duration, distance, heart rate, calories, speed, power and elevation when
available. Missing metrics remain missing. It does not import sleep, HRV,
Body Battery, training readiness, recovery metrics, individual strength sets or
detailed splits. Unknown sports remain generic activities rather than being
guessed as a specific discipline.

GPS tracks are read only for maps: race course maps and the route on a workout
page. A Garmin-only outdoor workout shows its own route; a Strava workout whose
recording has no GPS borrows the route of its Garmin copy or of a Garmin
activity around it. Indoor and gym sessions never ask Garmin. When a race leg
or workout has no route on this computer and a Garmin recording covers it (for example a multisport
activity around Strava's swim, bike and run), the app downloads that
activity's original file once through the Personal API's
`download-service/files/activity/{id}` endpoint, which is Garmin's only source of
positions. The desktop process reads timestamps and coordinates out of the FIT
file and discards everything else. The file itself is never saved. The route is
kept with the other saved recordings and is cut to each leg's start and end
time. A leg that still has no GPS is labelled "no GPS" on the map.

The timeline and activity charts use the same matching rules across Garmin,
Strava and the lifting apps. Compatible recordings with close start times and
overlapping durations can count as one session, retaining all source labels and
original saved rows. Separate sessions on the same day remain separate.
Settings → Preferences controls the source order for exercise details and activity
measurements independently. See [Workout source of truth](workout-source-of-truth.md)
for the matching thresholds, category corrections and manual recording links.

See [Garmin Personal API FAQ](https://developer.garmin.com/gc-developer-program/personal/personal-faq/),
[official schemas](https://developer.garmin.com/gc-developer-program/personal/swagger-docs/)
and [Garmin's reference client](https://github.com/garmin/connect-personal-api-python).
Personal keys are for your own data under Garmin's personal-use terms.

## Strong

Strong uses its supported CSV export rather than a connected API:

1. On iOS, open **Settings → Export Strong Data**. On Android, open
   **Settings → Export Data**.
2. Save or transfer the CSV to your computer.
3. In Barbellistics, choose the weight unit used by your export, then
   **Import Strong CSV**.
4. Export and import again when you want to update your history. Matching
   source IDs update existing saved workouts.

See [Strong's official export instructions](https://help.strongapp.io/article/235-export-workout-data).

## Sync, disconnect and backups

**Sync workouts** is a manual full-history refresh, not background or two-way
sync. It updates matching source IDs and leaves unrelated local records intact.
Deleting a workout upstream does not delete its previously imported local copy.
Deleting a local copy does not delete the original, and it can return on sync.

All pages must download and parse successfully before one database transaction
saves the batch. Failed requests, invalid data, rate limits or cancellation
before that transaction preserve saved workouts. Cancel cannot undo a completed
save. Clearing a source or restoring a backup also cancels pending sync work,
so an old request cannot immediately repopulate cleared/restored data.
Limits are 10,000 workouts / 50 MB per sync, 8 MB per response, a 30-second
request deadline and a ten-minute overall deadline. Requests are not retried
automatically. Large histories may require file imports; rate-limited users
should wait for the provider's limit to reset before trying again.

**Disconnect** cancels pending work and removes the saved provider credentials.
Imported history remains available. Revoke the key or app access at the provider
to invalidate it there as well. Use one personal account per provider; clearing
history is a separate action under **Settings → Data**.

Credentials are encrypted with Electron `safeStorage` backed by Mac Keychain or
Windows protected storage, in separate `credentials/<provider>.enc` files.
If protected storage is unavailable, the connection fails instead of saving
plaintext. Keys and tokens are never returned to the webpage after entry and
are excluded from SQLite, portable exports and automatic JSON backups.
Restore or moving to another computer requires reconnecting providers.
Garmin activity rows are included in local backups; older desktop versions
that do not recognize the Garmin source cannot restore those backups.

## Contributor map and verification

- `desktop/providers.cjs`: fixed HTTPS operations, pagination, token refresh,
  allowlisted activity fields, cancellation and the prepare/commit sync boundary.
- `desktop/strava-oauth.cjs`: short-lived loopback authorization listener.
- `desktop/credentials.cjs`: shared OS-protected storage, also used by Claude.
- `desktop/main.cjs` / `preload.cjs`: explicit trusted-window IPC operations.
- `js/local-integrations.js`: local connection cards and existing parser reuse.
- `js/workout-model.js`: shared classification, session matching and canonical activity projection.
- `js/workout-source-settings.js`: source priorities, category corrections and explicit recording links.
- `desktop/tests/providers.test.mjs` / `providers.spec.mjs`: synthetic-provider
  protocol, failure, authorization, persistence and desktop UI coverage.

Run `npm run test:local` and `npm run test:desktop`. Tests use synthetic credentials
and controlled provider responses; they do not prove access for a live paid
account. Before a public release, verify each connection with consenting test
accounts, including a revoked key, private Strava activity, regional Garmin
account and a history large enough to exercise multiple pages. Never commit
credentials, real workout exports or personal screenshots as fixtures.
