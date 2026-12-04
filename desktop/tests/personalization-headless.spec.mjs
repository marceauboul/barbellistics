import { expect, test } from '@playwright/test';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

async function openDesktop(page, initial = {}) {
  await page.addInitScript(initialPreferences => {
    const noop = async () => ({});
    const stored = () => JSON.parse(localStorage.getItem('desktop-test-preferences') || JSON.stringify(initialPreferences));
    window.barbellisticsLocal = new Proxy({
      platform: 'darwin',
      getPreferences: async () => stored(),
      savePreferences: async value => {
        if (window.rejectPreferenceSave) return { ok: false };
        localStorage.setItem('desktop-test-preferences', JSON.stringify({ ...stored(), ...value }));
        return { ok: true };
      },
      loadWorkouts: async () => [],
      getStandards: async () => ({ strength_standards: [], age_multipliers: [] }),
      getWindowState: async () => ({
        platform: 'darwin', focused: true, fullScreen: false, reducedTransparency: false,
        dark: stored().theme === 'dark', appearance: stored().theme || 'system',
      }),
      getAIStatus: async () => ({ configured: false }),
      getProviderStatus: async () => [],
      getUpdateStatus: async () => ({ phase: 'idle', version: '0.2.8', automatic: false }),
      onWindowState: () => {}, onCommand: () => {}, onUpdateState: () => {},
    }, { get: (target, key) => target[key] || noop });
  }, initial);
  await page.goto(pathToFileURL(resolve('desktop/ui/app.html')).href);
  await expect.poll(() => page.evaluate(() => _historyFullyLoaded)).toBe(true);
}

test('first offline launch saves profile and appearance through the desktop bridge', async ({ page }) => {
  await openDesktop(page);
  const setup = page.locator('#athlete-setup');
  await expect(setup).toBeVisible();
  await expect(setup.getByRole('heading')).toBeFocused();
  await setup.getByLabel('Sex for strength comparisons').selectOption('female');
  await setup.getByLabel('Age').fill('29');
  await setup.getByLabel('Bodyweight (lb)').fill('180');
  await setup.getByRole('button', { name: 'Continue to tour' }).click();
  const tour = page.locator('#app-tour');
  await expect(tour).toContainText('Import your workout history');
  await expect(tour.locator('#tour-highlight')).toBeVisible();
  await tour.getByRole('button', { name: 'Next' }).click();
  await expect(tour.getByRole('heading')).toHaveText('Find your training history');
  await tour.getByRole('button', { name: 'Next' }).click();
  await expect(tour.getByRole('heading')).toHaveText('Make it yours in Settings');
  await expect(tour.locator('#tour-highlight')).toBeVisible();
  await tour.getByRole('button', { name: 'Finish tour' }).click();
  await expect(page.locator('#import-section')).toBeVisible();
  await page.locator('[data-desktop-nav="settings"]').click();
  await expect(page.getByLabel('Color mode')).toHaveValue('system');
  const primaryBackground = page.locator('#desktop-new-workout');
  const orangeButton = await primaryBackground.evaluate(el => getComputedStyle(el).backgroundColor);
  await page.getByRole('radio', { name: 'Ocean' }).check();
  await expect(page.locator('#appearance-status')).toHaveText('Color palette saved.');
  expect(await primaryBackground.evaluate(el => getComputedStyle(el).backgroundColor)).not.toBe(orangeButton);
  await page.getByLabel('Color mode').selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  await page.reload();
  await expect(page.locator('#athlete-setup')).toBeHidden();
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'ocean');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.locator('[data-desktop-nav="settings"]').click();
  await expect(page.locator('#settings-bodyweight')).toHaveValue('180');
  expect(await page.evaluate(() => barbellisticsLocal.getPreferences())).toMatchObject({
    sex: 'female', age: 29, unit_pref: 'lb', bodyweight: 81.65, onboarding_complete: true, accent_palette: 'ocean',
  });
});

test('setup can be skipped and the tour can be replayed in a small desktop window', async ({ page }) => {
  await page.setViewportSize({ width: 780, height: 600 });
  await openDesktop(page);
  await page.getByRole('button', { name: 'Skip profile' }).click();
  await page.getByRole('button', { name: 'Skip tour' }).click();
  expect(await page.evaluate(() => barbellisticsLocal.getPreferences())).toEqual({ onboarding_complete: true });

  await page.locator('[data-desktop-nav="settings"]').click();
  const replay = page.getByRole('button', { name: 'Replay tour' });
  await replay.click();
  const tour = page.locator('#app-tour');
  await expect(tour.getByRole('heading')).toHaveText('Add your workouts');
  await tour.getByRole('button', { name: 'Next' }).click();
  await tour.getByRole('button', { name: 'Back' }).click();
  await expect(tour.getByRole('heading')).toHaveText('Add your workouts');
  await page.keyboard.press('Escape');
  await expect(replay).toBeFocused();
});

test('an older local preference file skips setup and a failed palette save restores its previous color', async ({ page }) => {
  await openDesktop(page, { theme: 'dark', unit_pref: 'kg' });
  await expect(page.locator('#athlete-setup')).toBeHidden();
  await page.locator('[data-desktop-nav="settings"]').click();
  await page.evaluate(() => { window.rejectPreferenceSave = true; });
  await page.getByRole('radio', { name: 'Forest' }).click();
  await expect(page.locator('#appearance-status')).toContainText('Could not save');
  await expect(page.getByRole('radio', { name: 'Orange' })).toBeChecked();
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'orange');
});
