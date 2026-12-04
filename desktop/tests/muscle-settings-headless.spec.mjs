import { test, expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

test('muscle illustration uses profile by default and saves its independent setting', async ({page}) => {
  await page.addInitScript(() => {
    const defaults = { sex:'male', age:36, bodyweight:88.45, unit_pref:'lb' };
    const getPreferences = async () => ({ ...defaults, ...JSON.parse(localStorage.getItem('test-body-prefs') || '{}') });
    const noop = async () => ({});
    window.barbellisticsLocal = new Proxy({
      platform:'darwin', getPreferences,
      savePreferences: async updates => localStorage.setItem('test-body-prefs', JSON.stringify({...await getPreferences(), ...updates})),
      loadWorkouts: async source => source === 'manual' ? [{_sourceId:'1', source:'manual', date:new Date().toISOString(), name:'Training', workoutType:'weightlifting', exercises:[{name:'Bench Press', muscleGroup:'Chest', sets:[{weight:100,unit:'lb',reps:5}]}]}] : [],
      getStandards: async () => ({strength_standards:[],age_multipliers:[]}),
      getWindowState: async () => ({platform:'darwin',focused:true}), getAIStatus: async () => ({configured:false}),
      getProviderStatus: async () => [], onWindowState:()=>{}, onCommand:()=>{}, onUpdateState:()=>{},
    }, {get:(target,key) => target[key] || noop});
  });
  await page.goto(pathToFileURL(resolve('desktop/ui/app.html')).href);
  await expect.poll(() => page.evaluate(() => _historyFullyLoaded)).toBe(true);
  await page.getByRole('button', {name:'Muscle Map', exact:true}).click();
  await expect(page.locator('.training-map-profile')).toContainText('Male · 36 yrs · 195 lbs');
  const outline = () => page.locator('.training-map-view .training-map-outline').first().getAttribute('d');
  const initial = await outline();
  await page.getByRole('button', {name:'Edit in Settings'}).click();
  await page.locator('#settings-muscle-map-body').selectOption('woman');
  await expect(page.getByRole('status').filter({hasText:'Illustration saved.'})).toBeVisible();
  await page.getByRole('button', {name:'Muscle Map', exact:true}).click();
  expect(await outline()).not.toBe(initial);
  await expect(page.locator('.training-map-profile')).toContainText('Male · 36 yrs · 195 lbs');
  await page.reload();
  await expect.poll(() => page.evaluate(() => _historyFullyLoaded)).toBe(true);
  await page.getByRole('button', {name:'Muscle Map', exact:true}).click();
  expect(await outline()).not.toBe(initial);
  expect(await page.evaluate(async () => (await barbellisticsLocal.getPreferences()).sex)).toBe('male');
});
