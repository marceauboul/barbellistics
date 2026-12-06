import { expect, test } from '@playwright/test';
import { chartStub, supabaseStub } from './helpers/app-fixtures.js';

async function openSettings(page) {
  await page.route('https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js', r => r.fulfill({ contentType: 'text/javascript', body: chartStub }));
  await page.route('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js', r => r.fulfill({ contentType: 'text/javascript', body: supabaseStub }));
  await page.route('https://lazpjqivgjjafmyjmvjd.supabase.co/**', r => r.fulfill({ contentType: 'application/json', body: '[]' }));
  await page.goto('/app.html');
  await page.waitForFunction(() => _historyFullyLoaded);
  await page.evaluate(() => {
    _creds.liftosaur = { connected: true };
    _creds.hevy = { connected: true };
    _prefs.auto_reload = { liftosaur: true, hevy: false, strava: false };
    _dbLastSync.liftosaur = Date.now() - 3600000;
    showDashboard(); switchTab('settings');
    updateLiftosaurSettingsUI(); updateHevyUI();
  });
}

test('settings keeps labels, masked keys, and account controls easy to find', async ({ page }) => {
  await openSettings(page);
  await expect(page.locator('#hevy-status-pill')).toHaveText('Key saved · not synced');
  await expect(page.locator('#hevy-connected-state .saved-key-dots')).toHaveText('••••••••••••');
  await expect(page.locator('#hevy-key-input')).toHaveValue('');
  await page.locator('#hevy-change-key-btn').click();
  await page.locator('#hevy-new-key-input').fill('synthetic-unsaved-key');
  await page.locator('#hevy-change-key').getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('#hevy-new-key-input')).toHaveValue('');
  await expect(page.locator('#hevy-change-key-btn')).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#liftosaur-auto-toggle').locator('..').locator('.toggle-state-label')).toHaveText('On');
  await expect(page.locator('#hevy-auto-toggle').locator('..').locator('.toggle-state-label')).toHaveText('Off');

  for (const section of ['preferences', 'data', 'subscription', 'sources']) {
    const button = page.locator(`.settings-sidebar-item[data-section="${section}"]`);
    await button.click();
    await expect(button).toHaveAttribute('aria-current', 'page');
    await expect(page.locator(`#settings-${section}`)).toBeVisible();
    expect(await button.locator('.settings-nav-copy > span').evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThan(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  }
  await page.goBack();
  await expect(page.locator('#settings-subscription')).toBeVisible();
  await expect(page.locator('#settings-subscription #settings-user-email')).toBeVisible();
  await expect(page.locator('#settings-subscription').getByRole('button', { name: 'Delete Account & All Data' })).toBeVisible();
});

test('sync state reflects an actual request, a rejected key, and a successful retry', async ({ page }) => {
  await openSettings(page);
  let pending;
  await page.route('**/functions/v1/proxy-api', route => { pending = route; });
  const sync = page.locator('#hevy-connected-state > .conn-actions > button');
  await sync.click();
  await expect(page.locator('#hevy-status-pill')).toHaveText('Syncing…');
  await expect(sync).toBeDisabled();
  await expect(page.locator('#sources-summary-stat')).toContainText('1 syncing');
  await expect.poll(() => !!pending).toBe(true);
  await pending.fulfill({ status: 401, contentType: 'application/json', body: '{}' });
  await expect(page.locator('#hevy-status-pill')).toHaveText('Needs attention');
  await expect(page.locator('#hevy-health-detail')).toContainText('rejected your API key');
  await expect(sync).toBeEnabled();
  pending = null;
  await sync.click();
  await expect.poll(() => !!pending).toBe(true);
  await pending.fulfill({ contentType: 'application/json', body: '{"workouts":[],"page_count":1}' });
  await expect(page.locator('#hevy-status-pill')).toHaveText('Synced');
  await expect(page.locator('#hevy-health-detail')).toContainText('No workouts are currently loaded');
  await expect(page.locator('#hevy-error')).toBeHidden();
  await expect(sync).toBeEnabled();
});

test('desktop connection and AI fields indicate saved keys without receiving a secret', async ({ page }) => {
  await openSettings(page);
  await page.evaluate(() => {
    window.providerStates = [{ provider: 'hevy', connected: true, lastSync: Date.now() }];
    window.barbellisticsLocal = {
      getProviderStatus: async () => window.providerStates,
      getAIStatus: async () => ({ configured: true, active: 'claude', provider: 'Claude', modelLabel: 'Claude Sonnet 4.6', notes: false, transcribe: false,
        providers: [{ id: 'claude', name: 'Claude', configured: true, modelLabel: 'Claude Sonnet 4.6' }, { id: 'openai', name: 'OpenAI', configured: false }, { id: 'chatgpt', name: 'ChatGPT', configured: false }] }),
      getUpdateStatus: async () => ({ phase: 'current', version: '0.2.1' }),
      onUpdateState: () => {},
    };
    window.BarbellisticsLocalUI = { showError: error => { throw error; } };
    const updateNav = document.createElement('div'); updateNav.id = 'desktop-settings-nav'; document.body.append(updateNav);
  });
  // The desktop loads the sync coordinator before the connection cards, which subscribe to it.
  await page.addScriptTag({ url: '/js/local-sync.js' });
  await page.addScriptTag({ url: '/js/local-integrations.js' });
  await page.addScriptTag({ url: '/js/local-ai.js' });
  await page.addScriptTag({ url: '/js/local-updates.js' });
  await page.evaluate(async () => { BarbellisticsLocalIntegrations.setup(); BarbellisticsLocalAI.setup(); BarbellisticsLocalUpdates.setup(); await BarbellisticsLocalIntegrations.refreshStatus(); });
  const card = page.locator('#local-provider-hevy');
  await expect(card.locator('[data-status]')).toHaveText('Synced');
  await expect(card.locator('input[type="password"]')).toHaveAttribute('placeholder', '••••••••••••');
  await expect(card.locator('input[type="password"]')).toHaveValue('');
  await expect(card.locator('[data-saved-key]')).toBeVisible();
  await page.evaluate(async () => { providerStates[0].error = 'Key rejected'; await BarbellisticsLocalIntegrations.refreshStatus(); });
  await expect(card.locator('[data-status]')).toHaveText('Needs attention');
  await page.evaluate(async () => { providerStates[0].busy = true; await BarbellisticsLocalIntegrations.refreshStatus(); });
  await expect(card.locator('[data-status]')).toHaveText('Syncing…');
  await expect(card.locator('input[type="password"]')).toBeDisabled();
  await page.locator('.settings-sidebar-item[data-section="ai"]').click();
  await expect(page.locator('#settings-ai')).toBeVisible();
  await expect(page.locator('.settings-sidebar-item[data-section="ai"]')).toHaveAttribute('aria-current', 'page');
  // A saved key shows as "In use" with its actions; the key itself never comes back to the page.
  await expect(page.locator('#local-ai-pill')).toHaveText('In use');
  await expect(page.locator('#local-ai-key-form')).toBeHidden();
  await page.locator('#local-ai-replace').click();
  await expect(page.locator('#local-ai-key')).toBeVisible();
  await expect(page.locator('#local-ai-key')).toHaveValue('');
  const updates = page.locator('.settings-sidebar-item').filter({ hasText: /^Updates\b/ });
  await updates.click();
  await expect(updates).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('#settings-updates')).toBeVisible();
});
