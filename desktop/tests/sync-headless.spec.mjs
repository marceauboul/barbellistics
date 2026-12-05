// Sync status end to end: Overview strip, toolbar button, Settings cards and failure states.
import { test, expect } from '@playwright/test';
import { launchWithProviders } from './helpers/providers.mjs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
let desktop, page, errors, directory;
const card = name => page.locator(`#local-provider-${name}`);
const strip = () => page.locator('#local-sync-strip');
async function sources() { await page.evaluate(() => { document.getElementById('import-section').style.display='none';document.getElementById('dashboard').style.display='block';switchTab('settings');switchSettingsTab('sources'); }); }
async function connect(name) {
  await sources();
  await card(name).locator('[data-credential="key"]').fill(`synthetic-${name}-desktop-key`);
  await card(name).locator('[data-connect]').click();
  await expect(card(name).locator('.local-provider-message')).toContainText('Synced: 1 new');
}
const overview = () => page.locator('[data-desktop-nav="overview"]').click();
test.beforeEach(async () => { directory = await mkdtemp(join(tmpdir(),'barbellistics-sync-')); ({ desktop, page, errors } = await launchWithProviders(directory)); });
test.afterEach(async () => { if (desktop) await desktop.close(); await rm(directory,{ recursive:true,force:true }); });

test('Overview shows what synced, from which app and when, with a one-click refresh', async ({}, info) => {
  await connect('hevy'); await connect('garmin');
  await overview();
  await expect(strip()).toBeVisible();
  await expect(strip()).toHaveAttribute('data-tone','synced');
  await expect(strip().locator('.sync-strip-copy strong')).toHaveText('Up to date');
  await expect(strip().locator('.sync-source')).toHaveText([/Hevy\s*just now/, /Garmin\s*just now/]);
  await expect(strip().locator('.sync-strip-result')).toContainText('added 2 workouts');
  await expect(strip().locator('.sync-strip-result')).toContainText('Last successful sync (just now)');
  await expect(strip().locator('.sync-strip-new li')).toHaveCount(2);
  await expect(strip().locator('.sync-strip-new')).toContainText('Hevy squat session');
  await page.screenshot({ path:info.outputPath('overview-synced.png') });
  // Smallest desktop window, light appearance: the strip wraps instead of overflowing.
  await desktop.evaluate(({ BrowserWindow, nativeTheme }) => { nativeTheme.themeSource = 'light'; BrowserWindow.getAllWindows()[0].setSize(780,680); });
  await expect.poll(() => strip().evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await page.screenshot({ path:info.outputPath('overview-synced-narrow-light.png') });
  await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1380,940));
  // Refresh: nothing new, and the person stays on Overview.
  await strip().getByRole('button',{ name:'Sync now' }).click();
  await expect(page.locator('#desktop-notice')).toContainText('you are up to date');
  await expect(strip().locator('.sync-strip-result')).toContainText('checked 2 workouts; nothing new');
  expect(await page.evaluate(() => document.body.dataset.desktopTab)).toBe('overview');
  // The toolbar button and ⌘R menu reach the same sync.
  await expect(page.locator('#desktop-sync-now')).toHaveAttribute('aria-label',/Sync now · Up to date/);
  await desktop.evaluate(() => { globalThis.__providersTest.hang = true; });
  await page.locator('#desktop-sync-now').click();
  await expect(strip()).toHaveAttribute('data-tone','syncing');
  await expect(strip().locator('.sync-strip-copy strong')).toHaveText(/Syncing Hevy and Garmin/);
  await expect(page.locator('#desktop-sync-now')).toHaveAttribute('aria-busy','true');
  await page.screenshot({ path:info.outputPath('overview-syncing.png') });
  // Status polls every second; the Cancel button must stay the same element so a click lands.
  await strip().getByRole('button',{ name:'Cancel' }).evaluate(button => { button.dataset.probe = 'kept'; });
  await page.waitForTimeout(2500);
  await expect(strip().locator('[data-probe="kept"]')).toHaveCount(1);
  await strip().getByRole('button',{ name:'Cancel' }).click();
  await expect(strip()).toHaveAttribute('data-tone','synced');
  expect(await page.evaluate(() => hevyWorkouts.length)).toBe(1);
  expect(errors).toEqual([]);
});

test('a refused key and an outage are explained on Overview and in Settings, and history is kept', async ({}, info) => {
  await connect('hevy');
  await desktop.evaluate(() => { globalThis.__providersTest.status = 401; });
  await overview();
  await strip().getByRole('button',{ name:'Sync now' }).click();
  await expect(strip()).toHaveAttribute('data-tone','error');
  await expect(strip().locator('.sync-strip-copy strong')).toHaveText('Hevy needs attention');
  await expect(strip().locator('.sync-strip-copy span')).toContainText('Reconnect it in Settings → Sources');
  await expect(strip().locator('.sync-source')).toContainText('Reconnect needed');
  await expect(page.locator('#desktop-notice')).toContainText('Hevy could not sync: Provider denied access');
  await expect(page.locator('#desktop-notice')).not.toContainText('invoking remote method');
  await expect(page.locator('#desktop-sync-now .desktop-sync-badge')).toBeVisible();
  await page.screenshot({ path:info.outputPath('overview-error.png') });
  // Automatic sync does not keep retrying a refused key.
  expect(await page.evaluate(async () => (await barbellisticsLocal.prepareProviderSync('hevy','auto')).skipped)).toBe(true);
  await strip().getByRole('button',{ name:'Open Sources' }).click();
  await expect(card('hevy').locator('.local-provider-message')).toContainText('Automatic sync is paused until you reconnect');
  expect(await page.evaluate(() => hevyWorkouts.length)).toBe(1);
  // Reconnecting clears the problem everywhere.
  await desktop.evaluate(() => { globalThis.__providersTest.status = 200; });
  await card('hevy').locator('[data-credential="key"]').fill('synthetic-hevy-desktop-key');
  await card('hevy').locator('[data-connect]').click();
  await expect(card('hevy').locator('.local-provider-message')).toContainText('Synced: nothing new');
  await overview();
  await expect(strip()).toHaveAttribute('data-tone','synced');
  // A network outage backs off instead of retrying at once.
  await desktop.evaluate(() => { const https = process.getBuiltinModule('node:https'); globalThis.__realRequest = https.request;
    https.request = () => { const { EventEmitter } = process.getBuiltinModule('node:events'); const req = new EventEmitter(); req.write = () => {}; req.destroy = () => {}; req.end = () => setImmediate(() => req.emit('error', new Error('offline'))); return req; }; });
  await strip().getByRole('button',{ name:'Sync now' }).click();
  await expect(strip().locator('.sync-source')).toContainText('Offline · will retry');
  await expect(strip().locator('.sync-strip-copy span')).toContainText('Trying again at');
  expect(errors).toEqual([]);
});

test('sample data hides sync, and turning automatic sync off is remembered', async () => {
  await connect('hevy');
  await sources();
  await expect(page.locator('#local-auto-sync')).toBeChecked();
  await page.locator('#local-auto-sync').uncheck();
  expect(await page.evaluate(async () => (await barbellisticsLocal.getPreferences()).auto_sync)).toBe(false);
  await overview();
  await expect(strip().locator('.sync-strip-copy span')).toContainText('Automatic sync is off');
  await page.evaluate(() => loadSampleData());
  await expect(strip()).toBeHidden();
  await expect(page.locator('#desktop-sync-now')).toBeHidden();
  expect(errors).toEqual([]);
});
