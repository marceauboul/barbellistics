import { test, expect, _electron as electron } from '@playwright/test';
import { dismissFirstRun } from './helpers/first-run.mjs';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('../../', import.meta.url)));
let desktop, page, directory;
const errors = [];
async function launch() {
  desktop = await electron.launch({
    timeout: 30000,
    ...(process.env.BARBELLISTICS_TEST_EXECUTABLE ? { executablePath: process.env.BARBELLISTICS_TEST_EXECUTABLE, args: [] } : { args: [root] }),
    env: { ...process.env, BARBELLISTICS_TEST_DATA_DIR: directory },
  });
  page = await desktop.firstWindow();
  errors.length = 0;
  page.on('pageerror', error => errors.push(error.message));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.local-badge')).toHaveText('LOCAL · FREE');
  await expect.poll(() => page.evaluate(() => _historyFullyLoaded)).toBe(true);
  await dismissFirstRun(page);
}
const saved = () => page.evaluate(() => barbellisticsLocal.getPreferences());
async function logSquat() {
  await page.getByRole('button', { name: 'Log a workout', exact: true }).first().click();
  await page.locator('#local-workout-name').fill('Squat day');
  await page.locator('[data-field="name"]').fill('Back Squat');
  await page.locator('[data-field="weight"]').fill('225');
  await page.getByRole('button', { name: 'Save workout', exact: true }).click();
  await expect.poll(() => page.evaluate(() => allWorkouts.length)).toBe(1);
}
test.beforeEach(async () => { directory = await mkdtemp(join(tmpdir(), 'barbellistics-settings-')); await launch(); });
test.afterEach(async () => { if (desktop) await desktop.close(); await rm(directory, { recursive: true, force: true }); });

test('preferences save as they change, survive restart, and use one save model', async () => {
  await page.locator('[data-desktop-nav="settings"]').click();
  await expect(page.locator('#settings-preferences')).toBeVisible();
  const tabs = await page.locator('.settings-sidebar-item').evaluateAll(items => items.map(item => item.dataset.section || item.textContent.trim()));
  expect(tabs.slice(0, 2)).toEqual(['preferences', 'sources']);
  await expect(page.getByRole('button', { name: 'Save Preferences' })).toHaveCount(0);
  await expect(page.locator('#settings-preferences')).not.toContainText('Local profile');

  await page.locator('#settings-mev').fill('12');
  await expect(page.locator('#desktop-save-state')).toHaveText('Saved ✓');
  expect((await saved()).mev).toBe(12);
  await page.locator('#settings-1rm-formula').selectOption('brzycki');
  await expect.poll(async () => (await saved()).orm_formula).toBe('brzycki');
  const toggle = page.locator('#settings-bw-toggle');
  const enabled = await toggle.isChecked();
  await toggle.setChecked(!enabled);
  await expect.poll(async () => (await saved()).bw_volume_enabled).toBe(!enabled);
  await page.getByRole('button', { name: 'kg', exact: true }).click();
  await expect.poll(async () => (await saved()).unit_pref).toBe('kg');
  await page.locator('#settings-bodyweight').fill('82.5');
  await expect.poll(async () => (await saved()).bodyweight).toBe(82.5);

  await desktop.close(); desktop = null;
  await launch();
  await page.locator('[data-desktop-nav="settings"]').click();
  await expect(page.locator('#settings-mev')).toHaveValue('12');
  await expect(page.locator('#settings-1rm-formula')).toHaveValue('brzycki');
  await expect(page.locator('#settings-bodyweight')).toHaveValue('82.5');
  expect(await page.locator('#settings-bw-toggle').isChecked()).toBe(!enabled);
  expect(errors).toEqual([]);
});

test('invalid values are flagged inline and never saved; programmatic fills never save', async () => {
  await page.locator('[data-desktop-nav="settings"]').click();
  await page.locator('#settings-age').fill('30');
  await expect.poll(async () => (await saved()).age).toBe(30);
  await page.locator('#settings-age').fill('7');
  await expect(page.locator('#settings-settings-age-error')).toHaveText('Age must be a whole number from 10 to 120.');
  await expect(page.locator('#settings-age')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#desktop-save-state')).toContainText('Not saved');
  await page.locator('#settings-mrv').fill('5');
  await expect(page.locator('#settings-settings-mrv-error')).toContainText("MRV can't be below your MEV");
  await page.locator('#settings-goal-monthly').fill('24');
  await expect.poll(async () => (await saved()).workout_goal_monthly).toBe(24);
  expect((await saved()).age).toBe(30);
  expect((await saved()).mrv).toBeUndefined();
  await page.locator('#settings-age').fill('31');
  await expect(page.locator('#settings-settings-age-error')).toHaveCount(0);
  await expect.poll(async () => (await saved()).age).toBe(31);

  // Filling fields from code (as a demo profile would) must not write anything.
  const before = await saved();
  await page.evaluate(() => {
    document.getElementById('settings-sex').value = 'female';
    document.getElementById('settings-bodyweight').value = '123';
    document.getElementById('settings-hiit-label').value = 'Demo';
    _initSettingsUI();
  });
  await page.waitForTimeout(900);
  expect(await saved()).toEqual(before);
  expect(errors).toEqual([]);
});

test('a failed save is reported inline and in the notice, and preferences stay unchanged', async () => {
  await page.locator('[data-desktop-nav="settings"]').click();
  await desktop.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('local:preferences:save');
    ipcMain.handle('local:preferences:save', () => { throw new Error('Disk is full.'); });
  });
  await page.locator('#settings-goal-weekly').fill('5');
  await expect(page.locator('#desktop-save-state')).toHaveText("Couldn't save");
  await expect(page.locator('#desktop-notice')).toContainText('Preferences were not saved');
  await expect(page.locator('#desktop-notice')).toContainText('Disk is full.');
  expect(await page.evaluate(() => _prefs.workout_goal_weekly ?? null)).not.toBe(5);
  expect(errors).toEqual([]);
});

test('Strength Standards collects the profile inline and renders standards immediately', async () => {
  await logSquat();
  await page.locator('[data-desktop-nav="standards"]').click();
  const editor = page.locator('#std-profile-editor');
  await expect(editor).toBeVisible();
  await expect(page.locator('#std-profile-edit')).toBeHidden();
  await expect(page.locator('#std-bars-container .std-card')).toHaveCount(0);
  await editor.getByLabel('Sex').selectOption('male');
  await editor.getByLabel('Age').fill('35');
  await editor.locator('[data-pref="settings-bodyweight"]').fill('190');
  await editor.locator('[data-pref="settings-bodyweight"]').blur();
  await expect(page.locator('#std-bars-container .std-card').first()).toBeVisible();
  await expect(page.locator('#std-bw-display')).toHaveText('190 lbs');
  await expect(editor).toBeHidden();
  expect(await saved()).toMatchObject({ sex: 'male', age: 35 });
  expect((await saved()).bodyweight).toBeCloseTo(190 / 2.20462, 1);

  // Edit reopens the same form, and Settings shows the same values.
  await page.locator('#std-profile-edit').click();
  await expect(editor).toBeVisible();
  await expect(editor.getByLabel('Age')).toHaveValue('35');
  await editor.getByLabel('Age').fill('200');
  await expect(page.locator('#std-profile-settings-age-error')).toBeVisible();
  await expect.poll(async () => (await saved()).age).toBe(35);
  await editor.getByLabel('Age').fill('41');
  await expect.poll(async () => (await saved()).age).toBe(41);
  await page.locator('[data-desktop-nav="settings"]').click();
  await expect(page.locator('#settings-age')).toHaveValue('41');
  await expect(page.locator('#settings-sex')).toHaveValue('male');
  expect(errors).toEqual([]);
});

test('backup is labelled, and the last-backup time updates after saving one', async () => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const backupButton = page.getByRole('button', { name: 'Back up your library' });
  await expect(backupButton).toBeVisible();
  await expect(backupButton).toContainText('Back up');
  await expect(page.locator('#desktop-last-backup')).toHaveText('No backup saved yet');
  const file = join(directory, 'portable.json');
  await desktop.evaluate(({ dialog }, path) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: path }); }, file);
  await backupButton.click();
  await expect(page.locator('#desktop-last-backup')).toHaveText('Last backup: just now');
  expect(JSON.parse(await readFile(file, 'utf8'))._meta.format_version).toBe('local-1');
  const status = await page.evaluate(() => barbellisticsLocal.getBackupStatus());
  expect(Object.keys(status)).toEqual(['lastManualBackupAt']);
  await page.setViewportSize({ width: 900, height: 900 });
  await expect(backupButton.locator('span')).toBeHidden();
  await desktop.close(); desktop = null;
  await launch();
  await expect(page.locator('#desktop-last-backup')).toHaveText('Last backup: just now');
  expect(errors).toEqual([]);
});

test('an offline chip explains what still works', async () => {
  const chip = page.locator('#desktop-offline');
  await expect(chip).toBeHidden();
  await page.evaluate(() => { Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false }); dispatchEvent(new Event('offline')); });
  await expect(chip).toBeVisible();
  await expect(chip).toHaveAttribute('title', 'Offline — everything still works; syncs and AI need internet');
  await page.evaluate(() => { Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true }); dispatchEvent(new Event('online')); });
  await expect(chip).toBeHidden();
  expect(errors).toEqual([]);
});
