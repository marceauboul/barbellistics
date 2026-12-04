import { expect, test } from '@playwright/test';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

test('first offline launch saves profile and appearance through the desktop bridge', async ({ page }) => {
  await page.addInitScript(() => {
    const noop = async () => ({});
    const stored = () => JSON.parse(localStorage.getItem('desktop-test-preferences') || '{}');
    window.barbellisticsLocal = new Proxy({
      platform: 'darwin',
      getPreferences: async () => stored(),
      savePreferences: async value => {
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
  });
  await page.goto(pathToFileURL(resolve('desktop/ui/app.html')).href);
  const setup = page.locator('#athlete-setup');
  await expect(setup).toBeVisible();
  await setup.getByLabel('Bodyweight (lb)').fill('180');
  await setup.getByRole('button', { name: 'Continue to tour' }).click();
  const tour = page.locator('#app-tour');
  await expect(tour).toContainText('Import your workout history');
  await expect(tour.locator('#tour-highlight')).toBeVisible();
  await tour.getByRole('button', { name: 'Skip tour' }).click();
  await page.locator('[data-desktop-nav="settings"]').click();
  await expect(page.getByLabel('Color mode')).toHaveValue('system');
  await page.getByRole('radio', { name: 'Ocean' }).check();
  await expect(page.locator('#appearance-status')).toHaveText('Color palette saved.');
  await page.getByLabel('Color mode').selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  await page.reload();
  await expect(page.locator('#athlete-setup')).toBeHidden();
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'ocean');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.locator('[data-desktop-nav="settings"]').click();
  await expect(page.locator('#settings-bodyweight')).toHaveValue('180');
  expect(await page.evaluate(() => barbellisticsLocal.getPreferences())).toMatchObject({ bodyweight: 81.65, onboarding_complete: true, accent_palette: 'ocean' });
});
