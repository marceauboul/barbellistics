import { test, expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const noop=async()=>({});
    window.barbellisticsLocal=new Proxy({platform:'darwin',getPreferences:async()=>({onboarding_complete:true}),loadWorkouts:async()=>[],
      getStandards:async()=>({strength_standards:[],age_multipliers:[]}),
      getWindowState:async()=>({platform:'darwin',focused:true,fullScreen:false,dark:false,appearance:'light'}),
      getAIStatus:async()=>({configured:false}),getProviderStatus:async()=>[],
      onWindowState:()=>{},onCommand:()=>{},onUpdateState:()=>{}},{get:(target,key)=>target[key]||noop});
  });
  await page.goto(pathToFileURL(resolve('desktop/ui/app.html')).href);
  await expect.poll(()=>page.evaluate(()=>_historyFullyLoaded)).toBe(true);
  await page.getByRole('button',{name:'Try sample data',exact:true}).click();
  await page.evaluate(()=>{
    const make=(id,day,weight,reps)=>({source:'manual',_sourceId:id,date:new Date(day),dayName:id,duration:3600,
      exercises:[{name:'Test Squat',equipment:'Barbell',muscleGroup:'Legs',sets:[{weight,reps,unit:'kg'}]}]});
    const recent=new Date(); recent.setDate(recent.getDate()-2);
    const older=new Date(); older.setDate(older.getDate()-180);
    allWorkouts=[make('same-day-five',recent,100,5),make('same-day-seven',recent,90,7),make('old-single',older,110,1)];
    _statsCache={};
    switchTab('prs');
  });
});

test('cabinet shows logged evidence, exact reps, explicit empty states and independent scopes',async({page})=>{
  const card=page.locator('#local-records-cabinet');
  await expect(card).toContainText('Logged · no estimates');
  await expect(page.locator('#local-records-rep-result')).toContainText('220.46 lb');
  await expect(page.locator('#local-records-rep-result')).toContainText('× 5');
  await page.locator('#local-records-reps').fill('2');
  await page.locator('#local-records-reps').press('Tab');
  await expect(page.locator('#local-records-rep-result')).toContainText('No logged 2-rep set');
  await page.locator('#local-records-period').selectOption('90');
  await expect(page.locator('#local-records-scope')).toContainText('2 eligible logged sets');
  await expect(page.locator('#local-records-weight')).toHaveValue('100');
  await page.locator('#local-records-weight').selectOption('90');
  await expect(page.locator('#local-records-weight-result')).toContainText('× 7');
  await page.evaluate(()=>{ _prefs.unit_pref='kg'; renderPRTable(); });
  await expect(page.locator('#local-records-weight-result')).toContainText('90 kg');
  await page.locator('#local-records-reps').fill('1');
  await page.locator('#local-records-reps').press('Tab');
  await expect(page.locator('#local-records-rep-result')).toContainText('No logged 1-rep set');
  await page.locator('#local-records-period').selectOption('0');
  await expect(page.locator('#local-records-rep-result')).toContainText('110 kg');
});

test('record opens the exact same-day workout and restores previous workout navigation list',async({page})=>{
  await page.evaluate(()=>{ _wlFiltered=[{ sentinel:true }]; });
  await page.locator('#local-records-rep-result button').click();
  await expect(page.locator('#wd-overlay')).toHaveClass(/open/);
  expect(await page.evaluate(()=>_wlFiltered[_wdCurrentIdx]._sourceId)).toBe('same-day-five');
  await page.locator('#wd-overlay .wd-back').click();
  expect(await page.evaluate(()=>_wlFiltered[0].sentinel)).toBe(true);
  await page.locator('#local-records-weight').selectOption('90');
  await page.locator('#local-records-weight-result button').click();
  expect(await page.evaluate(()=>_wlFiltered[_wdCurrentIdx]._sourceId)).toBe('same-day-seven');
});

test('cabinet fits narrow desktop windows and invalid reps do not produce records',async({page})=>{
  await page.setViewportSize({width:780,height:650});
  expect(await page.locator('#local-records-cabinet').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  await page.locator('#local-records-reps').fill('2.5');
  await page.locator('#local-records-reps').press('Tab');
  await expect(page.locator('#local-records-rep-result')).toContainText('positive whole rep count');
  await page.evaluate(()=>{allWorkouts=[];workouts=[];_statsCache={};renderPRTable();});
  await expect(page.locator('#local-records-exercise')).toBeDisabled();
  await expect(page.locator('#local-records-weight-result')).toContainText('No weighted sets');
});

test('the 26-week trend and all-time records stay independent of the toolbar in both modes', async ({page}) => {
  const row = page.locator('#pr-table-body tr').filter({hasText:'Test Squat'});
  await expect(page.getByRole('columnheader',{name:'26-wk Change'})).toBeVisible();
  await expect(page.getByRole('columnheader',{name:'Trend (26 wks)'})).toBeVisible();
  await expect(row.locator('svg polyline')).toBeAttached();
  await page.locator('[data-desktop-nav="workouts"]').click();
  await page.getByRole('combobox',{name:'Training period',exact:true}).selectOption('7');
  await page.locator('[data-desktop-nav="prs"]').click();
  await page.locator('#tab-prs').getByRole('button',{name:'True Max',exact:true}).click();
  await expect(row.locator('td').nth(2)).toHaveText('243 lb');
  await expect(row.locator('svg polyline')).toBeAttached();
});
