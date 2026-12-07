import { test, expect, _electron as electron } from '@playwright/test';
import { dismissFirstRun } from './helpers/first-run.mjs';
import { mkdtemp, rm, writeFile, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
// Playwright quotes Windows arguments; a trailing backslash would escape its quote.
const root = resolve(fileURLToPath(new URL('../../', import.meta.url)));
let desktop, page, directory;
const errors = [];
async function launch() {
  desktop = await electron.launch({
    timeout: 30000,
    ...(process.env.BARBELLISTICS_TEST_EXECUTABLE ? { executablePath:process.env.BARBELLISTICS_TEST_EXECUTABLE, args:[] } : { args:[root] }),
    env: { ...process.env, BARBELLISTICS_TEST_DATA_DIR: directory },
  });
  page = await desktop.firstWindow();
  errors.length = 0;
  page.on('pageerror', error => errors.push(error.message));
  await expect(page.locator('.local-badge')).toHaveText('LOCAL · FREE');
  await expect.poll(() => page.evaluate(() => _historyFullyLoaded)).toBe(true);
  await dismissFirstRun(page);
}
async function sources() {
  await page.evaluate(() => { document.getElementById('import-section').style.display='none'; document.getElementById('dashboard').style.display='block'; switchTab('settings'); switchSettingsTab('sources'); });
}
test.beforeEach(async () => { directory = await mkdtemp(join(tmpdir(), 'barbellistics-desktop-')); await launch(); });
test.afterEach(async () => { if (desktop) await desktop.close(); await rm(directory, { recursive: true, force: true }); });

test('desktop scores every workout on one session effort scale', async () => {
  await page.evaluate(() => loadSampleData());
  await expect.poll(() => page.evaluate(() => allWorkouts.length)).toBeGreaterThan(0);
  expect(await page.evaluate(() => allWorkouts.every(w => Number.isInteger(w.effortScore) && w.effortScore >= 0 && w.effortScore <= 100))).toBe(true);
  await page.evaluate(() => switchTab('workouts'));
  await expect(page.locator('[data-sort="effort"]')).toBeVisible();
  const detail = await page.evaluate(() => _buildEffortCard({ source:'manual', _sourceId:'x', date:new Date(), workoutType:'weightlifting', exercises:[{ name:'Bench', sets:[{ weight:80, reps:5, rpe:8 }, { weight:80, reps:5, rpe:9 }] }] }));
  expect(detail).toContain('Measured');
  expect(detail).toContain('Hardest half of sets');
});

test('workout focus and confirmed session effort survive restart', async () => {
  await page.getByRole('button', { name:'Log a workout', exact:true }).first().click();
  await page.locator('#local-workout-name').fill('Effort rating test');
  await page.locator('#local-workout-duration').fill('40');
  await page.locator('[data-field="name"]').fill('Back Squat');
  await page.locator('[data-field="weight"]').fill('100');
  await page.getByRole('button', { name:'Save workout', exact:true }).click();
  await expect.poll(() => page.evaluate(() => allWorkouts.length)).toBe(1);
  await page.getByRole('button', { name:/Effort rating test/ }).first().click();
  await page.locator('.wd-effort-summary').click();
  await page.locator('#local-effort-focus').selectOption('mixed');
  await page.locator('#local-effort-rating').selectOption('7');
  await page.getByRole('button', { name:'Save focus and rating' }).click();
  await expect(page.locator('#wd-content')).toContainText('70 / 100 · Your rating');
  await expect(page.locator('#wd-content .local-effort-tiles')).toContainText('40 min × intensity');
  await page.evaluate(() => { closeWorkoutDetail(); switchTab('trainingload'); });
  await expect(page.locator('#local-effort-history-summary')).toContainText('1 rated');
  await expect(page.locator('#local-effort-show-estimates')).toBeChecked();
  await page.evaluate(() => switchTab('workouts'));
  await expect(page.locator('.effort-badge.local-effort-rated').first()).toHaveText('70');
  await desktop.close(); desktop = null;
  await launch();
  await page.evaluate(() => switchTab('workouts'));
  await page.getByRole('button', { name:/Effort rating test/ }).first().click();
  await expect(page.locator('#local-effort-focus')).toHaveValue('mixed');
  await expect(page.locator('#local-effort-rating')).toHaveValue('7');
  await expect(page.locator('#wd-content')).toContainText('70 / 100 · Your rating');
});

test('offline manual logging, analytics, preferences, restart and portable backup/restore', async ({}, info) => {
  await page.getByRole('button', { name: 'Log a workout', exact: true }).first().click();
  await page.locator('#local-workout-name').fill('Offline squat session');
  await page.locator('#local-workout-duration').fill('45');
  await page.locator('[data-field="name"]').fill('Back Squat');
  await page.locator('[data-field="weight"]').fill('185');
  // Each "+ Add set" copies the previous set: 3 × 5 at 185 lb.
  await page.locator('.local-add-set').click();
  await page.locator('.local-add-set').click();
  await page.getByRole('button', { name: 'Save workout', exact: true }).click();
  await expect(page.locator('#log-overlay')).not.toHaveClass(/open/);
  await expect.poll(() => page.evaluate(() => allWorkouts.length)).toBe(1);
  expect(await page.evaluate(() => workoutVolume(allWorkouts[0]))).toBe(2775);
  // Appearance now follows the OS by default, so select an explicit persisted theme.
  await page.evaluate(() => { saveUnitPref('kg'); applyTheme('dark'); });
  await expect.poll(() => page.evaluate(async () => (await barbellisticsLocal.getPreferences()).unit_pref)).toBe('kg');
  await desktop.close(); desktop = null;
  await launch();
  expect(await page.evaluate(() => ({ count: allWorkouts.length, name: allWorkouts[0].name, unit: dispUnit(), pro: isPremium(), theme: _prefs.theme })))
    .toEqual({ count: 1, name: 'Offline squat session', unit: 'kg', pro: true, theme: 'dark' });
  await page.evaluate(() => switchTab('progress'));
  await expect(page.locator('#exercise-combo-input')).toHaveValue('Back Squat (1×)');
  expect(await page.evaluate(() => charts.progress.data.datasets[0].data.length)).toBe(1);
  await expect(page.locator('#progress-stats')).toContainText('83.9 kg');
  expect(await page.evaluate(() => charts.weightFreq.data.labels)).toEqual(['83.9 kg']);
  expect(await page.evaluate(() => charts.progress.options.scales.y.title.text)).toBe('Est. 1RM (kg)');
  await expect(page.locator('#pro-teaser-overlay')).not.toHaveClass(/active/);
  expect(await page.locator('canvas').count()).toBeGreaterThan(0);
  await page.screenshot({ path: info.outputPath('local-analytics.png'), fullPage: true });
  const backup = join(directory, 'portable.json');
  await desktop.evaluate(({ dialog }, path) => { dialog.showSaveDialog = async () => ({ canceled:false, filePath:path }); }, backup);
  await page.evaluate(() => downloadAllUserData());
  const saved = JSON.parse(await readFile(backup, 'utf8'));
  expect(saved.workouts).toHaveLength(1);
  await page.evaluate(() => barbellisticsLocal.deleteWorkouts('manual'));
  expect(await page.evaluate(() => barbellisticsLocal.loadWorkouts('manual'))).toHaveLength(0);
  await desktop.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ canceled:false, filePaths:[path] });
    dialog.showMessageBox = async () => ({ response:1 });
  }, backup);
  await sources();
  await page.getByRole('button', { name: 'Import Barbellistics export', exact:true }).click();
  await expect(page.locator('#local-restore-preview')).toContainText('1 workouts');
  await Promise.all([page.waitForEvent('domcontentloaded'), page.getByRole('button', { name: 'Replace my data', exact:true }).click()]);
  await expect.poll(() => page.evaluate(() => allWorkouts.length)).toBe(1);
  expect((await readdir(join(directory, 'backups'))).length).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('Strong CSV, Liftosaur text and existing SaaS exports import without any cloud connection', async () => {
  await sources();
  await page.locator('#local-csv-unit').selectOption('kg');
  const csv = 'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps\n2026-01-01 10:00:00,Imported session,45m,Squat,1,100,5\n';
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name:'Import Strong CSV', exact:true }).click();
  await (await chooser).setFiles({ name:'strong.csv', mimeType:'text/csv', buffer:Buffer.from(csv) });
  await expect.poll(() => page.evaluate(() => strongWorkouts.length)).toBe(1);
  expect(await page.evaluate(() => strongWorkouts[0].exercises[0].sets[0].unit)).toBe('kg');
  // The unit is selected before the native file picker in normal use.
  const lift = '2026-01-02T08:00:00Z / program: "Test" / dayName: "Upper" / week: 1 / duration: 3600s / exercises: {\nBench Press, Barbell / 3x5 100lb\n}';
  await page.locator('#file-input').setInputFiles({ name:'liftosaur.txt', mimeType:'text/plain', buffer:Buffer.from(lift) });
  await expect.poll(() => page.evaluate(() => workouts.length)).toBe(1);
  const cloud = join(directory, 'cloud.json');
  await writeFile(cloud, JSON.stringify({ _meta:{ service:'Barbellistics', format_version:'1.0' }, preferences:{ unit_pref:'kg' },
    workouts:[{ source:'hevy', source_id:'exported-hevy', date:'2026-01-03T12:00:00Z', dayName:'Cloud export', exercises:[] }] }));
  await desktop.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ canceled:false, filePaths:[path] }); dialog.showMessageBox = async () => ({ response:1 });
  }, cloud);
  await sources(); await page.getByRole('button', { name:'Import Barbellistics export', exact:true }).click();
  await Promise.all([page.waitForEvent('domcontentloaded'), page.getByRole('button', { name:'Merge into my data', exact:true }).click()]);
  await expect.poll(() => page.evaluate(() => allWorkouts.length)).toBe(3);
  expect(await page.evaluate(() => [workouts.length,strongWorkouts.length,hevyWorkouts.length])).toEqual([1,1,1]);
  expect(errors).toEqual([]);
});

test('desktop has an isolated renderer, bundled reference data, and rejects network calls', async () => {
  const result = await page.evaluate(async () => ({ require:typeof require, process:typeof process,
    standards:(await barbellisticsLocal.getStandards()).strength_standards.length,
    keys:Object.keys(barbellisticsLocal), remote:await fetch('https://www.barbellistics.com').then(() => true, () => false) }));
  expect(result.require).toBe('undefined'); expect(result.process).toBe('undefined');
  expect(result.standards).toBe(304); expect(result.remote).toBe(false);
  expect(result.keys).not.toContain('invoke');
  expect(await page.locator('script[src^="http"]').count()).toBe(0);
  expect(errors).toEqual([]);
});

test('sample data never writes into the local database', async () => {
  await page.getByRole('button', { name:'Try sample data', exact:true }).click();
  await expect.poll(() => page.evaluate(() => allWorkouts.length)).toBeGreaterThan(10);
  expect(await page.evaluate(async () => (await Promise.all(['liftosaur','hevy','strava'].map(s => barbellisticsLocal.loadWorkouts(s)))).flat().length)).toBe(0);
  // The demo profile and demo session ratings stay in memory, including after a demo rating edit.
  await page.locator('[data-desktop-nav="standards"]').click();
  await expect(page.locator('#std-sex-display')).toHaveText('Male');
  await page.locator('[data-desktop-nav="workouts"]').click();
  await page.locator('.workout-header').first().click();
  await page.locator('.wd-effort-summary').click();
  await page.locator('#local-effort-rating').selectOption('4');
  await page.getByRole('button', { name:'Save focus and rating' }).click();
  await expect(page.locator('#wd-content')).toContainText('40 / 100 · Your rating');
  const saved = await page.evaluate(() => barbellisticsLocal.getPreferences());
  for (const key of ['effort_annotations', 'sex', 'age', 'bodyweight']) expect(saved[key] ?? null).toBeNull();
  await page.reload();
  await expect(page.locator('#import-section')).toBeVisible();
  await expect.poll(() => page.evaluate(() => _historyFullyLoaded)).toBe(true);
  expect(await page.evaluate(() => [_usingSampleData, _prefs.sex ?? null, _prefs.bodyweight ?? null])).toEqual([false, null, null]);
  expect(errors).toEqual([]);
});

test('reopening the workout form survives the previous close animation', async () => {
  await page.evaluate(async () => {
    openLogWorkout();
    closeLogWorkout();
    openLogWorkout();
    await new Promise(resolve => setTimeout(resolve, 250));
  });
  await expect(page.locator('#local-workout-name')).toBeVisible();
  await page.locator('#local-workout-name').fill('Still open');
  await expect(page.locator('#local-workout-name')).toHaveValue('Still open');
  expect(errors).toEqual([]);
});

test('manual cardio and HIIT feed their charts without inventing heart rate', async () => {
  for (const [type, name] of [['cardio','Easy cardio'],['hiit','Intervals']]) {
    await page.evaluate(() => openLogWorkout());
    await page.locator('#local-workout-name').fill(name);
    await page.locator('#local-workout-type').selectOption(type);
    await page.locator('#local-workout-duration').fill('30');
    await page.getByRole('button', { name:'Save workout', exact:true }).click();
    await expect(page.locator('#log-overlay')).not.toHaveClass(/open/);
  }
  await page.locator('[data-desktop-nav="endurance"]').click();
  await expect(page.locator('#cardio-content')).toBeVisible();
  await expect(page.locator('#crossfit-content')).toBeHidden();
  await expect(page.locator('#cardio-stats')).not.toContainText('Avg Heart Rate');
  await page.locator('[data-desktop-nav="hiit"]').click();
  await expect(page.locator('#crossfit-content')).toBeVisible();
  await expect(page.locator('#cardio-content')).toBeHidden();
  await expect(page.locator('#crossfit-stats')).not.toContainText('Avg Heart Rate');
  expect(await page.evaluate(() => getFilteredHiitActivities().length)).toBe(1);
  expect(await page.evaluate(() => getAnalyticsActivities().every(a => a.average_heartrate == null))).toBe(true);
  await page.evaluate(() => { switchTab('settings'); switchSettingsTab('data'); });
  await expect(page.locator('#local-data-list')).toContainText('Logged: 2 workouts');
  expect(errors).toEqual([]);
});

test('native menu, system appearance, sidebar and narrow window remain usable', async () => {
  expect(await page.evaluate(() => document.body.dataset.platform)).toBe(process.platform);
  expect(await desktop.evaluate(({ nativeTheme }) => nativeTheme.themeSource)).toBe('system');
  expect(await page.evaluate(async () => (await barbellisticsLocal.getPreferences()).theme)).toBeUndefined();
  await desktop.evaluate(({ Menu }) => Menu.getApplicationMenu().getMenuItemById('local-new-workout').click());
  await expect(page.locator('#local-workout-name')).toBeVisible();
  await page.locator('.log-sheet-close').focus();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('button', { name: 'Save workout', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('.log-sheet-close')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#log-overlay')).not.toHaveClass(/open/);
  await desktop.evaluate(({ Menu }) => Menu.getApplicationMenu().getMenuItemById('local-settings').click());
  await expect(page.locator('#settings-preferences')).toBeVisible();
  await page.locator('#desktop-appearance').selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await desktop.evaluate(({ nativeTheme }) => nativeTheme.themeSource)).toBe('dark');
  await page.locator('#desktop-appearance').selectOption('system');
  await expect.poll(() => page.evaluate(async () => (await barbellisticsLocal.getPreferences()).theme)).toBeNull();
  expect(await desktop.evaluate(({ nativeTheme }) => nativeTheme.themeSource)).toBe('system');
  // Native appearance updates also reach the web content, without rewriting the preference.
  await desktop.evaluate(({ nativeTheme }) => { nativeTheme.themeSource = 'light'; });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  expect(await page.evaluate(async () => (await barbellisticsLocal.getPreferences()).theme)).toBeNull();
  await desktop.evaluate(({ Menu }) => Menu.getApplicationMenu().getMenuItemById('local-toggle-sidebar').click());
  await expect(page.locator('body')).toHaveClass(/desktop-sidebar-collapsed/);
  expect(await page.locator('#desktop-sidebar').evaluate(el => el.inert)).toBe(true);
  await page.getByRole('button', { name:'Show sidebar', exact:true }).click();
  await expect(page.locator('body')).not.toHaveClass(/desktop-sidebar-collapsed/);
  await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(780, 680));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.locator('[data-desktop-nav="overview"]').click();
  await page.getByRole('button', { name:'Try sample data', exact:true }).click();
  await page.locator('[data-desktop-nav="workouts"]').click();
  await expect(page.locator('[data-desktop-nav="workouts"]')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('#desktop-page-title')).toHaveText('All Workouts');
  await desktop.evaluate(({ Menu }) => Menu.getApplicationMenu().getMenuItemById('local-search').click());
  await expect(page.locator('#workout-search')).toBeFocused();
  await page.locator('[data-desktop-nav="overview"]').focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('[data-desktop-nav="trainingload"]')).toBeFocused();
  if (process.platform === 'darwin') {
    expect(await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getWindowButtonPosition())).toEqual({ x:20, y:20 });
    await page.close();
    const reopened = desktop.waitForEvent('window');
    await desktop.evaluate(({ Menu }) => Menu.getApplicationMenu().getMenuItemById('local-new-workout').click());
    page = await reopened;
    page.on('pageerror', error => errors.push(error.message));
    await expect(page.locator('#local-workout-name')).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test('year in review saves a real PNG through the native dialog and rejects anything else', async () => {
  const file = join(directory, 'my year.png');
  let defaultPath;
  await desktop.evaluate(({ dialog }, path) => {
    dialog.showSaveDialog = async (_window, options) => { globalThis.__imageDefaultPath = options.defaultPath; return { canceled:false, filePath:path }; };
  }, file);
  await page.evaluate(() => loadSampleData());
  await expect.poll(() => page.evaluate(() => allWorkouts.length)).toBeGreaterThan(0);
  await page.evaluate(() => window.BarbellisticsYearReview.open());
  await page.getByRole('button', { name:'Summary' }).click();
  // Rendering the 1080×1350 image takes several seconds on hosted macOS runners.
  await expect(page.locator('#desktop-notice')).toContainText('Saved “my year.png”', { timeout: 20000 });
  defaultPath = await desktop.evaluate(() => globalThis.__imageDefaultPath);
  expect(defaultPath).toMatch(/barbellistics-\d{4}-in-review\.png$/);
  expect(defaultPath.startsWith(await desktop.evaluate(({ app }) => app.getPath('downloads')))).toBe(true);
  const bytes = await readFile(file);
  expect([...bytes.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const summarySize = bytes.length;
  await page.evaluate(() => document.getElementById('desktop-notice')?.replaceChildren());
  await page.getByRole('button', { name:'Full stats' }).click();
  // The full image is taller than the summary, so it takes at least as long on hosted runners.
  await expect.poll(() => desktop.evaluate(() => globalThis.__imageDefaultPath), { timeout: 20000 }).toMatch(/barbellistics-\d{4}-in-review-full\.png$/);
  await expect.poll(async () => (await readFile(file)).readUInt32BE(20), { timeout: 20000 }).toBeGreaterThan(2500);
  expect((await readFile(file)).length).toBeGreaterThan(summarySize);
  expect((await readdir(directory)).some(name => name.endsWith('.tmp'))).toBe(false);
  // Only PNG bytes of a sane size, with a sanitised file name.
  const rejected = await page.evaluate(async () => {
    const results = [];
    for (const [name, bytes] of [['../../etc/passwd', new TextEncoder().encode('not an image at all')], ['x', new Uint8Array(21 * 1024 * 1024)], ['x', 'string']]) {
      try { await window.barbellisticsLocal.saveImage(name, bytes); results.push('saved'); } catch (error) { results.push(error.message); }
    }
    return results;
  });
  expect(rejected[0]).toContain('Only PNG images can be saved.');
  expect(rejected[1]).toContain('too large');
  expect(rejected[2]).toContain('too large');
  expect(errors).toEqual([]);
});
