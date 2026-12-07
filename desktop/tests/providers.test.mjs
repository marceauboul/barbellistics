import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import http from 'node:http';
import https from 'node:https';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
const require = createRequire(import.meta.url);
const { WorkoutProviders, credentials, request, activity, garminActivity, sourcePage } = require('../providers.cjs');
const { authorizeStrava } = require('../strava-oauth.cjs');
const { LocalStore, parseBackup } = require('../store.cjs');
const directories = [], stores = [];
const originalRequest = https.request;
afterEach(() => { https.request = originalRequest; stores.splice(0).forEach(store => store.close()); directories.splice(0).forEach(dir => rmSync(dir, { recursive:true, force:true })); });
const RAW = { id:17, start_date:'2026-11-29T10:00:00Z', name:'Morning run', type:'Run', elapsed_time:1800, moving_time:1780, distance:5000, average_heartrate:144 };
const GARMIN = { activityId:77, activityName:'Morning run', startTimeGMT:'2026-11-29 10:00:00', activityType:{ typeKey:'running' },
  elapsedDuration:1800, movingDuration:1780, distance:5000, averageHR:144, maxHR:169, calories:333, elevationGain:16, averageSpeed:2.8 };
function vault(value) {
  return { value, generation:0, configured() { return !!this.value; }, async read() { if (!this.value) throw new Error('not connected'); return structuredClone(this.value); },
    async save(value, signal) { if (signal?.aborted) throw new Error('canceled'); this.value = structuredClone(value); }, remove() { this.value = null; this.generation++; } };
}
function service(transport, initial = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'barbellistics-providers-')); directories.push(directory);
  const store = new LocalStore(join(directory, 'test.sqlite')); stores.push(store);
  const vaults = Object.fromEntries(['hevy','liftosaur','strava','garmin'].map(name => [name, vault(initial[name])]));
  return { service:new WorkoutProviders(vaults, store, async () => {}, transport), store, vaults };
}
test('Garmin uses UTC, documented units and a location-free activity allowlist', () => {
  const mapped = garminActivity({ ...GARMIN, startLatitude:45, startLongitude:2, ownerDisplayName:'private' });
  assert.equal(mapped.start_date, '2026-11-29T10:00:00.000Z'); assert.equal(mapped.type,'Run');
  assert.equal(mapped.distance,5000); assert.equal(mapped.elapsed_time,1800); assert.equal(mapped.average_heartrate,144);
  assert.equal(mapped.startLatitude,undefined); assert.equal(mapped.ownerDisplayName,undefined);
  assert.throws(() => garminActivity({ ...GARMIN, startTimeGMT:undefined }), /valid ID or date/);
  assert.equal(garminActivity({ ...GARMIN, activityType:{ typeKey:'future_sport' } }).type,'Other');
  const stripped = activity({ ...RAW, map:{ summary_polyline:'not a polyline!' }, start_latlng:[1,2], description:'private note' });
  assert.equal(stripped.map,undefined); assert.equal(stripped.summary_polyline,undefined); assert.equal(stripped.start_latlng,undefined); assert.equal(stripped.description,undefined);
  assert.equal(activity({ ...RAW, map:{ summary_polyline:'_p~iF~ps|U' } }).summary_polyline,'_p~iF~ps|U');
});
test('on-demand Strava details only request saved numeric IDs and fixed location-free endpoints', async () => {
  const calls = [];
  const { service:s, store } = service(async (url, options) => {
    calls.push(url); options.onResponse?.(200,{});
    return url.includes('/streams?') ? { time:{ data:[0,1] },heartrate:{ data:[130,140] },latlng:{ data:[[1,2]] } } : { id:17,calories:400,device_name:'Garmin' };
  }, { strava:{ clientId:'123',clientSecret:'client-secret',accessToken:'access-token',refreshToken:'refresh-token',expiresAt:Date.now()/1000+3600 } });
  store.saveWorkouts('strava',[RAW]);
  assert.equal((await s.activityDetails(17,'streams')).heartrate.data[1],140);
  assert.equal((await s.activityDetails(17,'summary')).calories,400);
  assert.equal(calls.length,2);assert.ok(calls.some(url => url.includes('latlng')));
  await assert.rejects(s.activityDetails(18,'streams'),/no longer saved/);
  await assert.rejects(s.activityDetails('../athlete','streams'),/saved Strava/);
  await assert.rejects(s.activityDetails(17,'anything'),/saved Strava/);
  assert.equal(calls.length,2);
});
test('Strava detail reserve survives the next operation while leaving normal sync available', async () => {
  let calls = 0;
  const { service:s, store, vaults } = service(async (url, options) => {
    calls++; options.onResponse?.(200,{ 'x-readratelimit-limit':'100,1000','x-readratelimit-usage':'95,200' });
    return url.includes('/streams?') ? {} : [RAW];
  }, { strava:{ clientId:'123',clientSecret:'client-secret',accessToken:'access-token',refreshToken:'refresh-token',expiresAt:Date.now()/1000+3600 } });
  store.saveWorkouts('strava',[RAW]);
  await s.activityDetails(17,'streams');
  assert.ok(vaults.strava.value.readBudget.detailsUntil > Date.now());
  await assert.rejects(s.activityDetails(17,'summary'),/budget paused/);assert.equal(calls,1);
  const restarted = new WorkoutProviders(vaults,store,async()=>{},s.request);
  await assert.rejects(restarted.activityDetails(17,'summary'),/budget paused/);assert.equal(calls,1);
  await s.prepare('strava');assert.equal(calls,2);
});
test('missing Strava quota headers still enforce the conservative detail ceiling', async () => {
  let calls=0;
  const { service:s,store } = service(async()=>{calls++;return {};}, {strava:{clientId:'123',clientSecret:'client-secret',accessToken:'access-token',refreshToken:'refresh-token',expiresAt:Date.now()/1000+3600}});
  store.saveWorkouts('strava',[RAW]);
  for(let i=0;i<20;i++) await s.activityDetails(17,'streams');
  await assert.rejects(s.activityDetails(17,'streams'),/request budget/);assert.equal(calls,20);
});
test('opening a recording cannot invalidate a Strava sync waiting to commit', async () => {
  let calls=0;
  const {service:s,store}=service(async()=>{calls++;return [RAW];},{strava:{clientId:'123',clientSecret:'client-secret',accessToken:'access-token',refreshToken:'refresh-token',expiresAt:Date.now()/1000+3600}});
  store.saveWorkouts('strava',[RAW]);
  const pending=await s.prepare('strava');
  await assert.rejects(s.activityDetails(17,'streams'),/sync is finishing/);
  await s.commit('strava',pending.ticket,pending.records);
  assert.equal(calls,1);assert.equal(store.loadWorkouts('strava').length,1);
});
test('429 detail response is not retried and blocks later detail and sync requests', async () => {
  let calls = 0;
  const { service:s, store } = service(async (_url, options) => {
    calls++; options.onResponse?.(429,{}); const error = new Error('rate limit');error.status=429;throw error;
  }, { strava:{ clientId:'123',clientSecret:'client-secret',accessToken:'access-token',refreshToken:'refresh-token',expiresAt:Date.now()/1000+3600 } });
  store.saveWorkouts('strava',[RAW]);
  await assert.rejects(s.activityDetails(17,'streams'),/rate limit/);
  await assert.rejects(s.activityDetails(17,'summary'),/budget paused/);
  await assert.rejects(s.prepare('strava'),/budget paused/);
  assert.equal(calls,1);assert.equal(store.loadWorkouts('strava').length,1);
});
test('Hevy traverses all pages and commits the complete batch atomically by source ID', async () => {
  const calls = [];
  const { service:s, store } = service(async (url, options) => {
    calls.push({ url, options }); const page = Number(new URL(url).searchParams.get('page'));
    return { page, page_count:2, workouts:[{ id:`h${page}`, start_time:RAW.start_date }] };
  }, { hevy:{ key:'synthetic-hevy-key' } });
  const pending = await s.prepare('hevy'); assert.equal(pending.records.length,2); assert.equal(store.loadWorkouts('hevy').length,0);
  assert.ok(calls.every(call => call.options.headers['api-key'] === 'synthetic-hevy-key'));
  await s.commit('hevy',pending.ticket,pending.records.map(row => ({ id:row.id,date:row.start_time,exercises:[] })));
  assert.equal(store.loadWorkouts('hevy').length,2);
  const next = await s.prepare('hevy'); await s.commit('hevy',next.ticket,next.records.map(row => ({ id:row.id,date:row.start_time,exercises:[] })));
  assert.equal(store.loadWorkouts('hevy').length,2); assert.ok((await s.status()).find(row => row.provider === 'hevy').lastSync);
});
test('Liftosaur follows opaque cursors, rejects loops and does not persist provider keys in workouts', async () => {
  let page = 0; const urls = [];
  const { service:s } = service(async url => { urls.push(url); page++; return { data:{ records:[{ id:page,text:'history' }],hasMore:page < 2,nextCursor:'opaque+/cursor' } }; }, { liftosaur:{ key:'lftsk_synthetic_key' } });
  assert.equal((await s.prepare('liftosaur')).records.length,2); assert.equal(new URL(urls[1]).searchParams.get('cursor'),'opaque+/cursor');
  s.request = async () => ({ data:{ records:[{ id:99 }],hasMore:true,nextCursor:1 } });
  await assert.rejects(s.prepare('liftosaur'), /repeated|pagination/);
});
test('Garmin personal key is exchanged for a bearer token on the selected official regional host', async () => {
  const calls = [];
  const { service:s, store } = service(async (url, options) => { calls.push({ url, options }); return options.method === 'POST' ? 'synthetic.jwt.token' : [GARMIN]; }, { garmin:{ key:'synthetic-garmin-key',region:'china' } });
  const pending = await s.prepare('garmin');
  assert.equal(calls[0].url,'https://personal.connectapi.garmin.cn/personalapitoken-service/personal-api/personal-api-key/token');
  assert.equal(calls[0].options.headers.Authorization,'ApiKey synthetic-garmin-key'); assert.equal(calls[1].options.headers.Authorization,'Bearer synthetic.jwt.token');
  await s.commit('garmin',pending.ticket,pending.records);
  const backup = store.exportData(); assert.equal(backup.workouts[0].source,'garmin');
  assert.equal(parseBackup(JSON.stringify(backup)).rows.length,1); assert.ok(!JSON.stringify(backup).includes('synthetic-garmin-key'));
});
test('failed replacement connection retains the previous key and history', async () => {
  const { service:s, vaults, store } = service(async () => { throw new Error('provider offline'); }, { hevy:{ key:'previous-key' } });
  store.saveWorkouts('hevy',[{ id:'old',date:RAW.start_date }]);
  await assert.rejects(s.connect('hevy',{ key:'replacement-key' }), /offline/);
  assert.equal(vaults.hevy.value.key,'previous-key'); assert.equal(store.loadWorkouts('hevy').length,1);
});
test('failed pagination or malformed batch leaves all saved history unchanged', async () => {
  const { service:s, store } = service(async () => ({ page:1,page_count:2,workouts:[{ id:1 }] }), { hevy:{ key:'hevy-key-test' } });
  store.saveWorkouts('hevy',[{ id:'old',date:RAW.start_date }]);
  await assert.rejects(s.prepare('hevy'), /pagination|repeated/); assert.equal(store.loadWorkouts('hevy').length,1);
  s.request = async () => ({ page:1,page_count:1,workouts:[{ id:2 },{ id:3 }] });
  const pending = await s.prepare('hevy');
  await assert.rejects(s.commit('hevy',pending.ticket,[{ id:2,date:RAW.start_date },{ id:3,date:'bad' }]), /date/);
  assert.deepEqual(store.loadWorkouts('hevy').map(row => row.id),['old']);
});
test('disconnect and cancel invalidate pending commits without deleting imported workouts', async () => {
  const { service:s, store, vaults } = service(async () => [RAW], { strava:{ clientId:'123',clientSecret:'client-secret',accessToken:'access-token',refreshToken:'refresh-token',expiresAt:Date.now()/1000+3600 } });
  store.saveWorkouts('strava',[RAW]);
  let pending = await s.prepare('strava'); s.cancel('strava'); await assert.rejects(s.commit('strava',pending.ticket,pending.records), /canceled/);
  pending = await s.prepare('strava'); await s.remove('strava'); await assert.rejects(s.commit('strava',pending.ticket,pending.records), /canceled/);
  assert.equal(vaults.strava.configured(),false); assert.equal(store.loadWorkouts('strava').length,1);
});
test('Strava refresh token rotation survives a subsequent failed activity download', async () => {
  const calls = [];
  const { service:s, vaults } = service(async (url, options) => {
    calls.push({ url, options }); if (url.includes('/oauth/token')) return { access_token:'new-access-token',refresh_token:'rotated-refresh-token',expires_at:2000000000 };
    throw new Error('rate limited');
  }, { strava:{ clientId:'123',clientSecret:'client-secret',refreshToken:'old-refresh-token',expiresAt:0 } });
  await assert.rejects(s.prepare('strava'),/rate limited/);
  assert.equal(vaults.strava.value.refreshToken,'rotated-refresh-token'); assert.ok(calls[0].options.body.includes('grant_type=refresh_token'));
});
test('Strava refresh preserves user-added exercises while updating provider metrics', async () => {
  const { service:s,store } = service(async () => [{ ...RAW,distance:5500 }], { strava:{ clientId:'123',clientSecret:'client-secret',accessToken:'access-token',refreshToken:'refresh-token',expiresAt:Date.now()/1000+3600 } });
  store.saveWorkouts('strava',[{ ...RAW,exercises:[{ name:'Back Squat',sets:[{ weight:100,reps:5,unit:'kg' }] }],_aiParsed:true,_aiComments:'My notes' }]);
  const pending = await s.prepare('strava'); await s.commit('strava',pending.ticket,pending.records);
  const saved = store.loadWorkouts('strava')[0]; assert.equal(saved.distance,5500);assert.equal(saved.exercises[0].sets[0].weight,100);assert.equal(saved._aiComments,'My notes');
});
test('cancel aborts an in-flight provider request and does not save or resurrect credentials', async () => {
  let started;
  const ready = new Promise(resolve => { started = resolve; });
  const { service:s, vaults } = service((_url, { signal }) => new Promise((_resolve, reject) => { started(); signal.addEventListener('abort', () => reject(new Error('canceled'))); }));
  const pending = s.connect('hevy',{ key:'synthetic-key-test' }); await ready; await s.remove('hevy');
  await assert.rejects(pending,/canceled/); assert.equal(vaults.hevy.configured(),false); assert.equal((await s.status()).find(row => row.provider === 'hevy').busy,false);
});
test('provider inputs reject control characters and expose no configurable host', () => {
  assert.throws(() => credentials('hevy',{ key:'some-key\r\nsecret' }),/valid/);
  assert.throws(() => credentials('strava',{ clientId:'not-a-number',clientSecret:'abcdefgh' }),/numeric/);
  assert.throws(() => credentials('liftosaur',{ key:'wrong-prefix' }),/lftsk_/);
  assert.throws(() => credentials('__proto__',{}),/Unknown/);
  assert.equal(credentials('garmin',{ key:'abcdefgh',region:'https://evil.test' }).region,'global');
});
function mockHTTP(status, payload, { hang = false } = {}) {
  const calls = [];
  https.request = (url, options, callback) => {
    const req = new EventEmitter(); req.write = body => calls.push({ body }); req.destroy = () => req.emit('error',new Error('closed'));
    req.end = () => { calls.push({ url, options }); if (!hang) setImmediate(() => { const res = new PassThrough(); res.statusCode = status; callback(res); res.end(payload); }); };
    return req;
  }; return calls;
}
test('transport rejects redirects and redacts response bodies, including provider errors', async () => {
  for (const status of [301,401,403,429,500]) {
    const calls = mockHTTP(status,'TOP_SECRET_BODY');
    await assert.rejects(request('https://api.hevyapp.com/v1/workouts'), error => !error.message.includes('TOP_SECRET_BODY'));
    assert.equal(calls.length,1);
  }
});
test('transport bounds responses and supports raw Garmin token text and abort', async () => {
  mockHTTP(200,'  synthetic.jwt.token  '); assert.equal(await request('https://personal.connectapi.garmin.com/token',{ text:true }),'synthetic.jwt.token');
  mockHTTP(200,'bad json'); await assert.rejects(request('https://api.hevyapp.com/v1/workouts'),/unreadable/);
  mockHTTP(200,'x'.repeat(8*1024*1024+1)); await assert.rejects(request('https://api.hevyapp.com/v1/workouts'),/too large/);
  mockHTTP(200,'',{ hang:true }); const controller = new AbortController();
  const pending = request('https://api.hevyapp.com/v1/workouts',{ signal:controller.signal }); controller.abort(); await assert.rejects(pending,/canceled/);
});
async function localGet(url) { return new Promise((resolve,reject) => { http.get(url,{ agent:false },response => { response.resume(); response.on('end',() => resolve(response.statusCode)); }).on('error',reject); }); }
test('Strava loopback callback validates state and scope, closes its port, and survives invalid requests', async () => {
  let callback;
  const result = await authorizeStrava('123', async target => {
    const auth = new URL(target); assert.equal(auth.origin,'https://www.strava.com'); assert.equal(auth.searchParams.get('scope'),'activity:read_all');
    callback = new URL(auth.searchParams.get('redirect_uri')); callback.search = new URLSearchParams({ state:'wrong',code:'synthetic-code',scope:'activity:read_all' }).toString();
    assert.equal(await localGet(callback),400);
    callback.searchParams.set('state',auth.searchParams.get('state')); assert.equal(await localGet(callback),200);
  }, new AbortController().signal);
  assert.equal(result.code,'synthetic-code'); await assert.rejects(localGet(callback),/ECONNREFUSED/);
});
test('Strava denial, incomplete scope, cancel and timeout clean up the temporary listener', async () => {
  for (const mode of ['denied','scope','cancel','timeout']) {
    const controller = new AbortController(); let callback;
    const pending = authorizeStrava('123',async target => {
      const auth = new URL(target); callback = new URL(auth.searchParams.get('redirect_uri'));
      callback.search = new URLSearchParams({ state:auth.searchParams.get('state'),...(mode === 'denied' ? { error:'access_denied' } : { code:'test',scope:'read' }) }).toString();
      if (mode === 'cancel') controller.abort(); else if (mode !== 'timeout') await localGet(callback);
    },controller.signal,mode === 'timeout' ? 50 : 2000);
    await assert.rejects(pending,/declined|private activities|canceled|timed out/);
    await assert.rejects(localGet(callback),/ECONNREFUSED/);
  }
});
test('sync reports new, updated and unchanged workouts and records status without reading credentials', async () => {
  let pageRows = [RAW];
  const { service:s, store, vaults } = service(async (url, options) => { options.onResponse?.(200,{}); return pageRows; },
    { strava:{ clientId:'123',clientSecret:'client-secret',accessToken:'access-token',refreshToken:'refresh-token',expiresAt:Date.now()/1000+3600 } });
  let prepared = await s.prepare('strava','full');
  let result = await s.commit('strava', prepared.ticket, prepared.records);
  assert.deepEqual([result.added,result.updated,result.unchanged],[1,0,0]);
  assert.equal(result.newest[0].name,'Morning run');
  pageRows = [{ ...RAW, name:'Renamed run' }, { ...RAW, id:18, start_date:'2026-11-30T10:00:00Z' }];
  prepared = await s.prepare('strava','manual');
  result = await s.commit('strava', prepared.ticket, prepared.records);
  assert.deepEqual([result.added,result.updated,result.unchanged],[1,1,0]);
  vaults.strava.read = async () => { throw new Error('status must not decrypt'); };
  const status = (await s.status()).find(x => x.provider === 'strava');
  assert.equal(status.savedCount,2); assert.equal(status.lastResult.added,1); assert.ok(status.lastSync);
  assert.equal(JSON.stringify(await s.status()).includes('access-token'),false);
  assert.equal(store.syncState('strava').lastFullSync !== undefined,true);
});
test('Strava routine syncs read only recent activities; a full pass runs when asked or weekly', async () => {
  const calls = [];
  const { service:s, store } = service(async (url, options) => { calls.push(url); options.onResponse?.(200,{}); return [RAW]; },
    { strava:{ clientId:'123',clientSecret:'client-secret',accessToken:'access-token',refreshToken:'refresh-token',expiresAt:Date.now()/1000+3600 } });
  let prepared = await s.prepare('strava','manual'); assert.equal(prepared.scope,'full'); await s.commit('strava',prepared.ticket,prepared.records);
  prepared = await s.prepare('strava','manual'); assert.equal(prepared.scope,'recent');
  const after = Number(new URL(calls.at(-1)).searchParams.get('after'));
  assert.equal(after, Math.floor((Date.parse(RAW.start_date) - 30*86400000)/1000));
  await s.commit('strava',prepared.ticket,prepared.records);
  assert.equal((await s.prepare('strava','full')).scope,'full'); s.pending.clear();
  store.saveSyncState('strava',{ lastFullSync:new Date(Date.now()-8*86400000).toISOString() });
  assert.equal((await s.prepare('strava','manual')).scope,'full');
});
test('automatic sync runs only when due, backs off after failures and stops on a refused key', async () => {
  let status = 200;
  const { service:s, store } = service(async (url, options) => {
    if (status !== 200) throw Object.assign(new Error('Provider denied access.'), { status });
    return { page:1,page_count:1,workouts:[] };
  }, { hevy:{ key:'synthetic-hevy-key' } });
  assert.equal(s.autoDue('hevy'),true);
  let prepared = await s.prepare('hevy','auto'); await s.commit('hevy',prepared.ticket,[]);
  assert.deepEqual(await s.prepare('hevy','auto'),{ skipped:true });
  store.saveSyncState('hevy',{ lastSuccess:new Date(Date.now()-2*3600000).toISOString() });
  status = 500;
  await assert.rejects(s.prepare('hevy','auto'));
  let state = store.syncState('hevy'); assert.equal(state.errorKind,'error'); assert.equal(state.failCount,1);
  assert.ok(Date.parse(state.nextAutoAt) - Date.now() > 14*60000);
  assert.deepEqual(await s.prepare('hevy','auto'),{ skipped:true });
  status = 401; await assert.rejects(s.prepare('hevy','manual'));
  state = store.syncState('hevy'); assert.equal(state.errorKind,'auth'); assert.equal(s.autoDue('hevy'),false);
  // A busy refusal is not a failure and never cancels the running sync.
  s.active.set('hevy', new AbortController());
  await assert.rejects(s.prepare('hevy','manual'), /busy/); assert.equal(store.syncState('hevy').failCount, state.failCount);
  s.active.delete('hevy');
  status = 200; await s.connect('hevy',{ key:'synthetic-hevy-key' });
  assert.equal(store.syncState('hevy').errorKind,null); assert.equal(s.autoDue('hevy'),true);
});
test('a refreshed Strava token is kept even when the sync is canceled during the refresh', async () => {
  const controller = new AbortController();
  const { service:s, vaults } = service(async url => {
    if (url.includes('/oauth/token')) { controller.abort(); return { access_token:'new-access-token',refresh_token:'new-refresh-token',expires_at:Date.now()/1000+3600 }; }
    return [];
  }, { strava:{ clientId:'123',clientSecret:'client-secret',accessToken:'old-access',refreshToken:'old-refresh',expiresAt:0 } });
  const saved = await vaults.strava.read();
  await s.stravaToken(saved, controller.signal);
  assert.equal(vaults.strava.value.refreshToken,'new-refresh-token');
});
test('a key that cannot be unlocked is reported as locked, not as the provider refusing access', async () => {
  const { service:s, store, vaults } = service(async () => ({ page:1,page_count:1,workouts:[] }), { hevy:{ key:'synthetic-hevy-key' } });
  vaults.hevy.read = async () => { throw new Error('The saved credentials could not be unlocked.'); };
  await assert.rejects(s.prepare('hevy','manual'), /unlocked/);
  assert.equal(store.syncState('hevy').errorKind,'locked'); assert.equal(s.autoDue('hevy'),false);
});

test('only Strava activity and Hevy workout pages open in the browser', () => {
  assert.equal(sourcePage('https://www.strava.com/activities/1234567890'), 'https://www.strava.com/activities/1234567890');
  assert.equal(sourcePage('https://hevy.com/workout/3f2a9c1e-77b0-4d0e-9e11-2b6c0d5a8f10'), 'https://hevy.com/workout/3f2a9c1e-77b0-4d0e-9e11-2b6c0d5a8f10');
  for (const url of ['http://www.strava.com/activities/1', 'https://www.strava.com/athletes/1', 'https://www.strava.com/activities/1/../../settings',
    'https://strava.com.evil.test/activities/1', 'https://user:pass@www.strava.com/activities/1', 'https://hevy.com/workout/a?next=https://evil.test',
    'https://www.strava.com:444/activities/1', 'javascript:alert(1)', 'file:///etc/passwd', 'not a url', '']) assert.equal(sourcePage(url), null, url);
});
