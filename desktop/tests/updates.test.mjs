import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { mkdtempSync,rmSync,readFileSync,readdirSync,writeFileSync,mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { expectedAssets,validateVersion,checksums,assertUnusedTag } from '../../scripts/desktop-release.mjs';
const require=createRequire(import.meta.url);
const https=require('node:https');
const {DesktopUpdates,selectRelease,latestRelease,RELEASES}=require('../updates.cjs');
const {LocalStore,parseBackup}=require('../store.cjs');
const release=(version='0.3.0',patch={})=>({tag_name:`v${version}`,draft:false,prerelease:false,body:'A better workout view',assets:['mac-arm64.dmg','mac-x64.dmg','win-x64.exe'].map(suffix=>({name:`Barbellistics-Local-${version}-${suffix}`,state:'uploaded',size:5000,browser_download_url:`${RELEASES}/download/v${version}/Barbellistics-Local-${version}-${suffix}`})),...patch});
const options={version:'0.2.0',platform:'darwin',arch:'arm64'};
function setup(patch={}) {
 const calls=[];const updates=new DesktopUpdates({...options,request:async()=>release(),backup:async version=>calls.push(['backup',version]),openExternal:async url=>calls.push(['open',url]),...patch});return {updates,calls};
}
test('matches only a newer stable official installer for this OS and architecture',()=>{
 for(const [platform,arch,suffix] of [['darwin','arm64','mac-arm64.dmg'],['darwin','x64','mac-x64.dmg'],['win32','x64','win-x64.exe']])assert.ok(selectRelease(release(),{...options,platform,arch}).url.endsWith(suffix));
 for(const item of [release('0.1.0'),release('0.2.0'),release('0.3.0-beta.1'),release('0.3.0',{draft:true}),release('0.3.0',{prerelease:true})])assert.equal(selectRelease(item,options),null);
 assert.equal(selectRelease(release(),{...options,arch:'unsupported'}).url,null);
});
test('rejects unrelated, misleading, duplicate, missing or incomplete asset URLs',()=>{
 for(const mutate of [a=>a.browser_download_url='https://example.com/installer.dmg',a=>a.browser_download_url+='?token=synthetic',a=>a.browser_download_url=a.browser_download_url.replace('marceauboul/','another/'),a=>a.state='new',a=>a.size=0]) {
  const item=release();mutate(item.assets[0]);assert.equal(selectRelease(item,options).url,null);
 }
 const item=release();item.assets.push(item.assets[0]);assert.equal(selectRelease(item,options).url,null);
});
test('checks do not download, open a browser, touch the library or expose HTML',async()=>{
 const {updates,calls}=setup({request:async()=>release('0.3.0',{body:'<script>window.bad=true</script><p>Good news</p>'.repeat(500)})});
 await updates.check();const state=updates.snapshot();assert.equal(state.phase,'available');assert.equal(state.availableVersion,'0.3.0');assert.ok(state.notes.length<=8000);assert.ok(!state.notes.includes('<script>'));assert.deepEqual(calls,[]);assert.equal(state.busy,false);
});
test('no published releases, current version and malformed responses have distinct honest states',async()=>{
 for(const [response,phase] of [[null,'unpublished'],[release('0.2.0'),'current'],[{},'error']]){const {updates}=setup({request:async()=>response});await updates.check();assert.equal(updates.snapshot().phase,phase);}
});
test('concurrent checks are coalesced; failures keep provider errors private and permit retry',async()=>{
 let finish,calls=0;const {updates}=setup({request:()=>{calls++;return new Promise(resolve=>finish=resolve);}});
 const first=updates.check();await updates.check();assert.equal(calls,1);finish(release());await first;
 updates.request=async()=>{throw new Error('synthetic-token /private/path');};await updates.check();assert.equal(updates.snapshot().phase,'error');assert.ok(!JSON.stringify(updates.snapshot()).includes('synthetic-token'));
 updates.request=async()=>release();await updates.check();assert.equal(updates.snapshot().phase,'available');
});
test('a complete backup must succeed before opening an installer; no program is executed or quit',async()=>{
 const {updates,calls}=setup();await updates.download();assert.deepEqual(calls,[]);await updates.check();await updates.download();assert.deepEqual(calls.map(c=>c[0]),['backup','open']);assert.match(updates.snapshot().message,/Backup saved/);
 calls.length=0;updates.backup=async()=>{throw new Error('disk full');};await updates.download();assert.deepEqual(calls,[]);assert.match(updates.snapshot().error,/Could not prepare/);
});
test('update backups preserve every source and preferences, exclude vaults, and survive routine pruning',async t=>{
 const directory=mkdtempSync(join(tmpdir(),'barbellistics-update-'));
 const store=new LocalStore(join(directory,'barbellistics.sqlite'));t.after(()=>{try{store.close();}catch{}rmSync(directory,{recursive:true,force:true});});
 for(const source of ['manual','hevy','liftosaur','strong','strava','garmin'])store.saveWorkouts(source,[{_sourceId:'one',date:'2026-01-12T12:00:00Z',exercises:[]}]);
 store.savePreferences({unit_pref:'kg',check_for_updates:false,workout_source_preferences:{version:1,typeOverrides:{'hevy:one':'cardio'},links:[['hevy:one','garmin:one']]}});
 mkdirSync(join(directory,'credentials'));writeFileSync(join(directory,'credentials','provider.enc'),'synthetic-private-vault');
 const {updates}=setup({backup:version=>store.backupForUpdate(version)});await updates.check();await updates.download();
 const file=join(store.backupDirectory,'updates',readdirSync(join(store.backupDirectory,'updates'))[0]),text=readFileSync(file,'utf8');assert.ok(!text.includes('synthetic-private-vault'));const parsed=parseBackup(text);assert.equal(parsed.rows.length,6);assert.equal(parsed.preferences.check_for_updates,false);
 for(let i=0;i<32;i++)store.automaticBackup();assert.equal(readFileSync(file,'utf8'),text);
 store.close();const reopened=new LocalStore(join(directory,'barbellistics.sqlite'));assert.equal(reopened.exportData().workouts.length,6);assert.deepEqual(reopened.getPreferences(),parsed.preferences);reopened.close();
});
test('release transport has a fixed HTTPS endpoint, no authorization, bounded responses and no redirects',async t=>{
 const original=https.get;t.after(()=>https.get=original);
 let status=200,body='{}',destroyed=false;
 https.get=(url,options,callback)=>{
  assert.equal(url,'https://api.github.com/repos/marceauboul/barbellistics/releases/latest');assert.equal(options.headers.Authorization,undefined);assert.equal(options.timeout,15000);
  const request=new EventEmitter();request.destroy=error=>{destroyed=true;request.emit('error',error);};setImmediate(()=>{const response=new PassThrough();response.statusCode=status;callback(response);response.end(body);});return request;
 };
 assert.deepEqual(await latestRelease('0.2.0'),{});status=404;assert.equal(await latestRelease('0.2.0'),null);status=302;await assert.rejects(latestRelease('0.2.0'));
 status=200;body='invalid';await assert.rejects(latestRelease('0.2.0'));body='x'.repeat(2*1024*1024+1);await assert.rejects(latestRelease('0.2.0'));assert.equal(destroyed,false);
});
test('release preparation requires stable versions and all five complete platform files',async t=>{
 for(const version of ['0.2.0-beta.1','latest','v0.2.0','../file'])assert.throws(()=>validateVersion(version));
 const folder=mkdtempSync(join(tmpdir(),'barbellistics-release-'));t.after(()=>rmSync(folder,{recursive:true,force:true}));await assert.rejects(checksums(folder,'0.2.0'));
 for(const name of expectedAssets('0.2.0'))writeFileSync(join(folder,name),Buffer.alloc(2048,1));
 await checksums(folder,'0.2.0');assert.equal(readFileSync(join(folder,'SHA256SUMS'),'utf8').trim().split('\n').length,5);
 writeFileSync(join(folder,'unexpected.exe'),'bad');await assert.rejects(checksums(folder,'0.2.0'));
});
test('release checks recover from truncated responses and have an absolute 15-second deadline',async t=>{
 const original=https.get;t.after(()=>https.get=original);
 https.get=(url,options,callback)=>{
  const request=new EventEmitter();request.destroy=()=>{};
  setImmediate(()=>{const response=new PassThrough();response.statusCode=200;callback(response);response.write('{');response.emit('aborted');response.destroy();});return request;
 };
 await assert.rejects(latestRelease('0.2.0'),/interrupted/);
 t.mock.timers.enable({apis:['setTimeout']});let destroyed=false;
 https.get=()=>{const request=new EventEmitter();request.destroy=()=>{destroyed=true;};return request;};
 const pending=assert.rejects(latestRelease('0.2.0'),/timed out/);t.mock.timers.tick(15000);await pending;assert.equal(destroyed,true);
});
test('a fresh version tag is allowed, a reused tag is blocked, and Git errors are not treated as absence',t=>{
 const folder=mkdtempSync(join(tmpdir(),'barbellistics-release-tags-'));t.after(()=>rmSync(folder,{recursive:true,force:true}));
 assert.throws(()=>assertUnusedTag('0.2.0',folder));
 const git=(...args)=>execFileSync('git',['-C',folder,...args],{stdio:'ignore'});
 git('init','--quiet');assert.doesNotThrow(()=>assertUnusedTag('0.2.0',folder));
 git('-c','user.name=Release Test','-c','user.email=release-test@example.invalid','-c','commit.gpgsign=false','commit','--allow-empty','-m','Synthetic source');git('tag','v0.2.0');
 assert.throws(()=>assertUnusedTag('0.2.0',folder),/already exists/);assert.doesNotThrow(()=>assertUnusedTag('0.2.1',folder));
});
