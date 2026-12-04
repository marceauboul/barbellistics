import { test, expect, _electron as electron } from '@playwright/test';
import { dismissFirstRun } from './helpers/first-run.mjs';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(fileURLToPath(new URL('../../', import.meta.url)));
let desktop, page, directory;
const errors = [];
async function launch() {
  // Synthetic encrypted fixtures must not trigger the real Mac Keychain on restart.
  const keychainArgs=process.platform==='darwin' ? ['--use-mock-keychain'] : [];
  desktop = await electron.launch({ timeout:30000,
    ...(process.env.BARBELLISTICS_TEST_EXECUTABLE ? { executablePath:process.env.BARBELLISTICS_TEST_EXECUTABLE,args:keychainArgs } : { args:[root,...keychainArgs] }),
    env:{ ...process.env,BARBELLISTICS_TEST_DATA_DIR:directory } });
  page = await desktop.firstWindow(); errors.length = 0;
  page.on('pageerror',error => errors.push(error.message));
  await expect(page.locator('.local-badge')).toHaveText('LOCAL · FREE');
  await expect.poll(() => page.evaluate(() => _historyFullyLoaded)).toBe(true);
  await dismissFirstRun(page);
  await desktop.evaluate(({ safeStorage,shell }) => {
    const https = process.getBuiltinModule('node:https'), http = process.getBuiltinModule('node:http');
    const { EventEmitter } = process.getBuiltinModule('node:events');
    const { PassThrough } = process.getBuiltinModule('node:stream');
    const { createCipheriv,createDecipheriv } = process.getBuiltinModule('node:crypto');
    const key = Buffer.alloc(32,37), iv = Buffer.alloc(12,19);
    safeStorage.isAsyncEncryptionAvailable = async () => true;
    safeStorage.encryptStringAsync = async text => { const cipher = createCipheriv('aes-256-gcm',key,iv); const value = Buffer.concat([cipher.update(text,'utf8'),cipher.final()]); return Buffer.concat([cipher.getAuthTag(),value]); };
    safeStorage.decryptStringAsync = async bytes => { const cipher = createDecipheriv('aes-256-gcm',key,iv); cipher.setAuthTag(bytes.subarray(0,16)); return { result:Buffer.concat([cipher.update(bytes.subarray(16)),cipher.final()]).toString('utf8'),shouldReEncrypt:false }; };
    const start = new Date(); start.setHours(10,0,0,0); const stamp = start.toISOString();
    const end = new Date(start.getTime()+3600000).toISOString();
    globalThis.__providersTest = { requests:[],status:200,hang:false,
      hevy:{ page:1,page_count:1,workouts:[{ id:'hevy-fixture',title:'Hevy squat session',start_time:stamp,end_time:end,exercises:[{ title:'Squat (Barbell)',sets:[
        { type:'warmup',weight_kg:20,reps:10 },{ type:'normal',weight_kg:100,reps:5,rpe:8 },
      ] }] }] },
      liftosaur:{ data:{ records:[{ id:1,text:`${stamp} / program: "Test" / dayName: "Upper" / duration: 3600s / exercises: {\nBench Press, Barbell / 3x5 100lb\n}` }],hasMore:false } },
      garmin:[{ activityId:77,activityName:'Garmin morning run',startTimeGMT:stamp.slice(0,19).replace('T',' '),activityType:{ typeKey:'running' },elapsedDuration:1800,movingDuration:1780,distance:5000,averageHR:144,maxHR:169,calories:333 }],
      strava:[{ id:17,name:'Strava morning run',start_date:stamp,type:'Run',sport_type:'Run',elapsed_time:1800,moving_time:1780,distance:5000,average_heartrate:144 }],
    };
    https.request = (url,options,callback) => {
      const req = new EventEmitter(); let body = '';
      req.write = value => { body += value; }; req.destroy = () => req.emit('error',new Error('closed'));
      req.end = () => {
        const state = globalThis.__providersTest, target = new URL(url);
        state.requests.push({ host:target.host,path:target.pathname,method:options.method,body });
        if (state.hang) return;
        setImmediate(() => {
          const res = new PassThrough(); res.statusCode = state.status; callback(res);
          const value = target.pathname.endsWith('/17/streams') ? {time:{data:[0,10,20,30]},heartrate:{data:[120,140,160,150]},watts:{data:[100,140,200,170]},latlng:{data:[[45,2]]}}
            : target.pathname === '/api/v3/activities/17' ? {id:17,device_name:'Garmin Forerunner',average_heartrate:144,max_heartrate:160,calories:333,laps:[{distance:1000,moving_time:360,average_speed:2.8,average_heartrate:144}]}
            : target.pathname.includes('personal-api-key/token') ? 'synthetic.jwt.token'
            : target.pathname === '/oauth/token' ? { access_token:'synthetic-access-token',refresh_token:'synthetic-refresh-token',expires_at:Date.now()/1000+3600,athlete:{ id:42 } }
            : target.host.includes('hevy') ? state.hevy : target.host.includes('liftosaur') ? state.liftosaur : target.host.includes('garmin') ? state.garmin : state.strava;
          res.end(typeof value === 'string' ? value : JSON.stringify(value));
        });
      }; return req;
    };
    shell.openExternal = async url => {
      const target = new URL(url);
      if (target.pathname !== '/oauth/authorize') return;
      const callback = new URL(target.searchParams.get('redirect_uri'));
      callback.search = new URLSearchParams({ state:target.searchParams.get('state'),code:'synthetic-code',scope:'activity:read_all' }).toString();
      await new Promise((resolve,reject) => http.get(callback,response => { response.resume(); response.on('end',resolve); }).on('error',reject));
    };
  });
  await page.evaluate(() => BarbellisticsLocalIntegrations.refreshStatus());
}
async function sources() { await page.evaluate(() => { document.getElementById('import-section').style.display='none';document.getElementById('dashboard').style.display='block';switchTab('settings');switchSettingsTab('sources'); }); }
const card = name => page.locator(`#local-provider-${name}`);
async function connect(name) {
  await sources();
  if (name === 'strava') { await card(name).locator('[data-credential="clientId"]').fill('123'); await card(name).locator('[data-credential="clientSecret"]').fill('synthetic-client-secret'); }
  else await card(name).locator('[data-credential="key"]').fill(name === 'liftosaur' ? 'lftsk_synthetic_desktop_key' : `synthetic-${name}-desktop-key`);
  await card(name).locator('[data-connect]').click(); await expect(card(name).locator('[data-status]')).toHaveText('Connected · not synced');
  await expect(card(name).locator('[data-sync]')).toBeEnabled();
}
async function sync(name) { await sources(); await card(name).locator('[data-sync]').click(); await expect(card(name).locator('.local-provider-message')).toContainText('Synced 1 workout.'); }
test.beforeEach(async () => { directory = await mkdtemp(join(tmpdir(),'barbellistics-provider-desktop-'));await launch(); });
test.afterEach(async () => { if (desktop) await desktop.close();await rm(directory,{ recursive:true,force:true }); });

test('Hevy and Liftosaur sync through the real bridge, preserve warm-ups and units, upsert, restart and disconnect', async ({},info) => {
  await connect('hevy'); await sync('hevy');
  const workout = await page.evaluate(async () => (await barbellisticsLocal.loadWorkouts('hevy'))[0]);
  expect(workout.exercises[0].sets).toHaveLength(1);expect(workout.exercises[0].sets[0].weight).toBe(100);
  expect(workout.exercises[0].warmupSets).toHaveLength(1);
  await sync('hevy'); expect(await page.evaluate(async () => (await barbellisticsLocal.loadWorkouts('hevy')).length)).toBe(1);
  await connect('liftosaur');await sync('liftosaur');
  expect(await page.evaluate(() => workouts[0].exercises[0].sets[0].unit)).toBe('lb');
  await page.screenshot({ path:info.outputPath('connected-apps.png'),fullPage:true });
  const encrypted = await readFile(join(directory,'credentials','hevy.enc'));expect(encrypted.includes(Buffer.from('synthetic-hevy-desktop-key'))).toBe(false);
  await desktop.close();desktop = null;await launch();await sources();
  await expect(card('hevy').locator('[data-status]')).toHaveText('Synced');
  await expect(card('hevy').locator('input[type="password"]')).toHaveAttribute('placeholder','••••••••••••');
  await expect(card('hevy').locator('input[type="password"]')).toHaveValue('');
  await expect(card('hevy').locator('[data-last-sync]')).toContainText('Last successful sync');
  await card('hevy').locator('[data-disconnect]').click();await expect(card('hevy').locator('[data-status]')).toHaveText('Not connected');
  expect(await page.evaluate(() => hevyWorkouts.length)).toBe(1);
  expect(await page.evaluate(async () => JSON.stringify(await barbellisticsLocal.getProviderStatus()).includes('synthetic-'))).toBe(false);
  expect(errors).toEqual([]);
});
test('Garmin activities display and survive restart; Strava OAuth sync deduplicates the same recording in totals and cardio charts', async () => {
  await connect('garmin');await sync('garmin');
  expect(await page.evaluate(() => ({ count:allWorkouts.length,source:allWorkouts[0].source,hr:allWorkouts[0].avgHeartRate,cardio:getAnalyticsActivities().length })))
    .toEqual({ count:1,source:'garmin',hr:144,cardio:1 });
  await page.getByRole('button',{ name:'All Workouts',exact:true }).click();
  await page.locator('.workout-item').first().click();
  await expect(page.locator('#wd-content')).toContainText('144');await expect(page.locator('#wd-content')).toContainText('Garmin');
  await page.keyboard.press('Escape');
  await desktop.close();desktop = null;await launch();
  expect(await page.evaluate(() => allWorkouts[0].source)).toBe('garmin');
  await connect('strava');await sync('strava');
  expect(await page.evaluate(() => ({ count:allWorkouts.length,sources:[...allWorkouts[0]._sources].sort(),cardio:getAnalyticsActivities().length })))
    .toEqual({ count:1,sources:['garmin','strava'],cardio:1 });
  await page.getByRole('button',{ name:'All Workouts',exact:true }).click();await expect(page.locator('#src-btn-garmin')).toBeVisible();await page.locator('#src-btn-garmin').click();
  expect(await page.locator('.workout-item').count()).toBe(1);
  // Removing the combined entry removes both local source rows, never upstream data.
  await page.locator('.workout-item').first().click();
  page.once('dialog',dialog => dialog.accept());await page.locator('#wd-delete-btn').click();
  await expect.poll(() => page.evaluate(() => allWorkouts.length)).toBe(0);
  expect(await page.evaluate(async () => [await barbellisticsLocal.loadWorkouts('garmin'),await barbellisticsLocal.loadWorkouts('strava')])).toEqual([[],[]]);
  expect(errors).toEqual([]);
});
test('failed sync and cancellation preserve history; narrow provider bridge and source setup fit the smallest desktop window', async () => {
  await connect('hevy');await sync('hevy');
  await desktop.evaluate(() => { globalThis.__providersTest.status = 429; });
  await card('hevy').locator('[data-sync]').click();await expect(card('hevy').locator('.local-provider-message')).toContainText('rate limit');
  expect(await page.evaluate(() => hevyWorkouts.length)).toBe(1);
  await desktop.evaluate(() => { globalThis.__providersTest.status = 200;globalThis.__providersTest.hang = true; });
  await card('hevy').locator('[data-sync]').click();await expect(card('hevy').locator('[data-cancel]')).toBeVisible();await card('hevy').locator('[data-cancel]').click();
  await expect(card('hevy').locator('[data-sync]')).toBeEnabled();expect(await page.evaluate(() => hevyWorkouts.length)).toBe(1);
  await card('hevy').locator('[data-sync]').click();
  await expect(card('hevy').locator('[data-cancel]')).toBeVisible();
  await page.evaluate(() => barbellisticsLocal.deleteWorkouts('hevy'));
  await expect(card('hevy').locator('[data-sync]')).toBeEnabled();
  expect(await page.evaluate(async () => (await barbellisticsLocal.loadWorkouts('hevy')).length)).toBe(0);
  await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(780,680));
  expect(await page.locator('#local-connections').evaluate(el => el.scrollWidth <= el.clientWidth+1)).toBe(true);
  expect(await page.evaluate(() => Object.keys(barbellisticsLocal).some(key => /get.*key|decrypt|request|fetch/i.test(key)))).toBe(false);
  expect(errors).toEqual([]);
});
test('desktop workout recording uses the protected bridge and remains cached across restart', async ({},info) => {
  await connect('strava');await sync('strava');
  const open = async () => {
    await page.getByRole('button',{name:'All Workouts',exact:true}).click();
    await page.locator('.workout-item').first().locator('.workout-header').click();
  };
  await open();
  await expect(page.locator('.wd-recording-status')).toContainText('Saved recording');
  await page.getByLabel('Your maximum heart rate').fill('190');
  await expect(page.locator('.wd-zone-row')).toHaveCount(5);
  await page.getByRole('button',{name:'Load splits & extra stats'}).click();
  await expect(page.locator('[data-recording-summary]')).toContainText('Garmin Forerunner');
  const requests=await desktop.evaluate(()=>globalThis.__providersTest.requests.filter(row=>row.path.startsWith('/api/v3/activities/')));
  expect(requests.map(row=>row.path)).toEqual(['/api/v3/activities/17/streams','/api/v3/activities/17']);
  await page.screenshot({path:info.outputPath('desktop-workout-recording.png'),fullPage:true});
  await desktop.close();desktop=null;await launch();await open();
  await expect(page.locator('.wd-recording-status')).toContainText('Saved recording');
  await expect(page.locator('[data-recording-summary]')).toContainText('Garmin Forerunner');
  expect(await desktop.evaluate(()=>globalThis.__providersTest.requests.length)).toBe(0);
  expect(errors).toEqual([]);
});
