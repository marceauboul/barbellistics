import { test, expect, _electron as electron } from '@playwright/test';
import { dismissFirstRun } from './helpers/first-run.mjs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('../../', import.meta.url)));
let desktop, page, directory;
const errors = [];

test.beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'barbellistics-layout-'));
  desktop = await electron.launch({
    ...(process.env.BARBELLISTICS_TEST_EXECUTABLE ? { executablePath: process.env.BARBELLISTICS_TEST_EXECUTABLE, args: [] } : { args: [root] }),
    env: { ...process.env, BARBELLISTICS_TEST_DATA_DIR: directory },
  });
  page = await desktop.firstWindow();
  errors.length = 0;
  page.on('pageerror', error => errors.push(error.message));
  await expect(page.locator('.local-badge')).toHaveText('LOCAL · FREE');
  await expect.poll(() => page.evaluate(() => _historyFullyLoaded)).toBe(true);
  await dismissFirstRun(page);
  await expect(page.locator('#app-loading')).toBeHidden();
  await page.getByRole('button', { name: 'Try sample data', exact: true }).click();
  // Demo dates are fixed. Anchor the test clock to them so populated plots are
  // still exercised months later; a bounded period also renders Comparison.
  const latestWorkout = await page.evaluate(() => Math.max(...allWorkouts.map(workout => +workout.date)));
  await page.evaluate(() => Object.values(charts).forEach(chart => chart.stop()));
  // Freeze the date only. Chart.js needs real animation frames and timers to
  // resize after a native window change, including on slower CI machines.
  await page.clock.setFixedTime(new Date(latestWorkout + 86_400_000));
  // Weekly volume charts live on Volume & Frequency since Overview became the training story.
  await page.evaluate(() => { applyTheme('light'); setPeriod(84); switchTab('volume'); });
  expect(await page.evaluate(() => charts.weeklyVolume.data.datasets.some(dataset => dataset.data.some(value => value > 0)))).toBe(true);
});

test.afterEach(async () => {
  if (desktop) await desktop.close();
  await rm(directory, { recursive: true, force: true });
});

async function resize(width, height, zoom = 1) {
  await desktop.evaluate(({ BrowserWindow }, { width, height, zoom }) => {
    const window = BrowserWindow.getAllWindows()[0];
    window.setSize(width, height);
    window.webContents.setZoomFactor(zoom);
  }, { width, height, zoom });
}

async function expectFittingCharts(context) {
  // Measure real Chart.js canvases, including charts below the fold. Root overflow
  // alone misses off-screen content when the body's overflow-x is hidden.
  await expect.poll(() => page.evaluate(() => {
    const failures = [];
    const panel = document.querySelector('.tab-content.active');
    const content = document.querySelector('#dashboard');
    const bounds = content.getBoundingClientRect();
    const style = getComputedStyle(content);
    const left = bounds.left + parseFloat(style.paddingLeft);
    const right = bounds.right - parseFloat(style.paddingRight);
    for (const element of panel.querySelectorAll('.chart-card, canvas')) {
      const rect = element.getBoundingClientRect();
      if (!rect.width || !rect.height) continue;
      const label = element.id || element.className;
      if (rect.left < left - 1 || rect.right > right + 1) failures.push(`${label} outside panel`);
      if (element.tagName !== 'CANVAS') continue;
      const parent = element.parentElement.getBoundingClientRect();
      const chart = Chart.getChart(element);
      if (!chart || chart.width < 1 || chart.height < 1) failures.push(`${label} not rendered`);
      if (rect.width > parent.width + 1 || rect.height > parent.height + 1) failures.push(`${label} outside container`);
      // CSS scaling alone can hide an oversized canvas and blur or squash the plot.
      if (chart && Math.abs(chart.width - rect.width) > 1) failures.push(`${label} drawing width stale`);
    }
    const scrolling = document.scrollingElement;
    if (scrolling.scrollWidth > innerWidth + 1) failures.push('page wider than window');
    return failures;
  }), { message: context }).toEqual([]);
}

test('all desktop pages keep real charts inside the panel through resizing and zoom', async ({}, info) => {
  test.setTimeout(120_000);
  for (const [width, height, zoom] of [[1440, 950, 1], [1180, 800, 1], [780, 680, 1], [780, 680, 1.25], [1440, 950, 1]]) {
    await resize(width, height, zoom);
    for (const tab of ['overview', 'trainingload', 'volume', 'progress', 'standards', 'crossfit', 'endurance', 'cardio', 'comparison', 'workouts', 'prs', 'settings']) {
      await page.locator(`[data-desktop-nav="${tab}"]`).click();
      await expect(page.locator(`#tab-${tab}`)).toBeVisible();
      await expectFittingCharts(`${tab}, ${width}px window, ${zoom}× zoom`);
    }
  }
  await page.locator('[data-desktop-nav="volume"]').click();
  // Resize while the plots remain visible; tab navigation must not be needed to fix them.
  await resize(1000, 800);
  await expectFittingCharts('visible Volume charts after shrinking');
  await page.getByRole('button', { name: 'Hide sidebar', exact: true }).click();
  await expectFittingCharts('sidebar hidden');
  await resize(1440, 950);
  await expectFittingCharts('visible Volume charts after growing');
  await page.getByRole('button', { name: 'Show sidebar', exact: true }).click();
  await expectFittingCharts('sidebar restored');
  await page.locator('#mevMrvChart').evaluate(canvas => {
    // Finish the entrance animations for a deterministic populated screenshot.
    Object.values(charts).forEach(chart => { chart.stop(); chart.update('none'); });
    canvas.closest('.charts-row').scrollIntoView({ block: 'start' });
    scrollBy(0, -84);
  });
  await page.screenshot({ path: info.outputPath('volume-charts.png') });
  await page.locator('[data-desktop-nav="cardio"]').click();
  await expectFittingCharts('Hybrid Balance final layout');
  await page.evaluate(() => { Object.values(charts).forEach(chart => { chart.stop(); chart.update('none'); }); scrollTo(0, 0); });
  await page.screenshot({ path: info.outputPath('athlete-navigation.png') });
  expect(errors).toEqual([]);
});

test('chart height grows with the window and stays within its limits', async () => {
  for (const tab of ['trainingload', 'volume', 'progress', 'crossfit', 'endurance', 'cardio']) {
    // Emulate the viewport here: hosted Mac runners may have a screen smaller
    // than the requested window, even though CSS can support larger windows.
    await page.setViewportSize({ width: 1440, height: 680 });
    await page.locator(`[data-desktop-nav="${tab}"]`).click();
    const chart = page.locator(`#tab-${tab} .chart-wrap:visible`).first();
    const small = await chart.evaluate(el => el.getBoundingClientRect().height);
    await page.setViewportSize({ width: 1440, height: 1100 });
    await expect.poll(() => chart.evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThan(small);
    const large = await chart.evaluate(el => el.getBoundingClientRect().height);
    expect(small).toBeGreaterThanOrEqual(220);
    expect(large).toBeLessThanOrEqual(400);
    await expectFittingCharts(`${tab} after height change`);
  }
  await page.locator('[data-desktop-nav="comparison"]').click();
  const comparison = page.locator('#cmpRaceChart').locator('..');
  expect(await comparison.evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(320);
});

test('keyboard focus remains fully visible within the scrolling sidebar', async ({}, info) => {
  await resize(780, 680);
  await page.locator('[data-desktop-nav="overview"]').focus();
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('ArrowDown');
    const clipped = await page.evaluate(() => {
      const item = document.activeElement;
      if (!item.matches('.desktop-nav-item:focus-visible')) return ['keyboard focus ring missing'];
      const style = getComputedStyle(item);
      const extension = Math.max(0, parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset));
      const rect = item.getBoundingClientRect();
      const failures = [];
      for (let parent = item.parentElement; parent; parent = parent.parentElement) {
        const css = getComputedStyle(parent);
        const bounds = parent.getBoundingClientRect();
        if (css.overflowX !== 'visible' && (rect.left - extension < bounds.left - 1 || rect.right + extension > bounds.right + 1)) failures.push('horizontal focus clipping');
        if (css.overflowY !== 'visible' && (rect.top - extension < bounds.top - 1 || rect.bottom + extension > bounds.bottom + 1)) failures.push('vertical focus clipping');
      }
      return failures;
    });
    expect(clipped).toEqual([]);
  }
  await page.locator('[data-desktop-nav="volume"]').focus();
  await page.keyboard.press('Enter');
  await page.screenshot({ path: info.outputPath('sidebar-focus.png') });
  expect(errors).toEqual([]);
});
