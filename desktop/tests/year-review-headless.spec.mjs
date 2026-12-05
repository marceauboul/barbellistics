import { test, expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

test.use({ timezoneId: 'America/Toronto' });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const noop = async () => ({});
    window.__saved = [];
    window.__saveMode = 'ok';
    window.barbellisticsLocal = new Proxy({ platform: 'darwin', getPreferences: async () => ({ onboarding_complete: true }), loadWorkouts: async () => [],
      getStandards: async () => ({ strength_standards: [], age_multipliers: [] }),
      getWindowState: async () => ({ platform: 'darwin', focused: true, fullScreen: false, dark: false, appearance: 'light' }),
      getAIStatus: async () => ({ configured: false }), getProviderStatus: async () => [],
      saveImage: async (name, bytes) => {
        if (window.__saveMode === 'fail') throw new Error('Disk is full.');
        if (window.__saveMode === 'cancel') return { canceled: true };
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        window.__saved.push({ name, size: bytes.length, signature: [...bytes.slice(0, 8)], width: view.getUint32(16), height: view.getUint32(20) });
        return { canceled: false, name: 'my-year.png' };
      },
      onCommand: callback => { window.__command = callback; },
      onWindowState: () => {}, onUpdateState: () => {} }, { get: (target, key) => target[key] || noop });
  });
  await page.goto(pathToFileURL(resolve('desktop/ui/app.html')).href);
  await expect.poll(() => page.evaluate(() => _historyFullyLoaded)).toBe(true);
  await page.getByRole('button', { name: 'Try sample data', exact: true }).click();
});

const year = () => new Date().getMonth() === 0 ? new Date().getFullYear() - 1 : new Date().getFullYear();

test('overview opens the year in review, which closes with Escape and returns focus', async ({ page }) => {
  const entry = page.getByRole('button', { name: `Your ${year()} in review` });
  await entry.click();
  const dialog = page.getByRole('dialog', { name: 'Year in review' });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('#yr-title')).toHaveText(String(year()));
  await expect(dialog.locator('.yr-cover-stats > div')).toHaveCount(4);
  await expect(dialog).toContainText('YOUR RHYTHM');
  await expect(dialog).toContainText('all-time best');
  await expect(dialog.locator('.yr-gains li').first()).toBeVisible();
  // Bodyweight lifts with added load never appear as a % gain.
  await expect(dialog.locator('.yr-gains')).not.toContainText('Pull Ups');
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(entry).toBeFocused();
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
});

test('the close button is clickable over the window drag area and buttons show hover', async ({ page }) => {
  const appRegion = selector => page.evaluate(sel => getComputedStyle(document.querySelector(sel)).getPropertyValue('-webkit-app-region'), selector);
  const entry = page.getByRole('button', { name: `Your ${year()} in review` });
  const restingEntry = await entry.evaluate(el => getComputedStyle(el).backgroundColor);
  await entry.hover();
  await expect.poll(() => entry.evaluate(el => getComputedStyle(el).backgroundColor)).not.toBe(restingEntry);
  await entry.click();
  const dialog = page.getByRole('dialog', { name: 'Year in review' });
  await expect(dialog).toBeVisible();
  // Electron gives drag regions priority over content drawn on top; the open popup must opt out.
  expect(await appRegion('#app-header')).toBe('drag');
  expect(await appRegion('#local-year-review')).toBe('no-drag');
  const close = dialog.getByRole('button', { name: 'Close year in review' });
  const restingClose = await close.evaluate(el => getComputedStyle(el).backgroundColor);
  await close.hover();
  await expect.poll(() => close.evaluate(el => getComputedStyle(el).backgroundColor)).not.toBe(restingClose);
  await close.click();
  await expect(dialog).toBeHidden();
  await expect(entry).toBeFocused();
  // Once closed, nothing covers the toolbar, so the window drags again.
  expect(await page.evaluate(() => [...document.querySelectorAll('body *')].filter(el => el.offsetParent !== null || getComputedStyle(el).position === 'fixed')
    .filter(el => getComputedStyle(el).getPropertyValue('-webkit-app-region') === 'no-drag' && getComputedStyle(el).display !== 'none')
    .filter(el => { const r = el.getBoundingClientRect(); return r.width >= innerWidth * 0.9 && r.height >= innerHeight * 0.9; }).length)).toBe(0);
});

test('the menu command opens the review and a gain opens its exact workout', async ({ page }) => {
  await page.evaluate(() => window.__command('year-review'));
  const dialog = page.getByRole('dialog', { name: 'Year in review' });
  await expect(dialog).toBeVisible();
  const best = await page.evaluate(() => {
    const model = BarbellisticsYearReview.build(allWorkouts, Number(document.getElementById('yr-title').textContent), {
      keyOf: analyticsExerciseKey, e1rm: calc1RM,
      isBodyweight: ex => /pull|chin|dip|push/i.test(ex.name) || Object.hasOwn(BW_MULTIPLIER, ex.name) });
    window.__expectedWorkout = model.gains[0].toWorkout;
    return model.gains[0].key;
  });
  await expect(dialog.locator('.yr-gains li').first()).toContainText(best);
  await dialog.locator('.yr-gains li').first().getByRole('button', { name: /Best session/ }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('#wd-overlay')).toHaveClass(/open/);
  expect(await page.evaluate(() => _wlFiltered[_wdCurrentIdx] === window.__expectedWorkout)).toBe(true);
});

test('both images save as PNGs through the desktop bridge and report cancel and failure', async ({ page }) => {
  await page.getByRole('button', { name: /in review$/ }).click();
  const group = page.getByRole('group', { name: 'Save image' });
  const summary = group.getByRole('button', { name: 'Summary' });
  const full = group.getByRole('button', { name: 'Full stats' });
  await summary.click();
  await expect(page.locator('#desktop-notice')).toContainText('Saved “my-year.png”');
  await expect.poll(() => page.evaluate(() => window.__saved.length)).toBe(1);
  await full.click();
  await expect.poll(() => page.evaluate(() => window.__saved.length)).toBe(2);
  const saved = await page.evaluate(() => window.__saved);
  expect(saved[0].name).toBe(`barbellistics-${year()}-in-review.png`);
  expect(saved[1].name).toBe(`barbellistics-${year()}-in-review-full.png`);
  for (const image of saved) {
    expect(image.signature).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(image.size).toBeGreaterThan(20000);
    expect(image.width).toBe(1080);
  }
  expect(saved[0].height).toBe(1350);
  // The full image carries every section, so it is far taller than the summary.
  expect(saved[1].height).toBeGreaterThan(2500);

  await page.evaluate(() => { window.__saveMode = 'fail'; });
  await full.click();
  await expect(page.locator('#desktop-notice')).toContainText('Could not save the image. Disk is full.');
  await expect(full).toBeEnabled();
  await expect(summary).toBeEnabled();
  await page.evaluate(() => { window.__saveMode = 'cancel'; });
  await summary.click();
  await expect(summary).toBeEnabled();
  expect(await page.evaluate(() => window.__saved.length)).toBe(2);
});

test('the review fits a narrow window and follows the dark theme', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 640 });
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await page.getByRole('button', { name: /in review$/ }).click();
  const sheet = page.locator('.yr-sheet');
  const overflow = await sheet.evaluate(el => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  expect(await page.locator('.yr-grid').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(1);
  const card = await page.locator('.yr-card').first().evaluate(el => getComputedStyle(el).backgroundColor);
  expect(card).not.toBe('rgb(255, 255, 255)');
});

test('strength progress marks every new all-time best and only for record metrics', async ({ page }) => {
  await page.evaluate(() => switchTab('progress'));
  await page.getByRole('button', { name: 'Squat, Barbell' }).click();
  const note = page.locator('#progress-records-note');
  await expect(note).toBeVisible();
  await expect(note).toContainText(/\d+ new all-time bests? in this range/);
  const radii = await page.evaluate(() => charts.progress.data.datasets[0].pointRadius);
  expect(radii.filter(r => r === 5).length).toBeGreaterThan(1);
  expect(radii.filter(r => r === 7)).toHaveLength(1);
  await page.locator('#progress-metric').selectOption('volume');
  await expect(note).toBeHidden();
  const volumeRadii = await page.evaluate(() => charts.progress.data.datasets[0].pointRadius);
  expect(volumeRadii.filter(r => r === 5)).toHaveLength(0);
});

test('period vs period shows a crosshair and the live gap with a percentage', async ({ page }) => {
  await page.evaluate(() => switchTab('comparison'));
  await expect.poll(() => page.evaluate(() => !!charts.cmpRace)).toBe(true);
  const lines = await page.evaluate(() => {
    const chart = charts.cmpRace;
    const i = 14;
    const items = [0, 1].map(datasetIndex => ({ datasetIndex, dataIndex: i, raw: chart.data.datasets[datasetIndex].data[i] }));
    return { enabled: chart.config.options.plugins.bbCrosshair.enabled, body: chart.config.options.plugins.tooltip.callbacks.afterBody(items) };
  });
  expect(lines.enabled).toBe(true);
  expect(lines.body.join('\n')).toMatch(/(▲|▼) [\d.,]+K? lb \([+−][\d.]+%\) (ahead of|behind) the previous period|level with the previous period/);
  expect(lines.body.join('\n')).toContain('Day 15 of 28');
});
