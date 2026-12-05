import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync,readdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {migrate,MIGRATIONS,SCHEMA_VERSION}=require('../migrations.cjs');
const NEXT=SCHEMA_VERSION+1;
const {LocalStore}=require('../store.cjs');
function existing(t){
 const directory=mkdtempSync(join(tmpdir(),'barbellistics-migration-'));
 const file=join(directory,'barbellistics.sqlite'),store=new LocalStore(file);store.saveWorkouts('hevy',[{_sourceId:'one',date:'2026-01-12T12:00:00Z',exercises:[]}]);store.savePreferences({unit_pref:'kg'});store.close();
 const db=new DatabaseSync(file);t.after(()=>{try{db.close();}catch{}rmSync(directory,{recursive:true,force:true});});return {directory,file,db};
}
test('future migrations preserve history and snapshot committed WAL rows before changing schema',t=>{
 const {directory,file,db}=existing(t);db.exec("PRAGMA journal_mode=WAL;INSERT INTO workouts SELECT 'manual','recent',workout_date,data FROM workouts LIMIT 1");
 migrate(db,file,{migrations:[...MIGRATIONS,{version:NEXT,sql:'ALTER TABLE workouts ADD COLUMN review_note TEXT;'}]});assert.equal(db.prepare('PRAGMA user_version').get().user_version,NEXT);assert.equal(db.prepare('SELECT COUNT(*) AS n FROM workouts').get().n,2);
 const folder=join(directory,'migration-backups'),snapshot=new DatabaseSync(join(folder,readdirSync(folder)[0]),{readOnly:true});assert.equal(snapshot.prepare('PRAGMA user_version').get().user_version,SCHEMA_VERSION);assert.equal(snapshot.prepare('SELECT COUNT(*) AS n FROM workouts').get().n,2);assert.equal(snapshot.prepare("SELECT data FROM preferences").get().data,'{"unit_pref":"kg"}');snapshot.close();
});
test('failed migrations roll back schema, version and data; a failed backup prevents any migration',t=>{
 const {directory,file,db}=existing(t);
 assert.throws(()=>migrate(db,file,{migrations:[...MIGRATIONS,{version:NEXT,sql:'ALTER TABLE workouts ADD COLUMN temporary TEXT;DELETE FROM workouts;SELECT * FROM missing_table;'}]}));
 assert.equal(db.prepare('PRAGMA user_version').get().user_version,SCHEMA_VERSION);assert.equal(db.prepare('SELECT COUNT(*) AS n FROM workouts').get().n,1);assert.ok(!db.prepare('PRAGMA table_info(workouts)').all().some(c=>c.name==='temporary'));
 rmSync(join(directory,'migration-backups'),{recursive:true});writeFileSync(join(directory,'migration-backups'),'not a directory');assert.throws(()=>migrate(db,file,{migrations:[...MIGRATIONS,{version:NEXT,sql:'DELETE FROM workouts;'}]}));assert.equal(db.prepare('SELECT COUNT(*) AS n FROM workouts').get().n,1);
});
test('normal app replacement keeps the current schema; downgrades and invalid migration sequences are refused',t=>{
 const {directory,file,db}=existing(t);migrate(db,file);assert.ok(!readdirSync(directory).includes('migration-backups'));
 assert.throws(()=>migrate(db,file,{migrations:[{version:2,sql:'DELETE FROM workouts;'}]}),/sequence/);
 db.exec('PRAGMA user_version=99');assert.throws(()=>migrate(db,file),/newer/);assert.equal(db.prepare('PRAGMA user_version').get().user_version,99);assert.equal(db.prepare('SELECT COUNT(*) AS n FROM workouts').get().n,1);
});
test('schema 2 adds non-secret sync bookkeeping without touching workouts',t=>{
 const directory=mkdtempSync(join(tmpdir(),'barbellistics-migration-'));t.after(()=>rmSync(directory,{recursive:true,force:true}));
 const file=join(directory,'barbellistics.sqlite'),db=new DatabaseSync(file);
 migrate(db,file,{migrations:MIGRATIONS.slice(0,1)});db.exec("INSERT INTO workouts VALUES('hevy','one','2026-01-12T12:00:00.000Z','{}')");
 migrate(db,file);assert.equal(db.prepare('PRAGMA user_version').get().user_version,2);
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM workouts').get().n,1);assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sync_state').get().n,0);db.close();
});
