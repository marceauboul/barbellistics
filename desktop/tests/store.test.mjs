import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { LocalStore, parseBackup } = require('../store.cjs');
const workout = (id = 'one', date = '2026-01-12T12:00:00Z') => ({ _sourceId: id, date, name: 'Training',
  exercises: [{ name: 'Squat', sets: [{ weight: 100, reps: 5, unit: 'lb', rpe: null }] }] });
const cloudBackup = (workouts = [{ ...workout(), source: 'hevy', source_id: 'cloud-id' }]) => JSON.stringify({
  _meta: { service: 'Barbellistics', format_version: '1.0' }, preferences: { unit_pref: 'kg', user_id: 'private', auto_reload: { hevy: true } },
  account: { email: 'private@example.com' }, connected_services: [{ api_key: 'never-import-this' }], workouts });
function setup(t) {
  const directory = mkdtempSync(join(tmpdir(), 'barbellistics-unit-'));
  const file = join(directory, 'barbellistics.sqlite');
  const store = new LocalStore(file);
  t.after(() => { try { store.close(); } catch {} rmSync(directory, { recursive: true, force: true }); });
  return { store, file, directory };
}

test('workouts, unit preferences and source identity survive a real database restart', t => {
  const { store, file } = setup(t);
  store.saveWorkouts('manual', [workout()]); store.savePreferences({ unit_pref: 'kg', theme: 'dark', accent_palette: 'ocean', onboarding_complete: true });
  store.close();
  const reopened = new LocalStore(file);
  assert.equal(reopened.loadWorkouts('manual')[0].exercises[0].sets[0].weight, 100);
  assert.deepEqual(reopened.getPreferences(), { unit_pref: 'kg', theme: 'dark', accent_palette: 'ocean', onboarding_complete: true });
  assert.throws(() => reopened.savePreferences({ accent_palette: 'invalid' }), /Unknown color palette/);
  assert.throws(() => reopened.savePreferences({ onboarding_complete: 'true' }), /Invalid preference/);
  reopened.close();
});

test('effort annotations survive backups and reject invalid scores', t => {
  const { store } = setup(t);
  const annotations = { 'hevy:one': { focus:'mixed', rating:7 } };
  store.savePreferences({ effort_annotations:annotations });
  assert.deepEqual(store.getPreferences().effort_annotations, annotations);
  const backup = store.exportData();
  assert.deepEqual(backup.preferences.effort_annotations, annotations);
  assert.throws(() => store.savePreferences({ effort_annotations:{ 'hevy:one':{ focus:'mixed', rating:11 } } }));
  assert.throws(() => store.savePreferences({ effort_annotations:{ 'hevy:one':{ focus:'other', rating:4, source:'estimated' } } }));
  store.savePreferences({ resting_hr:52, max_hr:191 });
  assert.equal(store.getPreferences().resting_hr, 52);
  assert.equal(store.exportData().preferences.max_hr, 191);
  assert.throws(() => store.savePreferences({ resting_hr:5 }));
  assert.throws(() => store.savePreferences({ max_hr:190.5 }));
  const incoming = parseBackup(JSON.stringify({ _meta:{ service:'Barbellistics', format_version:'local-1' }, workouts:[], preferences:{ effort_annotations:{ 'strava:two':{ focus:'cardio', rating:4 } } } }));
  store.restore(incoming, 'merge');
  assert.deepEqual(store.getPreferences().effort_annotations, { ...annotations, 'strava:two':{ focus:'cardio', rating:4 } });
});

test('race marks survive backups, merge on restore and reject anything but race or not_race', t => {
  const { store } = setup(t);
  store.savePreferences({ race_annotations:{ 'strava:1':'race', 'hevy:2':'not_race' } });
  assert.deepEqual(store.exportData().preferences.race_annotations, { 'strava:1':'race', 'hevy:2':'not_race' });
  assert.throws(() => store.savePreferences({ race_annotations:{ 'strava:1':true } }), /Invalid race mark/);
  assert.throws(() => store.savePreferences({ race_annotations:{ 'other:1':'race' } }), /Invalid race mark/);
  assert.throws(() => store.savePreferences({ race_annotations:['strava:1'] }), /Invalid race marks/);
  const incoming = parseBackup(JSON.stringify({ _meta:{ service:'Barbellistics', format_version:'local-1' }, workouts:[], preferences:{ race_annotations:{ 'garmin:3':'race' } } }));
  store.restore(incoming, 'merge');
  assert.deepEqual(store.getPreferences().race_annotations, { 'strava:1':'race', 'hevy:2':'not_race', 'garmin:3':'race' });
});

test('reimport updates matching source IDs, preserves other sources, and filters dates', t => {
  const { store } = setup(t);
  store.saveWorkouts('hevy', [workout('one'), workout('old', '2020-01-01')]);
  store.saveWorkouts('manual', [workout('one')]);
  store.saveWorkouts('hevy', [{ ...workout('one'), name: 'Updated' }]);
  assert.equal(store.loadWorkouts('hevy').length, 2);
  assert.equal(store.loadWorkouts('manual').length, 1);
  assert.equal(store.loadWorkouts('hevy', { since: '2026-01-01', until: '2027-01-01' })[0].name, 'Updated');
});

test('muscle map illustration choice is validated and included in backups', t => {
  const { store } = setup(t);
  store.savePreferences({ muscle_map_body:'woman' });
  assert.equal(store.getPreferences().muscle_map_body, 'woman');
  assert.equal(store.exportData().preferences.muscle_map_body, 'woman');
  assert.throws(() => store.savePreferences({ muscle_map_body:'invalid' }));
});

test('rejects the entire save if one workout is malformed', t => {
  const { store } = setup(t);
  assert.throws(() => store.saveWorkouts('manual', [workout(), { date: 'broken' }]));
  assert.equal(store.loadWorkouts('manual').length, 0);
  assert.throws(() => store.saveWorkouts('unsupported', [workout()]));
});

test('cloud export migration retains workouts and drops accounts, credentials and sync settings', t => {
  const { store } = setup(t);
  const parsed = parseBackup(cloudBackup());
  store.restore(parsed, 'merge');
  assert.equal(store.loadWorkouts('hevy')[0]._sourceId, 'cloud-id');
  assert.deepEqual(store.getPreferences(), { unit_pref: 'kg' });
  assert.doesNotMatch(JSON.stringify(store.exportData()), /never-import-this|private@example|user_id|auto_reload/);
});

test('portable local export round-trips dates, sets, units, nullable preferences and all five sources', t => {
  const { store } = setup(t);
  for (const source of ['liftosaur','hevy','strong','strava','manual']) store.saveWorkouts(source, [workout(source)]);
  store.savePreferences({ unit_pref: 'lb', age: null });
  const before = store.exportData();
  store.restore(parseBackup(JSON.stringify(before)), 'replace');
  assert.deepEqual(store.exportData().workouts, before.workouts);
  assert.deepEqual(store.getPreferences(), before.preferences);
});

test('restore replace makes a complete safety backup; merge preserves unrelated history', t => {
  const { store } = setup(t);
  store.saveWorkouts('manual', [workout()]); store.savePreferences({ theme: 'dark' });
  const parsed = parseBackup(cloudBackup());
  store.restore(parsed, 'merge');
  assert.equal(store.loadWorkouts('manual').length, 1);
  store.restore(parsed, 'replace');
  assert.equal(store.loadWorkouts('manual').length, 0);
  assert.deepEqual(store.getPreferences(), { unit_pref: 'kg' });
  const backups = readdirSync(store.backupDirectory);
  assert.equal(backups.length, 2);
  const safety = parseBackup(readFileSync(join(store.backupDirectory, backups[1]), 'utf8'));
  assert.ok(safety.rows.some(row => row.source === 'manual'));
});

test('failed restore rolls back both deletion and preferences', t => {
  const { store } = setup(t);
  store.saveWorkouts('manual', [workout()]); store.savePreferences({ theme: 'dark' });
  store.db.exec("CREATE TRIGGER fail_import BEFORE INSERT ON workouts WHEN NEW.source='hevy' BEGIN SELECT RAISE(ABORT,'simulated disk/write failure'); END;");
  assert.throws(() => store.restore(parseBackup(cloudBackup()), 'replace'), /simulated/);
  assert.equal(store.loadWorkouts('manual').length, 1);
  assert.deepEqual(store.getPreferences(), { theme: 'dark' });
});

test('invalid, future, foreign, oversized, or prototype-containing backups cannot erase data', t => {
  const { store } = setup(t); store.saveWorkouts('manual', [workout()]);
  for (const text of ['not json', '{}', cloudBackup().replace('"1.0"', '"999"'), cloudBackup([{ source: 'hevy', date: 'invalid' }]),
    cloudBackup().replace('"kg"', '{"__proto__":{"bad":true}}')]) assert.throws(() => parseBackup(text));
  assert.equal(store.loadWorkouts('manual').length, 1);
  assert.throws(() => store.restore(parseBackup(cloudBackup()), 'erase'));
});

test('deletion creates recoverable backups and uses the source + ID, never a whole-day match', t => {
  const { store } = setup(t);
  store.saveWorkouts('manual', [workout('a'),workout('b')]);
  store.saveWorkouts('hevy', [workout('a')]);
  store.deleteWorkouts('manual', 'a');
  assert.equal(store.loadWorkouts('manual')[0]._sourceId, 'b');
  assert.equal(store.loadWorkouts('hevy').length, 1);
  assert.equal(parseBackup(readFileSync(join(store.backupDirectory, readdirSync(store.backupDirectory)[0]), 'utf8')).rows.length, 3);
});

test('newer database schema is refused instead of overwritten', t => {
  const { store, file } = setup(t);
  store.db.exec('PRAGMA user_version=99'); store.close();
  assert.throws(() => new LocalStore(file), /newer Barbellistics/);
});

test('source rules and category decisions survive backup/restore and reject malformed priorities atomically',t=>{
 const {store}=setup(t);
 const rules={version:1,exercisePriority:['hevy','manual','liftosaur','strong','garmin','strava'],metricPriority:['garmin','strava','hevy','strong','liftosaur','manual'],deduplicate:true,typeOverrides:{'hevy:one':'cardio'},keepSeparate:['strava:one'],links:[['hevy:one','garmin:one']],separatePairs:[['hevy:two','garmin:two']],approximateSources:['hevy'],timingOverrides:{'hevy:one':'recorded','manual:one':'approximate'}};
 store.savePreferences({workout_source_preferences:rules});const backup=store.exportData();store.restore(parseBackup(JSON.stringify(backup)),'replace');assert.deepEqual(store.getPreferences().workout_source_preferences,rules);
 assert.throws(()=>store.savePreferences({workout_source_preferences:{exercisePriority:['hevy']}}),/priority/);
 assert.throws(()=>store.savePreferences({workout_source_preferences:{typeOverrides:{'hevy:one':'invalid'}}}),/override/);
 assert.throws(()=>store.savePreferences({workout_source_preferences:{links:[['fake:key','hevy:one']]}}),/linked/);
 assert.throws(()=>store.savePreferences({workout_source_preferences:{separatePairs:[['hevy:one','hevy:one']]}}),/separate/);
 assert.throws(()=>store.savePreferences({workout_source_preferences:{timingOverrides:{'hevy:one':'maybe'}}}),/timing/);
 assert.throws(()=>store.savePreferences({workout_source_preferences:{approximateSources:['fake']}}),/timing/);
 assert.deepEqual(store.getPreferences().workout_source_preferences,rules);
});

test('nested workout rules cannot smuggle credentials through a restored preference',t=>{
 const {store}=setup(t);
 for(const rules of [{api_key:'synthetic-do-not-restore'},{version:{api_key:'synthetic-do-not-restore'}},{version:2}]) {
  assert.throws(()=>store.savePreferences({workout_source_preferences:rules}),/Unsupported/);
 }
 assert.deepEqual(store.getPreferences(),{});
});

test('manual backup time survives restart and restore without storing the chosen location', t => {
  const { store, file, directory } = setup(t);
  assert.deepEqual(store.backupStatus(), { lastManualBackupAt: null });
  const at = new Date('2026-03-04T05:06:07Z');
  store.recordManualBackup(at);
  assert.deepEqual(store.backupStatus(), { lastManualBackupAt: at.toISOString() });
  assert.deepEqual(JSON.parse(readFileSync(join(directory, 'backup-status.json'), 'utf8')), { lastManualBackupAt: at.toISOString() });
  store.saveWorkouts('manual', [workout()]);
  store.restore(parseBackup(cloudBackup()), 'replace');
  for (let i = 0; i < 32; i++) store.automaticBackup('test');
  store.close();
  const reopened = new LocalStore(file);
  assert.deepEqual(reopened.backupStatus(), { lastManualBackupAt: at.toISOString() });
  assert.throws(() => reopened.recordManualBackup(new Date('nope')), /Invalid backup time/);
  reopened.close();
});

test('exercise links persist in a backup and undo only changes preferences', t => {
  const { store } = setup(t);
  store.saveWorkouts('manual', [workout()]);
  const links = [[['Squat', ''], ['Back Squat', 'Barbell']]];
  store.savePreferences({ exercise_aliases: links });
  const backup = parseBackup(JSON.stringify(store.exportData()));
  assert.deepEqual(backup.preferences.exercise_aliases, links);
  assert.throws(() => store.savePreferences({ exercise_aliases: [...links, links[0].slice().reverse()] }), /one alias group/);
  assert.throws(() => store.savePreferences({ exercise_aliases: [[['Squat'], ['Back Squat', '']]] }), /Invalid exercise aliases/);
  store.savePreferences({ exercise_aliases: [] });
  assert.deepEqual(store.getPreferences().exercise_aliases, []);
  assert.deepEqual(store.loadWorkouts('manual')[0].exercises, workout().exercises);
  store.restore(backup, 'merge');
  assert.deepEqual(store.getPreferences().exercise_aliases, links);
});

test('the street map choice is a boolean read without parsing every preference', t => {
  const { store } = setup(t);
  assert.equal(store.getPreference('map_tiles'), undefined);
  store.savePreferences({ map_tiles: true, unit_pref: 'kg' });
  assert.equal(store.getPreference('map_tiles'), true);
  assert.equal(store.getPreference('unit_pref'), 'kg');
  store.savePreferences({ map_tiles: false });
  assert.equal(store.getPreference('map_tiles'), false);
  assert.throws(() => store.savePreferences({ map_tiles: 'yes' }), /Invalid preference: map_tiles/);
  assert.throws(() => store.getPreference('api_key'), /Unknown preference/);
});
