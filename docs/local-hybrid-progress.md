# Hybrid progress comparison (desktop)

In **Hybrid Balance**, choose a strength exercise with an exact rep count and an
endurance activity. Two charts share Monday-based weeks but keep separate scales:

- **Strength:** the highest positive recorded load in that week, for exactly the
  selected exercise, equipment and reps (1–30). Weight is converted to your lb/kg
  preference. Warm-up sets are excluded. This is logged load, not an estimated
  one-rep maximum; technique, range of motion and effort can still differ.
- **Endurance:** summed recorded distance in km for the selected activity type.
  This measures recorded training volume, not speed or endurance fitness.

The view uses the current period and filtered, merged workout list. No data is
fetched and no provider session is counted twice. Missing weeks are gaps, never
filled with invented zeroes or interpolated values. Open **Weekly values & missing
data** for exact values, session counts and warnings when sessions lack distance.
The first and last weeks may cover only part of the selected period. A week with
no recording does not prove that no training happened. Trends do not show cause
and effect between strength and endurance.

Only the desktop assembly loads `js/local-hybrid.js` and its stylesheet. Hosted
pages and the PWA cache are unchanged. There is no saved preference or data-model
change; selectors keep their choices while the view remains loaded and reset if
those choices disappear from the current period.

Validation:

```sh
node --test desktop/tests/local-hybrid.test.mjs
npm run test:desktop
```

These browser tests are headless and mock the desktop bridge; they never launch
Electron or read the installed app's library.
