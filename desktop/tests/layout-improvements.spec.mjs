import { test, expect, _electron as electron } from '@playwright/test';
import { dismissFirstRun } from './helpers/first-run.mjs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

test('desktop layouts expand and remain usable when the window narrows', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'barbellistics-layout-'));
  const root = resolve(fileURLToPath(new URL('../../', import.meta.url)));
  let app;
  try {
    app = await electron.launch({ args: [root], env: { ...process.env, BARBELLISTICS_TEST_DATA_DIR: directory } });
    const page = await app.firstWindow();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(page.locator('.local-badge')).toHaveText('LOCAL · FREE');
    await expect.poll(() => page.evaluate(() => _historyFullyLoaded)).toBe(true);
    await dismissFirstRun(page);
    await page.getByRole('button', { name: 'Try sample data', exact: true }).click();
    await page.setViewportSize({ width: 1920, height: 1080 });
    const overview = await page.evaluate(() => {
      const metrics = [...document.querySelectorAll('#stats-grid > *')].filter(el => getComputedStyle(el).display !== 'none').map(el => el.getBoundingClientRect().top);
      return { metrics, next: document.querySelector('#stats-grid').nextElementSibling.className };
    });
    expect(new Set(overview.metrics).size).toBe(1);
    expect(overview.next).toContain('cal-outer');
    const surface = el => { const css = getComputedStyle(el); return [css.borderRadius, css.backgroundImage]; };
    const overviewSurface = await page.locator('#stats-grid .stat-card').first().evaluate(surface);
    await page.evaluate(() => switchTab('workouts'));
    await expect(page.locator('#desktop-toolbar-title')).toBeVisible();
    await expect(page.locator('#desktop-toolbar-title')).toHaveText('All Workouts');
    await expect(page.getByText('Everything, on your computer')).toHaveCount(0);
    await expect(page.locator('#desktop-page-subtitle')).toHaveCount(0);
    // All Workouts summarises the period in one compact strip so the list starts high.
    const strip = page.locator('#workouts-stats');
    await expect(strip.locator('.wk-sum-item')).toHaveCount(6);
    await expect(strip).toContainText('top exercise');
    expect(await strip.evaluate(el => el.getBoundingClientRect().height)).toBeLessThan(90);
    expect(await strip.evaluate(surface)).toEqual(overviewSurface);
    for (const width of [1440, 1920]) {
      await page.setViewportSize({ width, height: 1080 });
      const positions = await page.evaluate(() => ['#workout-review-filter', '.search-field', '.sort-group'].map(selector => document.querySelector(selector).getBoundingClientRect()));
      expect(Math.max(...positions.map(rect => rect.top)) - Math.min(...positions.map(rect => rect.top))).toBeLessThan(8);
      expect(positions[1].width).toBeGreaterThanOrEqual(130);
    }
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.evaluate(() => switchTab('comparison'));
    await expect(page.locator('#cmp-period-section .cmp-section-title')).toBeHidden();
    const tall = await page.locator('#cmpRaceChart').evaluate(el => el.parentElement.clientHeight);
    expect(tall).toBeGreaterThanOrEqual(300);
    expect(tall).toBeGreaterThan(520);
    await page.evaluate(() => switchTab('settings'));
    await expect(page.locator('.settings-page-heading')).toBeHidden();
    expect(await page.locator('.settings-content').evaluate(el => el.clientWidth)).toBeGreaterThan(1000);
    for (const width of [800, 1200, 1920]) {
      await page.setViewportSize({ width, height: 850 });
      await page.evaluate(() => switchTab('overview'));
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    }
  } finally {
    if (app) await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('workout details keep navigation compact and show each recorded set', async ({}, info) => {
  const directory = await mkdtemp(join(tmpdir(), 'barbellistics-detail-layout-'));
  const root = resolve(fileURLToPath(new URL('../../', import.meta.url)));
  let app;
  try {
    app = await electron.launch({ args: [root], env: { ...process.env, BARBELLISTICS_TEST_DATA_DIR: directory } });
    const page = await app.firstWindow();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(page.locator('.local-badge')).toHaveText('LOCAL · FREE');
    await expect.poll(() => page.evaluate(() => _historyFullyLoaded)).toBe(true);
    await dismissFirstRun(page);
    await page.getByRole('button', { name: 'Try sample data', exact: true }).click();
    await page.setViewportSize({ width: 1440, height: 900 });
    const sets = await page.evaluate(() => {
      setPeriod(null); switchTab('workouts');
      const index = _wlFiltered.findIndex(workout => workout.exercises?.length);
      const count = _wlFiltered[index].exercises.reduce((sum, exercise) => sum + exercise.sets.length, 0);
      openWorkoutDetail(index);
      return count;
    });
    await expect(page.locator('#wd-overlay')).toHaveClass(/open/);
    await expect(page.locator('.wd-intensity-cell .set-chip')).toHaveCount(sets);
    await expect(page.locator('.wd-intensity-cell').first().locator('.wd-set-index').first()).toHaveText('Set 1');
    expect(await page.locator('.wd-header').evaluate(el => el.getBoundingClientRect().height)).toBeLessThan(90);
    // Workout content comes first; session effort is a compact line that expands.
    const order = await page.evaluate(() => {
      const content = document.getElementById('wd-content');
      const effort = content.querySelector('.wd-effort-card');
      const sets = content.querySelector('.wd-intensity-grid');
      return Boolean(effort && sets && (sets.compareDocumentPosition(effort) & Node.DOCUMENT_POSITION_FOLLOWING));
    });
    expect(order).toBe(true);
    await expect(page.locator('.wd-effort-formula summary')).toBeHidden();
    await page.locator('.wd-effort-summary').click();
    await expect(page.locator('.wd-effort-formula summary')).toBeVisible();
    await page.screenshot({ path: info.outputPath('workout-summary.png') });
    await page.locator('.wd-intensity-grid').scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath('set-breakdown.png') });
    for (const width of [780, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.locator('#wd-overlay').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    }
  } finally {
    if (app) await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});
