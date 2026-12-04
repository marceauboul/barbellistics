import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

// Real Chart.js, synthetic accounts and workouts. No provider traffic or personal data.
const chartCode = await readFile(new URL('../../node_modules/chart.js/dist/chart.umd.js',import.meta.url),'utf8');
const supabase = `(() => {
  const session={access_token:'test-session',user:{id:'recording-test-user',email:'test@example.com'}};
  function query(table) { const value=table==='user_preferences'?{onboarding_complete:true}:table==='subscriptions'?null:[];return {
    select(){return this},eq(){return this},gte(){return this},lt(){return this},order(){return this},range(){return this},update(){return this},delete(){return this},catch(){return Promise.resolve({data:value,error:null})},
    upsert(){return Promise.resolve({data:null,error:null})},single(){return Promise.resolve({data:value,error:null})},maybeSingle(){return Promise.resolve({data:value,error:null})},then(resolve){return Promise.resolve({data:value,error:null}).then(resolve)}}; }
  window.supabase = {
    createClient() {
      return {
        auth: { getSession:async()=>({data:{session}}), onAuthStateChange:()=>({}), signOut:async()=>({}) },
        from: query,
        functions: { invoke:async()=>({data:{},error:null}) }
      };
    }
  };
})();`;
new Function(supabase); // Validate the injected fixture before launching a browser.
const time = Array.from({length:1201},(_,i) => i*2);
const streams = {
  time:{data:time}, heartrate:{data:time.map(t => Math.round(122+20*Math.sin(t/110)+30*Math.abs(Math.sin(t/210))))},
  velocity_smooth:{data:time.map(t => 2.5+Math.sin(t/200)*.5)},watts:{data:time.map(t => Math.round(150+40*Math.sin(t/90)))},
  altitude:{data:time.map(t => 20+6*Math.sin(t/180))},latlng:{data:[[45,2]]}
};
const detail = {id:17,device_name:'Garmin Forerunner 965',average_heartrate:148,max_heartrate:177,calories:420,moving_time:2380,elapsed_time:2400,average_watts:160,
  laps:[{distance:1000,moving_time:400,average_speed:2.5,average_heartrate:144,start_latlng:[45,2]}],splits_metric:[{distance:1000,moving_time:400,average_speed:2.5,average_heartrate:144}]};
async function setup(page, handler) {
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route('https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js',r=>r.fulfill({contentType:'text/javascript',body:chartCode}));
  await page.route('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js',r=>r.fulfill({contentType:'text/javascript',body:supabase}));
  await page.route('https://lazpjqivgjjafmyjmvjd.supabase.co/**',r=>r.fulfill({contentType:'application/json',body:'[]'}));
  await page.route('https://www.strava.com/api/v3/**',handler);
  await page.goto('/app.html');await expect.poll(()=>errors).toEqual([]);await expect(page.locator('#import-section')).toBeVisible();
  await page.evaluate(() => {
    const start=new Date();start.setHours(10,0,0,0);
    const row={id:17,name:'Morning conditioning',start_date:start.toISOString(),sport_type:'Run',type:'Run',elapsed_time:2400,moving_time:2380,distance:6000,average_heartrate:148,max_heartrate:177};
    _usingSampleData=false;workouts=[];hevyWorkouts=[];strongWorkouts=[];manualWorkouts=[];
    stravaActivities=[row,{...row,id:18,name:'Evening intervals',start_date:new Date(start.getTime()+8*3600000).toISOString()}];
    _creds.strava={access_token:'synthetic-strava-token',expires_at:Date.now()/1000+3600,athlete:{id:42}};
    buildAllWorkouts();showDashboard();switchTab('workouts');
  });
  return errors;
}
async function open(page,id=17) { await page.evaluate(id=>openWorkoutDetail(_wlFiltered.findIndex(w=>w.stravaId===id)),id); }
test('draws HR and zones, loads optional details once and reuses recordings after reload',async({page},info)=>{
  const requests=[];
  const errors=await setup(page,route=>{
    requests.push(route.request().url());return route.fulfill({contentType:'application/json',body:JSON.stringify(route.request().url().includes('/streams?')?streams:detail)});
  });
  expect(requests).toHaveLength(0);
  await open(page);await expect(page.locator('.wd-recording-status')).toContainText('Saved recording');
  expect(requests).toHaveLength(1);expect(requests[0]).not.toContain('latlng');
  await expect(page.locator('.wd-recording-canvas canvas')).toBeVisible();
  await page.getByLabel('Your maximum heart rate').fill('190');await expect(page.locator('.wd-zone-row')).toHaveCount(5);
  await page.getByRole('button',{name:'Speed',exact:true}).click();
  await page.getByRole('button',{name:'Heart rate',exact:true}).click();
  await page.getByRole('button',{name:'Refresh recording',exact:true}).click();
  await expect(page.locator('.wd-recording-status')).toContainText('Wait a minute');expect(requests).toHaveLength(1);
  await page.evaluate(()=>closeWorkoutDetail());await open(page);await expect(page.locator('.wd-recording-status')).toContainText('Saved recording');
  await page.getByRole('button',{name:'Load splits & extra stats'}).click();
  await expect(page.locator('[data-recording-summary]')).toContainText('Garmin Forerunner 965');
  expect(requests).toHaveLength(2);
  await page.getByText('Kilometre splits (1)',{exact:true}).click();
  await page.locator('#wd-overlay').evaluate(overlay=>{const panel=document.getElementById('wd-recording');overlay.scrollTop+=panel.getBoundingClientRect().top-overlay.getBoundingClientRect().top-150;});
  await page.screenshot({path:info.outputPath('workout-heart-rate.png'),fullPage:true});
  expect(await page.locator('#wd-recording').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  await page.evaluate(()=>closeWorkoutDetail());await open(page);
  await expect(page.locator('.wd-recording-status')).toContainText('Saved recording');expect(requests).toHaveLength(2);
  // Recreate the page in the same browser profile; IndexedDB must survive.
  await page.reload();await page.waitForFunction(()=>typeof openWorkoutDetail==='function' && !!_sbSession);
  await page.evaluate(()=>{
    _usingSampleData=false;stravaActivities=[{id:17,name:'Morning conditioning',start_date:new Date().toISOString(),type:'Run',elapsed_time:2400}];
    buildAllWorkouts();showDashboard();switchTab('workouts');
  });
  await open(page);await expect(page.locator('.wd-recording-status')).toContainText('Saved recording');
  expect(requests).toHaveLength(2);expect(errors).toEqual([]);
});
test('fast navigation spends one request and late responses cannot replace the active workout',async({page})=>{
  const requests=[];let release;
  await setup(page,async route=>{
    requests.push(route.request().url());
    if(route.request().url().includes('/17/'))await new Promise(resolve=>release=resolve);
    await route.fulfill({contentType:'application/json',body:JSON.stringify(streams)});
  });
  await open(page,17);await page.waitForTimeout(100);await open(page,18);
  await expect(page.locator('.wd-recording-status')).toContainText('Saved recording');
  expect(requests).toHaveLength(1);expect(requests[0]).toContain('/18/');
  await open(page,17);await expect.poll(()=>requests.length).toBe(2);
  await open(page,18);release();
  await expect(page.locator('#wd-title')).toHaveText('Evening intervals');
  await expect(page.locator('.wd-recording-status')).toContainText('Saved recording');
  expect(requests).toHaveLength(2);
});
test('429 pauses all new detail requests, including other workouts, without automatic retries',async({page})=>{
  await page.clock.setFixedTime(new Date('2026-12-01T10:04:00Z'));
  let requests=0;
  await setup(page,route=>{requests++;return route.fulfill({status:429,contentType:'application/json',body:'{}'});});
  await open(page);await expect(page.locator('.wd-recording-status')).toContainText('rate limit');
  await open(page,18);await expect(page.locator('.wd-recording-status')).toContainText('budget paused');
  await page.getByRole('button',{name:'Load splits & extra stats'}).click();
  await expect(page.locator('[data-recording-summary]')).toContainText('budget paused');
  expect(requests).toBe(1);
});
test('read quota reserve blocks extra stats and caches empty recordings; account caches stay separate',async({page})=>{
  await page.clock.setFixedTime(new Date('2026-12-01T10:04:00Z'));
  let requests=0;
  await setup(page,route=>{requests++;return route.fulfill({contentType:'application/json',headers:{'Access-Control-Expose-Headers':'X-ReadRateLimit-Limit, X-ReadRateLimit-Usage','X-ReadRateLimit-Limit':'100,1000','X-ReadRateLimit-Usage':'95,200'},body:'{}'});});
  await open(page);await expect(page.locator('.wd-recording-empty')).toBeVisible();
  await page.getByRole('button',{name:'Load splits & extra stats'}).click();
  await expect(page.locator('[data-recording-summary]')).toContainText('budget paused');
  await page.evaluate(()=>closeWorkoutDetail());await open(page);
  await expect(page.locator('.wd-recording-empty')).toBeVisible();expect(requests).toBe(1);
  await page.evaluate(()=>{closeWorkoutDetail();_sbSession.user.id='different-user';});await open(page);
  await expect(page.locator('.wd-recording-status')).toContainText('budget paused');
  await expect(page.locator('.wd-recording-empty')).toHaveCount(0);expect(requests).toBe(1);
});
test('an explicit refresh can replace a cached empty recording after the cooldown',async({page})=>{
  let requests=0;
  await setup(page,route=>{requests++;return route.fulfill({contentType:'application/json',body:JSON.stringify(requests===1?{}:streams)});});
  await open(page);await expect(page.locator('.wd-recording-empty')).toBeVisible();
  await page.clock.install();await page.clock.fastForward(61000);
  await page.getByRole('button',{name:'Refresh recording',exact:true}).click();
  await expect(page.locator('.wd-recording-canvas canvas')).toBeVisible();
  await expect(page.locator('.wd-recording-empty')).toHaveCount(0);expect(requests).toBe(2);
});
test('two browser tabs share a single first-load recording request',async({page})=>{
  let requests=0;
  const handler=async route=>{requests++;await new Promise(resolve=>setTimeout(resolve,150));await route.fulfill({contentType:'application/json',body:JSON.stringify(streams)});};
  await setup(page,handler);
  const other=await page.context().newPage();await setup(other,handler);
  await Promise.all([open(page),open(other)]);
  await expect(page.locator('.wd-recording-status')).toContainText('Saved recording');
  await expect(other.locator('.wd-recording-status')).toContainText('Saved recording');
  expect(requests).toBe(1);
});
test('denied HR access leaves summary stats intact and does not retry automatically',async({page})=>{
  let requests=0;
  await setup(page,route=>{requests++;return route.fulfill({status:403,contentType:'application/json',body:'{}'});});
  await open(page);await expect(page.locator('.wd-recording-status')).toContainText('Strava denied access');
  await expect(page.locator('.wd-hero')).toContainText('148');await expect(page.locator('.wd-recording-canvas')).toHaveCount(0);
  await page.getByRole('button',{name:'Try again',exact:true}).click();
  await expect(page.locator('.wd-recording-status')).toContainText('Strava denied access');expect(requests).toBe(1);
});
