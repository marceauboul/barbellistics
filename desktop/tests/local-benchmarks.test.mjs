import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const window = {};
runInNewContext(readFileSync(new URL('../../js/local-benchmarks.js', import.meta.url), 'utf8'), { window });
const B = window.BarbellisticsBenchmarks;
// Objects made inside the sandbox compare by value only after crossing back as JSON.
const plain = value => JSON.parse(JSON.stringify(value));
const result = (workout, date, score, extra = {}) => ({ id: `${workout}-${date}-${JSON.stringify(score)}`, kind: 'crossfit', workout, date, score, rx: 'rx', ...extra });

const plainify = value => JSON.parse(JSON.stringify(value));
test('catalog: unique permanent ids, Girls and Heroes, a score type and a prescription each', () => {
  const ids = B.CATALOG.map(b => b.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.every(id => /^[a-z0-9-]{1,64}$/.test(id))); // Same shape the store accepts.
  assert.equal(B.CATALOG.filter(b => b.group === 'girl').length, 33);
  assert.equal(B.CATALOG.filter(b => b.group === 'hero').length, 44);
  assert.ok(B.CATALOG.every(b => ['time', 'rounds', 'reps', 'load'].includes(b.scoreType) && b.prescription.length > 20));
  assert.deepEqual(plain(B.CATALOG.filter(b => b.vest).map(b => b.id).sort()), ['luce', 'murph', 'severin']);
  for (const id of Object.keys(B.TIERS)) assert.ok(B.BY_ID.get(id)?.group === 'girl', id);
  // Lookups never fall through to Object.prototype.
  assert.equal(B.BY_ID.get('constructor'), undefined);
  assert.equal(B.findBenchmark('constructor wod', 'hiit'), null);
});

test('titles: real session names are read, variants and first names are not', () => {
  const murph = B.suggestions([{ date: new Date(2025, 4, 26, 19), workoutType: 'hiit', name: 'HIIT',
    _records: [{ key: 'garmin:1', title: 'HIIT' }, { key: 'strava:2', title: 'First Murph 🤩🥵 unpartitioned no vest 61min40 sec' }] }]);
  assert.equal(murph.length, 1);
  assert.equal(murph[0].benchmark.id, 'murph');
  assert.deepEqual(plain(murph[0].score), { seconds: 3700 });
  assert.equal(murph[0].vest, false);
  assert.equal(murph[0].date, '2025-05-26');
  assert.equal(B.findBenchmark('Half murph WOD - 32 min', 'hiit'), null); // Never a fake Murph PR.
  assert.equal(B.findBenchmark('Partner Murph', 'hiit'), null);
  assert.equal(B.findBenchmark('HIIT with Josh', 'hiit'), null);
  assert.equal(B.findBenchmark('Run with Grace', 'cardio'), null);
  assert.equal(B.findBenchmark('Josh 12:30', 'hiit').id, 'josh'); // A HIIT session with a score.
  assert.equal(B.findBenchmark('Grace WOD', 'cardio').id, 'grace'); // A CrossFit word.
  assert.equal(B.findBenchmark('Barbara Ann benchmark', 'hiit').id, 'barbara-ann');
  assert.equal(B.findBenchmark('Mr. Joshua', 'weightlifting').id, 'mr-joshua');
  assert.equal(B.findBenchmark('Murph', 'cardio').id, 'murph');
  assert.equal(B.findBenchmark('Lun Nov 23 - Box · Fran (assessment Lactic Tolerance)', 'hiit').id, 'fran');
});

test('times: minutes and seconds, hours, never a time of day or a weight', () => {
  assert.equal(B.parseTime('61min40 sec'), 3700);
  assert.equal(B.parseTime('Fran 3:45'), 225);
  assert.equal(B.parseTime('Murph 1:01:40'), 3700);
  assert.equal(B.parseTime("Helen 9'58"), 598);
  assert.equal(B.parseTime('Half murph - 32 min'), 1920);
  assert.equal(B.parseTime('Fran @6:30'), null);
  assert.equal(B.parseTime('Fran at 6:30 pm'), null);
  assert.equal(B.parseTime('Grace 60kg'), null);
  assert.equal(B.parseTime('21-15-9 Fran'), null);
  assert.equal(B.parseScore('Fran 0:45', 'time'), null); // Under a minute is not a benchmark time.
  assert.deepEqual(plain(B.parseRounds('Cindy 18 rounds + 7')), { rounds: 18, reps: 7 });
  assert.deepEqual(plain(B.parseRounds('Cindy 18+7')), { rounds: 18, reps: 7 });
});

test('HYROX: races, divisions and times from titles; training sessions are not races', () => {
  assert.deepEqual(plain(B.findHyroxRace('First HYROX ✅ 1:03 🚀', null)), { division: null, score: { seconds: 3780 } });
  assert.deepEqual(plain(B.findHyroxRace('HYROX mixte double 😍', null)), { division: 'doubles_mixed', score: null });
  assert.equal(B.findHyroxRace('HYROX Pro 58:12', 'open_women').division, 'pro_women');
  assert.equal(B.findHyroxRace('Hyrox Doubles', 'doubles_men').division, 'doubles_men');
  assert.equal(B.findHyroxRace('HYROX Doubles', 'open_men').division, null); // Unknown pairing: ask.
  assert.equal(B.findHyroxRace('Hyrox relais Montréal', null).division, 'relay');
  for (const title of ['First (and last) full HYROX simulation', 'Upper back + shoulder — post-Hyrox', 'Hyrox training class', 'Hyrox-style workout'])
    assert.equal(B.findHyroxRace(title, 'open_men'), null, title);
  assert.equal(B.findHyroxRace('HYROX 12:30', 'open_men').score, null); // Not a plausible finish time.
});

test('suggestions skip linked sessions and dismissals for that benchmark only', () => {
  const sessions = [{ date: new Date(2026, 0, 2), workoutType: 'hiit', name: 'Fran 4:10 then Grace WOD 2:59', _records: [{ key: 'strava:9', title: 'Fran 4:10 then Grace WOD 2:59' }] }];
  assert.equal(B.suggestions(sessions)[0].benchmark.id, 'fran');
  assert.equal(B.suggestions(sessions, { results: [{ session: 'strava:9' }] }).length, 0);
  assert.equal(B.suggestions(sessions, { dismissed: [B.dismissKey('strava:9', 'crossfit', 'fran')] }).length, 0);
  assert.equal(B.suggestions(sessions, { dismissed: [B.dismissKey('strava:9', 'crossfit', 'grace')] }).length, 1);
});

test('summaries compare equivalent attempts only and rate Rx results', () => {
  const list = [
    result('fran', '2026-01-01', { seconds: 400 }),
    result('fran', '2026-02-01', { seconds: 600 }, { rx: 'scaled' }),
    result('fran', '2026-03-01', { seconds: 350 }),
    result('murph', '2025-05-26', { seconds: 3700 }, { vest: false }),
    result('murph', '2026-05-25', { seconds: 3900 }, { vest: true }),
    { id: 'x', kind: 'hyrox', division: 'open_men', date: '2026-01-01', score: { seconds: 4000 } },
    result('not-in-catalog', '2026-01-01', { seconds: 100 }),
  ];
  const s = B.summarize(list);
  assert.equal(s.size, 2);
  const fran = s.get('fran');
  assert.equal(fran.best.score.seconds, 350);
  assert.equal(fran.last.date, '2026-03-01');
  assert.equal(fran.previous.date, '2026-01-01'); // The scaled attempt is skipped.
  assert.equal(fran.isPR, true);
  assert.equal(fran.level, 'advanced'); // 5:50 is within the 6:00 advanced band.
  assert.equal(B.formatChange('time', fran.last.score, fran.previous.score).text, '0:50 faster');
  const murph = s.get('murph');
  assert.equal(murph.best.vest, true); // Rx with the vest leads, even though it is slower.
  assert.equal(murph.previous, undefined); // Vest and no-vest are not compared.
  assert.equal(murph.isPR, false);
  assert.equal(B.level('fran', { seconds: 179 }), 'elite');
  assert.equal(B.level('fran', { seconds: 180 }), 'advanced');
  assert.equal(B.level('fran', { seconds: 600 }), null);
  assert.equal(B.level('cindy', { rounds: 20, reps: 3 }), 'advanced');
  assert.equal(B.level('murph', { seconds: 1000 }), null); // No published bands.
});

test('scores keep loads as entered and show them in the athlete\'s unit', () => {
  assert.equal(B.formatScore('load', { value: 225, unit: 'lb' }, 'lb'), '225 lb');
  assert.equal(B.formatScore('load', { value: 225, unit: 'lb' }, 'kg'), '102.1 kg');
  assert.ok(B.compare('load', { value: 100, unit: 'kg' }, { value: 220, unit: 'lb' }) > 0);
  assert.equal(B.formatScore('rounds', { rounds: 18, reps: 0 }), '18 rounds');
  assert.equal(B.formatScore('time', { seconds: 3700 }), '1:01:40');
  assert.equal(B.formatScore('time', { seconds: -1 }), '—');
  assert.equal(B.prescriptionIn('21-15-9: thruster 95/65 lb, pull-ups.', 'kg'), '21-15-9: thruster 43/29.5 kg, pull-ups.');
  assert.equal(B.prescriptionIn('30 snatches, 135/95 lb.', 'lb'), '30 snatches, 135/95 lb.');
});

test('HYROX references: medians and Open levels', () => {
  assert.equal(B.clock(B.HYROX_MEDIANS.doubles_mixed), '1:23:05');
  assert.equal(B.hyroxLevel('open_men', 3780), 'Competitive');
  assert.equal(B.hyroxLevel('open_men', 3599), 'Elite');
  assert.equal(B.hyroxLevel('open_women', 7000), 'Finisher');
  assert.equal(B.hyroxLevel('pro_men', 3500), null);
  // Age groups: the division gives the sex, the profile age gives the band.
  assert.equal(B.hyroxAgeBand(15), null);
  assert.equal(B.hyroxAgeBand(16), '16–24');
  assert.equal(B.hyroxAgeBand(24), '16–24');
  assert.equal(B.hyroxAgeBand(25), '25–29');
  assert.equal(B.hyroxAgeBand(39), '35–39');
  assert.equal(B.hyroxAgeBand(83), '75–79');
  const ref = B.hyroxAgeReference('open_men', 37);
  assert.deepEqual(JSON.parse(JSON.stringify(ref)), { sex: 'men', band: '35–39', top10: 4229, typical: 5243, slowest10: 6971, finishers: 35217 });
  assert.equal(B.clock(B.hyroxAgeReference('open_women', 52).typical), '1:40:30');
  assert.equal(B.hyroxAgeReference('pro_men', 37), null);
  assert.equal(B.hyroxAgeReference('open_men', null), null);
  assert.equal(B.hyroxPosition(4200, ref), 'Top 10%');
  assert.equal(B.hyroxPosition(5243, ref), 'Faster than typical');
  assert.equal(B.hyroxPosition(6000, ref), 'Slower than typical');
  assert.equal(B.hyroxPosition(6971, ref), 'Slowest 10%');
  assert.equal(B.hyroxPosition(9000, B.hyroxAgeReference('open_men', 77)), 'Slower than typical');
  assert.equal(B.HYROX_AGE.men.length, 12);
  assert.equal(B.HYROX_AGE.women.reduce((n, row) => n + row.finishers, 0), 100252);
});

test('Auto tab detection', () => {
  assert.deepEqual(plain(B.detect([])), { crossfit: false, hyrox: false });
  assert.equal(B.detect(Array.from({ length: 10 }, () => ({ workoutType: 'hiit' }))).crossfit, true);
  assert.equal(B.detect(Array.from({ length: 9 }, () => ({ workoutType: 'hiit' }))).crossfit, false);
  assert.equal(B.detect([{ name: 'Indoor Running', _records: [{ title: 'First HYROX ✅ 1:03' }] }]).hyrox, true);
  assert.equal(B.detect([{ exercises: [{ name: 'Sled Push' }] }]).hyrox, true);
  assert.equal(B.detect([], { results: [{ kind: 'crossfit' }] }).crossfit, true);
});

test('classify: what one session says for the CrossFit and Hyrox tabs', () => {
  const fran = { date: new Date('2026-03-01T18:00:00'), workoutType: 'hiit', name: 'Fran 4:12 rx', _records: [{ key: 'strava:1', title: 'Fran 4:12 rx' }] };
  const fresh = plainify(B.classify(fran, { results: [] }));
  assert.equal(fresh.found.kind, 'crossfit');
  assert.equal(fresh.found.benchmark.id, 'fran');
  assert.deepEqual(fresh.found.score, { seconds: 252 });
  assert.equal(fresh.found.rx, 'rx');
  assert.deepEqual(fresh.saved, []);
  // Once saved for this session, the result is listed and the title is no longer "found".
  const saved = { id: 'a', kind: 'crossfit', workout: 'fran', date: '2026-03-01', score: { seconds: 252 }, rx: 'rx', session: 'strava:1' };
  const after = plainify(B.classify(fran, { results: [saved, { ...saved, id: 'b', session: 'strava:2' }] }));
  assert.equal(after.found, null);
  assert.deepEqual(after.saved.map(r => r.id), ['a']);
  // HYROX races read from a merged recording's title; simulations are not races.
  const race = { date: new Date('2026-08-15T09:00:00'), workoutType: 'cardio', name: 'Morning run', _records: [{ key: 'garmin:9', title: 'Morning run' }, { key: 'strava:9', title: 'HYROX Doubles Mixed 1:12:30' }] };
  const read = plainify(B.classify(race, {}));
  assert.equal(read.found.kind, 'hyrox');
  assert.equal(read.found.division, 'doubles_mixed');
  assert.deepEqual(read.found.score, { seconds: 4350 });
  assert.equal(B.classify({ ...race, _records: [{ key: 'strava:9', title: 'Hyrox simulation' }] }, {}).found, null);
  assert.equal(B.classify({ date: new Date(), workoutType: 'weightlifting', name: 'Push day', _records: [] }, {}).found, null);
});
