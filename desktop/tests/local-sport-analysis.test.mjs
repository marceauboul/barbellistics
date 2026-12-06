import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const window = {};
for (const file of ['local-benchmarks.js', 'local-sport-analysis.js'])
  runInNewContext(readFileSync(new URL(`../../js/${file}`, import.meta.url), 'utf8'), { window });
const B = window.BarbellisticsBenchmarks, A = window.BarbellisticsSportAnalysis;
const plain = value => JSON.parse(JSON.stringify(value));
const at = (day, time = '18:00') => new Date(`${day}T${time}:00`);
const set = (weight, reps, unit = 'kg') => ({ weight, reps, unit });
const lift = (day, exercises, extra = {}) => ({ date: at(day), workoutType: 'weightlifting', exercises, timePrecision: 'instant', duration: 3600, _records: [{ key: `hevy:${day}` }], ...extra });
const ex = (name, equipment, sets = [set(0, 10)]) => ({ name, equipment, sets });
const run = (day, time, km, minutes) => ({ date: at(day, time), workoutType: 'cardio', stravaData: { sport_type: 'Run' }, distance: km * 1000,
  movingTime: minutes * 60, duration: minutes * 60, timePrecision: 'instant', exercises: [], _records: [{ key: `strava:${day}${time}` }] });

test('movements: exercise names, equipment and benchmark prescriptions', () => {
  const id = (name, equipment) => A.movementOf(name, equipment)?.id ?? null;
  assert.equal(id('Squat', 'Barbell'), 'back-squat');
  assert.equal(id('Squat', 'None'), 'air-squat');
  assert.equal(id('Goblet Squat', ''), 'back-squat');
  assert.equal(id('Kipping Pull Up'), 'pull-up');
  assert.equal(id('Scapular Pull Ups'), null);
  assert.equal(id('Clean and Jerk'), 'clean-jerk');
  assert.equal(id('Hang Power Clean'), 'clean');
  assert.equal(id('Dumbbell Snatch'), 'db-snatch-clean');
  assert.equal(id('Handstand Push Up'), 'hspu');
  assert.equal(id('Bent Over Row', 'Barbell'), null); // Not the rowing erg.
  assert.equal(id('Rowing'), 'row');
  assert.equal(id('Sled Push'), 'sled-push');
  assert.equal(id('Bulgarian Split Squat', 'None'), 'lunge');
  assert.deepEqual(plain(A.movementsIn(B.BY_ID.get('fran').prescription)), ['thruster', 'pull-up']);
  assert.deepEqual(plain(A.movementsIn(B.BY_ID.get('murph').prescription)), ['run', 'pull-up', 'push-up', 'air-squat']);
  // Every benchmark names at least one movement, and every movement has a modality.
  assert.ok(B.CATALOG.every(b => A.movementsIn(b.prescription).length), 'a benchmark with no movement');
  assert.ok(A.MOVEMENTS.every(m => ['M', 'G', 'W'].includes(m.modality)));
});

test('training balance counts modalities per session and says what has no detail', () => {
  const sessions = [
    lift('2026-11-02', [ex('Squat', 'Barbell'), ex('Pull Up', 'None')]),
    run('2026-11-03', '07:00', 5, 25),
    { date: at('2026-11-04'), workoutType: 'hiit', exercises: [], _records: [{ key: 'strava:hiit' }] },
    { date: at('2026-11-05'), workoutType: 'weightlifting', exercises: [], _records: [{ key: 'strava:wt' }] },
  ];
  const fran = { kind: 'crossfit', workout: 'fran', date: '2026-11-04', score: { seconds: 250 }, rx: 'rx', session: 'strava:hiit' };
  const without = A.balance(sessions);
  assert.equal(without.sessions, 4);
  assert.equal(without.noDetail, 1); // The HIIT session has no sets.
  assert.deepEqual(plain(without.totals), { M: 1, G: 1, W: 2 });
  // A saved Fran fills in the HIIT session: thrusters (W) and pull-ups (G).
  const withFran = A.balance(sessions, { results: [fran], catalog: B.CATALOG });
  assert.equal(withFran.noDetail, 0);
  assert.deepEqual(plain(withFran.totals), { M: 1, G: 2, W: 3 });
  assert.equal(withFran.mix[2], 2);
  // A result without a session counts once, inside the period only.
  const loose = { ...fran, session: undefined, date: '2026-11-06' };
  assert.equal(A.balance(sessions, { results: [loose], catalog: B.CATALOG, from: '2026-11-01', to: '2026-11-30' }).sessions, 5);
  assert.equal(A.balance(sessions, { results: [loose], catalog: B.CATALOG, from: '2026-11-01', to: '2026-11-05' }).sessions, 4);
});

test('coverage: last done and counts over 4 and 8 weeks', () => {
  const rows = A.coverage([
    lift('2026-12-01', [ex('Pull Up', 'None')]),
    lift('2026-10-20', [ex('Pull Up', 'None'), ex('Handstand Push Up', 'None')]),
    lift('2027-01-01', [ex('Rope Climb', 'None')]), // Future dates are ignored.
  ], { today: '2026-12-05' });
  const get = id => rows.find(r => r.movement.id === id);
  assert.equal(get('pull-up').last, '2026-12-01');
  assert.equal(get('pull-up').last28, 1);
  assert.equal(get('pull-up').last56, 2);
  assert.equal(get('hspu').daysAgo, 46);
  assert.equal(get('rope-climb').last, null);
  assert.equal(rows.some(r => r.movement.id === 'sled-push'), false); // HYROX stations live in station coverage.
});

test('HYROX stations: exact work, related work and saved races', () => {
  const rows = A.stationCoverage([
    lift('2026-12-01', [ex('Sled Push', 'Other'), ex('Walking Lunge', 'Dumbbell'), ex('Burpee', 'None')]),
    { ...run('2026-11-20', '07:00', 2, 8), stravaData: { sport_type: 'Rowing' } },
    lift('2026-11-25', [ex('Sandbag Walking Lunge', 'Other')]),
  ], { results: [{ kind: 'hyrox', date: '2026-09-01', division: 'open_men', score: { seconds: 5000 } }], today: '2026-12-05' });
  const get = id => rows.find(r => r.station.id === id);
  assert.equal(get('sled-push').last, '2026-12-01');
  assert.equal(get('row').lastSource, 'Rowing activity');
  assert.equal(get('sandbag-lunge').last, '2026-11-25');
  assert.equal(get('sandbag-lunge').related.source, 'Walking Lunge'); // More recent related work is still shown.
  assert.equal(get('burpee-broad-jump').related.source, 'Burpee');
  assert.equal(get('ski').last, '2026-09-01'); // The race counts for every station.
  assert.equal(get('ski').last56, 0);
});

test('running vs strength over the last four complete weeks', () => {
  const sessions = [];
  for (const day of ['2026-11-03', '2026-11-10', '2026-11-17', '2026-11-24']) {
    sessions.push(run(day, '07:00', 8, 40), run(day.replace(/\d\d$/, d => String(+d + 2).padStart(2, '0')), '07:00', 6, 30));
    sessions.push(lift(day.replace(/\d\d$/, d => String(+d + 1).padStart(2, '0')), [ex('Deadlift', 'Barbell', [set(140, 5)])]));
  }
  sessions.push(run('2026-12-03', '07:00', 10, 50)); // This week: partial, not in the ratio.
  sessions.push({ date: at('2026-11-12'), workoutType: 'hiit', exercises: [], _records: [] });
  const data = A.runVsStrength(sessions, { today: '2026-12-05' });
  assert.equal(data.weeks.length, 12);
  assert.equal(data.weeks.at(-1).partial, true);
  assert.equal(data.weeks.at(-1).runKm, 10);
  assert.deepEqual(plain(data.recent), { runs: 8, strength: 4, ratio: 2, status: 'balanced', km: 56 });
  assert.equal(data.weeks.reduce((n, w) => n + w.hiit, 0), 1);
  assert.equal(A.runVsStrength([], { today: '2026-12-05' }).recent.status, 'none');
});

test('compromised runs: right after lifting or HIIT, compared with similar fresh runs', () => {
  const sessions = [];
  const days = ['2026-11-02', '2026-11-04', '2026-11-06', '2026-11-09'];
  days.forEach(day => { sessions.push(lift(day, [ex('Squat', 'Barbell', [set(100, 5)])], { date: at(day, '17:00') }), run(day, '18:10', 5, 30)); });
  ['2026-11-03', '2026-11-05', '2026-11-07', '2026-11-10'].forEach(day => sessions.push(run(day, '07:00', 5, 27.5)));
  sessions.push(lift('2026-11-11', [], { date: at('2026-11-11', '12:00') }), run('2026-11-11', '14:00', 5, 25)); // 1 h after: neither.
  sessions.push({ ...run('2026-11-12', '18:05', 5, 30), timePrecision: 'day' });
  const data = A.compromisedRuns(sessions, { today: '2026-12-05' });
  assert.equal(data.runs.length, 4);
  assert.equal(data.runs[0].gapMinutes, 10);
  assert.equal(data.runs[0].run.date.getDate(), 9); // Newest first.
  assert.equal(data.compromisedPace, 360);
  assert.equal(data.freshPace, 330);
  assert.equal(data.difference, 30);
  assert.equal(A.compromisedRuns(sessions.slice(0, 4), { today: '2026-12-05' }).difference, null); // Too few to compare.
});

test('HYROX splits: shares, fade, references and the Roxzone remainder', () => {
  const race = { kind: 'hyrox', division: 'open_men', score: { seconds: 4800 }, splits: {
    runs: [270, 280, 290, 300, 310, 320, 330, 300], stations: [240, 200, 300, 250, 260, 120, 260, 400] } };
  const a = A.splitAnalysis(race);
  assert.equal(a.runs, 2400);
  assert.equal(a.stations, 2030);
  assert.equal(a.roxzone, 370);
  assert.equal(a.roxzoneEstimated, true);
  assert.equal(Math.round(a.shares.runs * 100), 50);
  assert.equal(a.fastest.index, 0);
  assert.equal(a.slowest.index, 6);
  assert.equal(a.spread, 60);
  assert.equal(a.fade, 30); // Runs 5–8 average 315 s, runs 1–4 285 s.
  assert.equal(a.reference.key, 'men');
  // Every station beats the ~90-minute reference; the closest one is the row (260 vs 275).
  assert.deepEqual(plain(a.biggestGap), { index: 4, name: 'Row', seconds: -15 });
  assert.equal(A.splitAnalysis({ ...race, division: 'doubles_mixed' }).reference, null);
  assert.equal(A.splitAnalysis({ ...race, splits: { runs: [1, 2], stations: [] } }), null);
  assert.equal(A.splitAnalysis({ ...race, splits: { ...race.splits, roxzone: 300 } }).gap, 70);
});

test('strength levels: bodyweight multiples, Olympic lifts from triples, gymnastics reps', () => {
  const workouts = [
    lift('2026-10-01', [ex('Squat', 'Barbell', [set(150, 1)]), ex('Deadlift', 'Barbell', [set(200, 1)]), ex('Romanian Deadlift', 'Barbell', [set(250, 1)]),
      ex('Power Clean', 'Barbell', [set(80, 9), set(90, 2)]), ex('Overhead Press', 'Barbell', [set(60, 5)]), ex('Dumbbell Snatch', 'Dumbbell', [set(40, 5)]),
      ex('Pull Up', 'None', [set(0, 22)]), ex('Muscle Up', 'None', [set(0, 3)])]),
  ];
  const data = A.strengthLevels(workouts, { bodyweightKg: 100 });
  const get = id => data.lifts.find(r => r.lift.id === id);
  assert.equal(get('squat').level, 3); // 1.5× bodyweight.
  assert.deepEqual(plain(get('squat').next), { level: 4, multiple: 2, kg: 200 });
  assert.equal(get('deadlift').best.e1rm, 200); // The Romanian deadlift is not counted.
  assert.equal(Math.round(get('clean').best.e1rm), 96); // 90 × 2, not the 9-rep set.
  assert.equal(get('clean').level, 2);
  assert.equal(get('snatch').best, null); // Dumbbell snatches are not barbell snatches.
  assert.equal(get('press').level, 2);
  assert.equal(data.skills.find(s => s.skill.id === 'pull-up').level, 2);
  assert.deepEqual(plain(data.skills.find(s => s.skill.id === 'muscle-up').next), { level: 3, reps: 10 });
  // Without a bodyweight the best lifts still show, without levels.
  assert.equal(A.strengthLevels(workouts).lifts[0].level, 0);
  assert.equal(A.strengthLevels(workouts).lifts[0].best.kg, 150);
});

test('coverage keeps an 8-week strip, oldest week first', () => {
  const rows = A.coverage([lift('2026-12-04', [ex('Pull Up', 'None')]), lift('2026-12-01', [ex('Pull Up', 'None')]), lift('2026-10-12', [ex('Pull Up', 'None')])], { today: '2026-12-05' });
  assert.deepEqual(plain(rows.find(r => r.movement.id === 'pull-up').weeks), [1, 0, 0, 0, 0, 0, 0, 2]);
  const stations = A.stationCoverage([lift('2026-11-20', [ex('Wall Ball', 'Other')])], { today: '2026-12-05' });
  assert.deepEqual(plain(stations.find(r => r.station.id === 'wall-ball').weeks), [0, 0, 0, 0, 0, 1, 0, 0]); // 15 days ago: the third most recent week.
});

test('weekly counts carry the sessions behind them, so a square or a bar can open them', () => {
  const rows = A.coverage([lift('2026-12-04', [ex('Pull Up', 'None')]), lift('2026-12-01', [ex('Pull Up', 'None'), ex('Kipping Pull Up', 'None')])], { today: '2026-12-05' });
  assert.deepEqual(plain(rows.find(r => r.movement.id === 'pull-up').weekKeys[7]), ['hevy:2026-12-04', 'hevy:2026-12-01']); // Once per session.
  const stations = A.stationCoverage([lift('2026-11-20', [ex('Wall Ball', 'Other')])], {
    today: '2026-12-05', results: [{ kind: 'hyrox', date: '2026-11-25', session: 'strava:race' }, { kind: 'hyrox', date: '2026-11-26' }] });
  const wall = stations.find(r => r.station.id === 'wall-ball');
  assert.deepEqual(plain(wall.weekKeys[5]), ['hevy:2026-11-20']);
  assert.deepEqual(plain(wall.weekKeys[6]), ['strava:race']); // A race saved without a session adds no key.
  const balance = A.balance([lift('2026-12-01', [ex('Pull Up', 'None'), ex('Back Squat', 'Barbell', [set(100, 5)])]), { date: at('2026-12-02'), workoutType: 'hiit', exercises: [], _records: [{ key: 'strava:hiit' }] }]);
  assert.deepEqual(plain(balance.weeks[0].keys), { M: [], G: ['hevy:2026-12-01'], W: ['hevy:2026-12-01'], none: ['strava:hiit'] });
  const mix = A.runVsStrength([run('2026-11-24', '07:00', 8, 40), lift('2026-11-25', [ex('Back Squat', 'Barbell', [set(100, 5)])]), lift('2026-11-26', [ex('Sled Push', 'Other')])], { today: '2026-12-05' });
  const week = mix.weeks.find(w => w.week === '2026-11-23');
  assert.deepEqual(plain(week.keys), { runs: ['strava:2026-11-2407:00'], strength: ['hevy:2026-11-25'], stations: ['hevy:2026-11-26'] });
});
