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

test('all desktop sections remain usable at two window sizes', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  for (const size of [{ width: 1380, height: 940 }, { width: 780, height: 600 }]) {
    await page.setViewportSize(size);
    for (const name of ['overview', 'workouts', 'volume', 'prs', 'progress', 'standards', 'crossfit', 'endurance', 'cardio', 'comparison', 'settings']) {
      await page.locator(`[data-desktop-nav="${name}"]`).click();
      await expect(page.locator(`#tab-${name}`)).toBeVisible();
      await expect(page.locator('#desktop-toolbar-title')).toBeVisible();
      expect(await page.locator('.desktop-page-heading').evaluate(el => el.getBoundingClientRect().width)).toBeLessThanOrEqual(1);
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), { message: `${name} at ${size.width}px` }).toBe(true);
    }
  }
  expect(errors).toEqual([]);
});

test('session effort can be rated and uses an editable focus', async ({ page }) => {
  await page.locator('[data-desktop-nav="workouts"]').click();
  await page.locator('.workout-header').first().click();
  await page.locator('#local-effort-focus').selectOption('mixed');
  await page.locator('#local-effort-rating').selectOption('7');
  await page.getByRole('button', { name:'Save focus and rating' }).click();
  await expect(page.locator('#wd-content')).toContainText('70 / 100 · Your rating');
  await expect(page.locator('#local-effort-focus')).toHaveValue('mixed');
});

test('every sample workout gets an effort score with its evidence shown', async ({ page }) => {
  expect(await page.evaluate(() => allWorkouts.every(w => Number.isInteger(w.effortScore)))).toBe(true);
  await expect(page.locator('#local-effort-history-summary')).toContainText('measured');
  await page.locator('[data-desktop-nav="workouts"]').click();
  await expect(page.locator('[data-sort="effort"]')).toBeVisible();
  await expect(page.locator('#tab-workouts .effort-badge').first()).toBeVisible();
  await page.locator('.workout-header').first().click();
  await expect(page.locator('#wd-content .local-effort-headline')).toContainText(/\d+ \/ 100 · (Measured|Rough estimate)/);
  await expect(page.locator('#wd-content .local-effort-tiles .wd-ef-tile').first()).toContainText('Intensity');
});

test('heart-rate settings are validated and recalculate effort', async ({ page }) => {
  const before = await page.evaluate(() => allWorkouts.filter(w => w.avgHeartRate).map(w => w.effortScore));
  await page.locator('[data-desktop-nav="settings"]').click();
  await page.evaluate(() => switchSettingsTab('preferences'));
  await page.locator('#local-resting-hr').fill('5');
  await page.getByRole('button', { name:'Save heart-rate settings' }).click();
  await expect(page.locator('#desktop-notice')).toContainText(/Resting heart rate must be/);
  await page.locator('#local-resting-hr').fill('40');
  await page.locator('#local-max-hr').fill('215');
  await page.getByRole('button', { name:'Save heart-rate settings' }).click();
  await expect(page.locator('#local-hr-used')).toContainText('resting 40 bpm (your setting) and maximum 215 bpm (your setting)');
  const after = await page.evaluate(() => allWorkouts.filter(w => w.avgHeartRate).map(w => w.effortScore));
  expect(after).not.toEqual(before);
});

test('session effort uses the card width without overflowing narrow windows', async ({ page }) => {
  await page.locator('[data-desktop-nav="workouts"]').click();
  await page.locator('.workout-header').first().click();
  for (const width of [1440, 780]) {
    await page.setViewportSize({ width, height:900 });
    const dimensions = await page.locator('.wd-effort-card').evaluate(card => {
      const inner = card.querySelector('.wd-effort-info');
      const style = getComputedStyle(card);
      return { card:card.clientWidth, inner:inner.clientWidth,
        padding:parseFloat(style.paddingLeft) + parseFloat(style.paddingRight),
        fits:card.scrollWidth <= card.clientWidth + 1 };
    });
    expect(dimensions.inner).toBeGreaterThanOrEqual(dimensions.card - dimensions.padding - 2);
    expect(dimensions.fits).toBe(true);
  }
});

test('chart options work with keyboard and expose current data', async ({ page }) => {
  const card = page.locator('#tab-overview .chart-card').filter({ has: page.locator('canvas') }).first();
  const options = card.locator('.chart-info-btn');
  await options.focus();
  await page.keyboard.press('Enter');
  await expect(options).toHaveAttribute('aria-expanded', 'true');
  await expect(card.locator('.chart-info-tooltip')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(options).toHaveAttribute('aria-expanded', 'false');
  await expect(options).toBeFocused();
  await card.locator('.desktop-chart-data summary').click();
  await expect(card.locator('.desktop-chart-data table tbody tr').first()).toBeVisible();
  expect(await card.locator('canvas').getAttribute('aria-label')).toContain('chart');
});

test('workout details take and return focus; key fields are named', async ({ page }) => {
  await page.locator('[data-desktop-nav="workouts"]').click();
  await expect(page.getByRole('textbox', { name: 'Search workouts, exercises, and muscles' })).toBeVisible();
  const badgeSizes = await page.evaluate(() => {
    const style = selector => { const el = document.querySelector(selector); const css = getComputedStyle(el); return [el.getBoundingClientRect().height, css.fontSize, css.lineHeight, css.paddingTop, css.paddingBottom]; };
    return [style('#tab-workouts .workout-pill'), style('#tab-workouts .activity-badge.ab-hiit')];
  });
  expect(badgeSizes[0]).toEqual(badgeSizes[1]);
  const workout = page.locator('.workout-header').first();
  await workout.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Close', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(workout).toBeFocused();
  await page.locator('[data-desktop-nav="progress"]').click();
  await expect(page.getByRole('textbox', { name: 'Search exercises' })).toBeVisible();
  await page.locator('[data-desktop-nav="settings"]').click();
  await expect(page.getByRole('spinbutton', { name: 'Bodyweight' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'High-intensity category name' })).toBeVisible();
});


test('settings navigation has a clear active state and a contained focus ring', async ({ page }, info) => {
  await page.locator('[data-desktop-nav="settings"]').click();
  const nav = page.locator('.settings-sidebar');
  const updates = nav.getByRole('button', { name: /Updates/ });
  await updates.click();
  await expect(updates).toHaveClass(/active/);
  await expect(updates).toHaveAttribute('aria-current', 'page');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(updates).toBeFocused();
  expect(await updates.evaluate(el => getComputedStyle(el).outlineOffset)).toBe('-3px');
  await page.screenshot({ path: info.outputPath('settings.png'), animations: 'disabled' });
});

test('comparison controls sit above a chart that grows with the window', async ({ page }, info) => {
  const latestWorkout = await page.evaluate(() => Math.max(...allWorkouts.map(workout => +workout.date)));
  await page.clock.setFixedTime(new Date(latestWorkout + 86400000));
  await page.evaluate(() => setPeriod(84));
  await page.locator('[data-desktop-nav="comparison"]').click();
  const cards = page.locator('#cmp-summary-grid');
  const chart = page.locator('#cmpRaceChart');
  await expect(chart).toBeVisible();
  const measure = async () => page.evaluate(() => {
    const cards = document.querySelector('#cmp-summary-grid').getBoundingClientRect();
    const chart = document.querySelector('#cmpRaceChart').getBoundingClientRect();
    return { cardsBottom: cards.bottom, chartTop: chart.top, chartHeight: chart.height };
  });
  const normal = await measure();
  expect(normal.cardsBottom).toBeLessThan(normal.chartTop);
  expect(normal.chartHeight).toBeGreaterThanOrEqual(320);
  await chart.evaluate(el => { const instance = Chart.getChart(el); instance.stop(); instance.update('none'); });
  await page.screenshot({ path: info.outputPath('comparison.png') });
  await page.setViewportSize({ width: 1380, height: 1100 });
  await expect.poll(async () => (await measure()).chartHeight).toBeGreaterThan(normal.chartHeight);
});

test('heart-rate chart follows entered zones and does not invent a maximum', async ({ page }, info) => {
  await page.evaluate(() => {
    _usingSampleData = false;
    stravaActivities = [{ id: 198765, name: 'Test run', start_date: new Date().toISOString(), type: 'Run', sport_type: 'Run', elapsed_time: 40, average_heartrate: 145 }];
    workouts = []; hevyWorkouts = []; strongWorkouts = []; manualWorkouts = [];
    buildAllWorkouts(); showDashboard(); switchTab('workouts');
    openWorkoutDetail(_wlFiltered.findIndex(w => w.stravaId === 198765));
  });
  const root = page.locator('#wd-recording');
  await expect(root.locator('.wd-recording-status')).toContainText('Saved recording');
  const canvas = root.locator('canvas');
  const lineType = () => canvas.evaluate(el => typeof Chart.getChart(el).data.datasets[0].borderColor);
  expect(await lineType()).toBe('string');
  await page.getByLabel('Your maximum heart rate').fill('200');
  await expect(root.locator('.wd-zone-row')).toHaveCount(5);
  expect(await lineType()).toBe('function');
  await root.screenshot({ path: info.outputPath('heart-rate.png') });
  const stops = await canvas.evaluate(el => {
    const color = Chart.getChart(el).data.datasets[0].borderColor;
    const stops = [];
    color({ chart: { chartArea: { top: 0, bottom: 200 }, scales: { y: { getPixelForValue: v => 200 - v } }, ctx: { createLinearGradient: () => ({ addColorStop: (at, value) => stops.push([at, value]) }) } } });
    return stops;
  });
  expect(stops.map(pair => pair[1])).toEqual(['#ef4444','#ef4444','#f59e0b','#f59e0b','#10b981','#10b981','#3b82f6','#3b82f6','#94a3b8','#94a3b8']);
  await page.getByLabel('Your maximum heart rate').fill('');
  expect(await lineType()).toBe('string');
});
