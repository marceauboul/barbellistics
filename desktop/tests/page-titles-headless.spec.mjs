import { test, expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

// The toolbar title (#desktop-toolbar-title) is the page title. A tab must never repeat it in its
// content: no visible h1/h2, no heading that restates the tab name, and no section heading as the
// very first thing on the page. Every tab is checked, so a new tab is covered without editing this.

const appUrl = pathToFileURL(resolve('desktop/ui/app.html')).href;

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    // Hyrox shows only when the library mentions it; switch it on so it is checked too.
    const preferences = { onboarding_complete: true, crossfit_tab: 'on', hyrox_tab: 'on' };
    const noop = async () => ({});
    window.barbellisticsLocal = new Proxy({
      platform: 'darwin',
      getPreferences: async () => preferences,
      savePreferences: async value => Object.assign(preferences, value),
      loadWorkouts: async () => [],
      getStandards: async () => ({ strength_standards: [], age_multipliers: [] }),
      getWindowState: async () => ({ platform: 'darwin', focused: true, fullScreen: false, dark: false, appearance: 'light' }),
      getAIStatus: async () => ({ configured: false }),
      getProviderStatus: async () => [],
      getUpdateStatus: async () => ({ phase: 'idle' }),
      onWindowState: () => {}, onCommand: () => {}, onUpdateState: () => {},
    }, { get: (target, key) => target[key] || noop });
  });
  await page.setViewportSize({ width: 1380, height: 900 });
  await page.goto(appUrl);
  await expect.poll(() => page.evaluate(() => _historyFullyLoaded)).toBe(true);
  await page.getByRole('button', { name: 'Try sample data', exact: true }).click();
});

test('every tab shows its title once, in the toolbar', async ({ page }) => {
  const tabs = await page.$$eval('[data-desktop-nav]', els => els.filter(el => !el.hidden && !el.disabled).map(el => el.dataset.desktopNav));
  expect(tabs.length).toBeGreaterThan(8);
  const problems = [];
  for (const name of tabs) {
    await page.locator(`[data-desktop-nav="${name}"]`).click();
    const toolbar = page.locator('#desktop-toolbar-title');
    await expect(toolbar).not.toHaveText('');
    const found = await page.evaluate(() => {
      const words = text => text.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
      const title = words(document.getElementById('desktop-toolbar-title').textContent);
      const tab = document.querySelector('.tab-content.active');
      if (!tab) return ['no active tab'];
      const visible = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
      const issues = [];
      for (const heading of tab.querySelectorAll('h1, h2, h3, h4, .section-heading')) {
        if (!visible(heading) || heading.closest('[role="dialog"], dialog')) continue;
        // The heading's own words, without its subtitle, menu or buttons.
        const own = [...heading.childNodes].filter(node => node.nodeType === Node.TEXT_NODE).map(node => node.textContent).join(' ');
        const text = words(own);
        // A card title may start like the tab name ("Volume by Muscle Group per Week"); a restated name may add one word at most.
        const restates = text && (text === title || title.startsWith(text) || (text.startsWith(title) && text.split(' ').length <= title.split(' ').length + 1));
        if (/^H[12]$/.test(heading.tagName)) issues.push(`page-level ${heading.tagName.toLowerCase()} "${own.trim()}"`);
        else if (restates) issues.push(`heading repeats the title: "${own.trim()}"`);
      }
      const opener = [...tab.querySelectorAll('*')].find(el => visible(el) && el.children.length === 0 && el.textContent.trim());
      if (opener?.closest('.section-heading')) issues.push(`opens on a section heading "${opener.textContent.trim()}"`);
      return issues;
    });
    for (const issue of found) problems.push(`${name}: ${issue}`);
  }
  expect(problems).toEqual([]);
});
