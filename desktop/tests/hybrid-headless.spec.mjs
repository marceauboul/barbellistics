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

test('hybrid comparison keeps existing charts and allows evidence selections', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.locator('[data-desktop-nav="cardio"]').click();
  await expect(page.locator('#local-hybrid-progress')).toBeVisible();
  await expect(page.locator('#hybrid-stats')).toBeVisible();
  await expect(page.locator('#hybridWeeklyChart')).toBeVisible();
  await expect(page.locator('#local-hybrid-strength')).toBeEnabled();
  await expect(page.locator('#local-hybrid-endurance')).toBeEnabled();
  const options = await page.locator('#local-hybrid-strength option').evaluateAll(els => els.map(el => el.value));
  expect(options.length).toBeGreaterThan(1);
  await page.locator('#local-hybrid-strength').selectOption(options[1]);
  await expect(page.locator('#local-hybrid-strength')).toHaveValue(options[1]);
  const activities = await page.locator('#local-hybrid-endurance option').evaluateAll(els => els.map(el => el.value));
  expect(activities.length).toBeGreaterThan(1);
  await page.locator('#local-hybrid-endurance').selectOption(activities[1]);
  expect(await page.evaluate(() => charts.localHybridEndurance.data.datasets[0].label)).toContain(activities[1]);
  await page.locator('#local-hybrid-progress summary').click();
  await expect(page.locator('#local-hybrid-rows')).toContainText('No observation');
  await page.evaluate(() => { _prefs.unit_pref = 'kg'; renderHybridSection(); });
  await expect(page.locator('#local-hybrid-strength-title')).toContainText('(kg)');
  expect(await page.evaluate(() => charts.localHybridStrength.options.scales.y.title.text)).toContain('(kg)');
  for (const width of [1380, 780]) {
    await page.setViewportSize({ width, height: 940 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  }
  expect(errors).toEqual([]);
});

test('comparison handles only strength and an empty filtered period without stale charts', async ({ page }) => {
  await page.locator('[data-desktop-nav="cardio"]').click();
  await page.evaluate(() => { allWorkouts = allWorkouts.filter(w => w.workoutType === 'weightlifting'); invalidateRenderCache(); renderHybridSection(); });
  await expect(page.locator('#local-hybrid-endurance')).toBeDisabled();
  await expect(page.locator('#local-hybrid-endurance-empty')).toContainText('with distance');
  expect(await page.evaluate(() => charts.localHybridEndurance.data.datasets[0].data.every(v => v === null))).toBe(true);
  await page.evaluate(() => { allWorkouts = []; workouts = []; invalidateRenderCache(); renderHybridSection(); });
  await expect(page.locator('#local-hybrid-strength')).toBeDisabled();
  await expect(page.locator('#local-hybrid-strength-empty')).toContainText('weighted sets');
  await expect(page.locator('#hybrid-empty')).toBeVisible();
});
