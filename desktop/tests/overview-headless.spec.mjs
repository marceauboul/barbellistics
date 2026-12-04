import { test, expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const appUrl = pathToFileURL(resolve('desktop/ui/app.html')).href;
test.use({timezoneId:'America/Toronto'});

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


test('training story follows the one toolbar date filter and strength views leave it out', async ({page})=>{
  await expect(page.locator('#tab-overview')).toBeVisible();
  await expect(page.locator('[data-desktop-nav="overview"]')).toHaveAttribute('aria-current','page');
  await page.locator('[data-desktop-nav="overview"]').click();
  const period = page.getByRole('combobox', {name:'Training period', exact:true});
  await expect(period).toHaveValue('28');
  await expect(page.locator('#athlete-overview')).toContainText('Last 28 days');
  await expect(page.locator('#athlete-overview select')).toHaveCount(0);
  await expect(page.locator('#tab-overview #athlete-overview')).toBeVisible();
  await expect(page.locator('#tab-highlights, [data-desktop-nav="highlights"]')).toHaveCount(0);
  await expect(page.locator('#period-info')).toBeHidden();
  await expect(page.locator('#sample-data-banner')).toContainText('You are viewing sample workouts.');
  await expect(page.locator('#athlete-overview h2')).toHaveCount(0);
  await expect(page.locator('#tab-volume #weeklyVolumeChart')).toBeAttached();
  await expect(page.locator('#tab-musclemap #muscleChart')).toBeAttached();
  await expect(page.locator('#tab-trainingload #effortTrendChart')).toBeAttached();
  await period.selectOption('7');
  await expect(page.locator('#athlete-overview')).toContainText('Last 7 days');
  await expect(page.locator('#athlete-overview .glance-calendar .cal-weekly')).toBeVisible();
  await page.locator('[data-desktop-nav="workouts"]').click();
  await expect(period).toHaveValue('7');
  await period.selectOption('84');
  await page.locator('[data-desktop-nav="overview"]').click();
  await expect(page.locator('#athlete-overview .glance-calendar .cal-months')).toBeVisible();
  await page.getByRole('button',{name:'Explore strength progress',exact:true}).click();
  await expect(page.locator('#tab-progress')).toBeVisible();
  for (const name of ['progress','prs','standards']) {
    await page.locator(`[data-desktop-nav="${name}"]`).click();
    await expect(period).toBeHidden();
  }
  await page.locator('[data-desktop-nav="overview"]').click();
  await expect(period).toHaveValue('84');
});

test('comparisons use known units and days open the correct one or multiple workouts', async ({page}) => {
  const dates = await page.evaluate(() => {
    const at = days => { const d = new Date(); d.setDate(d.getDate()-days); return d; };
    const make = (days, name, exercises=[], duration=0) => ({date:at(days),name,dayName:name,source:'manual',_sourceId:name,workoutType:'weightlifting',duration,exercises});
    const exercise = {name:'Squat',equipment:'Barbell',muscleGroup:'Legs',sets:[
      {weight:100,unit:'kg',reps:10}, {weight:200,reps:5}, {weight:300,unit:'kg',reps:5,type:'warmup'},
    ]};
    allWorkouts=[make(1,'Single workout',[exercise],56803),make(2,'Morning workout'),{...make(2,'Evening workout'),workoutType:'cardio'}];
    _prefs.unit_pref='kg'; refreshAllCharts();
    return [localDateStr(at(1)), localDateStr(at(2))];
  });
  const summary = page.locator('#athlete-overview');
  await expect(summary).toContainText('~1,000');
  await expect(summary).toContainText('~16 hr');
  await expect(summary.locator('.glance-mix-item[data-kind="weightlifting"]')).toContainText('2 · 67%');
  await expect(summary.locator('.glance-mix-item[data-kind="cardio"]')).toContainText('1 · 33%');
  const timeCard = summary.locator('.glance-fun-card').first(), weightCard = summary.locator('.glance-fun-card').last();
  const indexes = await summary.locator('.glance-fun-card').evaluateAll(els => els.map(el => Number(el.dataset.comparisonIndex)));
  const refs = await page.evaluate(indexes => [BarbellisticsLocalOverview.timeComparisons[indexes[0]], BarbellisticsLocalOverview.weightComparisons[indexes[1]]], indexes);
  await expect(timeCard).toContainText(refs[0].name);
  await expect(weightCard).toContainText(refs[1].name);
  await expect(timeCard.locator('strong')).toHaveText(/^About /);
  await expect(weightCard.locator('strong')).toHaveText(/^About /);
  await expect(timeCard).toContainText(refs[0].assumption);
  await expect(weightCard).toContainText(refs[1].assumption);
  await expect(summary.locator('[data-comparison-kind]')).toHaveCount(0);
  await page.getByRole('combobox',{name:'Training period',exact:true}).selectOption('7');
  const newIndexes = await summary.locator('.glance-fun-card').evaluateAll(els => els.map(el => Number(el.dataset.comparisonIndex)));
  expect(newIndexes[0]).not.toBe(indexes[0]);
  expect(newIndexes[1]).not.toBe(indexes[1]);
  await expect(summary).toContainText('1 of 3 sessions have duration · incomplete');
  await expect(summary).toContainText('across 1 weighted set');
  await summary.getByRole('button',{name:'Time',exact:true}).click();
  await expect(summary.locator('.glance-rhythm')).toContainText('1 of 3 timed');
  // Overview shows the Workout Calendar: full width, coloured by type, filterable.
  const calendar = summary.locator('.glance-calendar');
  await expect(calendar.locator('h3')).toContainText('Workout Calendar');
  const widths = await calendar.evaluate(el => [el.getBoundingClientRect().width, el.parentElement.getBoundingClientRect().width]);
  expect(Math.abs(widths[0] - widths[1])).toBeLessThanOrEqual(1);
  await expect(calendar.locator('.cal-week-header .cal-dh')).toHaveText(['Mo','Tu','We','Th','Fr','Sa','Su']);
  const firstDay = calendar.locator(`[data-goto-date="${dates[0]}"]`);
  await expect(firstDay).toHaveAttribute('role', 'button');
  await expect(firstDay).toHaveAccessibleName(/Open workouts from \w+day, /);
  await firstDay.click();
  await expect(page.locator('#wd-title')).toHaveText('Single workout');
  await page.evaluate(() => closeWorkoutDetail());
  await calendar.locator(`[data-goto-date="${dates[1]}"]`).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#tab-overview')).toBeVisible();
  await expect(summary.locator('.glance-day-picker')).toBeVisible();
  await summary.locator('.glance-day-picker').getByRole('button',{name:'Evening workout',exact:true}).click();
  await expect(page.locator('#wd-title')).toHaveText('Evening workout');
  await page.evaluate(() => closeWorkoutDetail());
  await summary.getByRole('button',{name:/View workouts/}).click();
  await expect(page.locator('#tab-workouts')).toBeVisible();
});
test('overview clears stale results and escapes workout names', async ({page})=>{
  await page.locator('[data-desktop-nav="overview"]').click();
  await page.evaluate(()=>{
    const d=new Date();
    allWorkouts=[{date:d,name:'<img src=x onerror=alert(1)>',workoutType:'cardio',exercises:[]}];
    refreshAllCharts();
  });
  await expect(page.locator('.athlete-overview-metrics article').first()).toContainText('1');
  await expect(page.locator('.glance-calendar [data-goto-date]')).toHaveCount(1);
  await expect(page.locator('.glance-calendar [data-goto-date]')).toHaveClass(/cardio-/);
  await expect(page.locator('.glance-orbit')).toHaveAttribute('aria-label', '1 day with training out of 28');
  await expect(page.locator('#athlete-overview')).toContainText('0 of 1 sessions have duration · incomplete');
  await expect(page.locator('.glance-recent img')).toHaveCount(0);
  await page.evaluate(()=>{allWorkouts=[];refreshAllCharts();});
  await expect(page.locator('.athlete-overview-metrics article').first().locator('strong')).toHaveText('0');
  await expect(page.locator('#athlete-overview')).toContainText('No workouts recorded in this window');
});

test('date-only imports, custom ranges and empty periods agree across training tabs', async ({page}) => {
  await page.clock.setFixedTime(new Date('2026-12-04T16:00:00Z'));
  await page.evaluate(() => {
    const make = day => ({date:new Date(day), _calendarDay:day, dayName:day, source:'manual',
      _sourceId:day, workoutType:'cardio', duration:1800, exercises:[]});
    allWorkouts = ['2026-11-06','2026-11-07','2026-12-04','2026-12-05'].map(make);
    refreshAllCharts();
  });
  const period = page.getByRole('combobox',{name:'Training period',exact:true});
  const count = page.locator('.athlete-overview-metrics article').first().locator('strong');
  await expect(count).toHaveText('2');
  await expect(page.locator('.glance-calendar [data-goto-date="2026-11-07"]')).toBeVisible();
  await expect(page.locator('.glance-calendar [data-goto-date="2026-12-05"]')).toHaveCount(0);
  await page.locator('[data-desktop-nav="workouts"]').click();
  await expect(page.locator('#workouts-list .workout-item')).toHaveCount(2);
  await period.selectOption('custom');
  await page.getByLabel('Training period start').fill('2026-11-06');
  await page.getByLabel('Training period end').fill('2026-11-06');
  await expect(page.locator('#workouts-list .workout-item')).toHaveCount(1);
  await expect(page.locator('#workouts-list .workout-date-day')).toHaveText('Nov 6');
  await page.locator('[data-desktop-nav="overview"]').click();
  await expect(count).toHaveText('1');
  await expect(page.locator('.glance-calendar [data-goto-date]')).toHaveCount(1);
  await expect(page.locator('.glance-calendar [data-goto-date]')).toHaveAttribute('data-goto-date','2026-11-06');
  await page.getByLabel('Training period start').fill('2026-11-05');
  await page.getByLabel('Training period end').fill('2026-11-05');
  await expect(count).toHaveText('0');
  await page.locator('[data-desktop-nav="workouts"]').click();
  await expect(page.locator('#workouts-list .workout-item')).toHaveCount(0);
  await page.locator('[data-desktop-nav="overview"]').click();
  await expect(page.locator('#tab-overview').getByText('No workouts recorded in this period.',{exact:true})).toBeVisible();
  await period.selectOption('');
  await page.locator('[data-desktop-nav="overview"]').click();
  await expect(count).toHaveText('3');
  await expect(page.locator('.glance-hero-compare')).toHaveCount(0);
});
test('overview fits narrow and wide windows in both appearances', async ({page})=>{
  await page.locator('[data-desktop-nav="overview"]').click();
  for(const width of [1380,780,520]) for(const theme of ['light','dark']) {
    await page.setViewportSize({width,height:940});
    await page.evaluate(theme=>applyTheme(theme,false),theme);
    await expect(page.locator('#athlete-overview')).toBeVisible();
    const period = await page.locator('#header-period-sel').boundingBox();
    expect(period.x + period.width).toBeLessThan(width);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  }
});

test('training load filters evidence and opens its source workout from the shared period', async ({page}) => {
  await page.locator('[data-desktop-nav="trainingload"]').click();
  const load = page.locator('#tab-trainingload');
  await expect(page.locator('#desktop-toolbar-title')).toHaveText('Training Load');
  await expect(load.getByRole('heading',{name:'Training Load',exact:true})).toHaveCount(0);
  const period = page.getByRole('combobox',{name:'Training period',exact:true});
  await expect(period).toHaveValue('28');
  await load.getByLabel('Activity',{exact:true}).selectOption('cardio');
  await load.getByLabel('Include rough estimates').uncheck();
  const series = await page.evaluate(() => charts.effortTrend.data.datasets.map(dataset => dataset.label));
  expect(series).toEqual(['Your ratings','Measured','Avg intensity (0–10)']);
  const first = load.locator('[data-load-workout]').first();
  const name = await first.locator('strong').first().textContent();
  await first.click();
  await expect(page.locator('#wd-title')).toHaveText(name);
  await page.locator('#wd-overlay .wd-back').click();
  await load.getByLabel('Activity',{exact:true}).selectOption('other');
  await expect(load.locator('#local-effort-history-summary')).toHaveText('No sessions match this period and activity.');
  await expect(load.locator('#effortTrendChart')).toBeHidden();
  await period.selectOption('7');
  await page.locator('[data-desktop-nav="overview"]').click();
  await expect(period).toHaveValue('7');
});

test('training story and muscle map follow the chosen desktop accent', async ({page})=>{
  await page.locator('[data-desktop-nav="overview"]').click();
  const ring = page.locator('.glance-orbit');
  const orange = await ring.evaluate(el=>getComputedStyle(el).backgroundImage);
  await page.evaluate(()=>{document.documentElement.dataset.accent='ocean';});
  expect(await ring.evaluate(el=>getComputedStyle(el).backgroundImage)).not.toBe(orange);
  await page.getByRole('button',{name:'Muscle Map',exact:true}).click();
  const blue = await page.locator('.training-map').evaluate(el=>getComputedStyle(el).getPropertyValue('--map-tint').trim());
  expect(blue).toBe('#245cba');
});
test('each improvement opens its exact current or previous workout', async ({page})=>{
  await page.locator('[data-desktop-nav="overview"]').click();
  await page.evaluate(()=>{
    const make=(ago,id,weight)=>{const date=new Date();date.setDate(date.getDate()-ago);return {date,source:'manual',_sourceId:id,name:id,dayName:id,workoutType:'weightlifting',duration:3600,exercises:[{name:'Back Squat',equipment:'Barbell',sets:[{reps:5,weight,unit:'kg'}]}]};};
    allWorkouts=[make(35,'Previous evidence',100),make(2,'Current evidence',110)];
    refreshAllCharts();
  });
  await page.evaluate(()=>{ _wlFiltered=[{sentinel:true}]; });
  await page.getByRole('button',{name:'Current workout',exact:true}).click();
  await expect(page.locator('#wd-title')).toHaveText('Current evidence');
  await page.evaluate(()=>closeWorkoutDetail());
  expect(await page.evaluate(()=>activePeriod)).toBe(28);
  expect(await page.evaluate(()=>_wlFiltered[0].sentinel)).toBe(true);
  await expect(page.locator('#tab-overview')).toBeVisible();
  await page.getByRole('button',{name:'Previous workout',exact:true}).click();
  await expect(page.locator('#wd-title')).toHaveText('Previous evidence');
});

test('muscle map shows the logged exercises behind each region and clears an empty period', async ({ page }) => {
  await page.getByRole('button', { name: 'Muscle Map', exact: true }).click();
  await expect(page.locator('#tab-musclemap')).toBeVisible();
  await page.evaluate(() => {
    const date = new Date();
    date.setDate(date.getDate() - 20);
    allWorkouts = [{ date, source: 'manual', workoutType: 'weightlifting', exercises: [
      { name: 'Bench Press', equipment: 'Barbell', muscleGroup: 'Chest', secondaryMuscleGroups: ['Arms', 'Arms', 'Chest'], sets: [
        { reps: 5, weight: 100, unit: 'lb' }, { reps: 5, weight: 100, unit: 'lb', isCompleted: false },
        { reps: 5, weight: 50, unit: 'lb', type: 'warmup' },
      ] },
      { name: 'Pull-up', muscleGroup: 'Back', secondaryMuscleGroups: ['Arms'], sets: [{ reps: 5, weight: 0, unit: 'lb' }] },
    ] }];
    setPeriod(30);
  });
  const map = page.getByRole('region', { name: 'Muscle map' });
  await expect(page.locator('#tab-overview .training-map')).toHaveCount(0);
  await expect(map.getByRole('button', { name: 'Chest, 1 set' })).toBeVisible();
  await expect(map.getByRole('figure', { name: 'Front' })).toBeVisible();
  await expect(map.getByRole('figure', { name: 'Back' })).toBeVisible();
  await expect(map.locator('.training-map-profile')).toContainText('Male · 30 yrs · 180 lbs');
  const manOutline = await map.locator('.training-map-view .training-map-outline').first().getAttribute('d');
  await map.getByRole('button', {name:'Edit in Settings'}).click();
  await page.locator('#settings-muscle-map-body').selectOption('woman');
  await page.getByRole('button', {name:'Muscle Map', exact:true}).click();
  expect(await map.locator('.training-map-view .training-map-outline').first().getAttribute('d')).not.toBe(manOutline);
  await expect(map.getByRole('button', { name: 'Chest, 1 set' })).toBeVisible();
  expect(await page.evaluate(async () => (await window.barbellisticsLocal.getPreferences()).muscle_map_body)).toBeUndefined();
  await expect(map.getByRole('button', { name: 'Arms, 0 sets' })).toBeVisible();
  await map.getByLabel('Count sets').selectOption('both');
  const arms = map.getByRole('button', { name: 'Arms, 2 sets' });
  await arms.focus();
  await page.keyboard.press('Enter');
  await expect(arms).toHaveAttribute('aria-pressed', 'true');
  await expect(map.getByRole('row', { name: 'Bench Press · Barbell 0 1' })).toBeVisible();
  const backPoint = await map.getByRole('figure', { name: 'Back' }).evaluate(figure => {
    for (const path of figure.querySelectorAll('[data-map-group="Back"] path')) {
      const box = path.getBoundingClientRect();
      for (let x = box.left + 1; x < box.right; x += 2) for (let y = box.top + 1; y < box.bottom; y += 2) {
        if (document.elementFromPoint(x, y) === path) return {x, y};
      }
    }
    return null;
  });
  expect(backPoint).not.toBeNull();
  await page.mouse.click(backPoint.x, backPoint.y);
  await expect(map.getByRole('button', { name: 'Back, 1 set' })).toHaveAttribute('aria-pressed', 'true');
  await expect(map.getByRole('row', { name: 'Pull-up 1 0' })).toBeVisible();
  await page.evaluate(() => setPeriod(7));
  await expect(map.getByRole('button', { name: 'Back, 0 sets' })).toHaveAttribute('aria-pressed', 'true');
  await expect(map.getByText('No logged sets for this group in the selected period.')).toBeVisible();
  for (const width of [1380, 780, 520]) {
    await page.setViewportSize({ width, height: 940 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  }
  await page.setViewportSize({ width: 1380, height: 940 });
  const heights = await map.evaluate(el => ['.training-map-visual', '.training-map-breakdown'].map(selector => el.querySelector(selector).getBoundingClientRect().height));
  expect(Math.abs(heights[0] - heights[1])).toBeLessThan(1);
});

test('drilldown hints match the buckets and chart motion honors the OS preference', async ({ page }) => {
  await page.locator('[data-desktop-nav="volume"]').click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => setPeriod(30));
  const weekly = page.locator('.chart-card').filter({ has: page.locator('#weeklyVolumeChart') });
  await expect(weekly.getByText('Click a bar to highlight workouts that week.')).toBeVisible();
  expect(await page.evaluate(() => charts.weeklyVolume.config.options.animation)).toBe(false);
  expect(await page.evaluate(() => charts.weeklyVolume.config.options.plugins.tooltip.callbacks.footer([{ raw: 1 }]))).toContain('that week');
  await page.evaluate(() => setPeriod(365));
  await expect(weekly.locator('.desktop-chart-hint')).toBeHidden();
  expect(await page.evaluate(() => typeof charts.weeklyVolume.config.options.onClick)).toBe('undefined');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect.poll(() => page.evaluate(() => charts.weeklyVolume.config.options.animation.duration)).toBe(180);
  await page.getByRole('button', { name: 'Muscle Map', exact: true }).click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await page.locator('.training-map-groups button').first().evaluate(el => getComputedStyle(el).transitionDuration)).toBe('0s');
  expect(await page.locator('.training-map-view [data-map-group] path').first().evaluate(el => getComputedStyle(el).transitionDuration)).toBe('0s');
});

test('muscle-map colors distinguish no sets, lower and higher counts in both themes', async ({ page }) => {
  await page.getByRole('button', { name: 'Muscle Map', exact: true }).click();
  await page.evaluate(() => {
    allWorkouts = [{ date: new Date(), workoutType: 'weightlifting', exercises: [
      { name: 'Press', muscleGroup: 'Chest', sets: Array.from({length: 2}, () => ({reps: 5})) },
      { name: 'Row', muscleGroup: 'Back', sets: Array.from({length: 10}, () => ({reps: 5})) },
    ] }];
    refreshAllCharts();
  });
  for (const theme of ['light', 'dark']) {
    await page.evaluate(theme => applyTheme(theme, false), theme);
    const colors = await page.locator('.training-map-figures').evaluate(figures =>
      ['Chest', 'Back', 'Shoulders'].map(group => getComputedStyle(figures.querySelector(`[data-map-group="${group}"] path`)).fill));
    expect(new Set(colors).size).toBe(3);
    await expect(page.getByText(/Gray means no sets/)).toBeVisible();
  }
});
