import { test, expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const appUrl = pathToFileURL(resolve('desktop/ui/app.html')).href;

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    let preferences = {};
    const noop = async () => ({});
    window.barbellisticsLocal = new Proxy({
      platform: 'darwin',
      getPreferences: async () => preferences,
      savePreferences: async value => Object.assign(preferences, value),
      loadWorkouts: async () => [],
      getStandards: async () => ({ strength_standards: [], age_multipliers: [] }),
      getWindowState: async () => ({ platform: 'darwin', focused: true, fullScreen: false, reducedTransparency: false, dark: false, appearance: 'light' }),
      getAIStatus: async () => ({ configured: false }),
      getActivityDetails: async () => ({ time: { data: [0, 10, 20, 30, 40] }, heartrate: { data: [100, 125, 145, 165, 185] } }),
      getProviderStatus: async () => [],
      getUpdateStatus: async () => ({ phase: 'idle', version: '0.2.3', automatic: false }),
      onWindowState: () => {}, onCommand: () => {}, onUpdateState: () => {},
    }, { get: (target, key) => target[key] || noop });
  });
  await page.goto(appUrl);
  await expect.poll(() => page.evaluate(() => _historyFullyLoaded)).toBe(true);
  await page.getByRole('button', { name: 'Try sample data', exact: true }).click();
});


test('overview summarizes sample history and preserves all original charts', async ({page})=>{
  await expect(page.locator('#athlete-overview')).toContainText('Your last 28 days');
  await expect(page.locator('#athlete-overview')).toContainText('SAMPLE LIBRARY');
  await expect(page.locator('#weeklyVolumeChart')).toBeAttached();
  await expect(page.locator('#calendar-wrap')).toBeAttached();
  await page.locator('#athlete-overview-period').selectOption('7');
  await expect(page.locator('#athlete-overview')).toContainText('Your last 7 days');
  await page.getByRole('button',{name:'Explore strength progress',exact:true}).click();
  await expect(page.locator('#tab-progress')).toBeVisible();
});
test('overview clears stale results, escapes names and keeps chart period separate', async ({page})=>{
  await page.evaluate(()=>{
    const d=new Date();
    allWorkouts=[{date:d,name:'<img src=x onerror=alert(1)>',workoutType:'cardio',exercises:[]}];
    refreshAllCharts();
  });
  await expect(page.locator('.athlete-overview-metrics article').first()).toContainText('1');
  await expect(page.locator('#athlete-overview')).toContainText('1 of 1 sessions have no recorded duration');
  await expect(page.locator('.athlete-overview-latest img')).toHaveCount(0);
  await page.evaluate(()=>{allWorkouts=[];refreshAllCharts();});
  await expect(page.locator('.athlete-overview-metrics article').first().locator('strong')).toHaveText('0');
  await expect(page.locator('#athlete-overview')).toContainText('No workouts recorded in this window');
});
test('overview fits narrow and wide windows in both appearances', async ({page})=>{
  for(const width of [1380,780,520]) for(const theme of ['light','dark']) {
    await page.setViewportSize({width,height:940});
    await page.evaluate(theme=>applyTheme(theme,false),theme);
    await expect(page.locator('#athlete-overview')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  }
});
test('each improvement opens its exact current or previous workout', async ({page})=>{
  await page.evaluate(()=>{
    const make=(ago,id,weight)=>{const date=new Date();date.setDate(date.getDate()-ago);return {date,source:'manual',_sourceId:id,name:id,dayName:id,workoutType:'weightlifting',duration:3600,exercises:[{name:'Back Squat',equipment:'Barbell',sets:[{reps:5,weight,unit:'kg'}]}]};};
    allWorkouts=[make(35,'Previous evidence',100),make(2,'Current evidence',110)];
    refreshAllCharts();
  });
  await page.evaluate(()=>{ setPeriod(7); _wlFiltered=[{sentinel:true}]; });
  await page.getByRole('button',{name:'Current workout',exact:true}).click();
  await expect(page.locator('#wd-title')).toHaveText('Current evidence');
  await page.evaluate(()=>closeWorkoutDetail());
  expect(await page.evaluate(()=>activePeriod)).toBe(7);
  expect(await page.evaluate(()=>_wlFiltered[0].sentinel)).toBe(true);
  await expect(page.locator('#tab-overview')).toBeVisible();
  await page.getByRole('button',{name:'Previous workout',exact:true}).click();
  await expect(page.locator('#wd-title')).toHaveText('Previous evidence');
});
