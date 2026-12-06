import { test, expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

// CrossFit and Hyrox tabs (js/local-sports.js) against a mock library whose session titles
// name Fran, Murph and a HYROX race. Nothing may be saved without a click.

const appUrl = pathToFileURL(resolve('desktop/ui/app.html')).href;
const daysAgo = n => new Date(Date.now() - n * 86400000).toISOString().replace(/T.*/, 'T17:00:00.000Z');
const session = (id, name, days, seconds, sport = 'Crossfit') => ({ id, _sourceId: String(id), name, type: 'Workout', sport_type: sport,
  start_date: daysAgo(days), date: daysAgo(days), elapsed_time: seconds, moving_time: seconds, distance: 0, average_heartrate: 150 });
const LIBRARY = [
  session(101, 'Fran 4:10 WOD', 40, 1500),
  session(102, 'First Murph no vest 61min40', 70, 4200),
  session(103, 'HYROX Doubles Mixed 1:12:30', 20, 4500, 'Run'),
  session(104, 'Hyrox simulation', 10, 3000, 'Run'),
];

async function open(page, { library = LIBRARY, preferences = {} } = {}) {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(({ library, preferences }) => {
    const prefs = { onboarding_complete: true, ...preferences };
    window.__prefs = () => JSON.parse(JSON.stringify(prefs));
    const noop = async () => ({});
    window.barbellisticsLocal = new Proxy({
      platform: 'darwin',
      getPreferences: async () => JSON.parse(JSON.stringify(prefs)),
      savePreferences: async value => { Object.assign(prefs, JSON.parse(JSON.stringify(value))); return { ok: true }; },
      loadWorkouts: async source => source === 'strava' ? library : [],
      getStandards: async () => ({ strength_standards: [], age_multipliers: [] }),
      getWindowState: async () => ({ platform: 'darwin', focused: true, fullScreen: false, dark: false, appearance: 'light' }),
      getAIStatus: async () => ({ configured: false }),
      getProviderStatus: async () => [],
      getUpdateStatus: async () => ({ phase: 'idle' }),
      onWindowState: () => {}, onCommand: () => {}, onUpdateState: () => {},
    }, { get: (target, key) => target[key] || noop });
  }, { library, preferences });
  await page.setViewportSize({ width: 1380, height: 940 });
  await page.goto(appUrl);
  await expect.poll(() => page.evaluate(() => _historyFullyLoaded)).toBe(true);
  return errors;
}
const nav = (page, name) => page.locator(`[data-desktop-nav="${name}"]`);
const saved = page => page.evaluate(() => window.__prefs().sport_results?.results || []);
async function choose(page, selector, value) {
  await page.evaluate(([selector, value]) => {
    const select = document.querySelector(selector);
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }, [selector, value]);
}

test('Auto shows each tab from the library, and Settings can hide or show it', async ({ page }) => {
  const errors = await open(page);
  await expect(nav(page, 'crossfit')).toBeVisible();
  await expect(nav(page, 'hyrox')).toBeVisible();
  await page.evaluate(() => switchTab('settings'));
  await expect(page.locator('#settings-sports')).toBeVisible();
  await choose(page, '#settings-crossfit-tab', 'off');
  await expect(nav(page, 'crossfit')).toBeHidden();
  await expect(page.locator('#settings-sports-state')).toHaveText('Saved ✓');
  expect(await page.evaluate(() => window.__prefs().crossfit_tab)).toBe('off');
  await choose(page, '#settings-hyrox-division', 'doubles_mixed');
  expect(await page.evaluate(() => window.__prefs().hyrox_division)).toBe('doubles_mixed');
  expect(await saved(page)).toEqual([]); // Changing settings saves no result.
  expect(errors).toEqual([]);
});

test('An empty library hides both tabs on Auto, and the sample library cannot record', async ({ page }) => {
  const errors = await open(page, { library: [], preferences: { crossfit_tab: 'on', hyrox_tab: 'auto' } });
  await expect(nav(page, 'hyrox')).toBeHidden();
  await page.getByRole('button', { name: 'Try sample data', exact: true }).click();
  await nav(page, 'crossfit').click();
  const record = page.locator('#sport-crossfit-board [data-action="record-crossfit"]');
  await expect(record).toBeDisabled();
  await expect(record).toHaveAttribute('title', 'Return to your data to record results');
  await expect(page.locator('#sport-crossfit .sport-suggestion')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('CrossFit: save a suggestion, record a PR, open the benchmark', async ({ page }) => {
  const errors = await open(page);
  await nav(page, 'crossfit').click();
  const fran = page.locator('.sport-suggestion[data-workout="fran"]');
  await expect(fran).toContainText('4:10');
  expect(await saved(page)).toEqual([]); // Suggestions alone save nothing.

  await fran.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(fran).toHaveCount(0);
  const results = await saved(page);
  expect(results).toHaveLength(1);
  expect(results[0]).toMatchObject({ kind: 'crossfit', workout: 'fran', score: { seconds: 250 }, rx: 'rx', session: 'strava:101' });
  const row = page.locator('#sport-board-rows tr', { has: page.locator('[data-benchmark="fran"]') });
  await expect(row).toContainText('4:10');

  // Murph's title says "no vest", so it saves in one click as the no-vest standard.
  const murph = page.locator('.sport-suggestion[data-workout="murph"]');
  await expect(murph).toContainText('No vest');
  await murph.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(async () => (await saved(page)).find(r => r.workout === 'murph')).toMatchObject({ score: { seconds: 3700 }, vest: false });

  // A second Fran: validation first, then live PR feedback.
  await page.locator('#sport-crossfit-board [data-action="record-crossfit"]').click();
  const sheet = page.getByRole('dialog', { name: 'Record a benchmark result' });
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(sheet.locator('#sport-error')).toContainText('Enter the time');
  await expect(sheet.locator('#sport-time')).toHaveAttribute('aria-invalid', 'true');
  await sheet.locator('#sport-time').fill('3:59');
  await expect(sheet.locator('#sport-feedback')).toHaveText('Saves as 3:59 · PR, 0:11 faster than your best (4:10)');
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(row).toContainText('0:11 faster');
  await expect(row).toContainText('Advanced'); // 3:59 is in the advanced band.

  await row.locator('[data-benchmark="fran"]').click();
  const detail = page.getByRole('dialog', { name: 'Fran' });
  await expect(detail).toContainText('thruster');
  await expect(detail.locator('#sport-attempts-chart')).toBeVisible();
  await expect(detail.locator('tbody tr')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await expect(detail).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('CrossFit: a dismissed suggestion stays dismissed and can be undone', async ({ page }) => {
  const errors = await open(page);
  await nav(page, 'crossfit').click();
  await page.locator('.sport-suggestion[data-workout="fran"]').getByRole('button', { name: 'Dismiss' }).click();
  await expect(page.locator('.sport-suggestion[data-workout="fran"]')).toHaveCount(0);
  expect(await page.evaluate(() => window.__prefs().sport_results.dismissed)).toEqual(['strava:101#fran']);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.sport-suggestion[data-workout="fran"]')).toHaveCount(1);
  expect(await page.evaluate(() => window.__prefs().sport_results.dismissed)).toEqual([]);
  expect(errors).toEqual([]);
});

test('Hyrox: save the race from its title, compare with the median, validate a typed time', async ({ page }) => {
  const errors = await open(page);
  await nav(page, 'hyrox').click();
  const suggestions = page.locator('#sport-hyrox .sport-suggestion');
  await expect(suggestions).toHaveCount(1); // The simulation is not a race.
  await expect(suggestions).toContainText('Doubles Mixed');
  await suggestions.getByRole('button', { name: 'Save', exact: true }).click();
  const races = page.locator('#sport-hyrox .sport-table').first();
  await expect(races).toContainText('1:12:30');
  await expect(races).toContainText('10:35 under typical'); // Doubles Mixed median 1:23:05 (no age groups for doubles).
  expect(await saved(page)).toMatchObject([{ kind: 'hyrox', division: 'doubles_mixed', score: { seconds: 4350 }, session: 'strava:103' }]);

  await page.locator('#sport-hyrox [data-action="record-hyrox"]').click();
  const sheet = page.getByRole('dialog', { name: 'Record a HYROX race' });
  await sheet.locator('#sport-time').fill('12:30');
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(sheet.locator('#sport-error')).toContainText('between 30 minutes and 5 hours');
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(sheet).toHaveCount(0);
  expect(await saved(page)).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('Both tabs fit narrow windows and dark mode', async ({ page }) => {
  const errors = await open(page, { preferences: { sport_results: { version: 1, dismissed: [], results: [
    { id: '00000000-0000-4000-8000-000000000001', kind: 'crossfit', workout: 'fran', date: '2026-01-10', score: { seconds: 250 }, rx: 'rx' },
    { id: '00000000-0000-4000-8000-000000000002', kind: 'hyrox', division: 'open_men', date: '2026-02-10', score: { seconds: 4800 } },
  ] } } });
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const name of ['hiit', 'crossfit', 'hyrox']) {
      await nav(page, name).click();
      for (const width of [1380, 800]) {
        await page.setViewportSize({ width, height: 900 });
        const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1
          ? [...document.querySelectorAll('.tab-content.active *')].filter(el => el.getBoundingClientRect().right > innerWidth + 1).slice(0, 6).map(el => `${el.tagName}.${el.className}#${el.id} ${Math.round(el.getBoundingClientRect().right)}`) : []);
        expect(wide, `${name} ${scheme} ${width}`).toEqual([]);
      }
      await page.setViewportSize({ width: 1380, height: 900 });
    }
  }
  expect(errors).toEqual([]);
});

test('HIIT has its own tab with the HIIT charts; CrossFit keeps its own cards and the benchmark board last', async ({ page }) => {
  const errors = await open(page);
  await nav(page, 'hiit').click();
  await expect(page.locator('#tab-hiit')).toHaveClass(/active/);
  await expect(page.locator('#tab-hiit #crossfit-section')).toBeVisible();
  await expect(page.locator('#desktop-toolbar-title')).toHaveText('HIIT');
  await nav(page, 'crossfit').click();
  await expect(page.locator('#tab-crossfit #crossfit-section')).toHaveCount(0);
  for (const title of ['Training balance', 'Movement coverage', 'Strength levels'])
    await expect(page.locator('#sport-crossfit h3', { hasText: title })).toBeVisible();
  const order = await page.evaluate(() => {
    const tab = document.getElementById('tab-crossfit');
    const top = el => el.getBoundingClientRect().top;
    const cards = [...tab.querySelectorAll('.chart-card')].filter(el => el.getClientRects().length);
    return { boardLast: cards.at(-1)?.classList.contains('sport-board'), boardBelowCards: top(document.getElementById('sport-crossfit-board')) > top(document.getElementById('sport-crossfit')) };
  });
  expect(order).toEqual({ boardLast: true, boardBelowCards: true });
  // The split bar replaces three separate meters.
  await expect(page.locator('#sport-crossfit .sport-split-bar')).toBeVisible();
  // A week square opens that week's sessions in the workout detail.
  const run = page.locator('#sport-crossfit .sport-coverage-list li', { hasText: 'Run' }).first();
  await run.locator('.sport-cell').first().click();
  await expect(page.locator('#wd-overlay')).toBeVisible();
  await page.keyboard.press('Escape');
  // No bodyweight yet: the card says so and opens Settings.
  await page.locator('#sport-crossfit [data-action="open-settings"]').click();
  await expect(page.locator('#tab-settings')).toHaveClass(/active/);
  expect(errors).toEqual([]);
});

test('Hyrox: station coverage, running and strength, and race splits from the race detail', async ({ page }) => {
  const errors = await open(page);
  await nav(page, 'hyrox').click();
  for (const title of ['Station coverage', 'Running and strength', 'Compromised runs'])
    await expect(page.locator('#sport-hyrox h3', { hasText: title })).toBeVisible();
  await expect(page.locator('#sport-runstrength-chart')).toBeVisible();
  await page.locator('#sport-hyrox .sport-suggestion').getByRole('button', { name: 'Save', exact: true }).click();
  await page.locator('#sport-hyrox [data-race]').click();
  const detail = page.getByRole('dialog', { name: /^HYROX race/ });
  await expect(detail).toContainText('No splits yet');
  await detail.getByRole('button', { name: 'Add splits' }).click();
  const sheet = page.getByRole('dialog', { name: 'Edit result' });
  await expect(sheet.locator('#sport-run-0')).toBeFocused();
  // Partial splits are refused with a clear message.
  await sheet.locator('#sport-run-0').fill('4:40');
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet.locator('#sport-error')).toContainText('Enter all 8 runs and 8 stations');
  const stations = ['4:00', '3:20', '4:10', '3:50', '4:20', '2:00', '4:00', '5:00'];
  for (let i = 0; i < 8; i++) {
    await sheet.locator(`#sport-run-${i}`).fill(i === 6 ? '5:20' : '4:40');
    await sheet.locator(`#sport-station-${i}`).fill(stations[i]);
  }
  await sheet.locator('#sport-roxzone').fill('20:00'); // Too long: more than the finish time.
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet.locator('#sport-error')).toContainText('more than the finish time');
  await sheet.locator('#sport-roxzone').fill('4:00');
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect(sheet).toHaveCount(0);
  const race = (await saved(page))[0];
  expect(race.splits).toEqual({ runs: [280, 280, 280, 280, 280, 280, 320, 280], stations: [240, 200, 250, 230, 260, 120, 240, 300], roxzone: 240 });
  await expect(page.locator('#sport-hyrox .sport-table').first()).toContainText('Splits saved');

  await page.locator('#sport-hyrox [data-race]').click();
  const analysis = page.getByRole('dialog', { name: /^HYROX race/ });
  await expect(analysis).toContainText('slowest run 7 (5:20)');
  await expect(analysis).toContainText('Runs 5–8 averaged 0:10 slower than runs 1–4.');
  await expect(analysis.locator('#sport-runs-chart')).toBeVisible();
  // One row per lap: the run, then the station it leads into.
  const lap7 = analysis.locator('.sport-splits-table tbody tr').nth(6);
  await expect(lap7).toContainText('5:20');
  await expect(lap7).toContainText('Sandbag lunges');
  await expect(lap7).toContainText('4:00');
  await expect(analysis.locator('.sport-splits-table tr.is-total')).toHaveCount(3);
  await expect(analysis).toContainText("Reference splits are published for men's and women's singles only.");
  await page.keyboard.press('Escape');
  await expect(analysis).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Hyrox reference times follow the profile sex and age', async ({ page }) => {
  const errors = await open(page, { preferences: { sex: 'male', age: 37, sport_results: { version: 1, dismissed: [], results: [
    { id: '00000000-0000-4000-8000-000000000002', kind: 'hyrox', division: 'open_men', date: '2026-02-10', score: { seconds: 4800 } }] } } });
  await nav(page, 'hyrox').click();
  const reference = page.locator('#sport-hyrox section', { has: page.locator('#sport-reference-title') });
  await expect(reference).toContainText('Open division, men 35–39');
  await expect(reference.locator('.sport-range-figures')).toContainText('1:27:23');
  await expect(reference.locator('.sport-range-you')).toContainText('Faster than typical');
  await expect(reference).not.toContainText('Women');
  const races = page.locator('#sport-hyrox .sport-table').first();
  await expect(races).toContainText('7:23 under typical'); // Men 35–39 typical 1:27:23.
  await expect(races).toContainText('Men 35–39');
  // Without a profile sex the card asks for it.
  await page.evaluate(() => { _prefs.sex = null; _tabDirty.hyrox = true; switchTab('overview'); switchTab('hyrox'); });
  await expect(reference).toContainText('Add your sex and age');
  expect(errors).toEqual([]);
});

test('The workout detail says what a session means for CrossFit and Hyrox, and records it in place', async ({ page }) => {
  const errors = await open(page);
  const openWorkout = name => page.evaluate(name => window.BarbellisticsLocalUI.openEvidence([allWorkouts.find(w => w.name === name)], 0), name);
  const strip = page.locator('#wd-overlay #sport-wd');

  await openWorkout('Fran 4:10 WOD');
  await expect(strip).toContainText('CrossFit benchmark');
  await expect(strip).toContainText('Fran · 4:10 in the title');
  await expect(strip).toContainText('Not saved yet');
  await strip.getByRole('button', { name: 'Record as Fran…' }).click();
  const sheet = page.getByRole('dialog', { name: /Record/ });
  await expect(sheet.locator('#sport-time')).toHaveValue('4:10');
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  expect(await saved(page)).toMatchObject([{ kind: 'crossfit', workout: 'fran', score: { seconds: 250 }, session: 'strava:101' }]);
  // The detail redraws in place with the saved result.
  await expect(page.locator('#wd-overlay')).toBeVisible();
  await expect(strip).toContainText('Fran · 4:10 · Rx');
  await expect(strip).toContainText('First attempt');
  await expect(strip).not.toContainText('Not saved yet');
  await strip.getByRole('button', { name: 'View benchmark' }).click();
  const benchmark = page.getByRole('dialog', { name: 'Fran', exact: true });
  await expect(benchmark).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(benchmark).toHaveCount(0);
  await expect(page.locator('#wd-overlay')).toBeVisible(); // Escape closed only the sheet.
  await strip.getByRole('button', { name: 'CrossFit tab ›' }).click();
  await expect(page.locator('#tab-crossfit')).toHaveClass(/active/);

  await openWorkout('HYROX Doubles Mixed 1:12:30');
  await expect(strip).toContainText('HYROX race · 1:12:30 in the title');
  await expect(strip).toContainText('Doubles · Mixed');
  await expect(strip.locator('.wd-section-title')).toHaveText('Hyrox');

  // No CrossFit or Hyrox signal: no strip.
  await openWorkout('Hyrox simulation');
  await expect(page.locator('#wd-overlay')).toBeVisible();
  await expect(strip).toHaveCount(0);

  // A tab set to "Always hide" leaves its part out.
  await page.evaluate(() => window.BarbellisticsSports.load({ ...window.__prefs(), crossfit_tab: 'off' }));
  await openWorkout('Fran 4:10 WOD');
  await expect(strip).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('The top of the workout detail is one line: Category & sources, then CrossFit, opening the sources below', async ({ page }, info) => {
  const errors = await open(page, { library: [...LIBRARY, session(105, 'Morning metcon', 3, 2700)] });
  await page.evaluate(() => window.BarbellisticsLocalUI.openEvidence([allWorkouts.find(w => w.name === 'Morning metcon')], 0));
  const bar = page.locator('#wd-overlay #wd-meta-bar');
  await expect(bar.locator('#wd-source-details > summary')).toContainText('HIIT / CrossFit · 1 recording');
  await expect(bar.locator('#sport-wd')).toContainText('No movement detail');
  await expect(bar.locator('#sport-wd').getByRole('button', { name: 'CrossFit tab ›' })).toBeVisible();
  // Desktop: every group on one row.
  // Rows = groups whose vertical midlines differ by more than a few pixels.
  const rows = () => bar.evaluate(el => [...el.children].flatMap(c => getComputedStyle(c).display === 'contents' ? [...c.children] : [c]).filter(c => c.offsetParent).map(c => { const r = c.getBoundingClientRect(); return r.top + r.height / 2; })
    .sort((a, b) => a - b).reduce((n, mid, i, all) => n + (i && mid - all[i - 1] > 6 ? 1 : 0), 1));
  expect(await rows()).toBe(1);
  expect((await bar.boundingBox()).height).toBeLessThan(56);
  // Opening Category & sources gives it its own row under the bar.
  await bar.locator('#wd-source-details > summary').click();
  await expect(page.locator('#workout-category')).toBeVisible();
  expect(await rows()).toBe(2);
  await bar.locator('#wd-source-details > summary').click();
  for (const width of [1380, 768, 480]) for (const theme of ['light', 'dark']) {
    await page.setViewportSize({ width, height: 940 });
    await page.evaluate(value => applyTheme(value, false), theme);
    expect(await bar.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= innerWidth + 1)).toBe(true);
    await bar.screenshot({ path: info.outputPath(`detail-bar-${width}-${theme}.png`) });
  }
  // A benchmark named in the title wraps its card below the bar's first row, inside the same bar.
  await page.setViewportSize({ width: 1380, height: 940 }); await page.evaluate(() => applyTheme('light', false));
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.BarbellisticsLocalUI.openEvidence([allWorkouts.find(w => w.name === 'Fran 4:10 WOD')], 0));
  await expect(bar.locator('#sport-wd')).toContainText('Fran · 4:10 in the title');
  await bar.screenshot({ path: info.outputPath('detail-bar-benchmark.png') });
  expect(await rows()).toBe(2); // the label row, then the card
  await page.setViewportSize({ width: 480, height: 940 });
  await bar.screenshot({ path: info.outputPath('detail-bar-benchmark-480.png') });
  expect(errors).toEqual([]);
});
