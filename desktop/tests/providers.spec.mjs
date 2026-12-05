import { test, expect, _electron as electron } from '@playwright/test';
import { launchWithProviders } from './helpers/providers.mjs';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(fileURLToPath(new URL('../../', import.meta.url)));
let desktop, page, directory;
let errors = [];
async function launch() { ({ desktop, page, errors } = await launchWithProviders(directory)); }
async function sources() { await page.evaluate(() => { document.getElementById('import-section').style.display='none';document.getElementById('dashboard').style.display='block';switchTab('settings');switchSettingsTab('sources'); }); }
const card = name => page.locator(`#local-provider-${name}`);
async function connect(name) {
  await sources();
  if (name === 'strava') { await card(name).locator('[data-credential="clientId"]').fill('123'); await card(name).locator('[data-credential="clientSecret"]').fill('synthetic-client-secret'); }
  else await card(name).locator('[data-credential="key"]').fill(name === 'liftosaur' ? 'lftsk_synthetic_desktop_key' : `synthetic-${name}-desktop-key`);
  // Connecting downloads the full history straight away.
  await card(name).locator('[data-connect]').click(); await expect(card(name).locator('[data-status]')).toHaveText('Synced');
  await expect(card(name).locator('.local-provider-message')).toContainText('Synced: 1 new');
  await expect(card(name).locator('[data-sync]')).toBeEnabled();
}
async function sync(name) { await sources(); await card(name).locator('[data-sync]').click(); await expect(card(name).locator('.local-provider-message')).toContainText(/Synced: nothing new \(checked 1 workout/); }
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
  await expect(card('hevy').locator('[data-last-sync]')).toContainText('Last synced');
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
