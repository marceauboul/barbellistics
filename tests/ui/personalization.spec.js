import { expect, test } from '@playwright/test';
import { chartStub, supabaseStub } from './helpers/app-fixtures.js';

async function openApp(page, preferences = null) {
  await page.addInitScript(initial => {
    if (sessionStorage.getItem('personalization-test') === null) {
      sessionStorage.setItem('personalization-test', JSON.stringify(initial));
    }
  }, preferences);
  const statefulSupabase = supabaseStub
    .replace("if (table === 'user_preferences') return { onboarding_complete: true };",
      "if (table === 'user_preferences') return JSON.parse(sessionStorage.getItem('personalization-test'));")
    .replace('upsert() { return Promise.resolve({ data: null, error: null }); },', `upsert(values) {
      if (table === 'user_preferences') {
        if (window.rejectPreferenceSave) return Promise.resolve({ error: {message: 'Test save failure'} });
        sessionStorage.setItem('personalization-test', JSON.stringify({ ...resultFor(table), ...values }));
      }
      return Promise.resolve({ data: null, error: null });
    },`);
  await page.route('**/chart.umd.min.js', route => route.fulfill({ contentType: 'text/javascript', body: chartStub }));
  await page.route('**/supabase.min.js', route => route.fulfill({ contentType: 'text/javascript', body: statefulSupabase }));
  await page.route('**/lazpjqivgjjafmyjmvjd.supabase.co/**', route => route.fulfill({ json: [] }));
  await page.goto('/app.html', { waitUntil: 'domcontentloaded' });
}

async function openPreferences(page) {
  await page.locator('#header-settings').click();
  await page.locator('[data-section="preferences"]').click();
}

test('first sign-in saves the athlete profile and highlights the app tour', async ({ page }) => {
  await openApp(page);
  const setup = page.getByRole('dialog', { name: 'Set up your athlete profile' });
  await expect(setup).toBeVisible();
  await expect(setup.getByRole('heading')).toBeFocused();
  await setup.getByLabel('Sex for strength comparisons').selectOption('female');
  await setup.getByLabel('Age').fill('29');
  await setup.getByLabel('Bodyweight (lb)').fill('180');
  await setup.getByLabel('Weight unit').selectOption('kg');
  await expect(setup.getByLabel('Bodyweight (kg)')).toHaveValue('81.6');
  await setup.getByLabel('Bodyweight (kg)').fill('82.5');
  await setup.getByRole('button', { name: 'Continue to tour' }).click();

  const tour = page.locator('#app-tour');
  await expect(tour.getByRole('heading')).toHaveText('Add your workouts');
  await expect(tour.locator('#tour-highlight')).toBeVisible();
  await tour.getByRole('button', { name: 'Next' }).click();
  await expect(tour.getByRole('heading')).toHaveText('Find your training history');
  await tour.getByRole('button', { name: 'Back' }).click();
  await expect(tour.getByRole('heading')).toHaveText('Add your workouts');
  await tour.getByRole('button', { name: 'Next' }).click();
  await tour.getByRole('button', { name: 'Next' }).click();
  await expect(tour.getByRole('heading')).toHaveText('Make it yours in Settings');
  await expect(tour.locator('#tour-highlight')).toBeVisible();
  await tour.getByRole('button', { name: 'Finish tour' }).click();
  await expect(page.locator('#import-section')).toBeVisible();

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('#import-section')).toBeVisible();
  await openPreferences(page);
  await expect(page.locator('#settings-sex')).toHaveValue('female');
  await expect(page.locator('#settings-age')).toHaveValue('29');
  await expect(page.locator('#settings-bodyweight')).toHaveValue('82.5');
  await expect(page.locator('#unit-toggle [data-unit="kg"]')).toHaveClass(/\bactive\b/);
  const replay = page.getByRole('button', { name: 'Replay tour' });
  await replay.click();
  await expect(tour.getByRole('heading')).toHaveText('Add your workouts');
  await page.keyboard.press('Escape');
  await expect(replay).toBeFocused();
});

test('skipping profile persists without collecting athlete data', async ({ page }) => {
  await openApp(page);
  await page.getByRole('button', { name: 'Skip profile' }).click();
  await page.getByRole('button', { name: 'Skip tour' }).click();
  const preferences = await page.evaluate(() => JSON.parse(sessionStorage.getItem('personalization-test')));
  expect(preferences).toMatchObject({ onboarding_complete: true });
  for (const field of ['sex', 'age', 'bodyweight', 'unit_pref']) expect(preferences[field]).toBeUndefined();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('#import-section')).toBeVisible();
  await expect(page.locator('#athlete-setup')).toBeHidden();
});

test('the palette changes controls across color modes and restores on reload', async ({ page }) => {
  await openApp(page, { onboarding_complete: true, theme: 'light' });
  await openPreferences(page);
  const root = page.locator('html');
  const palette = page.getByRole('group', { name: 'Color palette' });
  const save = page.locator('#appearance-status');
  const button = page.locator('#settings-appearance');
  await expect(button).toBeVisible();
  await expect(palette.getByRole('radio', { name: 'Orange' })).toBeChecked();
  await palette.getByRole('radio', { name: 'Forest' }).check();
  await expect(save).toHaveText('Color palette saved.');
  await expect(root).toHaveAttribute('data-accent', 'forest');
  const appliedColor = await root.evaluate(el => getComputedStyle(el).getPropertyValue('--accent').trim());

  await page.getByLabel('Color mode').selectOption('dark');
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await expect(root).toHaveAttribute('data-accent', 'forest');
  expect(await root.evaluate(el => getComputedStyle(el).getPropertyValue('--accent').trim())).not.toBe(appliedColor);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await expect(root).toHaveAttribute('data-accent', 'forest');
  await expect(palette.getByRole('radio', { name: 'Forest' })).toBeChecked();
  await page.evaluate(() => { window.rejectPreferenceSave = true; });
  await palette.getByRole('radio', { name: 'Plum' }).click();
  await expect(save).toContainText('Could not save');
  await expect(root).toHaveAttribute('data-accent', 'forest');
  await expect(palette.getByRole('radio', { name: 'Forest' })).toBeChecked();
});
