import { test, expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const appUrl = pathToFileURL(resolve('desktop/ui/app.html')).href;

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    let preferences = { onboarding_complete:true };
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

test('Hybrid Balance keeps existing charts without the removed comparison panel', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.locator('[data-desktop-nav="cardio"]').click();
  await expect(page.locator('#local-hybrid-progress')).toHaveCount(0);
  await expect(page.getByText('Strength & endurance progress')).toHaveCount(0);
  await expect(page.locator('#hybrid-stats')).toBeVisible();
  await expect(page.locator('#hybridWeeklyChart')).toBeVisible();
  for (const width of [1380, 780]) {
    await page.setViewportSize({ width, height: 940 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  }
  expect(errors).toEqual([]);
});

test('Hybrid Balance still handles an empty period', async ({ page }) => {
  await page.locator('[data-desktop-nav="cardio"]').click();
  await page.evaluate(() => { allWorkouts = []; workouts = []; invalidateRenderCache(); renderHybridSection(); });
  await expect(page.locator('#hybrid-empty')).toBeVisible();
  await expect(page.locator('#local-hybrid-progress')).toHaveCount(0);
});
