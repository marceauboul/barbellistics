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

test('Hybrid balance closes the HIIT tab and has no tab of its own', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await expect(page.locator('[data-desktop-nav="cardio"]')).toHaveCount(0);
  await page.locator('[data-desktop-nav="hiit"]').click();
  const hiit = page.locator('#tab-hiit');
  await expect(hiit.getByRole('heading', { name: 'Hybrid balance', exact: true })).toBeVisible();
  await expect(hiit.locator('#hybrid-stats')).toBeVisible();
  await expect(hiit.locator('#hybridSplitChart')).toBeVisible();
  await expect(hiit.locator('#hybridWeeklyChart')).toBeVisible();
  // It comes after the HIIT charts.
  expect(await page.evaluate(() => !!(document.getElementById('crossfit-section').compareDocumentPosition(document.getElementById('hybrid-section')) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
  await expect(page.locator('#local-hybrid-progress')).toHaveCount(0);
  for (const width of [1380, 780]) {
    await page.setViewportSize({ width, height: 940 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  }
  expect(errors).toEqual([]);
});

test('an old link to Hybrid Balance opens the HIIT tab', async ({ page }) => {
  await page.evaluate(() => switchTab('cardio'));
  await expect(page.locator('#tab-hiit')).toBeVisible();
  await expect(page.locator('body')).toHaveAttribute('data-active-tab', 'hiit');
  await expect(page.locator('#desktop-toolbar-title')).toHaveText('HIIT');
});

test('Hybrid balance hides itself in an empty period', async ({ page }) => {
  await page.locator('[data-desktop-nav="hiit"]').click();
  await page.evaluate(() => { allWorkouts = []; workouts = []; invalidateRenderCache(); renderHybridSection(); });
  await expect(page.locator('#hybrid-section')).toBeHidden();
  await expect(page.locator('#local-hybrid-progress')).toHaveCount(0);
});
