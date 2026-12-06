// The only database owner is the desktop process. The webpage never receives
// SQL access, file paths, account credentials, or production database keys.
const { DatabaseSync } = require('node:sqlite');
const { mkdirSync, writeFileSync, renameSync, readdirSync, unlinkSync, readFileSync } = require('node:fs');
const { dirname, join } = require('node:path');
const { randomUUID } = require('node:crypto');
const { migrate } = require('./migrations.cjs');

const SOURCES = new Set(['liftosaur', 'hevy', 'strong', 'strava', 'manual', 'garmin']);
const PREFS = new Set(['theme', 'accent_palette', 'onboarding_complete', 'unit_pref', 'hiit_label', 'bodyweight', 'bw_volume_enabled',
  'orm_formula', 'show_hybrid_tab', 'sex', 'age', 'mev', 'mrv', 'workout_goal_monthly', 'workout_goal_weekly', 'workout_source_preferences', 'effort_annotations', 'race_annotations', 'exercise_aliases', 'muscle_map_body', 'resting_hr', 'max_hr', 'check_for_updates', 'auto_sync',
  'sport_results', 'crossfit_tab', 'hyrox_tab', 'hyrox_division', 'map_tiles']);
const MAX_BYTES = 100 * 1024 * 1024;
const RECORD_KEY = /^(manual|liftosaur|hevy|strong|garmin|strava):.{1,512}$/;
const HYROX_DIVISIONS = new Set(['open_men', 'open_women', 'pro_men', 'pro_women', 'doubles_men', 'doubles_women', 'doubles_mixed', 'relay']);
const SPORT_LIMITS = { results: 5000, dismissed: 10000, bytes: 3 * 1024 * 1024 };

function plainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function safeJSON(value, depth = 0) {
  if (depth > 30) throw new Error('Data is nested too deeply.');
  if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('Numbers must be finite.');
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      if (['__proto__', 'prototype', 'constructor'].includes(key)) throw new Error('Unsupported data field.');
      safeJSON(child, depth + 1);
    }
  }
}

// CrossFit benchmark and HYROX race results. Benchmark ids are checked by shape only, so a backup
// stays restorable if the app's catalog changes; ids are permanent and never reused.
function calendarDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return false;
  const tomorrow = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10); // Any time zone's tomorrow.
  return value >= '1990-01-01' && value <= tomorrow;
}
const wholeIn = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
function sportScore(score) {
  if (!plainObject(score)) return false;
  const keys = Object.keys(score).sort().join(',');
  if (keys === 'seconds') return wholeIn(score.seconds, 1, 86400);
  if (keys === 'reps,rounds') return wholeIn(score.rounds, 0, 1000) && wholeIn(score.reps, 0, 10000) && score.rounds + score.reps > 0;
  if (keys === 'reps') return wholeIn(score.reps, 1, 100000);
  if (keys === 'unit,value') return ['kg', 'lb'].includes(score.unit) && typeof score.value === 'number' && Number.isFinite(score.value)
    && score.value > 0 && (score.unit === 'kg' ? score.value : score.value / 2.20462) <= 1000;
  return false;
}
function sportResults(value) {
  const invalid = detail => new Error(`Invalid CrossFit or HYROX results: ${detail}.`);
  if (!plainObject(value) || value.version !== 1) throw invalid('unsupported format');
  if (Object.keys(value).some(k => !['version', 'results', 'dismissed'].includes(k))) throw invalid('unknown field');
  const results = value.results ?? [], dismissed = value.dismissed ?? [];
  if (!Array.isArray(results) || results.length > SPORT_LIMITS.results) throw invalid(`at most ${SPORT_LIMITS.results.toLocaleString('en-US')} results can be kept`);
  if (!Array.isArray(dismissed) || dismissed.length > SPORT_LIMITS.dismissed) throw invalid('too many dismissed suggestions');
  const ids = new Set();
  for (const result of results) {
    if (!plainObject(result)) throw invalid('each result must be an object');
    const allowed = result.kind === 'crossfit' ? ['id', 'kind', 'workout', 'date', 'score', 'rx', 'vest', 'note', 'session']
      : result.kind === 'hyrox' ? ['id', 'kind', 'division', 'date', 'score', 'note', 'session', 'splits'] : null;
    if (!allowed) throw invalid('unknown result type');
    if (Object.keys(result).some(k => !allowed.includes(k))) throw invalid('unknown result field');
    if (typeof result.id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(result.id) || ids.has(result.id)) throw invalid('missing or repeated result id');
    ids.add(result.id);
    if (!calendarDay(result.date)) throw invalid('a result has an invalid date');
    if (!sportScore(result.score)) throw invalid('a result has an invalid score');
    if (result.note != null && (typeof result.note !== 'string' || result.note.length > 500)) throw invalid('notes are limited to 500 characters');
    if (result.session != null && (typeof result.session !== 'string' || !RECORD_KEY.test(result.session))) throw invalid('a result is linked to an invalid session');
    if (result.kind === 'crossfit') {
      if (typeof result.workout !== 'string' || !/^[a-z0-9-]{1,64}$/.test(result.workout)) throw invalid('a result names an invalid benchmark');
      if (!['rx', 'scaled'].includes(result.rx)) throw invalid('a result must be Rx or scaled');
      if (result.vest != null && typeof result.vest !== 'boolean') throw invalid('invalid vest value');
    } else {
      if (!HYROX_DIVISIONS.has(result.division)) throw invalid('a race has an unknown division');
      if (!('seconds' in result.score)) throw invalid('a race is scored by time');
      if (result.splits != null && !hyroxSplits(result.splits, result.score.seconds)) throw invalid('a race has invalid splits');
    }
  }
  if (dismissed.some(k => typeof k !== 'string' || k.length > 600 || !/^(manual|liftosaur|hevy|strong|garmin|strava):.{1,512}#[a-z0-9-]{1,64}$/.test(k))) throw invalid('invalid dismissed suggestion');
  const clean = { version: 1, results, dismissed: [...new Set(dismissed)] };
  if (Buffer.byteLength(JSON.stringify(clean)) > SPORT_LIMITS.bytes) throw invalid('the results are too large');
  return clean;
}

// Union of two result sets. The same attempt saved twice (same session and benchmark, or
// identical details) keeps the existing copy. Oldest dismissals are dropped past the limit.
// Optional HYROX splits: 8 runs and 8 stations in seconds (each up to an hour), and an optional
// Roxzone total. Together they cannot exceed the finish time by more than a minute.
function hyroxSplits(splits, total) {
  if (!plainObject(splits) || Object.keys(splits).some(k => !['runs', 'stations', 'roxzone'].includes(k))) return false;
  const segment = s => Number.isInteger(s) && s > 0 && s <= 3600;
  if (![splits.runs, splits.stations].every(list => Array.isArray(list) && list.length === 8 && list.every(segment))) return false;
  if (splits.roxzone != null && !segment(splits.roxzone)) return false;
  const sum = [...splits.runs, ...splits.stations].reduce((a, b) => a + b, 0) + (splits.roxzone || 0);
  return sum <= total + 60;
}

function mergeSportResults(current, incoming) {
  const base = current ? sportResults(current) : { version: 1, results: [], dismissed: [] };
  const signature = r => r.session ? `${r.kind}|${r.session}|${r.workout || r.division}` : `${r.kind}|${r.workout || r.division}|${r.date}|${JSON.stringify(r.score)}|${r.rx || ''}`;
  const ids = new Set(base.results.map(r => r.id)), seen = new Set(base.results.map(signature));
  const results = [...base.results];
  for (const result of incoming.results) {
    if (ids.has(result.id) || seen.has(signature(result))) continue;
    ids.add(result.id); seen.add(signature(result)); results.push(result);
  }
  if (results.length > SPORT_LIMITS.results) throw new Error(`Restoring this backup would keep more than ${SPORT_LIMITS.results.toLocaleString('en-US')} CrossFit and HYROX results. Use Replace instead, or delete some results first.`);
  const dismissed = [...new Set([...base.dismissed, ...incoming.dismissed])].slice(-SPORT_LIMITS.dismissed);
  return sportResults({ version: 1, results, dismissed });
}

function preferences(input) {
  if (!plainObject(input)) throw new Error('Preferences must be an object.');
  safeJSON(input);
  const result = {};
  for (const [key, value] of Object.entries(input)) {
    if (!PREFS.has(key)) continue; // Cloud IDs, credentials, sync and billing are never restored.
    if (value !== null) {
      if (key === 'muscle_map_body' && !['auto', 'man', 'woman'].includes(value)) throw new Error('Invalid muscle map illustration.');
      if (['crossfit_tab', 'hyrox_tab'].includes(key) && !['auto', 'on', 'off'].includes(value)) throw new Error(`Invalid preference: ${key}.`);
      if (key === 'hyrox_division' && !HYROX_DIVISIONS.has(value)) throw new Error('Unknown HYROX division.');
      if (key === 'sport_results') { result[key] = sportResults(value); continue; }
      if (key === 'exercise_aliases') {
        const validIdentity = identity => Array.isArray(identity) && identity.length === 2
          && typeof identity[0] === 'string' && identity[0].trim() && identity[0].length <= 500
          && typeof identity[1] === 'string' && identity[1].length <= 500;
        if (!Array.isArray(value) || value.length > 1000 || value.some(pair =>
          !Array.isArray(pair) || pair.length !== 2 || !pair.every(validIdentity))) {
          throw new Error('Invalid exercise aliases.');
        }
        const aliases = new Set(value.map(([alias]) => JSON.stringify(alias)));
        if (aliases.size !== value.length || value.some(([, name]) => aliases.has(JSON.stringify(name)))) {
          throw new Error('An exercise can only belong to one alias group.');
        }
      }
      if (key === 'effort_annotations') {
        if (!plainObject(value) || Object.keys(value).length > 10000 || JSON.stringify(value).length > 1500000) throw new Error('Invalid effort ratings.');
        for (const [record, entry] of Object.entries(value)) {
          if (!/^(manual|liftosaur|hevy|strong|garmin|strava):.{1,512}$/.test(record) || !plainObject(entry) || Object.keys(entry).some(k => !['focus','rating'].includes(k)) || !['auto','cardio','strength','mixed','skill','other'].includes(entry.focus) || !(entry.rating === null || (typeof entry.rating === 'number' && Number.isInteger(entry.rating) && entry.rating >= 0 && entry.rating <= 10))) throw new Error('Invalid effort rating.');
        }
      }
      if (key === 'race_annotations') {
        if (!plainObject(value) || Object.keys(value).length > 10000 || JSON.stringify(value).length > 1500000) throw new Error('Invalid race marks.');
        for (const [record, entry] of Object.entries(value)) {
          if (!/^(manual|liftosaur|hevy|strong|garmin|strava):.{1,512}$/.test(record) || !['race', 'not_race'].includes(entry)) throw new Error('Invalid race mark.');
        }
      }
      if (key === 'workout_source_preferences') {
        if (!plainObject(value)) throw new Error('Invalid workout source preferences.');
        if (Object.keys(value).some(k=>!['version','exercisePriority','metricPriority','deduplicate','typeOverrides','keepSeparate','links','separatePairs','timingOverrides','approximateSources'].includes(k))) throw new Error('Unsupported workout source preference field.');
        if (value.version !== undefined && value.version !== 1) throw new Error('Unsupported workout source preference version.');
        if (JSON.stringify(value).length > 1500000) throw new Error('Too many workout source decisions.');
        const sources = [...SOURCES];
        for (const field of ['exercisePriority','metricPriority']) if (value[field] != null &&
          (!Array.isArray(value[field]) || value[field].length !== sources.length || new Set(value[field]).size !== sources.length || value[field].some(s => !SOURCES.has(s)))) throw new Error('Invalid source priority.');
        if (value.links != null && (!Array.isArray(value.links) || value.links.length>10000 || value.links.some(pair => !Array.isArray(pair) || pair.length!==2 || pair.some(k => typeof k!=='string' || !/^(manual|liftosaur|hevy|strong|garmin|strava):.{1,512}$/.test(k))))) throw new Error('Invalid linked recordings.');
        if (value.separatePairs != null && (!Array.isArray(value.separatePairs) || value.separatePairs.length>10000 || value.separatePairs.some(pair => !Array.isArray(pair) || pair.length!==2 || pair[0]===pair[1] || pair.some(k => typeof k!=='string' || !/^(manual|liftosaur|hevy|strong|garmin|strava):.{1,512}$/.test(k))))) throw new Error('Invalid separate recordings.');
        if (value.approximateSources != null && (!Array.isArray(value.approximateSources) || value.approximateSources.length>sources.length || new Set(value.approximateSources).size!==value.approximateSources.length || value.approximateSources.some(s=>!SOURCES.has(s)))) throw new Error('Invalid timing source.');
        if (value.timingOverrides != null && (!plainObject(value.timingOverrides) || Object.keys(value.timingOverrides).length>10000 || Object.entries(value.timingOverrides).some(([k,v])=>!/^(manual|liftosaur|hevy|strong|garmin|strava):.{1,512}$/.test(k) || !['recorded','approximate'].includes(v)))) throw new Error('Invalid timing override.');
        if (value.deduplicate != null && typeof value.deduplicate !== 'boolean') throw new Error('Invalid duplicate setting.');
        if (value.typeOverrides != null && (!plainObject(value.typeOverrides) || Object.keys(value.typeOverrides).length > 10000 || Object.entries(value.typeOverrides).some(([k,v]) => !/^(manual|liftosaur|hevy|strong|garmin|strava):.{1,512}$/.test(k) || !['weightlifting','cardio','hiit'].includes(v)))) throw new Error('Invalid category override.');
        if (value.keepSeparate != null && (!Array.isArray(value.keepSeparate) || value.keepSeparate.length > 10000 || value.keepSeparate.some(k => typeof k !== 'string' || !/^(manual|liftosaur|hevy|strong|garmin|strava):.{1,512}$/.test(k)))) throw new Error('Invalid duplicate decision.');
      }
      if (['bodyweight', 'age', 'mev', 'mrv', 'workout_goal_monthly', 'workout_goal_weekly'].includes(key)
          && (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100000)) {
        throw new Error(`Invalid preference: ${key}.`);
      }
      if (key === 'resting_hr' && !(Number.isInteger(value) && value >= 25 && value <= 120)) throw new Error('Invalid resting heart rate.');
      if (key === 'max_hr' && !(Number.isInteger(value) && value >= 100 && value <= 240)) throw new Error('Invalid maximum heart rate.');
      if (['bw_volume_enabled', 'show_hybrid_tab', 'check_for_updates', 'onboarding_complete', 'auto_sync', 'map_tiles'].includes(key) && typeof value !== 'boolean') throw new Error(`Invalid preference: ${key}.`);
      if (key === 'unit_pref' && !['lb', 'kg'].includes(value)) throw new Error('Unknown weight unit.');
      if (key === 'accent_palette' && !['orange', 'ocean', 'forest', 'plum'].includes(value)) throw new Error('Unknown color palette.');
      if (key === 'theme' && !['light', 'dark'].includes(value)) throw new Error('Unknown theme.');
      if (['hiit_label', 'orm_formula', 'sex'].includes(key) && (typeof value !== 'string' || value.length > 100)) throw new Error(`Invalid preference: ${key}.`);
    }
    result[key] = value;
  }
  return result;
}

function workoutRow(source, raw) {
  if (!SOURCES.has(source)) throw new Error(`Unsupported workout source: ${source}.`);
  if (!plainObject(raw)) throw new Error('Each workout must be an object.');
  safeJSON(raw);
  const data = plainObject(raw.data) ? { ...raw.data } : { ...raw };
  const dateValue = data.date || data.start_date || raw.workout_date;
  if (!dateValue || !Number.isFinite(new Date(dateValue).getTime())) throw new Error('A workout has an invalid or missing date.');
  const date = new Date(dateValue).toISOString();
  const sourceId = String(raw.source_id ?? data._sourceId ?? data.id ?? date);
  if (!sourceId || sourceId.length > 512) throw new Error('A workout has an invalid ID.');
  if (data.exercises !== undefined) {
    if (!Array.isArray(data.exercises) || data.exercises.length > 500) throw new Error('Invalid exercise list.');
    for (const ex of data.exercises) {
      if (!plainObject(ex) || typeof ex.name !== 'string' || !ex.name.trim() || ex.name.length > 500) throw new Error('Invalid exercise name.');
      if (!Array.isArray(ex.sets) || ex.sets.length > 1000) throw new Error('Invalid exercise sets.');
      for (const set of ex.sets) {
        if (!plainObject(set)) throw new Error('Invalid exercise set.');
        for (const key of ['weight', 'reps', 'rpe', 'distance', 'duration', 'distanceValue', 'customMetric']) {
          if (set[key] != null && (typeof set[key] !== 'number' || !Number.isFinite(set[key]) || set[key] < 0)) throw new Error(`Invalid set ${key}.`);
        }
      }
    }
  }
  for (const key of ['duration', 'distance', 'moving_time', 'elapsed_time']) {
    if (data[key] != null && (typeof data[key] !== 'number' || !Number.isFinite(data[key]) || data[key] < 0)) throw new Error(`Invalid workout ${key}.`);
  }
  data.date = date;
  data._sourceId = sourceId;
  const json = JSON.stringify(data);
  if (Buffer.byteLength(json) > 2 * 1024 * 1024) throw new Error('A workout is too large.');
  return { source, source_id: sourceId, workout_date: date, data: JSON.parse(json) };
}

function parseBackup(text) {
  if (typeof text !== 'string' || Buffer.byteLength(text) > MAX_BYTES) throw new Error('Choose a JSON backup smaller than 100 MB.');
  let document;
  try { document = JSON.parse(text); } catch { throw new Error('This file is not valid JSON.'); }
  if (!plainObject(document) || !plainObject(document._meta) || document._meta.service !== 'Barbellistics'
      || !['1.0', 'local-1'].includes(document._meta.format_version) || !Array.isArray(document.workouts)) {
    throw new Error('Choose a Barbellistics data export or local backup (supported versions: 1.0 and local-1).');
  }
  if (document.workouts.length > 100000) throw new Error('A backup may contain at most 100,000 workouts.');
  const rows = document.workouts.map(w => workoutRow(w.source, w));
  const unique = new Map(rows.map(row => [`${row.source}:${row.source_id}`, row]));
  const counts = {};
  for (const row of unique.values()) counts[row.source] = (counts[row.source] || 0) + 1;
  return { rows: [...unique.values()], preferences: preferences(document.preferences || {}),
    summary: { workouts: unique.size, duplicates: rows.length - unique.size, sources: counts } };
}

class LocalStore {
  constructor(file) {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    this.backupDirectory = join(dirname(file), 'backups');
    // Outside backups/ so routine pruning and restores never touch it.
    this.backupStatusFile = join(dirname(file), 'backup-status.json');
    this.db = new DatabaseSync(file);
    try {
      migrate(this.db,file);
      this.db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL;');
    } catch(error) { this.db.close(); throw error; }
  }

  getPreferences() {
    return JSON.parse(this.db.prepare('SELECT data FROM preferences WHERE id=1').get()?.data || '{}');
  }

  // One preference without parsing the whole document (it can hold megabytes of results).
  getPreference(key) {
    if (!PREFS.has(key)) throw new Error('Unknown preference.');
    const row = this.db.prepare("SELECT json_extract(data, '$.' || ?) AS value, json_type(data, '$.' || ?) AS type FROM preferences WHERE id=1").get(key, key);
    if (!row || row.type == null) return undefined;
    return row.type === 'true' ? true : row.type === 'false' ? false : row.value;
  }

  savePreferences(updates) {
    const data = { ...this.getPreferences(), ...preferences(updates) };
    this.db.prepare('INSERT INTO preferences(id,data) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').run(JSON.stringify(data));
    return { ok: true };
  }

  loadWorkouts(source, { since = null, until = null } = {}) {
    if (!SOURCES.has(source)) throw new Error('Unsupported source.');
    for (const value of [since, until]) if (value !== null && (typeof value !== 'string' || !Number.isFinite(Date.parse(value)))) throw new Error('Invalid date filter.');
    return this.db.prepare(`SELECT data FROM workouts WHERE source=?
      AND (? IS NULL OR workout_date>=?) AND (? IS NULL OR workout_date<?) ORDER BY workout_date,source_id`)
      .all(source, since, since, until, until).map(row => JSON.parse(row.data));
  }

  transaction(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); this.db.exec('COMMIT'); return result; }
    catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }

  writeRows(rows) {
    const statement = this.db.prepare(`INSERT INTO workouts(source,source_id,workout_date,data) VALUES(?,?,?,?)
      ON CONFLICT(source,source_id) DO UPDATE SET workout_date=excluded.workout_date,data=excluded.data`);
    for (const row of rows) statement.run(row.source, row.source_id, row.workout_date, JSON.stringify(row.data));
  }

  saveWorkouts(source, workouts) {
    if (!Array.isArray(workouts) || workouts.length > 100000) throw new Error('Invalid workout list.');
    const rows = workouts.map(w => workoutRow(source, w)); // Validate everything before writing anything.
    return this.transaction(() => {
      // Classify against what is saved so sync can say what actually changed.
      const existing = new Map(this.db.prepare('SELECT source_id,workout_date,data FROM workouts WHERE source=?').all(source)
        .map(row => [row.source_id, row.workout_date + '\u0000' + row.data]));
      let added = 0, updated = 0;
      const fresh = [];
      for (const row of rows) {
        const before = existing.get(row.source_id);
        if (before === undefined) { added++; fresh.push(row); }
        else if (before !== row.workout_date + '\u0000' + JSON.stringify(row.data)) updated++;
      }
      this.writeRows(rows);
      const newest = fresh.sort((a, b) => b.workout_date.localeCompare(a.workout_date)).slice(0, 5).map(row => ({
        date: row.workout_date, name: String(row.data.name || row.data.title || row.data.dayName || '').slice(0, 120) }));
      return { saved: rows.length, added, updated, unchanged: rows.length - added - updated, newest };
    });
  }

  latestWorkoutDate(source) {
    if (!SOURCES.has(source)) throw new Error('Unsupported source.');
    return this.db.prepare('SELECT MAX(workout_date) AS value FROM workouts WHERE source=?').get(source)?.value || null;
  }

  countWorkouts(source) {
    if (!SOURCES.has(source)) throw new Error('Unsupported source.');
    return this.db.prepare('SELECT COUNT(*) AS value FROM workouts WHERE source=?').get(source).value;
  }

  syncState(provider) {
    if (!SOURCES.has(provider)) throw new Error('Unsupported source.');
    const raw = this.db.prepare('SELECT data FROM sync_state WHERE provider=?').get(provider)?.data;
    if (!raw) return null;
    try { return JSON.parse(raw); } catch { console.error(`Ignoring unreadable sync state for ${provider}.`); return null; }
  }

  saveSyncState(provider, patch) {
    if (!SOURCES.has(provider)) throw new Error('Unsupported source.');
    const value = patch === null ? null : { ...(this.syncState(provider) || {}), ...patch };
    if (value === null) this.db.prepare('DELETE FROM sync_state WHERE provider=?').run(provider);
    else this.db.prepare('INSERT INTO sync_state(provider,data) VALUES(?,?) ON CONFLICT(provider) DO UPDATE SET data=excluded.data').run(provider, JSON.stringify(value));
    return value;
  }

  deleteWorkouts(source, sourceId = null) {
    if (!SOURCES.has(source)) throw new Error('Unsupported source.');
    this.automaticBackup('before-delete');
    if (sourceId === null) this.db.prepare('DELETE FROM workouts WHERE source=?').run(source);
    else this.db.prepare('DELETE FROM workouts WHERE source=? AND source_id=?').run(source, String(sourceId));
    return { ok: true };
  }

  exportData() {
    return { _meta: { service: 'Barbellistics', format_version: 'local-1', exported_at: new Date().toISOString() },
      preferences: this.getPreferences(),
      workouts: this.db.prepare('SELECT source,source_id,workout_date,data FROM workouts ORDER BY workout_date,source,source_id').all()
        .map(row => ({ ...row, data: JSON.parse(row.data) })) };
  }

  automaticBackup(reason = 'startup') {
    if (!this.db.prepare('SELECT 1 FROM workouts LIMIT 1').get() && !this.db.prepare('SELECT 1 FROM preferences LIMIT 1').get()) return;
    mkdirSync(this.backupDirectory, { recursive: true, mode: 0o700 });
    const name = `${new Date().toISOString().replaceAll(':', '-')}-${reason}-${randomUUID().slice(0,8)}.json`;
    const target = join(this.backupDirectory, name);
    writeFileSync(target + '.tmp', JSON.stringify(this.exportData()), { mode: 0o600 });
    renameSync(target + '.tmp', target);
    const files = readdirSync(this.backupDirectory).filter(f => /^\d{4}-.*\.json$/.test(f)).sort().reverse();
    for (const file of files.slice(30)) unlinkSync(join(this.backupDirectory, file));
  }

  // Records when the user last saved a portable backup. Only the time is kept;
  // the chosen location stays in the desktop process and is never stored.
  recordManualBackup(at = new Date()) {
    if (!(at instanceof Date) || !Number.isFinite(at.getTime())) throw new Error('Invalid backup time.');
    const data = JSON.stringify({ lastManualBackupAt: at.toISOString() });
    writeFileSync(this.backupStatusFile + '.tmp', data, { mode: 0o600 });
    renameSync(this.backupStatusFile + '.tmp', this.backupStatusFile);
    return { lastManualBackupAt: at.toISOString() };
  }

  backupStatus() {
    let raw;
    try { raw = readFileSync(this.backupStatusFile, 'utf8'); }
    catch (error) { if (error.code === 'ENOENT') return { lastManualBackupAt: null }; throw error; }
    try {
      const value = JSON.parse(raw)?.lastManualBackupAt;
      if (typeof value === 'string' && Number.isFinite(Date.parse(value))) return { lastManualBackupAt: new Date(value).toISOString() };
    } catch { /* A damaged status file only loses the reminder, never data. */ }
    console.error('Ignoring an unreadable backup status file.');
    return { lastManualBackupAt: null };
  }

  backupForUpdate(version) {
    if (typeof version!=='string' || !/^[0-9]+\.[0-9]+\.[0-9]+$/.test(version)) throw new Error('Invalid update version.');
    const folder=join(this.backupDirectory,'updates');
    mkdirSync(folder,{recursive:true,mode:0o700});
    const target=join(folder,`${new Date().toISOString().replaceAll(':','-')}-before-${version}-${randomUUID().slice(0,8)}.json`);
    // Kept outside routine backup pruning. API keys remain in the separate vault.
    writeFileSync(target+'.tmp',JSON.stringify(this.exportData()),{mode:0o600,flag:'wx',flush:true});
    renameSync(target+'.tmp',target);
    return target;
  }

  restore(parsed, mode) {
    if (!['merge', 'replace'].includes(mode)) throw new Error('Choose merge or replace.');
    this.automaticBackup('before-restore');
    return this.transaction(() => {
      if (mode === 'replace') { this.db.exec('DELETE FROM workouts; DELETE FROM preferences;'); }
      this.writeRows(parsed.rows);
      const updates = { ...parsed.preferences };
      if (mode === 'merge') for (const key of ['effort_annotations', 'race_annotations']) {
        if (updates[key]) updates[key] = { ...(this.getPreferences()[key] || {}), ...updates[key] };
      }
      if (mode === 'merge' && updates.sport_results) updates.sport_results = mergeSportResults(this.getPreferences().sport_results, updates.sport_results);
      this.savePreferences(updates);
      return { ...parsed.summary, mode };
    });
  }

  close() { this.db.close(); }
}

module.exports = { LocalStore, parseBackup, workoutRow, MAX_BYTES, sportResults, mergeSportResults };
