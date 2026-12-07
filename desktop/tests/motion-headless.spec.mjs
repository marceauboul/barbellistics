import { test, expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

// KPI motion and the shared chart finish (js/local-motion.js).
const appUrl = pathToFileURL(resolve('desktop/ui/app.html')).href;
test.use({ timezoneId: 'America/Toronto' });

async function openSample(page, { reducedMotion = 'no-preference' } = {}) {
  await page.emulateMedia({ reducedMotion });
  await page.addInitScript(() => {
    const preferences = { onboarding_complete: true };
    const noop = async () => ({});
    window.barbellisticsLocal = new Proxy({
      platform: 'darwin',
      getPreferences: async () => preferences,
      savePreferences: async value => Object.assign(preferences, value),
      loadWorkouts: async () => [],
      getStandards: async () => ({ strength_standards: [], age_multipliers: [] }),
      getWindowState: async () => ({ platform: 'darwin', focused: true, fullScreen: false, reducedTransparency: false, dark: false, appearance: 'light' }),
      getAIStatus: async () => ({ configured: false }),
      getProviderStatus: async () => [],
      getUpdateStatus: async () => ({ phase: 'idle', version: '0.2.3', automatic: false }),
      onWindowState: () => {}, onCommand: () => {}, onUpdateState: () => {},
    }, { get: (target, key) => target[key] || noop });
  });
  await page.goto(appUrl);
  await expect.poll(() => page.evaluate(() => _historyFullyLoaded)).toBe(true);
  await page.getByRole('button', { name: 'Try sample data', exact: true }).click();
}

test('KPI digits roll in once, keep their real text, and settle back to plain text', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  await openSample(page);
  const sessions = page.locator('.athlete-overview-metrics article').first().locator('strong');
  await expect(page.locator('.kpi-roll').first()).toBeAttached();
  const rolling = await sessions.textContent();
  expect(rolling).toMatch(/^\d+$/);
  // The Active Days ring is an LED display, with the number kept for assistive tech.
  const hero = page.locator('.glance-orbit-inner > strong');
  await expect(hero.locator('.kpi-sr')).toHaveText(/^\d+$/);
  await expect(hero.locator('svg.kpi-segment-digit')).toHaveCount((await hero.locator('.kpi-sr').textContent()).length);
  await expect(page.locator('.kpi-roll')).toHaveCount(0, { timeout: 5000 });
  await expect(sessions).toHaveText(rolling);
  await expect(hero).toHaveClass(/is-lit/);
  // Coming back to a tab with the same values does not roll again.
  await page.locator('[data-desktop-nav="volume"]').click();
  await expect(page.locator('.kpi-roll')).toHaveCount(0, { timeout: 5000 });
  await page.locator('[data-desktop-nav="overview"]').click();
  await page.locator('[data-desktop-nav="volume"]').click();
  await expect(page.locator('#tab-volume .stat-card .value').first()).toBeVisible();
  expect(await page.locator('.kpi-roll').count()).toBe(0);
  expect(errors).toEqual([]);
});

test('scoreboard tiles: bundled number font, quiet units, delta chips and label icons without changing text', async ({ page }) => {
  await openSample(page);
  const days = page.locator('.athlete-overview-metrics article').nth(1);
  await expect(page.locator('.kpi-roll')).toHaveCount(0, { timeout: 5000 });
  expect(await page.evaluate(() => document.fonts.check('700 32px "Big Shoulders Display"'))).toBe(true);
  expect(await days.locator('strong').evaluate(el => getComputedStyle(el).fontFamily)).toContain('Big Shoulders Display');
  await expect(days.locator('.kpi-icon')).toHaveCount(1);
  const delta = days.locator('small');
  const deltaText = await delta.textContent();
  expect(deltaText).toMatch(/^[+-]?\d+ vs previous period$/);
  await expect(delta.locator('.kpi-delta')).toHaveCount(1);
  await expect(delta.locator('.kpi-delta')).toHaveClass(deltaText.startsWith('+') ? /is-up/ : deltaText.startsWith('-') ? /is-down/ : /is-flat/);
  const time = page.locator('.athlete-overview-metrics article').nth(2).locator('strong');
  await expect(time.locator('.kpi-unit')).toHaveText(/hr/);
  await expect(time).toHaveText(/^~?\d+ hr$/);
});

test('scoreboard tiles and the LED digits follow the color palette chosen in Settings', async ({ page }) => {
  await openSample(page);
  await expect(page.locator('.kpi-roll')).toHaveCount(0, { timeout: 5000 });
  const ink = () => page.evaluate(() => ({
    tile: getComputedStyle(document.querySelector('.athlete-overview-metrics article > strong')).color,
    led: getComputedStyle(document.querySelector('.glance-orbit-inner > strong rect')).fill,
  }));
  const inks = {};
  for (const palette of ['orange', 'ocean', 'forest', 'plum']) {
    await page.evaluate(value => { document.documentElement.dataset.accent = value; }, palette);
    inks[palette] = await ink();
    expect(inks[palette].led).toBe(inks[palette].tile);
  }
  expect(inks.orange.tile).toBe('rgb(255, 194, 154)');
  expect(new Set(Object.values(inks).map(value => value.tile)).size).toBe(4);
});

test('charts share one finish: no index gridlines, dashed value gridlines, rounded bars', async ({ page }) => {
  await openSample(page);
  await page.locator('[data-desktop-nav="volume"]').click();
  await expect(page.locator('#freqChart')).toBeVisible();
  const finish = await page.evaluate(() => {
    const chart = Chart.getChart('freqChart');
    return { xGrid: chart.options.scales.x.grid.display, yDash: chart.options.scales.y.border.dash, radius: chart.data.datasets[0].borderRadius };
  });
  expect(finish).toEqual({ xGrid: false, yDash: [3, 4], radius: 6 });
});

test('charts use the muted desktop palette, and sport tabs animate with the same engine', async ({ page }) => {
  await openSample(page);
  const palette = await page.evaluate(() => ({ back: MUSCLE_COLORS.Back, series: CHART_COLORS[1] }));
  expect(palette.back).toBe('#5a8ec4');
  expect(palette.series).toBe('#5a8ec4');
  await page.locator('[data-desktop-nav="volume"]').click();
  await expect(page.locator('#topExChart')).toBeVisible();
  expect(await page.evaluate(() => typeof Chart.getChart('topExChart').data.datasets[0].backgroundColor)).toBe('function');
  await page.locator('[data-desktop-nav="crossfit"]').click();
  await expect(page.locator('#sport-balance-chart')).toBeVisible();
  expect(await page.evaluate(() => Chart.getChart('sport-balance-chart').options.animation !== false)).toBe(true);
});

test('nothing moves when the system asks to reduce motion', async ({ page }) => {
  await openSample(page, { reducedMotion: 'reduce' });
  await expect(page.locator('.glance-orbit-inner > strong')).toHaveClass(/is-lit/);
  expect(await page.locator('.kpi-roll').count()).toBe(0);
  await expect(page.locator('.glance-orbit')).not.toHaveClass(/kpi-orbit-enter/);
  expect(await page.evaluate(() => Chart.defaults.animation.duration)).toBe(0);
});
