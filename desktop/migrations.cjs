// SQLite changes are ordered, backed up before the first change, and atomic.
// Each change appends a numbered step.
const { mkdirSync, chmodSync, existsSync, statSync } = require('node:fs');
const { join, dirname } = require('node:path');
const { randomUUID } = require('node:crypto');
const MIGRATIONS = [{ version:1, sql:`CREATE TABLE IF NOT EXISTS workouts (
  source TEXT NOT NULL, source_id TEXT NOT NULL, workout_date TEXT NOT NULL,
  data TEXT NOT NULL, PRIMARY KEY (source, source_id));
  CREATE INDEX IF NOT EXISTS workouts_date ON workouts(workout_date);
  CREATE TABLE IF NOT EXISTS preferences (id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL);` },
// Non-secret sync bookkeeping (last result, errors, backoff). Never exported or restored.
{ version:2, sql:`CREATE TABLE IF NOT EXISTS sync_state (provider TEXT PRIMARY KEY, data TEXT NOT NULL);` }];
const SCHEMA_VERSION = MIGRATIONS.at(-1).version;

function migrate(db, file, { migrations = MIGRATIONS, existed = existsSync(file) && statSync(file).size>0 } = {}) {
  const version = db.prepare('PRAGMA user_version').get().user_version;
  const target = migrations.at(-1)?.version;
  if (!Number.isInteger(target) || !migrations.every((step,i)=>step.version===i+1 && typeof step.sql==='string')) throw new Error('Invalid database migration sequence.');
  if (version > target) throw new Error('This data was created by a newer Barbellistics version. Please update the app.');
  if (version === target) return;
  if (existed) {
    const folder = join(dirname(file),'migration-backups');
    mkdirSync(folder,{recursive:true,mode:0o700});
    const backup = join(folder,`${new Date().toISOString().replaceAll(':','-')}-schema-${version}-to-${target}-${randomUUID().slice(0,8)}.sqlite`);
    // VACUUM INTO creates a consistent snapshot including committed WAL pages;
    // copying the main SQLite file alone could silently omit recent workouts.
    db.prepare('VACUUM INTO ?').run(backup);
    chmodSync(backup,0o600);
  }
  db.exec('BEGIN IMMEDIATE');
  try {
    for(const step of migrations) if(step.version>version) { db.exec(step.sql); db.exec(`PRAGMA user_version = ${step.version}`); }
    db.exec('COMMIT');
  } catch(error) { db.exec('ROLLBACK'); throw error; }
}
module.exports = { migrate, MIGRATIONS, SCHEMA_VERSION };
