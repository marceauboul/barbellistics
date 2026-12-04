import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const context = {window:{}};
vm.runInNewContext(readFileSync(new URL('../../js/local-year-review.js', import.meta.url), 'utf8'), context);
const {build, years, defaultYear, pickComparison} = context.window.BarbellisticsYearReview;
const now = new Date('2026-12-04T12:00:00');
const workout = (day, extra = {}) => ({date:new Date(`${day}T12:00:00`), _calendarDay:day, workoutType:'weightlifting', exercises:[], ...extra});
const lift = (name, weight, reps = 5, unit = 'kg', extra = {}) => ({name, equipment:'Barbell', sets:[{weight, reps, unit}], ...extra});

test('year bounds stop at today, flag a partial year and ignore other years and the future', () => {
  const model = build([workout('2025-12-31'), workout('2026-01-01'), workout('2026-12-04'), workout('2026-12-05'), workout('2027-01-02')], 2026, {now});
  assert.equal(model.start, '2026-01-01');
  assert.equal(model.end, '2026-12-04');
  assert.equal(model.partial, true);
  assert.equal(model.count, 2);
  assert.equal(build([workout('2025-03-01')], 2025, {now}).partial, false);
});

test('counts sessions, active days, recorded time, tonnage, months and weekdays', () => {
  const model = build([
    workout('2026-03-02', {duration:3600, exercises:[lift('Squat', 100, 5)]}), // Monday
    workout('2026-03-02', {workoutType:'cardio', movingTime:1800}),
    workout('2026-03-09', {exercises:[lift('Squat', 225, 5, 'lb')]}),            // Monday
    workout('2026-07-04', {exercises:[{name:'Squat', sets:[{weight:100, reps:5, unit:'kg', type:'warmup'}]}]}),
  ], 2026, {now});
  assert.equal(model.count, 4);
  assert.equal(model.activeDays, 3);
  assert.equal(model.minutes, 90);
  assert.equal(model.timed, 2);
  assert.ok(Math.abs(model.loadKg - (500 + 225 / 2.20462 * 5)) < 1e-6, 'warm-ups excluded, lb converted');
  assert.equal(model.months[2].count, 3);
  assert.equal(model.busiestMonth.index, 2);
  assert.equal(model.favoriteWeekday.index, 0);
  assert.equal(model.favoriteWeekday.count, 3);
  assert.equal(model.types.cardio, 1);
});

test('longest streak counts consecutive Monday-start weeks, across a gap', () => {
  const days = ['2026-01-05', '2026-01-14', '2026-01-18', '2026-01-25', '2026-02-16', '2026-02-23'];
  const model = build(days.map(day => workout(day)), 2026, {now});
  assert.equal(model.streak.weeks, 3);
  assert.equal(model.streak.first, '2026-01-05');
  assert.equal(model.streak.last, '2026-01-19');
});

test('all-time bests need earlier history at the same reps and a heavier logged weight', () => {
  const model = build([
    workout('2025-11-01', {exercises:[lift('Squat', 100, 5)]}),
    workout('2026-01-10', {exercises:[lift('Squat', 100, 5)]}),          // tie: not a record
    workout('2026-02-10', {exercises:[lift('Squat', 102.5, 5)]}),        // record
    workout('2026-02-10', {exercises:[lift('Squat', 105, 5)]}),          // same day + reps: one record
    workout('2026-03-10', {exercises:[lift('Squat', 120, 3)]}),          // first 3-rep set: no baseline
    workout('2026-04-10', {exercises:[lift('Bench', 80, 5)]}),           // first ever: no record
  ], 2026, {now});
  assert.equal(model.records, 1);
  assert.equal(model.recordExercises, 1);
});

test('gains compare with the best before the year, else the first session of the year', () => {
  const model = build([
    workout('2025-06-01', {exercises:[lift('Squat', 100, 5)]}),
    workout('2026-02-01', {exercises:[lift('Squat', 110, 5)]}),
    workout('2026-01-05', {exercises:[lift('Bench', 60, 5)]}),
    workout('2026-01-12', {exercises:[lift('Bench', 62, 5)]}),
    workout('2026-01-19', {exercises:[lift('Bench', 75, 5)]}),
    workout('2026-01-26', {exercises:[lift('Row', 50, 5)]}),                // only 1 session, no earlier history
    workout('2026-03-01', {exercises:[lift('Curl', 20, 15)]}),              // over 10 reps: ignored
  ], 2026, {now});
  const byKey = Object.fromEntries(model.gains.map(g => [g.key, g]));
  assert.deepEqual(Object.keys(byKey).sort(), ['Bench, Barbell', 'Squat, Barbell']);
  assert.equal(byKey['Squat, Barbell'].basis, 'before');
  assert.ok(Math.abs(byKey['Squat, Barbell'].change - 10) < 1e-9);
  assert.equal(byKey['Bench, Barbell'].basis, 'first');
  assert.equal(byKey['Bench, Barbell'].fromDay, '2026-01-05');
  assert.equal(model.gains[0].key, 'Bench, Barbell', 'largest % first');
});

test('bodyweight lifts never show a % gain from added load, but keep their records', () => {
  const pullUp = (weight) => ({name:'Pull Ups', sets:[{weight, reps:5, unit:'lb'}]});
  const typed = (weight) => ({name:'Weighted Dip Station', exerciseType:'bodyweight_weighted', sets:[{weight, reps:5, unit:'kg'}]});
  const model = build([
    workout('2025-05-01', {exercises:[pullUp(5), typed(5)]}),
    workout('2026-05-01', {exercises:[pullUp(45), typed(20)]}),
  ], 2026, {now});
  assert.equal(model.gains.length, 0);
  assert.equal(model.records, 2);
  const custom = build([workout('2025-05-01', {exercises:[lift('Squat', 100)]}), workout('2026-05-01', {exercises:[lift('Squat', 110)]})],
    2026, {now, isBodyweight: () => true});
  assert.equal(custom.gains.length, 0, 'the injected classifier is used');
});

test('exercise keys can be linked so aliases count as one lift', () => {
  const model = build([
    workout('2025-05-01', {exercises:[{name:'Bench Press', equipment:'Barbell', sets:[{weight:100, reps:5, unit:'kg'}]}]}),
    workout('2026-05-01', {exercises:[{name:'Barbell Bench Press', sets:[{weight:105, reps:5, unit:'kg'}]}]}),
  ], 2026, {now, keyOf: () => 'Bench Press'});
  assert.equal(model.records, 1);
  assert.equal(model.gains[0].key, 'Bench Press');
});

test('conditioning sums distance per sport and finds the longest session', () => {
  const run = (day, meters, type = 'Run') => workout(day, {workoutType:'cardio', stravaType:type, distance:meters});
  const model = build([run('2026-01-01', 5000), run('2026-01-02', 21100, 'TrailRun'), run('2026-01-03', 40000, 'Ride'), run('2026-01-04', 800, 'Yoga')], 2026, {now});
  assert.equal(JSON.stringify(model.sports.map(s => [s.sport, s.meters])), JSON.stringify([['Cycling', 40000], ['Running', 26100]]));
  assert.equal(model.longest.meters, 40000);
});

test('default year prefers the year that just ended during January', () => {
  const list = [workout('2025-08-01'), workout('2026-01-03')];
  assert.equal(years(list, new Date('2026-01-10T12:00:00')).join(), '2026,2025');
  assert.equal(defaultYear(list, new Date('2026-01-10T12:00:00')), 2025);
  assert.equal(defaultYear(list, new Date('2026-02-10T12:00:00')), 2026);
  assert.equal(defaultYear([workout('2024-05-01')], now), 2024);
  assert.equal(defaultYear([], now), null);
});

test('an empty year is a valid empty model', () => {
  const model = build([], 2026, {now});
  assert.equal(model.count, 0);
  assert.equal(model.busiestMonth, null);
  assert.equal(model.streak, null);
  assert.equal(model.gains.length, 0);
});

test('comparisons pick a friendly multiple and skip impossible ones', () => {
  const examples = [{name:'a', base:1}, {name:'b', base:100}, {name:'c', base:10000}];
  assert.equal(pickComparison(examples, 1200).name, 'b');
  assert.equal(pickComparison(examples, 0), null);
  assert.equal(pickComparison([{name:'huge', base:1e9}], 10), null);
});
