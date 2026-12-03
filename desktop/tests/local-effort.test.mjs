import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const window = {};
runInNewContext(readFileSync(new URL('../../js/local-effort.js', import.meta.url), 'utf8'), { window });
const { automaticFocus, noteSuggestion, heartRateLimits, scoreAll, percentileRank } = window.BarbellisticsLocalEffort;

const day = n => new Date(Date.UTC(2026, 0, 1) + n * 86400000);
let id = 0;
const lift = (date, exercises, extra = {}) => ({ source:'manual', _sourceId:`l${++id}`, date:day(date), workoutType:'weightlifting', exercises, ...extra });
const cardio = (date, extra = {}) => ({ source:'strava', _sourceId:`c${++id}`, date:day(date), workoutType:'cardio', stravaType:'Run', exercises:[], ...extra });
const squat = (weight, reps, count, extra = {}) => ({ name:'Back Squat', sets:Array.from({ length:count }, () => ({ weight, reps, unit:'kg', ...extra })) });
const score = (workouts, target, annotations = {}, prefs = {}) => scoreAll(workouts, annotations, prefs).results.get(target);

test('a rating always wins and is scored ×10 with minutes × rating load', () => {
  const w = cardio(0, { duration:2400, avgHeartRate:150 });
  const result = score([w], w, { [`strava:${w._sourceId}`]:{ focus:'mixed', rating:7 } });
  assert.equal(result.source, 'rated');
  assert.equal(result.focus, 'mixed');
  assert.equal(result.score, 70);
  assert.equal(result.load, 280);
});

test('heart rate is scored against personal heart-rate reserve, not a fixed 180', () => {
  const easy = cardio(1, { duration:3600, avgHeartRate:130 });
  const hard = cardio(2, { duration:3600, avgHeartRate:175 });
  const prefs = { resting_hr:50, max_hr:190 };
  const easyScore = score([easy, hard], easy, {}, prefs), hardScore = score([easy, hard], hard, {}, prefs);
  assert.equal(easyScore.source, 'measured');
  assert.equal(easyScore.evidence, 'hr');
  assert.ok(easyScore.intensity > 3 && easyScore.intensity < 5.5, `easy ${easyScore.intensity}`);
  assert.ok(hardScore.intensity >= 7.5, `hard ${hardScore.intensity}`);
  // The same average heart rate is harder for someone with a lower maximum.
  const lowMax = score([easy], easy, {}, { resting_hr:50, max_hr:165 });
  assert.ok(lowMax.intensity > easyScore.intensity);
});

test('max heart rate prefers your setting, then recordings above the age estimate', () => {
  const peaks = [170, 182, 185, 188, 230].map((maxHeartRate, i) => cardio(i, { maxHeartRate }));
  const set = heartRateLimits(peaks, { max_hr:200 }).max;
  assert.equal(set.value, 200);
  assert.equal(set.source, 'your setting');
  assert.equal(heartRateLimits(peaks, {}).max.value, 188); // The single highest spike is ignored.
  assert.equal(heartRateLimits(peaks, { age:20 }).max.value, 194); // 208 − 0.7 × 20 when recordings are lower.
  assert.equal(heartRateLimits([], {}).max.source, 'default');
  assert.equal(heartRateLimits([], {}).rest.value, 60);
});

test('lifting effort comes from proximity to failure, not tonnage', () => {
  const history = lift(0, [squat(140, 3, 1)]); // e1RM ≈ 154 kg
  const heavy = lift(7, [squat(130, 5, 5)], { duration:3600 });   // ~3 reps in reserve each
  const pump = lift(14, [squat(60, 10, 12)], { duration:3600 });  // far from failure, far more tonnage
  const all = [history, heavy, pump];
  const heavyScore = score(all, heavy), pumpScore = score(all, pump);
  assert.equal(heavyScore.evidence, 'sets');
  assert.ok(heavyScore.intensity > pumpScore.intensity, `${heavyScore.intensity} vs ${pumpScore.intensity}`);
});

test('logged set RPE is used directly and more hard sets raise session effort', () => {
  const few = lift(0, [squat(100, 5, 4, { rpe:8 })]);
  const many = lift(1, [squat(100, 5, 16, { rpe:8 })]);
  const fewScore = score([few, many], few), manyScore = score([few, many], many);
  assert.equal(fewScore.evidence, 'sets');
  assert.ok(manyScore.intensity > fewScore.intensity);
  assert.equal(fewScore.durationSource, 'estimated from 4 sets');
  assert.equal(fewScore.minutes, 10);
});

test('a short session is measured when every set has a known effort, but not from a sliver', () => {
  const twoRated = lift(0, [{ name:'Bench', sets:[{ weight:80, reps:5, rpe:8 }, { weight:80, reps:5, rpe:9 }] }]);
  assert.equal(score([twoRated], twoRated).source, 'measured');
  const sliver = lift(1, [{ name:'Bench', sets:[{ weight:80, reps:5, rpe:8 }, ...Array.from({ length:5 }, () => ({ weight:80, reps:5 }))] }]);
  assert.equal(score([sliver], sliver).source, 'rough');
});

test('a first session for an exercise is a rough estimate, not a fake maximal effort', () => {
  const first = lift(0, [squat(100, 5, 5)]);
  const result = score([first], first);
  assert.equal(result.source, 'rough');
  assert.ok(result.intensity > 4 && result.intensity < 8);
});

test('without sets or heart rate the activity type gives a rough estimate', () => {
  const walk = cardio(0, { stravaType:'Walk', duration:3600 });
  const crossfit = { ...cardio(0, { stravaType:'CrossFit', duration:3600 }), workoutType:'hiit' };
  assert.equal(score([walk], walk).source, 'rough');
  assert.ok(score([walk, crossfit], crossfit).intensity > score([walk, crossfit], walk).intensity + 3);
  const yoga = cardio(0, { stravaType:'Yoga', avgHeartRate:170, duration:3600 });
  assert.equal(score([yoga], yoga).evidence, 'rough'); // Skill sessions ignore heart rate.
});

test('strength sessions do not use average heart rate', () => {
  const history = lift(0, [squat(140, 3, 1)]);
  const session = lift(3, [squat(130, 5, 5)], { avgHeartRate:105, duration:3600 });
  assert.equal(score([history, session], session).evidence, 'sets');
});

test('ratings calibrate unrated estimates of the same evidence type, with shrinkage', () => {
  const runs = Array.from({ length:6 }, (_, i) => cardio(i, { duration:3600, avgHeartRate:140 }));
  const target = cardio(10, { duration:3600, avgHeartRate:140 });
  const prefs = { resting_hr:50, max_hr:190 };
  const before = score([...runs, target], target, {}, prefs);
  const annotations = Object.fromEntries(runs.map(r => [`strava:${r._sourceId}`, { focus:'auto', rating:Math.min(10, Math.round(before.uncalibrated + 2)) }]));
  const after = score([...runs, target], target, annotations, prefs);
  assert.equal(after.calibration.n, 6);
  assert.ok(after.intensity > before.intensity + 1 && after.intensity < before.intensity + 2, `${before.intensity} → ${after.intensity}`);
  assert.equal(after.source, 'measured');
  // Lifting estimates are not shifted by running ratings.
  const liftSession = lift(11, [squat(100, 5, 4, { rpe:8 })]);
  const liftResult = score([...runs, target, liftSession], liftSession, annotations, prefs);
  assert.equal(liftResult.calibration.n, 0);
});

test('invalid inputs never become measurements', () => {
  const w = cardio(0, { avgHeartRate:0, duration:0, stravaType:'Run' });
  const result = score([w], w);
  assert.equal(result.source, 'rough');
  assert.equal(result.load, null);
  const badRpe = lift(0, [{ name:'Bench', sets:[{ rpe:0 }, { rpe:11 }, {}] }]);
  assert.equal(score([badRpe], badRpe).source, 'rough');
});

test('focus defaults to the workout category; note ratings only when unambiguous', () => {
  assert.equal(automaticFocus({ workoutType:'hiit' }), 'mixed');
  assert.equal(automaticFocus({ workoutType:'cardio', stravaType:'Yoga' }), 'skill');
  assert.equal(automaticFocus({}), 'other');
  assert.equal(noteSuggestion({ note:'RPE séance 4, sRPE 200.' }), 4);
  assert.equal(noteSuggestion({ note:'Squat RPE 8, sRPE 200.' }), null);
  assert.equal(noteSuggestion({ note:'session RPE 4.5' }), null);
  assert.equal(noteSuggestion({ note:'RPE session 4, session RPE 6' }), null);
});

test('percentile rank is context only', () => {
  assert.equal(percentileRank(5, [1, 5, 9]), 50);
  assert.equal(percentileRank(5, []), null);
});
