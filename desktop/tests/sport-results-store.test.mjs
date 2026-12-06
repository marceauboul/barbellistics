import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { LocalStore, parseBackup, sportResults } = require('../store.cjs');

function setup(t) {
  const directory = mkdtempSync(join(tmpdir(), 'barbellistics-sport-'));
  const store = new LocalStore(join(directory, 'barbellistics.sqlite'));
  t.after(() => { try { store.close(); } catch {} rmSync(directory, { recursive: true, force: true }); });
  return store;
}
let n = 0;
const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const fran = (extra = {}) => ({ id: id(), kind: 'crossfit', workout: 'fran', date: '2026-03-01', score: { seconds: 350 }, rx: 'rx', ...extra });
const race = (extra = {}) => ({ id: id(), kind: 'hyrox', division: 'doubles_mixed', date: '2026-08-15', score: { seconds: 4380 }, ...extra });
const wrap = (results, dismissed = []) => ({ version: 1, results, dismissed });
const backup = preferences => JSON.stringify({ _meta: { service: 'Barbellistics', format_version: 'local-1' }, workouts: [], preferences });

test('results, tab settings and division save, reload and travel in backups', t => {
  const store = setup(t);
  const value = wrap([fran({ note: 'Felt good', session: 'strava:123' }), race(), fran({ workout: 'gwen', score: { value: 225, unit: 'lb' } })], ['strava:9#fran']);
  store.savePreferences({ sport_results: value, crossfit_tab: 'on', hyrox_tab: 'off', hyrox_division: 'doubles_mixed' });
  const saved = store.getPreferences();
  assert.deepEqual(saved.sport_results, value);
  assert.equal(saved.sport_results.results[2].score.value, 225); // Kept exactly as typed.
  assert.deepEqual(store.exportData().preferences.sport_results, value);
  assert.throws(() => store.savePreferences({ crossfit_tab: 'sometimes' }), /Invalid preference: crossfit_tab/);
  assert.throws(() => store.savePreferences({ hyrox_division: 'elite' }), /Unknown HYROX division/);
});

test('every field is validated at the store boundary', () => {
  const bad = [
    [{ version: 2, results: [] }, /unsupported format/],
    [{ ...wrap([]), extra: 1 }, /unknown field/],
    [wrap([{ ...fran(), admin: true }]), /unknown result field/],
    [wrap([{ ...fran(), division: 'open_men' }]), /unknown result field/],
    [wrap([{ ...race(), workout: 'fran' }]), /unknown result field/],
    [wrap([{ ...fran(), kind: 'other' }]), /unknown result type/],
    [wrap([{ ...fran(), id: 'not-a-uuid' }]), /result id/],
    [(() => { const a = fran(); return wrap([a, { ...a }]); })(), /repeated result id/],
    [wrap([fran({ date: '2026-02-30' })]), /invalid date/],
    [wrap([fran({ date: '1989-12-31' })]), /invalid date/],
    [wrap([fran({ date: '2999-01-01' })]), /invalid date/],
    [wrap([fran({ score: { seconds: 0 } })]), /invalid score/],
    [wrap([fran({ score: { seconds: 1.5 } })]), /invalid score/],
    [wrap([fran({ score: { seconds: 10, reps: 1 } })]), /invalid score/],
    [wrap([fran({ score: { value: 2300, unit: 'lb' } })]), /invalid score/],
    [wrap([fran({ score: { value: 100, unit: 'stone' } })]), /invalid score/],
    [wrap([fran({ score: { rounds: 0, reps: 0 } })]), /invalid score/],
    [wrap([race({ score: { rounds: 3, reps: 0 } })]), /scored by time/],
    [wrap([race({ division: 'elite' })]), /unknown division/],
    [wrap([fran({ rx: 'yes' })]), /Rx or scaled/],
    [wrap([fran({ workout: '../etc' })]), /invalid benchmark/],
    [wrap([fran({ vest: 'yes' })]), /invalid vest/],
    [wrap([fran({ note: 'x'.repeat(501) })]), /500 characters/],
    [wrap([fran({ session: 'dropbox:1' })]), /invalid session/],
    [wrap([], ['strava:1']), /invalid dismissed/],
    [wrap(Array.from({ length: 5001 }, () => fran())), /at most 5,000 results/],
  ];
  for (const [value, message] of bad) assert.throws(() => sportResults(value), message, JSON.stringify(value).slice(0, 120));
  // Unknown benchmark ids of the right shape stay valid, so older or newer backups restore.
  assert.equal(sportResults(wrap([fran({ workout: 'a-future-benchmark' })])).results.length, 1);
  assert.deepEqual(sportResults(wrap([], ['strava:1#fran', 'strava:1#fran'])).dismissed, ['strava:1#fran']);
});

test('merging a backup keeps both sides once and replacing takes the backup', t => {
  const store = setup(t);
  const kept = fran({ session: 'strava:1' });
  store.savePreferences({ sport_results: wrap([kept], ['strava:5#murph']) });
  const sameAttemptOtherDevice = { ...kept, id: id() };
  const fromBackup = race();
  store.restore(parseBackup(backup({ sport_results: wrap([kept, sameAttemptOtherDevice, fromBackup], ['strava:6#hyrox']) })), 'merge');
  const merged = store.getPreferences().sport_results;
  assert.deepEqual(merged.results.map(r => r.id), [kept.id, fromBackup.id]);
  assert.deepEqual(merged.dismissed, ['strava:5#murph', 'strava:6#hyrox']);
  store.restore(parseBackup(backup({ sport_results: wrap([fromBackup]) })), 'replace');
  assert.deepEqual(store.getPreferences().sport_results.results.map(r => r.id), [fromBackup.id]);
});

test('a merge that would pass the limit fails clearly and changes nothing', t => {
  const store = setup(t);
  const current = wrap(Array.from({ length: 3000 }, (_, i) => fran({ date: `2020-01-${String(i % 28 + 1).padStart(2, '0')}`, score: { seconds: 100 + i } })));
  store.savePreferences({ sport_results: current });
  const incoming = wrap(Array.from({ length: 2500 }, (_, i) => race({ score: { seconds: 3600 + i } })));
  assert.throws(() => store.restore(parseBackup(backup({ sport_results: incoming })), 'merge'), /more than 5,000 CrossFit and HYROX results/);
  assert.equal(store.getPreferences().sport_results.results.length, 3000);
});

test('HYROX splits are optional, complete and never longer than the race', () => {
  const runs = [270, 280, 290, 300, 310, 320, 330, 300], stations = [240, 200, 300, 250, 260, 120, 260, 400];
  const ok = race({ score: { seconds: 4800 }, splits: { runs, stations, roxzone: 300 } });
  assert.deepEqual(sportResults(wrap([ok])).results[0].splits, { runs, stations, roxzone: 300 });
  assert.equal(sportResults(wrap([race({ score: { seconds: 4800 }, splits: { runs, stations } })])).results.length, 1);
  for (const splits of [
    { runs: runs.slice(1), stations },
    { runs, stations: [...stations.slice(1), 0] },
    { runs, stations: [...stations.slice(1), 1.5] },
    { runs, stations: [...stations.slice(1), 3601] },
    { runs, stations, roxzone: 0 },
    { runs, stations, extra: 1 },
    { runs, stations, roxzone: 500 }, // 4,930 + 500 is more than a minute over 4,800.
  ]) assert.throws(() => sportResults(wrap([race({ score: { seconds: 4800 }, splits })])), /invalid splits/, JSON.stringify(splits));
  assert.throws(() => sportResults(wrap([fran({ splits: { runs, stations } })])), /unknown result field/);
});
