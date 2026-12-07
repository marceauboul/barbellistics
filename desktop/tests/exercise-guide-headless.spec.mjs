import { test, expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

// A saved Hevy library: three bench sessions (heaviest in the middle), pull-ups, and an exercise with no guide.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const day = n => { const d = new Date(); d.setDate(d.getDate() - n); d.setHours(18, 0, 0, 0); return d.toISOString(); };
    const bench = sets => ({ name:'Bench Press', equipment:'Barbell', sets:sets.map(([weight, reps]) => ({ weight, reps, unit:'kg' })) });
    const rows = { hevy:[
      { _sourceId:'w1', date:day(30), dayName:'Push A', duration:3600, exercises:[bench([[80, 5], [85, 5], [90, 3]]),
        // Its guide has steps and tips but no drawings.
        { name:'Bent Over Row', equipment:'Barbell', sets:[{ weight:60, reps:8, unit:'kg' }] }] },
      { _sourceId:'w2', date:day(15), dayName:'Push B', duration:3600, exercises:[bench([[90, 5], [100, 3]])] },
      { _sourceId:'w3', date:day(2), dayName:'Push C', duration:3600, exercises:[bench([[85, 8], [95, 4]]),
        { name:'Pull Up', equipment:null, sets:[{ weight:0, reps:12, unit:'kg' }, { weight:0, reps:10, unit:'kg' }] },
        { name:'Kipping Pull Up', equipment:null, sets:[{ weight:0, reps:20, unit:'kg' }] }] },
    ] };
    window.__guidePages = [];
    const preferences = { onboarding_complete:true, unit_pref:'kg' };
    const noop = async () => ({});
    window.barbellisticsLocal = new Proxy({ platform:'darwin',
      getPreferences:async () => preferences, savePreferences:async value => Object.assign(preferences, value),
      loadWorkouts:async (source, { until } = {}) => until ? [] : structuredClone(rows[source] || []),
      getStandards:async () => ({ strength_standards:[], age_multipliers:[] }),
      getWindowState:async () => ({ platform:'darwin', focused:true, fullScreen:false, dark:false, appearance:'light' }),
      openGuidePage:async page => { window.__guidePages.push(page); },
      getAIStatus:async () => ({ configured:false }), getProviderStatus:async () => [], getUpdateStatus:async () => ({ phase:'idle' }),
      onWindowState:() => {}, onCommand:() => {}, onUpdateState:() => {} }, { get:(target, key) => target[key] || noop });
  });
  await page.setViewportSize({ width:1380, height:900 });
  await page.goto(pathToFileURL(resolve('desktop/ui/app.html')).href);
  await expect.poll(() => page.evaluate(() => _historyFullyLoaded)).toBe(true);
});

const openPushC = async page => {
  await page.locator('[data-desktop-nav="workouts"]').click();
  await page.locator('.workout-header').filter({ hasText:'Push C' }).first().click();
};
const cell = (page, name) => page.locator('#wd-content .ex-guide-cell').filter({ has:page.locator('.wd-ic-name', { hasText:new RegExp(`^${name}\\b`) }) });

test('each exercise in a workout has a Details button that opens history and technique inside the workout', async ({ page }) => {
  await openPushC(page);
  const toggles = page.locator('#wd-content .ex-guide-toggle');
  await expect(toggles).toHaveCount(3); // One per exercise: catches Set Breakdown markup changes.
  await expect(toggles.first()).toHaveText('Details');
  await expect(toggles.first()).toBeVisible();
  const bench = cell(page, 'Bench Press');
  const toggle = bench.locator('.ex-guide-toggle');
  const panel = bench.locator('.ex-guide-panel');
  await expect(panel).toBeHidden();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(panel).toBeVisible();
  await expect(page.locator('dialog[open]')).toHaveCount(0); // No popup: the panel lives in the workout view.
  // History: best e1RM is the 100 × 3 session (Epley 110), this workout's best is 95 × 4 (107.7).
  const tiles = panel.locator('.ex-guide-tile');
  await expect(tiles.first()).toContainText('Best e1RM');
  await expect(tiles.first()).toContainText('110');
  await expect(tiles.first()).toContainText('This workout: 107.7 (98%)');
  await expect(tiles.nth(1)).toContainText('100 kg × 3');
  await expect(tiles.nth(2)).toContainText('3');
  await expect(panel.locator('.ex-guide-trend circle')).toHaveCount(3);
  await expect(panel.locator('.ex-guide-trend-scale')).toContainText('110');
  await expect(panel.locator('.ex-guide-section').filter({ hasText:'Recent sessions' }).locator('tbody tr')).toHaveCount(3);
  // Technique: matched guide, steps, both drawings loaded from the bundle, attribution.
  await expect(panel.locator('.ex-guide-guide-title')).toHaveText('Bench Press: Barbell');
  await expect(panel.locator('.ex-guide-steps li').first()).toBeVisible();
  await expect.poll(() => panel.locator('.ex-guide-frames img').evaluateAll(imgs => imgs.map(img => img.complete && img.naturalWidth > 0))).toEqual([true, true]);
  await expect(panel.locator('.ex-guide-credit')).toContainText('Everkinetic');
  await panel.getByRole('button', { name:'CC BY-SA 4.0' }).click();
  expect(await page.evaluate(() => window.__guidePages)).toEqual(['license']);
  // Clicking the name also toggles; Escape still closes the workout view.
  await bench.locator('.wd-ic-name').click();
  await expect(panel).toBeHidden();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('Escape');
  await expect(page.locator('#wd-overlay')).not.toHaveClass(/open/);
});

test('bodyweight lifts show reps, unmatched lifts show history only, and a past session opens from the panel', async ({ page }) => {
  await openPushC(page);
  const pull = cell(page, 'Pull Up');
  await pull.locator('.ex-guide-toggle').focus();
  await page.keyboard.press('Enter');
  await expect(pull.locator('.ex-guide-tile').first()).toContainText('Most reps in a set');
  await expect(pull.locator('.ex-guide-tile').first()).toContainText('12');
  await expect(pull.locator('.ex-guide-guide-title')).toHaveText('Pull Ups');
  const kipping = cell(page, 'Kipping Pull Up');
  await kipping.locator('.ex-guide-toggle').click();
  await expect(kipping.locator('.ex-guide-none')).toHaveText('No technique guide for this exercise.');
  await expect(kipping.locator('.ex-guide-tile').first()).toContainText('20');
  await expect(pull.locator('.ex-guide-panel')).toBeVisible(); // Panels open independently.
  const bench = cell(page, 'Bench Press');
  await bench.locator('.ex-guide-toggle').click();
  await expect(bench.locator('.ex-guide-session.is-current')).toHaveCount(1); // This workout's row is not a link.
  await bench.locator('[data-ex-session="1"]').click(); // Newest first: the 100 kg session.
  await expect(page.locator('#wd-title')).toHaveText('Push B');
  await expect(page.locator('#wd-content .ex-guide-toggle')).toHaveCount(1);
});

test('Strength Progress shows the technique for the selected exercise', async ({ page }) => {
  await page.locator('[data-desktop-nav="progress"]').click();
  const card = page.locator('#progress-technique');
  await expect(card).toBeVisible();
  await expect(card.locator('.ex-guide-progress-title')).toHaveText('Bench Press: Barbell'); // Most logged exercise.
  await expect(card.locator('.ex-guide-steps li').first()).toBeVisible();
  await expect.poll(() => card.locator('.ex-guide-frames img').evaluateAll(imgs => imgs.every(img => img.complete && img.naturalWidth > 0))).toBe(true);
  // The card sits right under the stats, above the trend chart.
  expect(await card.evaluate(el => el.previousElementSibling?.id)).toBe('progress-stats');
  await page.evaluate(() => selectExercise(_comboExercises.find(e => e.key.startsWith('Pull Up')).key));
  await expect(card.locator('.ex-guide-progress-title')).toHaveText('Pull Ups');
  await page.evaluate(() => selectExercise(_comboExercises.find(e => e.key.startsWith('Kipping')).key));
  await expect(card.locator('.ex-guide-none')).toHaveText('No technique guide for this exercise.');
});

test('Strength Progress lists recent sessions with the change from the last one, PRs, and links to each workout', async ({ page }) => {
  await page.locator('[data-desktop-nav="progress"]').click();
  const card = page.locator('#progress-recent');
  await expect(card).toBeVisible();
  // Right under the trend chart.
  expect(await card.evaluate(el => el.previousElementSibling?.querySelector('#progressChart') != null)).toBe(true);
  await expect(card.locator('th').nth(4)).toHaveText('e1RM (kg)');
  await expect(card.locator('.ex-guide-recent-count')).toHaveText('3 sessions');
  const rows = card.locator('tbody tr');
  await expect(rows).toHaveCount(3);
  // Newest first. Push C fell short of Push B, Push B beat everything before it, Push A came first.
  await expect(rows.nth(0)).toContainText('Push C');
  await expect(rows.nth(0)).toContainText('85 kg × 8'); // Ties 95 × 4 on e1RM; the first logged wins, as in the exercise sheet.
  await expect(rows.nth(0).locator('.ex-guide-delta')).toHaveClass(/is-down/);
  await expect(rows.nth(1).locator('.local-race-pb')).toHaveText('PR');
  await expect(rows.nth(1).locator('.ex-guide-delta')).toHaveClass(/is-up/);
  await expect(rows.nth(2).locator('.ex-guide-delta')).toHaveText('First');
  await expect(card.locator('.local-race-pb')).toHaveCount(1);
  await expect(rows.nth(1).locator('td').nth(3)).toHaveText('8'); // 5 + 3 reps.
  await expect(card.locator('[data-ex-more]')).toHaveCount(0);
  // Bodyweight lifts rank by reps; another exercise starts its own list.
  await page.evaluate(() => selectExercise(_comboExercises.find(e => e.key.startsWith('Pull Up')).key));
  await expect(card.locator('th').nth(4)).toHaveText('Best set');
  await expect(rows).toHaveCount(1);
  await page.evaluate(() => selectExercise(_comboExercises.find(e => e.key.startsWith('Bench')).key));
  await rows.nth(1).locator('[data-ex-session]').click();
  await expect(page.locator('#wd-title')).toHaveText('Push B');
});

test('a guide without drawings keeps the text in place, and the card can be hidden', async ({ page }) => {
  await page.locator('[data-desktop-nav="progress"]').click();
  const card = page.locator('#progress-technique');
  await page.evaluate(() => selectExercise(_comboExercises.find(e => e.key.startsWith('Bent Over Row')).key));
  await expect(card.locator('.ex-guide-progress-title')).toHaveText('Bent Over Row with Barbell');
  const grid = card.locator('.ex-guide-progress-grid');
  await expect(grid).toHaveClass(/no-frames/);
  await expect(card.locator('.ex-guide-frames')).toHaveCount(0);
  // Steps fill the wider first column; tips sit beside them, not pushed into a drawing-sized column.
  const [how, tips] = await grid.locator(':scope > .ex-guide-how').evaluateAll(els => els.map(el => el.getBoundingClientRect()));
  expect(how.width).toBeGreaterThan(300);
  expect(tips.left).toBeGreaterThan(how.right);
  // Hide, then the choice holds for the next exercise and after a reload.
  const toggle = card.locator('.ex-guide-progress-toggle');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toHaveText('Show');
  await expect(card.locator('.ex-guide-progress-body')).toBeHidden();
  await page.evaluate(() => selectExercise(_comboExercises.find(e => e.key.startsWith('Bench')).key));
  await expect(card.locator('.ex-guide-progress-title')).toHaveText('Bench Press: Barbell');
  await expect(card.locator('.ex-guide-progress-body')).toBeHidden();
  await page.reload();
  await page.locator('[data-desktop-nav="progress"]').click();
  await expect(card.locator('.ex-guide-progress-toggle')).toHaveText('Show');
  await card.locator('.ex-guide-progress-toggle').click();
  await expect(card.locator('.ex-guide-steps li').first()).toBeVisible();
});

test('Sets per Session counts in whole sets', async ({ page }) => {
  await page.locator('[data-desktop-nav="progress"]').click();
  await expect.poll(() => page.evaluate(() => charts.sets?.scales?.y?.ticks?.length || 0)).toBeGreaterThan(1);
  expect(await page.evaluate(() => charts.sets.scales.y.ticks.every(tick => Number.isInteger(tick.value)))).toBe(true);
});

test('the panel fits a narrow window and follows the dark theme', async ({ page }) => {
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await page.setViewportSize({ width:460, height:860 });
  await openPushC(page);
  const bench = cell(page, 'Bench Press');
  await expect(bench.locator('.ex-guide-toggle')).toHaveText('Details');
  await bench.locator('.ex-guide-toggle').click();
  const panel = bench.locator('.ex-guide-panel');
  await expect(panel.locator('.ex-guide-guide-title')).toHaveText('Bench Press: Barbell');
  expect(await page.locator('#wd-content').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  expect(await panel.evaluate(el => el.getBoundingClientRect().right)).toBeLessThanOrEqual(460);
  expect(await panel.locator('.ex-guide-frames img').first().evaluate(img => getComputedStyle(img).filter)).toContain('invert');
});
