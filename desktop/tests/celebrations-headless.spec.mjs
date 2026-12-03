import { test, expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

async function openApp(page, { failHistory = false, failSave = false } = {}) {
  await page.addInitScript(({ failHistory, failSave }) => {
    const date = new Date();
    date.setDate(date.getDate() - 2);
    const prior = {
      source: 'manual', _sourceId: 'prior', date: date.toISOString(), dayName: 'Earlier workout',
      workoutType: 'weightlifting', duration: 1800,
      exercises: [{ name: 'Back Squat', equipment: 'Barbell', muscleGroup: 'Legs', sets: [{ weight: 100, unit: 'kg', reps: 5 }] }],
    };
    const noop = async () => ({});
    window.barbellisticsLocal = new Proxy({
      platform: 'darwin',
      getPreferences: async () => ({ unit_pref: 'kg' }),
      loadWorkouts: async (source, { until } = {}) => {
        if (until && failHistory) throw new Error('Cannot finish loading history');
        return source === 'manual' && !until ? [prior] : [];
      },
      saveWorkouts: async () => {
        if (failSave) throw new Error('Cannot save workout');
        window.testWorkoutSaved = true;
      },
      getStandards: async () => ({ strength_standards: [], age_multipliers: [] }),
      getWindowState: async () => ({ platform: 'darwin', focused: true, fullScreen: false, appearance: 'light' }),
      getAIStatus: async () => ({ configured: false }),
      getProviderStatus: async () => [],
      onWindowState: () => {}, onCommand: () => {}, onUpdateState: () => {},
    }, { get: (target, key) => target[key] || noop });
  }, { failHistory, failSave });
  await page.goto(pathToFileURL(resolve('desktop/ui/app.html')).href);
  await expect.poll(() => page.evaluate(() => _historyFullyLoaded)).toBe(true);
}

async function saveSquat(page, name, weight, reps = 5) {
  await page.getByRole('button', { name: 'Log a workout', exact: true }).first().click();
  await page.locator('#local-workout-name').fill(name);
  await page.locator('#local-workout-duration').fill('40');
  await page.locator('[data-field="name"]').fill('Back Squat');
  await page.locator('[data-field="equipment"]').selectOption('Barbell');
  await page.locator('[data-field="weight"]').fill(String(weight));
  await page.locator('[data-field="reps"]').fill(String(reps));
  await page.getByRole('button', { name: 'Save workout', exact: true }).click();
}

test('successful saves celebrate a verified improvement once and respect reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page);
  await saveSquat(page, 'Improved squat', 110);
  const notice = page.locator('#desktop-notice');
  await expect(notice).toBeVisible();
  await expect(notice).toHaveAttribute('role', 'status');
  await expect(notice).toContainText('New personal record!');
  await expect(notice).toContainText('110 kg × 5 (previously 100 kg × 5)');
  expect(await notice.evaluate(el => getComputedStyle(el).animationName)).toBe('none');
  expect(await page.evaluate(() => window.testWorkoutSaved)).toBe(true);

  await saveSquat(page, 'Tied squat', 110);
  await expect(notice).toHaveText('Saved “Tied squat”.');
  await expect(notice).not.toHaveClass(/local-pr-celebration/);
});

test('a record can improve reps at the same logged load', async ({ page }) => {
  await openApp(page);
  await saveSquat(page, 'More reps', 100, 6);
  await expect(page.locator('#desktop-notice')).toContainText('100 kg × 6 (previously 100 kg × 5)');
});

test('an unsuccessful history load leaves ordinary save feedback', async ({ page }) => {
  await openApp(page, { failHistory: true });
  await saveSquat(page, 'History unavailable', 110);
  await expect(page.locator('#desktop-notice')).toHaveText('Saved “History unavailable”.');
});

test('a failed save leaves the form open without a celebration', async ({ page }) => {
  await openApp(page, { failSave: true });
  await saveSquat(page, 'Failed squat', 110);
  await expect(page.locator('#local-workout-error')).toHaveText('Cannot save workout');
  await expect(page.locator('#desktop-notice')).toBeHidden();
});

test('comparison requires matching earlier evidence and ignores backdated saves', async ({ page }) => {
  await openApp(page);
  const outcome = await page.evaluate(() => {
    const { improvements } = window.BarbellisticsLocalRecords;
    const now = new Date(2026, 6, 3, 8);
    const make = (day, weight, equipment = 'Barbell', unit = 'kg') => ({
      date: new Date(2026, 6, day, 12), timePrecision: 'day',
      exercises: [{ name: 'Back Squat', equipment, sets: [{ weight, unit, reps: 5 }] }],
    });
    const candidate = make(3, 100);
    const count = (workout, history) => improvements(workout, history, { now }).length;
    return {
      firstObservation: count(candidate, []),
      sameDayOnly: count(candidate, [make(3, 85)]),
      differentEquipment: count(candidate, [make(1, 90, 'Dumbbell')]),
      equivalentWeight: count(candidate, [make(1, 220.462, 'Barbell', 'lb')]),
      strongerEarlierSet: count(candidate, [make(1, 105), make(2, 90)]),
      backdatedSession: count(make(2, 100), [make(1, 90)]),
      verifiedMorningSave: count(candidate, [make(1, 90)]),
    };
  });
  expect(outcome).toEqual({
    firstObservation: 0, sameDayOnly: 0, differentEquipment: 0, equivalentWeight: 0,
    strongerEarlierSet: 0, backdatedSession: 0, verifiedMorningSave: 1,
  });
});
