import { test, expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const appUrl = pathToFileURL(resolve('desktop/ui/app.html')).href;

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    let preferences = { onboarding_complete: true };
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
    for (const name of ['overview', 'trainingload', 'workouts', 'volume', 'prs', 'progress', 'standards', 'crossfit', 'endurance', 'cardio', 'comparison', 'settings']) {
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
  const summary = page.locator('.wd-effort-summary');
  // The newest sample workout can start with measured effort, an estimate, or a rating.
  await expect(summary).toContainText(/Not rated|Your rating|Estimate|Measured/);
  await expect(page.locator('#local-effort-focus')).toBeHidden();
  await summary.click();
  await page.locator('#local-effort-focus').selectOption('mixed');
  await page.locator('#local-effort-rating').selectOption('7');
  await page.getByRole('button', { name:'Save focus and rating' }).click();
  await expect(summary).toContainText('70 / 100 · Your rating');
  await expect(page.locator('.wd-hero-effort')).toContainText('70');
  await expect(page.locator('#local-effort-focus')).toBeVisible();
  await expect(page.locator('#local-effort-focus')).toHaveValue('mixed');
});

test('every sample workout gets an effort score with its evidence shown', async ({ page }) => {
  expect(await page.evaluate(() => allWorkouts.every(w => Number.isInteger(w.effortScore)))).toBe(true);
  await page.locator('[data-desktop-nav="trainingload"]').click();
  await expect(page.locator('#local-effort-history-summary')).toContainText('measured');
  await page.locator('[data-desktop-nav="workouts"]').click();
  await expect(page.locator('[data-sort="effort"]')).toBeVisible();
  await expect(page.locator('#tab-workouts .effort-badge').first()).toBeVisible();
  await page.locator('.workout-header').first().click();
  await expect(page.locator('#wd-content .wd-effort-summary-value')).toHaveText(/^\d+ \/ 100 · (Your rating|Measured|Rough estimate)$/);
  await expect(page.locator('#wd-content .local-effort-tiles .wd-ef-tile').first()).toContainText('Intensity');
});

test('heart-rate settings are validated and recalculate effort', async ({ page }) => {
  const before = await page.evaluate(() => allWorkouts.filter(w => w.avgHeartRate).map(w => w.effortScore));
  await page.locator('[data-desktop-nav="settings"]').click();
  await page.evaluate(() => switchSettingsTab('preferences'));
  await page.locator('#local-resting-hr').fill('5');
  await page.locator('#local-resting-hr').press('Tab');
  await expect(page.locator('#desktop-notice')).toContainText(/Resting heart rate must be/);
  await page.locator('#local-resting-hr').fill('40');
  await page.locator('#local-max-hr').fill('215');
  await page.locator('#local-max-hr').press('Tab');
  await expect(page.locator('#local-hr-used')).toContainText('resting 40 bpm (your setting) and maximum 215 bpm (your setting)');
  const after = await page.evaluate(() => allWorkouts.filter(w => w.avgHeartRate).map(w => w.effortScore));
  expect(after).not.toEqual(before);
});

test('session effort uses the card width without overflowing narrow windows', async ({ page }) => {
  await page.locator('[data-desktop-nav="workouts"]').click();
  await page.locator('.workout-header').first().click();
  await page.locator('.wd-effort-summary').click();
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
  await page.locator('[data-desktop-nav="volume"]').click();
  const card = page.locator('#tab-volume .chart-card').filter({ has: page.locator('canvas') }).first();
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

test('exercise picker stays on one line and works at narrow window sizes', async ({page}) => {
  await page.locator('[data-desktop-nav="progress"]').click();
  for (const width of [1380, 1000, 780, 520]) {
    await page.setViewportSize({width,height:900});
    const sizes = await page.locator('.progress-exercise-bar').evaluate(el => {
      const label=el.querySelector('label').getBoundingClientRect(), input=el.querySelector('input').getBoundingClientRect();
      return {offset:Math.abs((label.top+label.height/2)-(input.top+input.height/2)),fits:el.scrollWidth<=el.clientWidth+1};
    });
    expect(sizes.offset).toBeLessThan(4);
    expect(sizes.fits).toBe(true);
  }
  const input=page.locator('#exercise-combo-input');
  await input.focus();
  await expect(page.locator('#exercise-combo-list')).toHaveClass(/open/);
  await page.keyboard.press('Escape');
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

test('sample dates are shifted by whole weeks so the newest session is recent', async ({ page }) => {
  const result = await page.evaluate(() => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const dates = allWorkouts.map(w => +w.date);
    const pushDays = allWorkouts.filter(w => w.dayName === 'Push Day').map(w => w.date.getUTCDay());
    // The pure helper keeps weekday and UTC time, and lands near "today" for any date.
    const authored = Date.parse('2026-03-20T08:00:00Z');
    const checks = Array.from({ length: 21 }, (_, i) => {
      const now = new Date(2026, 11, 1 + i, 15);
      const shift = sampleDateShift(authored, now);
      const moved = shift.shift(authored);
      return { sameTime: moved.getUTCDay() === 5 && moved.getUTCHours() === 8, weeks: Number.isInteger(shift.weeks),
        withinWindow: +moved >= shift.cutoffMs - 3 * 86400000 && +moved < shift.cutoffMs + 4 * 86400000 };
    });
    return { newestAge: (today - Math.max(...dates)) / 86400000, future: dates.filter(d => d >= +today).length,
      pushDays: [...new Set(pushDays)], checks,
      // Activities authored as "AM Run + Lifting" still share a calendar day with a lifting session.
      pairs: stravaActivities.filter(a => a.name.includes('+')).map(a => [...workouts, ...hevyWorkouts]
        .some(w => w.date.toISOString().slice(0, 10) === a.start_date.slice(0, 10))) };
  });
  expect(result.future).toBe(0);
  expect(result.newestAge).toBeGreaterThan(0);
  expect(result.newestAge).toBeLessThanOrEqual(3);
  expect(result.pushDays).toEqual([1]);
  expect(result.pairs.length).toBeGreaterThan(10);
  expect(result.pairs.every(Boolean)).toBe(true);
  expect(result.checks.every(c => c.sameTime && c.weeks && c.withinWindow)).toBe(true);
});

test('sample mode shows demo ratings and profile without saving them', async ({ page }) => {
  await page.locator('[data-desktop-nav="trainingload"]').click();
  await expect(page.locator('#local-effort-history-summary')).toContainText(/[1-9]\d* rated/);
  await page.locator('[data-desktop-nav="standards"]').click();
  await expect(page.locator('#std-sex-display')).toHaveText('Male');
  await expect(page.locator('#std-age-display')).toHaveText('30 yrs');
  await expect(page.locator('#local-std-sample-note')).toBeVisible();
  await expect(page.locator('#std-bars-container .std-prompt')).toHaveCount(0);
  await page.locator('[data-desktop-nav="workouts"]').click();
  await page.locator('.workout-header').first().click();
  await page.locator('.wd-effort-summary').click();
  await page.locator('#local-effort-rating').selectOption('3');
  await page.getByRole('button', { name:'Save focus and rating' }).click();
  await expect(page.locator('#wd-content')).toContainText('30 / 100 · Your rating');
  const state = await page.evaluate(async () => ({ saved: await barbellisticsLocal.getPreferences(), prefs: { sex: _prefs.sex, age: _prefs.age, bodyweight: _prefs.bodyweight } }));
  for (const key of ['effort_annotations', 'sex', 'age', 'bodyweight']) expect(state.saved[key]).toBeUndefined();
  expect(state.prefs.sex ?? null).toBeNull();
  expect(state.prefs.age ?? null).toBeNull();
  expect(state.prefs.bodyweight ?? null).toBeNull();
});

test('returning to saved data lands on Welcome with a matching title and selection', async ({ page }) => {
  await page.locator('[data-desktop-nav="settings"]').click();
  await page.evaluate(() => switchSettingsTab('data'));
  await Promise.all([page.waitForEvent('domcontentloaded'), page.locator('#clear-all-data-btn').click()]);
  await expect.poll(() => page.evaluate(() => _historyFullyLoaded)).toBe(true);
  await expect(page.locator('#import-section')).toBeVisible();
  await expect(page.locator('#desktop-toolbar-title')).toHaveText('Welcome');
  await expect(page.locator('[data-desktop-nav="settings"]')).not.toHaveAttribute('aria-current', 'page');
  // A tab restored from the URL while Welcome is visible must not change the title either.
  await page.goto(`${appUrl}?tab=settings&section=data`);
  await expect.poll(() => page.evaluate(() => _historyFullyLoaded)).toBe(true);
  await expect(page.locator('#import-section')).toBeVisible();
  await expect(page.locator('#desktop-toolbar-title')).toHaveText('Welcome');
  await expect(page.locator('.desktop-nav-item.active')).toHaveAttribute('data-desktop-nav', 'overview');
  // Locked views explain themselves.
  await expect(page.locator('#desktop-nav-hint')).toBeVisible();
  const workouts = page.locator('[data-desktop-nav="workouts"]');
  await expect(workouts).toBeDisabled();
  await expect(workouts).toHaveAttribute('title', 'Add or import a workout to unlock');
  await expect(workouts).toHaveAttribute('aria-describedby', 'desktop-nav-hint');
});

test('import picker leads with the easiest path, traps focus and closes on Escape', async ({ page }) => {
  const opener = page.locator('#sample-data-banner a');
  await opener.click();
  const dialog = page.getByRole('dialog', { name: 'Where are your workouts now?' });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.local-import-option')).toHaveCount(7);
  for (const name of ['Strong', 'Hevy', 'Liftosaur', 'Strava', 'Garmin', 'Barbellistics export', 'Other']) {
    await expect(dialog.getByRole('button', { name: new RegExp(`^${name}`) })).toBeVisible();
  }
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate(el => el.contains(document.activeElement))).toBe(true);
  }
  await dialog.getByRole('button', { name: /^Liftosaur/ }).click();
  const detail = page.getByRole('dialog', { name: 'Import from Liftosaur' });
  await expect(detail.locator('.local-import-steps li')).toHaveCount(3);
  await expect(detail.getByRole('button', { name: 'Choose Liftosaur file…' })).toBeVisible();
  await expect(detail.getByRole('heading', { name: 'Advanced: keep it synced' })).toBeVisible();
  await detail.getByRole('button', { name: '‹ All sources' }).click();
  await dialog.getByRole('button', { name: /^Strava/ }).click();
  await expect(page.locator('#local-import-overlay')).toContainText('about 10 minutes');
  await page.keyboard.press('Escape');
  await expect(page.locator('#local-import-overlay')).not.toHaveClass(/open/);
  await expect(opener).toBeFocused();
  // Advanced setup opens the matching connection card and leaves sample mode.
  await opener.click();
  await dialog.getByRole('button', { name: /^Hevy/ }).click();
  await page.getByRole('button', { name: 'Connect Hevy', exact: true }).click();
  await expect(page.locator('#local-provider-hevy')).toBeInViewport();
  await expect(page.locator('#local-provider-hevy input[data-credential="key"]')).toBeFocused();
  expect(await page.evaluate(() => _usingSampleData)).toBe(false);
});

test('sidebar fits an 800px window and becomes an icon rail in narrow windows', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const fit = await page.evaluate(() => {
    const nav = document.querySelector('.desktop-navigation');
    const items = [...nav.querySelectorAll('.desktop-nav-item:not([hidden])')];
    return { clipped: items.some(item => item.getBoundingClientRect().bottom > nav.getBoundingClientRect().bottom + 1), scrolls: nav.scrollHeight > nav.clientHeight + 1 };
  });
  expect(fit).toEqual({ clipped: false, scrolls: false });
  expect(await page.locator('#desktop-sidebar').evaluate(el => el.getBoundingClientRect().width)).toBeGreaterThan(200);
  await page.setViewportSize({ width: 900, height: 800 });
  await expect.poll(() => page.locator('#desktop-sidebar').evaluate(el => el.getBoundingClientRect().width)).toBeLessThanOrEqual(70);
  const workouts = page.getByRole('button', { name: 'All Workouts', exact: true });
  await expect(workouts).toHaveAttribute('title', 'All Workouts');
  await workouts.click();
  await expect(page.locator('#desktop-toolbar-title')).toHaveText('All Workouts');
  await page.getByRole('button', { name: 'Hide sidebar', exact: true }).click();
  await expect(page.locator('body')).toHaveClass(/desktop-sidebar-collapsed/);
  await page.getByRole('button', { name: 'Show sidebar', exact: true }).click();
  await expect(page.locator('#desktop-sidebar')).toBeInViewport();
  await page.setViewportSize({ width: 900, height: 420 });
  await expect(page.locator('.desktop-navigation')).toHaveClass(/desktop-scroll-down/);
});

test('strength tabs ignore the toolbar period and use fixed time bases', async ({ page }) => {
  await page.evaluate(() => setPeriodFromSelect('28'));
  await page.locator('[data-desktop-nav="prs"]').click();
  await expect(page.locator('#header-period')).toBeHidden();
  const counts = await page.evaluate(() => ({
    rows: document.querySelectorAll('#pr-table-body tr').length,
    allTime: getAllPRs(allLiftWorkouts()).length,
  }));
  expect(counts.rows).toBe(counts.allTime);
  await expect(page.locator('#pr-trend-header')).toHaveText('Trend (52 wks)');

  await page.locator('[data-desktop-nav="progress"]').click();
  await expect(page.locator('#header-period')).toBeHidden();
  await expect(page.locator('[data-progress-range="all"]')).toHaveAttribute('aria-pressed', 'true');
  const sessions = () => page.locator('#progress-stats .stat-card .value').first().textContent().then(Number);
  const all = await sessions();
  await page.locator('[data-progress-range="91"]').click();
  await expect(page.locator('[data-progress-range="91"]')).toHaveAttribute('aria-pressed', 'true');
  expect(await sessions()).toBeLessThan(all);

  await page.locator('[data-desktop-nav="standards"]').click();
  await expect(page.locator('#header-period')).toBeHidden();
  await expect(page.locator('#std-window-note')).toContainText('last 12 months');
  await page.locator('[data-std-window="all"]').click();
  await expect(page.locator('#std-window-note')).toContainText('All-time best');
  await expect(page.locator('[data-std-window="all"]')).toHaveAttribute('aria-pressed', 'true');

  await page.locator('[data-desktop-nav="overview"]').click();
  await expect(page.locator('#header-period')).toBeVisible();
});

test('a strength standard card opens Strength Progress for that lift', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.locator('[data-desktop-nav="standards"]').click();
  const squat = page.locator('#std-bars-container .std-card-link', { has: page.locator('.std-card-name', { hasText: /^Back Squat/ }) });
  await expect(squat).toHaveAttribute('role', 'button');
  const squatKey = await squat.getAttribute('data-ex-key');
  expect(squatKey).toMatch(/squat/i);
  await squat.click();
  await expect(page.locator('#tab-progress')).toBeVisible();
  await expect(page.locator('body')).toHaveAttribute('data-desktop-tab', 'progress');
  expect(await page.evaluate(() => _selectedExercise)).toBe(squatKey);
  expect(await page.locator('#exercise-combo-input').inputValue()).toContain(squatKey);
  await expect(page.locator('#progress-metric')).toHaveValue('e1rm');

  // True Max cards open on Max Weight, and the keyboard works too.
  await page.locator('[data-desktop-nav="standards"]').click();
  await page.locator('#tab-standards .mtog', { hasText: 'True Max' }).click();
  const deadlift = page.locator('#std-bars-container .std-card-link', { has: page.locator('.std-card-name', { hasText: /^Deadlift/ }) });
  const deadliftKey = await deadlift.getAttribute('data-ex-key');
  await deadlift.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#tab-progress')).toBeVisible();
  expect(await page.evaluate(() => _selectedExercise)).toBe(deadliftKey);
  await expect(page.locator('#progress-metric')).toHaveValue('weight');
  expect(errors).toEqual([]);
});

test('bodyweight strength progress defaults to reps and shows exercise shortcuts in narrow windows', async ({page}) => {
  await page.evaluate(() => {
    const date = new Date();
    date.setDate(date.getDate()-100);
    allWorkouts = [{date, dayName:'Older workout', workoutType:'weightlifting', exercises:[
      {name:'Strict Push-up',sets:[{weight:0,reps:12,unit:'lb'}]},
      {name:'Barbell Bench Press',equipment:'Barbell',sets:[{weight:100,reps:5,unit:'lb'}]},
    ]}];
    invalidateRenderCache();
    populateProgressSelect();
  });
  await page.setViewportSize({width:650,height:650});
  await page.locator('[data-desktop-nav="progress"]').click();
  const pills = page.locator('#quick-exercises');
  const metric = page.getByRole('combobox',{name:'Metric',exact:true});
  await expect(pills.getByRole('button',{name:'Strict Push-up',exact:true})).toBeVisible();
  await pills.getByRole('button',{name:'Strict Push-up',exact:true}).click();
  await expect(metric).toHaveValue('maxRepsInSet');
  await expect(page.locator('#progress-stats')).toContainText('12 reps');
  expect(await page.evaluate(() => charts.progress.config.options.scales.y.title.text)).toBe('Max Reps in One Set');
  await metric.selectOption('reps');
  await page.locator('[data-progress-range="365"]').click();
  await expect(metric).toHaveValue('reps');
  await page.evaluate(() => charts.progress.config.options.onClick({}, [{index:0}]));
  await expect(page.locator('#wd-title')).toHaveText('Older workout');
  await page.locator('#wd-overlay .wd-back').click();
  await pills.getByRole('button',{name:'Barbell Bench Press, Barbell',exact:true}).click();
  await expect(metric).toHaveValue('e1rm');
});

test('the sidebar stays usable over an open workout and changing section closes it', async ({ page }) => {
  await page.locator('[data-desktop-nav="workouts"]').click();
  await page.locator('.workout-header').first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(() => [document.getElementById('desktop-sidebar').inert, document.getElementById('app-header').inert, document.getElementById('dashboard').inert])).toEqual([false, false, true]);
  await page.locator('[data-desktop-nav="prs"]').click();
  await expect(page.locator('#wd-overlay')).not.toHaveClass(/open/);
  await expect(page.locator('#tab-prs')).toBeVisible();
  await expect(page.locator('body')).toHaveAttribute('data-desktop-tab', 'prs');
  expect(await page.evaluate(() => document.getElementById('dashboard').inert)).toBe(false);
  expect(await page.evaluate(() => location.hash)).toBe('');
});

test('a lifting workout lists its sets before the heart-rate recording', async ({ page }) => {
  const order = await page.evaluate(() => {
    const html = _buildWDLifting({ date: new Date(), source: 'hevy', stravaId: 4242, exercises: [{ name: 'Bench Press', equipment: 'Barbell', muscleGroup: 'Chest', sets: [{ weight: 100, reps: 5, unit: 'kg' }] }] }, 0);
    return [html.indexOf('Set Breakdown'), html.indexOf('id="wd-recording"')];
  });
  expect(order[0]).toBeGreaterThan(-1);
  expect(order[1]).toBeGreaterThan(order[0]);
});

test('HIIT shows all four charts, with effort from session ratings, and heart rate returns after an empty period', async ({ page }, info) => {
  await page.locator('[data-desktop-nav="crossfit"]').click();
  const visible = () => page.evaluate(() => [...document.querySelectorAll('#crossfit-content .chart-card')].map(c => getComputedStyle(c).display !== 'none'));
  await expect.poll(visible).toEqual([true, true, true, true]);
  const effort = await page.evaluate(() => {
    const chart = Chart.getChart(document.getElementById('crossfitEffortDistChart'));
    return { total: chart.data.datasets[0].data.reduce((a, b) => a + b, 0), sessions: getFilteredWorkouts().filter(w => w.workoutType === 'hiit').length };
  });
  expect(effort.sessions).toBeGreaterThan(0);
  expect(effort.total).toBe(effort.sessions);
  await expect(page.locator('#info-tip-crossfitEffort')).toContainText('session ratings');
  // A render without heart-rate data hides the HR card; the next render with data brings it back.
  await page.evaluate(() => { renderCrossfitCharts([]); renderCrossfitSection(); });
  await expect.poll(visible).toEqual([true, true, true, true]);
  await page.waitForTimeout(400);
  await page.locator('#crossfit-content').screenshot({ path: info.outputPath('hiit.png') });
});
