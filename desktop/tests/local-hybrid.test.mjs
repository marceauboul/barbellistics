import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
const context = vm.createContext({});
vm.runInContext(await readFile(new URL('../../js/local-hybrid.js', import.meta.url), 'utf8'), context);
const { choices, compare } = context.BarbellisticsHybridProgress;
const lift = (date, weight, unit = 'lb', reps = 5) => ({ date: new Date(`${date}T12:00:00`), workoutType: 'weightlifting', exercises: [{ name: 'Squat', equipment: 'Barbell', sets: [{ weight, unit, reps }], warmupSets: [{ weight: 999, unit, reps }] }] });
const run = (date, distance, stravaType = 'Run') => ({ date: new Date(`${date}T12:00:00`), workoutType: 'cardio', distance, stravaType });
const params = { strengthKey: '["Squat","Barbell",5]', enduranceType: 'Run', unit: 'kg', start: new Date('2026-11-02T00:00:00'), end: new Date('2026-11-22T23:59:59') };

test('comparison retains absent weeks as null, aggregates distance, and normalizes units', () => {
  const rows = compare([lift('2026-11-02', 220.462262), lift('2026-11-03', 105, 'kg'), run('2026-11-02', 3000), run('2026-11-04', 2500), lift('2026-11-16', 110, 'kg')], params);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].strength, 105);
  assert.equal(rows[0].distance, 5.5);
  assert.equal(rows[0].strengthSessions, 2);
  assert.equal(rows[1].strength, null);
  assert.equal(rows[1].distance, null);
  assert.equal(rows[2].strength, 110);
});

test('exact reps, equipment, activity and period do not bleed into comparison', () => {
  const otherEquipment = lift('2026-11-02', 500, 'kg'); otherEquipment.exercises[0].equipment = 'Smith';
  const rows = compare([lift('2026-11-02', 900, 'kg', 1), otherEquipment, lift('2026-11-01', 500, 'kg'), run('2026-11-02', 10000, 'Ride'), lift('2026-11-02', 200)], params);
  assert.ok(Math.abs(rows[0].strength - 90.718474) < 0.0001);
  assert.equal(rows[0].distance, null);
});

test('missing distance remains unknown and marks a partial weekly total', () => {
  const rows = compare([run('2026-11-02', 3000), run('2026-11-03', null), run('2026-11-09', undefined), run('2026-11-10', NaN)], params);
  assert.equal(rows[0].distance, 3);
  assert.equal(rows[0].missingDistance, 1);
  assert.equal(rows[1].distance, null);
  assert.equal(rows[1].missingDistance, 2);
});

test('choices use recorded evidence only and distinguish equipment and exact reps', () => {
  const malformed = lift('2026-11-02', 100); malformed.exercises[0].sets.push({ weight: 500, reps: 99, unit: 'kg' }, { weight: 100, reps: 5, unit: 'stone' });
  const result = choices([malformed, lift('2026-11-03', 100, 'kg', 3), run('2026-11-02', 0), run('2026-11-02', 3000, 'Ride')]);
  assert.equal(result.strength.length, 2);
  assert.equal(result.endurance.join(','), 'Ride');
  assert.equal(choices([]).strength.length, 0);
});

test('calendar weeks stay aligned across daylight saving boundaries', () => {
  const rows = compare([run('2026-10-26', 1000), run('2026-11-02', 2000)], { ...params, start: new Date('2026-10-26T00:00:00'), end: new Date('2026-11-08T23:59:59') });
  assert.equal(rows.map(r => r.week).join(','), '2026-10-26,2026-11-02');
  assert.equal(rows.map(r => r.distance).join(','), '1,2');
});
test('unknown units, unfinished, warm-up and assisted sets do not create observations', () => {
  const row = lift('2026-11-02', 100, 'kg');
  row.exercises[0].sets = [{weight:500,reps:5}, {weight:500,reps:5,unit:'kg',isCompleted:false}, {weight:500,reps:5,unit:'kg',type:'warmup'}, {weight:500,reps:5,unit:'kg',set_type:'warmup'}];
  const assisted = lift('2026-11-02', 500, 'kg'); assisted.exercises[0].exerciseType = 'bodyweight_assisted';
  assert.equal(choices([row, assisted]).strength.length, 0);
  assert.equal(compare([row, assisted], params)[0].strength, null);
});
test('day-only dates remain in the recorded calendar week', () => {
  const row = run('2026-11-02', 3000); row.date = new Date('2026-11-02T00:00:00Z'); row._calendarDay = '2026-11-02'; row.timePrecision = 'day';
  assert.equal(compare([row], params)[0].distance, 3);
});
