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

const appSupabaseStub = `
  (() => {
    const session = {
      access_token: 'owner-playwright-token',
      user: { id: 'owner-test-user', email: 'owner@example.test' }
    };
    function resultFor(table) {
      if (table === 'user_preferences') return { onboarding_complete: true }; if (table === 'subscriptions') return null;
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
          functions: { invoke: () => Promise.resolve({ data: {}, error: null }) }
        };
      }
    };
  })();
`;

const dashboardFixture = {
  generated_at: '2026-08-27T14:30:00.000Z',
  read_only: true,
  contains_limited_pii: true,
  truncated: false,
  summary: {
    clients: 3,
    paying: 2,
    monthly: 1,
    yearly: 1,
    trials: 0,
    needs_attention: 1,
  },
  audit_logs: {
    observed: true,
    first_recorded_at: '2026-06-01T00:00:00.000Z',
  },
  clients: [
    {
      client_label: 'Client 7A41C829',
      client_name: 'Alex Morgan',
      client_email: 'alex@example.test',
      joined_at: '2026-08-20T12:00:00.000Z',
      last_sign_in_at: '2026-08-27T12:00:00.000Z',
      recorded_login_count: 11,
      plan_type: 'yearly',
      status: 'active',
      current_period_end: '2027-08-20T12:00:00.000Z',
      cancel_at_period_end: false,
    },
    {
      client_label: 'Client 94BE1280',
      client_name: null,
      client_email: 'casey@example.test',
      joined_at: '2026-08-10T12:00:00.000Z',
      last_sign_in_at: '2026-08-25T12:00:00.000Z',
      recorded_login_count: 9,
      plan_type: 'monthly',
      status: 'active',
      current_period_end: '2026-09-10T12:00:00.000Z',
      cancel_at_period_end: true,
    },
    {
      client_label: 'Client 2510ABDF',
      client_name: 'Jordan Lee',
      client_email: 'jordan@example.test',
      joined_at: '2026-07-14T12:00:00.000Z',
      last_sign_in_at: '2026-08-18T12:00:00.000Z',
      recorded_login_count: 9,
      plan_type: 'monthly',
      status: 'past_due',
      current_period_end: '2026-08-14T12:00:00.000Z',
      cancel_at_period_end: false,
    },
  ],
};

async function prepareApp(page, ownerAllowed) {
  await page.route('https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js', route => {
    route.fulfill({ status: 200, contentType: 'text/javascript', body: chartStub });
  });
  await page.route('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js', route => {
    route.fulfill({ status: 200, contentType: 'text/javascript', body: appSupabaseStub });
  });

  let accessCheckRequests = 0;
  let dashboardRequests = 0;
  await page.route('https://lazpjqivgjjafmyjmvjd.supabase.co/functions/v1/owner-dashboard', async route => {
    const body = route.request().postDataJSON();
    if (body.action === 'access-check') accessCheckRequests += 1;
    if (!ownerAllowed) {
      await route.fulfill({ status: 403, contentType: 'application/json', body: '{"error":"Forbidden"}' });
      return;
    }
    if (body.action === 'access-check') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'Cache-Control': 'private, no-store' },
        body: JSON.stringify({ owner: true, read_only: true, contains_client_data: false }),
      });
      return;
    }
    dashboardRequests += 1;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'Cache-Control': 'private, no-store' },
      body: JSON.stringify(dashboardFixture),
    });
  });

  await page.goto('/app.html');
  await expect(page.locator('#app-header')).toBeVisible();
  await expect.poll(() => accessCheckRequests).toBeGreaterThan(0);
  return { dashboardRequests: () => dashboardRequests };
}

test.describe('owner dashboard inside the app', () => {
  test('reveals and renders the read-only Clients tab for the owner', async ({ page }, testInfo) => {
    await prepareApp(page, true);
    await expect(page.locator('.owner-header-btn')).toBeVisible();
    await page.locator('.owner-header-btn').click();

    await expect(page.locator('#owner-dashboard-panel')).toBeVisible();
    await expect(page.locator('#owner-summary-clients')).toHaveText('3');
    await expect(page.locator('#owner-summary-paying')).toHaveText('2');
    await expect(page.locator('#owner-client-rows tr')).toHaveCount(3);
    await expect(page.getByText('Alex Morgan')).toBeVisible();
    await expect(page.getByText('alex@example.test')).toBeVisible();
    await expect(page.getByText('casey@example.test')).toBeVisible();
    await expect(page.locator('#owner-client-rows td[data-label="Plan"]', { hasText: 'Yearly' })).toBeVisible();
    await expect(page.getByText('Past due')).toBeVisible();
    await expect(page.getByText('retained Supabase Auth audit logs')).toBeVisible();

    const bodyText = await page.locator('#tab-clients').innerText();
    expect(bodyText).not.toContain('cus_');
    expect(bodyText).not.toContain('price_');

    const overflow = await page.evaluate(() => {
      const root = document.scrollingElement || document.documentElement;
      return root.scrollWidth > root.clientWidth + 1;
    });
    expect(overflow).toBe(false);

    await page.screenshot({
      path: `test-results/ui-screenshots/${testInfo.project.name}-owner-dashboard.png`,
      fullPage: true,
    });
  });

  test('keeps Clients hidden and fetches no client data after a 403', async ({ page }) => {
    const requests = await prepareApp(page, false);
    await expect(page.locator('.owner-header-btn')).toBeHidden();

    await page.evaluate(() => {
      window.BarbellisticsOwner.open();
      window.switchTab('clients');
    });

    await expect(page.locator('#tab-clients')).not.toHaveClass(/active/);
    await expect(page.locator('#owner-client-rows tr')).toHaveCount(0);
    expect(requests.dashboardRequests()).toBe(0);
  });
});
