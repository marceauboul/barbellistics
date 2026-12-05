// Launches the desktop app against an isolated profile with synthetic, in-process providers:
// no network, no real Keychain, no real accounts.
import { expect, _electron as electron } from '@playwright/test';
import { dismissFirstRun } from './first-run.mjs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(fileURLToPath(new URL('../../../', import.meta.url)));
export async function launchWithProviders(directory, { hide = true } = {}) {
  let desktop, page; const errors = [];
  // Synthetic encrypted fixtures must not trigger the real Mac Keychain on restart.
  const keychainArgs=process.platform==='darwin' ? ['--use-mock-keychain'] : [];
  desktop = await electron.launch({ timeout:30000,
    ...(process.env.BARBELLISTICS_TEST_EXECUTABLE ? { executablePath:process.env.BARBELLISTICS_TEST_EXECUTABLE,args:keychainArgs } : { args:[root,...keychainArgs] }),
    env:{ ...process.env,BARBELLISTICS_TEST_DATA_DIR:directory,...(hide ? { BARBELLISTICS_HIDE_WINDOWS:'1' } : {}) } });
  page = await desktop.firstWindow();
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
  return { desktop, page, errors };
}
