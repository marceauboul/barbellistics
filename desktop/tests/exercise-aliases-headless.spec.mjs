import { test, expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

test('reviewed exercise links combine strength history and can be undone', async ({ page }) => {
  await page.addInitScript(() => {
    const recentDate = days => new Date(Date.now() - days * 86400000).toISOString();
    const makeExercise = (name, equipment, weight) => ({ name, equipment, muscleGroup: 'Chest', sets: [{ weight, unit: 'lb', reps: 5 }] });
    const exercises = [
      [makeExercise('Bench-Press', 'Barbell', 125)],
      [makeExercise('Bench Press', 'Barbell', 130), makeExercise('Bench-Press', 'Barbell', 135)],
      [makeExercise('Bench Press', 'Dumbbell', 40), makeExercise('Close Grip Bench Press', 'Barbell', 100)],
    ];
    const library = exercises.map((items, index) => ({
      _sourceId: String(index), source: 'manual', date: recentDate(index + 1),
      name: `Training ${index + 1}`, workoutType: 'weightlifting', exercises: items,
    }));
    const getPreferences = async () => JSON.parse(localStorage.getItem('test-alias-prefs') || '{}');
    const noop = async () => ({});
    window.barbellisticsLocal = new Proxy({
      platform: 'darwin',
      getPreferences,
      savePreferences: async updates => localStorage.setItem('test-alias-prefs', JSON.stringify({ ...await getPreferences(), ...updates })),
      loadWorkouts: async source => source === 'manual' ? library : [],
      getStandards: async () => ({ strength_standards: [], age_multipliers: [] }),
      getWindowState: async () => ({ platform: 'darwin', focused: true }),
      getAIStatus: async () => ({ configured: false }),
      getProviderStatus: async () => [],
      getUpdateStatus: async () => ({ phase: 'idle', version: '0.2.8', automatic: false }),
      onWindowState: () => {}, onCommand: () => {}, onUpdateState: () => {},
    }, { get: (target, key) => target[key] || noop });
  });
  await page.goto(pathToFileURL(resolve('desktop/ui/app.html')).href);
  await expect.poll(() => page.evaluate(() => _historyFullyLoaded)).toBe(true);
  const records = () => page.evaluate(() => getAllTrueMaxes(allWorkouts).map(pr => pr.key));
  const initialRecords = await records();
  expect(initialRecords).toHaveLength(4);
  await page.locator('[data-desktop-nav="settings"]').click();
  await page.getByRole('button', { name: 'Exercises Match names' }).click();
  const reviewSuggestion = page.locator('[data-suggest-link]');
  await expect(reviewSuggestion).toHaveCount(1);
  await reviewSuggestion.click();
  await expect(page.getByRole('button', { name: 'Confirm link' })).toBeVisible();
  expect(await records()).toEqual(initialRecords);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Confirm link' })).toBeHidden();
  await page.getByLabel('Name to link').selectOption({ label: 'Bench-Press, Barbell' });
  await page.getByLabel('Name to keep').selectOption({ label: 'Bench Press, Barbell' });
  await page.getByRole('button', { name: 'Review link' }).click();
  await page.getByRole('button', { name: 'Confirm link' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Exercise names linked.' })).toBeVisible();
  expect(await records()).toEqual(['Bench Press, Barbell', 'Close Grip Bench Press, Barbell', 'Bench Press, Dumbbell']);
  expect(await page.evaluate(() => getExerciseHistory('Bench Press, Barbell').map(session => session.sets).sort())).toEqual([1, 2]);
  expect(await page.evaluate(() => allWorkouts.flatMap(workout => workout.exercises).some(exercise => exercise.name === 'Bench-Press'))).toBe(true);
  await page.locator('[data-desktop-nav="prs"]').click();
  await expect(page.locator('#pr-table-body')).toContainText('Bench Press, Barbell');
  await expect(page.locator('#pr-table-body')).not.toContainText('Bench-Press');
  await page.locator('[data-desktop-nav="progress"]').click();
  await expect(page.locator('#exercise-combo-input')).toHaveValue(/Bench Press, Barbell/);

  await page.reload();
  await expect.poll(() => page.evaluate(() => _historyFullyLoaded)).toBe(true);
  expect(await records()).toHaveLength(3);
  await page.locator('[data-desktop-nav="settings"]').click();
  await page.getByRole('button', { name: 'Exercises Match names' }).click();
  await page.getByRole('button', { name: 'Undo link for Bench-Press, Barbell' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Exercise link undone.' })).toBeVisible();
  expect(await records()).toEqual(initialRecords);
});

test('manually linking missing equipment combines history and record celebrations', async ({ page }) => {
  await page.addInitScript(() => {
    const date = new Date(); date.setDate(date.getDate() - 2);
    const library = [{ _sourceId: 'prior', source: 'manual', date: date.toISOString(), name: 'Earlier',
      workoutType: 'weightlifting', exercises: [
        { name: 'Romanian Deadlift', equipment: null, sets: [{ weight: 100, unit: 'kg', reps: 5 }] },
        { name: 'Romanian Deadlift', equipment: 'Barbell', sets: [{ weight: 105, unit: 'kg', reps: 5 }] },
      ] }];
    let preferences = {};
    const noop = async () => ({});
    window.barbellisticsLocal = new Proxy({ platform: 'darwin', getPreferences: async () => preferences,
      savePreferences: async value => Object.assign(preferences, value),
      loadWorkouts: async (source, { until } = {}) => source === 'manual' && !until ? library : [],
      getStandards: async () => ({ strength_standards: [], age_multipliers: [] }),
      getWindowState: async () => ({ platform: 'darwin', focused: true }),
      getAIStatus: async () => ({ configured: false }), getProviderStatus: async () => [],
      onWindowState: () => {}, onCommand: () => {}, onUpdateState: () => {},
    }, { get: (target, key) => target[key] || noop });
  });
  await page.goto(pathToFileURL(resolve('desktop/ui/app.html')).href);
  await expect.poll(() => page.evaluate(() => _historyFullyLoaded)).toBe(true);
  await page.locator('[data-desktop-nav="settings"]').click();
  await page.getByRole('button', { name: 'Exercises Match names' }).click();
  await page.getByLabel('Name to link').selectOption({ label: 'Romanian Deadlift' });
  await page.getByLabel('Name to keep').selectOption({ label: 'Romanian Deadlift, Barbell' });
  await page.getByRole('button', { name: 'Review link' }).click();
  await expect(page.locator('#local-alias-confirmation')).toContainText('Original workout entries stay as logged');
  await page.getByRole('button', { name: 'Confirm link' }).click();
  await expect(page.locator('#local-alias-status')).toHaveText('Exercise names linked.');
  expect(await page.evaluate(() => getAllTrueMaxes(allWorkouts).map(pr => pr.key))).toEqual(['Romanian Deadlift, Barbell']);
  const result = await page.evaluate(() => {
    const today = new Date();
    const workout = { date: today, exercises: [{ name: 'Romanian Deadlift', equipment: null, sets: [{ weight: 110, unit: 'kg', reps: 5 }] }] };
    return window.BarbellisticsLocalRecords.improvements(workout, allWorkouts).map(({ record, prior }) => [record.key, record.weight, prior.weight]);
  });
  expect(result).toEqual([['Romanian Deadlift, Barbell', 110, 105]]);
});
