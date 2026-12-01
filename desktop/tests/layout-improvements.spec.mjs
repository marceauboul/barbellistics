import { test, expect, _electron as electron } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

test('desktop layouts expand and remain usable when the window narrows', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'barbellistics-layout-'));
  const root = resolve(fileURLToPath(new URL('../../', import.meta.url)));
  let app;
  try {
    app = await electron.launch({ args: [root], env: { ...process.env, BARBELLISTICS_TEST_DATA_DIR: directory } });
    const page = await app.firstWindow();
    await expect(page.locator('.local-badge')).toHaveText('LOCAL · FREE');
    await expect.poll(() => page.evaluate(() => _historyFullyLoaded)).toBe(true);
    await page.getByRole('button', { name: 'Try sample data', exact: true }).click();
    await page.setViewportSize({ width: 1920, height: 1080 });
    const overview = await page.evaluate(() => {
      const metrics = [...document.querySelectorAll('#stats-grid > *')].map(el => el.getBoundingClientRect().top);
      return { metrics, next: document.querySelector('#stats-grid').nextElementSibling.className };
    });
    expect(new Set(overview.metrics).size).toBe(1);
    expect(overview.next).toContain('cal-outer');
    await page.evaluate(() => switchTab('comparison'));
    await expect(page.locator('#cmp-period-section .cmp-section-title')).toBeHidden();
    const tall = await page.locator('#cmpRaceChart').evaluate(el => el.parentElement.clientHeight);
    expect(tall).toBeGreaterThan(500);
    await page.evaluate(() => switchTab('settings'));
    await expect(page.locator('.settings-page-heading')).toBeHidden();
    expect(await page.locator('.settings-content').evaluate(el => el.clientWidth)).toBeGreaterThan(1000);
    for (const width of [800, 1200, 1920]) {
      await page.setViewportSize({ width, height: 850 });
      await page.evaluate(() => switchTab('overview'));
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    }
  } finally {
    if (app) await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});
