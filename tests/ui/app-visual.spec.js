import { expect, test } from '@playwright/test';

const chartStub = `
  window.Chart = class Chart {
    static defaults = { plugins: { legend: {} }, borderColor: '', scale: { grid: {}, border: {} } };
    static register() {}
    constructor(canvas, config) {
      this.canvas = canvas;
      this.config = config;
      this.data = config.data || {};
      this.options = config.options || {};
    }
    update() {}
    destroy() {}
    resize() {}
    toBase64Image() { return ''; }
  };
`;

const supabaseStub = `
  (() => {
    const session = {
      access_token: 'playwright-token',
      user: { id: 'playwright-user', email: 'ui-test@example.com' }
    };
    function resultFor(table) {
      if (table === 'user_preferences' || table === 'subscriptions') return null;
      return [];
    }
    function query(table) {
      const builder = {
        select() { return this; },
        eq() { return this; },
        gte() { return this; },
        lt() { return this; },
        order() { return this; },
        range() { return this; },
        update() { return this; },
        delete() { return this; },
        upsert() { return Promise.resolve({ data: null, error: null }); },
        single() { return Promise.resolve({ data: resultFor(table), error: null }); },
        maybeSingle() { return Promise.resolve({ data: resultFor(table), error: null }); },
        then(resolve) { return Promise.resolve({ data: resultFor(table), error: null }).then(resolve); },
        catch() { return Promise.resolve({ data: resultFor(table), error: null }); }
      };
      return builder;
    }
    window.supabase = {
      createClient() {
        return {
          auth: {
            getSession: () => Promise.resolve({ data: { session }, error: null }),
            onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
            signOut: () => Promise.resolve({ error: null }),
            updateUser: () => Promise.resolve({ data: {}, error: null })
          },
          from: query,
          functions: {
            invoke: () => Promise.resolve({ data: {}, error: null })
          }
        };
      }
    };
  })();
`;

async function preparePage(page) {
  await page.route('https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js', route => {
    route.fulfill({ status: 200, contentType: 'text/javascript', body: chartStub });
  });
  await page.route('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js', route => {
    route.fulfill({ status: 200, contentType: 'text/javascript', body: supabaseStub });
  });
  await page.route('https://lazpjqivgjjafmyjmvjd.supabase.co/**', route => {
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  const consoleErrors = [];
  page.on('console', message => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', error => consoleErrors.push(error.message));

  await page.goto('/app.html');
  await expect(page.locator('#app-header')).toBeVisible();
  await expect(page.locator('#import-section')).toBeVisible();
  await page.evaluate(() => window.loadSampleData());
  await expect(page.locator('#dashboard')).toBeVisible();
  await expect(page.locator('#sample-data-banner')).toBeVisible();
  await page.waitForTimeout(500);

  return consoleErrors;
}

test.describe('main app responsive UI', () => {
  test('renders demo dashboard without horizontal overflow', async ({ page }, testInfo) => {
    const consoleErrors = await preparePage(page);

    await expect(page.locator('.tab.active')).toContainText('Overview');
    await page.screenshot({
      path: `test-results/ui-screenshots/${testInfo.project.name}-overview.png`,
      fullPage: true
    });

    const overflow = await page.evaluate(() => {
      const root = document.scrollingElement || document.documentElement;
      return {
        scrollWidth: root.scrollWidth,
        clientWidth: root.clientWidth,
        overflowing: root.scrollWidth > root.clientWidth + 1
      };
    });
    expect(overflow, `Page is wider than the viewport: ${overflow.scrollWidth}px > ${overflow.clientWidth}px`).toMatchObject({
      overflowing: false
    });

    const visibleConsoleErrors = consoleErrors.filter(text => !text.includes('demo') && !text.includes('Failed to load resource'));
    expect(visibleConsoleErrors).toEqual([]);
  });

  test('can switch important tabs in demo data', async ({ page }) => {
    await preparePage(page);

    const tabs = [
      ['Volume & Frequency', '#tab-volume'],
      ['PRs & Records', '#tab-prs'],
      ['All Workouts', '#tab-workouts'],
      ['Settings', '#tab-settings']
    ];

    for (const [label, panel] of tabs) {
      await page.evaluate(tabLabel => {
        const tabMap = {
          'Volume & Frequency': 'volume',
          'PRs & Records': 'prs',
          'All Workouts': 'workouts',
          Settings: 'settings'
        };
        window.switchTab(tabMap[tabLabel]);
      }, label);
      await expect(page.locator(panel)).toBeVisible();
    }
  });

  test('keeps an unspecified Strava Workout out of HIIT', async ({ page }) => {
    await preparePage(page);

    const classification = await page.evaluate(() => window.classifyStravaActivity('Workout'));
    expect(classification).toBe('cardio');
  });
  test('source priorities remain usable in responsive Settings', async ({ page }) => {
    await preparePage(page);
    await page.evaluate(() => { switchTab('settings'); switchSettingsTab('preferences'); });
    await expect(page.locator('#workout-source-settings')).toBeVisible();
    await page.getByRole('button', { name: 'Move Hevy up in exercise details', exact: true }).click();
    await expect(page.locator('#workout-source-status')).toContainText('Saved.');
    expect(await page.evaluate(() => _prefs.workout_source_preferences.exercisePriority.indexOf('hevy'))).toBeLessThan(await page.evaluate(() => _prefs.workout_source_preferences.exercisePriority.indexOf('liftosaur')));
    expect(await page.locator('#workout-source-settings').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  });

});
