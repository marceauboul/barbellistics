# Workout categories and duplicate recordings

Barbellistics keeps each provider's imported record. The workout list and every
activity chart use one derived list of sessions, built by `js/workout-model.js`.
Changing source priorities or classification rebuilds that list without rewriting
or deleting imported workouts. Source names do not determine workout category.

## What counts as strength, cardio or HIIT?

- Running, cycling, rowing and other cardio exercises without resistance sets
  count as cardio, including when they were logged in Hevy, Strong or Liftosaur.
- Resistance and bodyweight sets count as strength. Timed planks and weighted
  carries remain strength. A treadmill warm-up does not turn a strength session
  into cardio; cardio exercises do not add lifting sets or volume.
- An explicit HIIT/CrossFit activity type or a clear CrossFit, HIIT, AMRAP, EMOM
  or metcon title marks HIIT. Mixed HIIT sessions retain their resistance sets.
- A generic provider `Workout` label does not establish HIIT. Unclear sessions
  use the existing non-strength category and show **Review category**. Choose
  the correct category in the workout's **Category & sources** panel.
- A category deliberately chosen for a manual workout or saved as a correction
  is respected. Corrections are stored by source + recording ID and survive sync.

Classification uses exercise names, recorded set measurements and available
exercise metadata. This is a conservative heuristic, not a promise that every
custom exercise or ambiguous activity can be recognized automatically.

Hevy imports now preserve per-set duration, distance in metres and custom
measurements, accepting both `type` and older `set_type` warm-up fields. Old
Running/Cycling records can be reclassified from their exercise names. Measurements
that an older parser discarded require re-syncing. Strong's distance values are
preserved with **unknown units** and are not silently treated as metres.

## When are recordings combined?

Automatic matching requires different sources, known start times, positive
durations and compatible activity/exercise evidence. Both timings must be marked
recorded, rather than approximate. It also requires:

- Starts within five minutes (within two minutes for cardio).
- At least 85% overlap of the shorter session; duration difference no greater
  than 90 seconds or 15% of the longer recording, whichever is larger.
- Compatible sport families and distance within 100 metres or 5% when both
  recordings contain distance. A run cannot replace a strength session.
- At least one shared exercise name when both records have resistance sets.
- A unique match in both directions for each pair of sources. Ambiguous
  candidates and multiple recordings from the same source stay separate.

A shared calendar day, title or duration alone is insufficient. Separate morning
and evening sessions remain separate; their exercise sets are not combined into
one day. Date-only or uncertain-midnight imports remain separate. Explicit
provider timestamps can match at midnight and across timezone representations.
Each member of an automatic group must match every other member, preventing
chains of loosely related sessions from collapsing into one workout.

## Possible duplicates and approximate timing

Less certain matches show a **Possible duplicate** badge in All Workouts. Open
either workout to compare the sources, titles, starts, durations, category, sets
and heart rate. **Combine** saves an explicit link and counts the session once.
Every imported recording remains unchanged. **Undo combine** removes this
workout's saved manual links and restores automatic matching; confident automatic
subgroups, such as Garmin plus Strava, can remain together.

**Keep separate** rejects only that pair of sessions, including their contributing
recordings. It does not exclude either recording from other possible matches.
The decision also blocks automatic matching if a later sync makes the times more
similar. The saved decision and its **Undo** control appear on either workout
after restart. Manual combine can deliberately replace a keep-separate decision.
Record-level **Keep this recording separate** remains a stronger, broader opt-out.

Review suggestions use wider limits without changing automatic matching:

- Same calendar day, different sources, compatible sports and exercise evidence.
- Positive durations within five minutes or 35% of the longer duration, whichever
  is larger; distances within 200 metres or 15% when both are known.
- For recorded timing: starts within 20 minutes and at least 50% overlap of the
  shorter recording. Consecutive, non-overlapping sessions are not suggested.
- If timing is approximate/date-only: a matching specific sport, shared resistance
  exercise, or compatible HIIT/resistance evidence is required. Multiple same-day
  candidates are presented for review; the app never chooses one automatically.
- All cross-pairs in two existing groups must pass the review rules. A shared
  source, saved separation, different sports or a multisport-parent/individual-leg
  conflict rules out the suggestion. Swim, bike and run legs are distinct sessions;
  this feature does not add a multisport event/leg hierarchy.

For example, a synthetic 60-minute strength log starting at 19:30 and a 48-minute
HIIT recording starting at 19:36 are a review candidate. Confirming them keeps one
exercise list, the device measurements and the explicit HIIT category. Durations
and sets are never summed across copies.

Under **Settings → Preferences → Advanced: timing defaults**, mark sources whose
start and duration you usually enter approximately. Manual entries default to
approximate; other sources are not assumed approximate just because they came
from a lifting app. These defaults apply to existing imports and future syncs.
Each recording in **Category & sources** can use its source default or explicitly
choose **Recorded** / **Approximate / entered manually**. Date-only precision still
requires confirmation even with a Recorded override. Midnight-UTC date-only
encodings use their encoded calendar date when finding review candidates.

If a duplicate remains separate, open **Category & sources → Same workout as**
and choose the other recording. This explicit link can resolve a clock mismatch
or date-only import. Nearby candidates are shown within two days. Links cannot
combine two records from the same source. **Keep this recording separate**
overrides automatic matching and removes its explicit links. All copies remain
in storage until you explicitly delete a workout.

## Which source wins?

Settings → Preferences has independent orders, changed with the up/down buttons:

| Information | Default order, highest first |
| --- | --- |
| Exercise details | Manual, Liftosaur, Hevy, Strong, Garmin, Strava |
| Activity measurements | Garmin, Strava, Hevy, Strong, Liftosaur, Manual |

The highest source with exercise details supplies one set list; duplicate lists
are never summed. Non-strength exercises remain available as cardio segments.
Start time, duration, moving time, distance, heart rate, calories, power, speed and elevation
are selected individually from the highest source with that measurement. Missing
fields fall back to the next source. Recorded start/duration/moving-time values
take precedence over approximate timing, even if the approximate source has a
higher activity priority. Precise start times take precedence over date-only
imports. Other measurements continue to follow activity priorities. They are
never summed across copies.
Strava-specific splits/details are retained when available.

The workout panel shows the automatic category reason, all contributing sources,
and which source supplied each measurement. Priority changes only resolve
conflicts inside a matched group; they never discard an unmatched workout.

Turning off **Combine confidently matched recordings** displays all imported
copies separately, including explicitly linked ones, so totals may double count.
Restoring source priorities preserves saved categories, links, pair-specific
separations, timing overrides and timing defaults.

## Data and contributor notes

- Preferences, category corrections, links, pair-specific separations, timing
  defaults/overrides and separate-record decisions round-trip
  through desktop backups. API keys remain outside those backups.
- Removing a combined workout explicitly deletes its exact source + ID members
  from Barbellistics, retaining other workouts on the same day. Safety backups
  still apply on desktop. Nothing is deleted or edited at the upstream provider.
- Historical totals may change because cardio is classified correctly, copies
  count once, and distinct sessions previously collapsed by day are restored.
- The shared vanilla UI consumes the established canonical workout fields.
  `_records`, `_classification` and `_fieldSources` provide provenance without
  changing imported storage rows or introducing another app-state container.
- Pure classification/matching tests are in `desktop/tests/workout-model.test.mjs`.
  Desktop flows are in `desktop/tests/workout-sources.spec.mjs` and
  `desktop/tests/duplicate-review.spec.mjs`. Use synthetic
  records, including unknown and ambiguous cases; never commit personal history.
- Hosted deployment requires migration
  `20261130210000_workout_source_preferences.sql` before source controls are used.
  It adds one JSON preference column under existing RLS. No workout-data migration
  is required. Desktop preferences work without Supabase. No production migration
  is applied by building or testing this feature.
