import { test, expect, _electron as electron } from '@playwright/test';
import { dismissFirstRun } from './helpers/first-run.mjs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(fileURLToPath(new URL('../../', import.meta.url)));
let desktop, page, directory;
const errors = [];
async function launch() {
  desktop = await electron.launch({ timeout: 30000,
    ...(process.env.BARBELLISTICS_TEST_EXECUTABLE ? { executablePath: process.env.BARBELLISTICS_TEST_EXECUTABLE, args: [] } : { args: [root] }),
    env: { ...process.env, BARBELLISTICS_TEST_DATA_DIR: directory },
  });
  page = await desktop.firstWindow(); errors.length = 0;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  page.on('pageerror', error => errors.push(error.message));
  await expect(page.locator('.local-badge')).toHaveText('LOCAL · FREE');
  await expect.poll(() => page.evaluate(() => _historyFullyLoaded)).toBe(true);
  await dismissFirstRun(page);
}
const today = () => page.evaluate(() => localDateStr(new Date()));
const card = index => page.locator('#local-exercises .local-exercise').nth(index);
// Opens the first workout recorded by `source`, or the first lifting workout when source is null.
async function openDetail(source) {
  await page.evaluate(source => {
    setPeriod(null); switchTab('workouts');
    openWorkoutDetail(_wlFiltered.findIndex(w => source ? w._records?.some(r => r.source === source) : (w.exercises || []).some(e => (e.sets || []).length)));
  }, source);
  await expect(page.locator('#wd-overlay')).toHaveClass(/open/);
}
test.beforeEach(async () => { directory = await mkdtemp(join(tmpdir(), 'barbellistics-log-workout-')); await launch(); });
test.afterEach(async () => { if (desktop) await desktop.close(); await rm(directory, { recursive: true, force: true }); });

test('per-set entry saves different weights and reps per set, with readable fields and validation', async ({}, info) => {
  await page.evaluate(() => saveUnitPref('kg'));
  await page.evaluate(async () => {
    await barbellisticsLocal.saveWorkouts('hevy', [{ _sourceId: 'h1', date: '2026-01-05T18:00:00Z', dayName: 'Old', exercises: [{ name: 'Zercher Squat', equipment: 'Barbell', sets: [{ reps: 5, weight: 80, unit: 'kg' }] }] }]);
    await BarbellisticsLocalUI.reloadSavedData();
  });
  await page.locator('#desktop-new-workout').click();
  const first = card(0);
  // History names come first in the suggestions, followed by the built-in list.
  expect(await page.locator('#local-exercise-suggestions option').first().getAttribute('value')).toBe('Zercher Squat');
  expect(await page.locator('#local-exercise-suggestions option[value="Bench Press"]').count()).toBe(1);
  await expect(first.locator('[data-field="name"]')).toHaveAttribute('list', 'local-exercise-suggestions');
  for (const width of [1280, 900]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await first.locator('[data-field="weight"]').evaluate(el => el.getBoundingClientRect().width)).toBeGreaterThanOrEqual(100);
  }
  // Typed case is normalised to the existing name, and its usual equipment is suggested.
  await first.locator('[data-field="name"]').fill('zercher squat');
  await first.locator('[data-field="name"]').blur();
  await expect(first.locator('[data-field="name"]')).toHaveValue('Zercher Squat');
  await expect(first.locator('[data-field="equipment"]')).toHaveValue('Barbell');
  await expect(first.locator('[data-field="unit"]')).toHaveValue('kg');
  await first.locator('[data-field="weight"]').fill('100');
  await first.locator('[data-field="rpe"]').fill('7');
  await first.getByRole('button', { name: 'Add set to Zercher Squat' }).click();
  await expect(first.locator('.local-set')).toHaveCount(2);
  await expect(first.locator('[data-field="weight"]').nth(1)).toHaveValue('100'); // copies the previous set
  await expect(first.locator('[data-field="reps"]').nth(1)).toBeFocused();
  await first.locator('[data-field="reps"]').nth(1).fill('3');
  await first.locator('[data-field="weight"]').nth(1).fill('110');
  await first.locator('[data-field="rpe"]').nth(1).fill('9');
  await first.getByRole('button', { name: 'Add set to Zercher Squat' }).click();
  await first.locator('[data-field="unit"]').nth(2).selectOption('lb');
  await first.locator('[data-field="weight"]').nth(2).fill('135');
  await first.locator('[data-field="reps"]').nth(2).fill('8');
  await first.locator('[data-field="rpe"]').nth(2).fill('');
  await first.getByRole('button', { name: 'Add set to Zercher Squat' }).click();
  await first.getByRole('button', { name: 'Remove set 4 of Zercher Squat' }).click();
  await expect(first.locator('.local-set')).toHaveCount(3);
  await expect(first.locator('.local-set-number')).toHaveText(['1', '2', '3']);
  await page.locator('#local-add-exercise').click();
  await expect(card(1).locator('[data-field="name"]')).toBeFocused();
  await card(1).locator('[data-field="name"]').fill('Pull Up');
  await card(1).locator('[data-field="reps"]').fill('2000');
  await page.locator('#local-workout-distance-unit').selectOption('mi');
  await page.locator('#local-workout-distance').fill('2');
  await page.locator('#local-workout-name').fill('Per-set session');
  await page.screenshot({ path: info.outputPath('per-set-sheet.png') });
  await page.getByRole('button', { name: 'Save workout', exact: true }).click();
  await expect(page.locator('#local-workout-error')).toHaveText('Pull Up, set 1: reps must be a whole number from 0 to 1000.');
  await expect(card(1).locator('[data-field="reps"]')).toBeFocused();
  await expect(card(1).locator('[data-field="reps"]')).toHaveAttribute('aria-invalid', 'true');
  await card(1).locator('[data-field="reps"]').fill('10');
  await page.getByRole('button', { name: 'Save workout', exact: true }).click();
  await expect(page.locator('#log-overlay')).not.toHaveClass(/open/);
  const saved = await page.evaluate(async () => (await barbellisticsLocal.loadWorkouts('manual'))[0]);
  expect(saved.distance).toBeCloseTo(3218.688, 3);
  expect(saved.exercises.map(exercise => [exercise.name, exercise.equipment, exercise.muscleGroup])).toEqual([['Zercher Squat', 'Barbell', 'Legs'], ['Pull Up', null, 'Back']]);
  expect(saved.exercises[0].sets).toEqual([
    { reps: 5, weight: 100, unit: 'kg', rpe: 7, amrap: false },
    { reps: 3, weight: 110, unit: 'kg', rpe: 9, amrap: false },
    { reps: 8, weight: 135, unit: 'lb', rpe: null, amrap: false },
  ]);
  expect(saved.exercises[1].sets).toEqual([{ reps: 10, weight: 0, unit: 'kg', rpe: null, amrap: false }]);
  expect(errors).toEqual([]);
});

test('editing a logged workout updates it in place, and imported workouts stay read-only', async ({}, info) => {
  await page.evaluate(async () => {
    await barbellisticsLocal.saveWorkouts('hevy', [{ _sourceId: 'imported', date: '2026-01-05T18:00:00Z', dayName: 'Imported push', exercises: [{ name: 'Bench Press', sets: [{ reps: 5, weight: 100, unit: 'kg' }] }] }]);
    await BarbellisticsLocalUI.reloadSavedData();
  });
  await page.locator('#desktop-new-workout').click();
  await page.locator('#local-workout-name').fill('Edit me');
  await page.locator('#local-workout-duration').fill('45');
  await page.locator('#local-workout-distance-unit').selectOption('km');
  await page.locator('#local-workout-distance').fill('1.5');
  await card(0).locator('[data-field="name"]').fill('Back Squat');
  await card(0).locator('[data-field="weight"]').fill('100');
  await card(0).locator('.local-add-set').click();
  await page.getByRole('button', { name: 'Save workout', exact: true }).click();
  await expect(page.locator('#log-overlay')).not.toHaveClass(/open/);
  const id = await page.evaluate(() => manualWorkouts[0]._sourceId);
  await openDetail('hevy');
  await expect(page.locator('#local-detail-edit')).toBeHidden();
  await expect(page.locator('#local-detail-repeat')).toBeVisible();
  await openDetail('manual');
  await expect(page.locator('#local-detail-edit')).toBeVisible();
  await page.locator('#local-detail-edit').click();
  await expect(page.locator('#local-workout-heading')).toHaveText('Edit workout');
  await expect(page.locator('#local-workout-name')).toHaveValue('Edit me');
  await expect(page.locator('#local-workout-duration')).toHaveValue('45');
  // Shown in the preferred unit (lb → mi); an unchanged value keeps its exact stored meters.
  await expect(page.locator('#local-workout-distance-unit')).toHaveValue('mi');
  await expect(page.locator('#local-workout-distance')).toHaveValue('0.93');
  await expect(card(0).locator('.local-set')).toHaveCount(2);
  // Escape closes only the sheet, not the workout detail behind it.
  await page.keyboard.press('Escape');
  await expect(page.locator('#log-overlay')).not.toHaveClass(/open/);
  await expect(page.locator('#wd-overlay')).toHaveClass(/open/);
  await page.locator('#local-detail-edit').click();
  await page.locator('#local-workout-name').fill('Edited squat day');
  await card(0).locator('[data-field="weight"]').nth(1).fill('105');
  await card(0).locator('[data-field="reps"]').nth(1).fill('4');
  await page.screenshot({ path: info.outputPath('edit-sheet.png') });
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.locator('#log-overlay')).not.toHaveClass(/open/);
  await expect(page.locator('#wd-title')).toHaveText('Edited squat day');
  const check = async () => {
    const rows = await page.evaluate(async () => barbellisticsLocal.loadWorkouts('manual'));
    expect(rows).toHaveLength(1);
    expect(rows[0]._sourceId).toBe(id);
    expect(rows[0].name).toBe('Edited squat day');
    expect(rows[0].distance).toBe(1500);
    expect(rows[0].duration).toBe(2700);
    expect(rows[0].exercises[0].sets.map(set => [set.reps, set.weight])).toEqual([[5, 100], [4, 105]]);
    expect(await page.evaluate(() => [manualWorkouts.length, allWorkouts.length])).toEqual([1, 2]);
  };
  await check();
  await desktop.close(); desktop = null;
  await launch();
  await check();
  expect(errors).toEqual([]);
});

test('repeat prefills a lifting workout for today and saves a new copy; disabled in sample mode', async () => {
  await page.evaluate(async () => {
    await barbellisticsLocal.saveWorkouts('hevy', [{ _sourceId: 'push', date: '2026-01-05T18:00:00Z', dayName: 'Push day', duration: 3600, exercises: [
      { name: 'Bench Press', equipment: 'Barbell', sets: [{ reps: 5, weight: 100, unit: 'kg', rpe: 8 }, { reps: 3, weight: 105, unit: 'kg' }] },
      { name: 'Dip', sets: [{ reps: 12, weight: null, unit: 'kg' }] },
    ] }]);
    await BarbellisticsLocalUI.reloadSavedData();
  });
  await openDetail('hevy');
  await page.locator('#local-detail-repeat').click();
  await expect(page.locator('#local-workout-heading')).toHaveText('Repeat workout');
  await expect(page.locator('#local-workout-name')).toHaveValue('Push day');
  await expect(page.locator('#local-workout-date')).toHaveValue(await today());
  await expect(page.locator('#local-workout-duration')).toHaveValue('');
  await expect(page.locator('#local-exercises .local-exercise')).toHaveCount(2);
  await expect(card(0).locator('[data-field="equipment"]')).toHaveValue('Barbell');
  expect(await card(0).locator('[data-field="weight"]').evaluateAll(els => els.map(el => el.value))).toEqual(['100', '105']);
  expect(await card(0).locator('[data-field="rpe"]').evaluateAll(els => els.map(el => el.value))).toEqual(['8', '']);
  await card(0).locator('[data-field="weight"]').nth(1).fill('107.5');
  await page.getByRole('button', { name: 'Save workout', exact: true }).click();
  await expect(page.locator('#log-overlay')).not.toHaveClass(/open/);
  const rows = await page.evaluate(async () => ({ manual: await barbellisticsLocal.loadWorkouts('manual'), hevy: await barbellisticsLocal.loadWorkouts('hevy') }));
  expect(rows.hevy).toHaveLength(1);
  expect(rows.manual).toHaveLength(1);
  expect(rows.manual[0].name).toBe('Push day');
  expect(rows.manual[0].exercises.map(exercise => exercise.sets.map(set => [set.reps, set.weight, set.unit]))).toEqual([[[5, 100, 'kg'], [3, 107.5, 'kg']], [[12, 0, 'kg']]]);
  expect(await page.evaluate(() => localDateStr(manualWorkouts[0].date))).toBe(await today());
  await page.evaluate(() => loadSampleData());
  await expect.poll(() => page.evaluate(() => allWorkouts.length)).toBeGreaterThan(10);
  await openDetail(null);
  await expect(page.locator('#local-detail-repeat')).toBeDisabled();
  await expect(page.locator('#local-detail-repeat')).toHaveAttribute('title', 'Return to your data to repeat a workout');
  expect(errors).toEqual([]);
});
