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

test('the 1-year trend and all-time records stay independent of the toolbar in both modes', async ({page}) => {
  const row = page.locator('#pr-table-body tr').filter({hasText:'Test Squat'});
  await expect(page.getByRole('columnheader',{name:'52-wk Change'})).toBeVisible();
  await expect(page.getByRole('columnheader',{name:'Trend (52 wks)'})).toBeVisible();
  await expect(page.getByRole('button',{name:'1 year',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(row.locator('svg polyline')).toBeAttached();
  await page.locator('[data-desktop-nav="workouts"]').click();
  await page.getByRole('combobox',{name:'Training period',exact:true}).selectOption('7');
  await page.locator('[data-desktop-nav="prs"]').click();
  await page.locator('#tab-prs').getByRole('button',{name:'True Max',exact:true}).click();
  await expect(row.locator('td').nth(2)).toHaveText('243 lb');
  await expect(row.locator('svg polyline')).toBeAttached();
});

test('the trend window switches between one year and all time and is remembered', async ({page}) => {
  const row = page.locator('#pr-table-body tr').filter({hasText:'Test Squat'});
  await page.getByRole('button',{name:'All time',exact:true}).click();
  await expect(page.getByRole('columnheader',{name:'All-time Change'})).toBeVisible();
  await expect(page.locator('#pr-trend-header')).toHaveText('Trend (all time)');
  await expect(page.locator('#pr-stats')).toContainText('all time · all exercises');
  await expect(row.locator('svg polyline')).toBeAttached();
  expect(await page.evaluate(() => localStorage.getItem('bb_pr_trend_range'))).toBe('all');
  await page.getByRole('button',{name:'1 year',exact:true}).click();
  await expect(page.locator('#pr-trend-header')).toHaveText('Trend (52 wks)');
});
