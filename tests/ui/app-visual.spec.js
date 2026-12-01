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

  async function openAnalytics(page, tab) {
    if (await page.locator('.tabs').isVisible()) {
      await page.locator(`.tab[onclick="switchTab('${tab}')"]`).click();
    } else {
      await page.locator('.mob-bar-btn[data-tab="_more"]').click();
      await page.locator(`.mob-more-item[data-tab="${tab}"]`).click();
      await expect(page.locator('#mob-more')).not.toHaveClass(/open/);
    }
    await expect(page.locator(`#tab-${tab}`)).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`tab=${tab}`));
  }

  async function prepareAnalytics(page) {
    const errors = await preparePage(page);
    const latest = await page.evaluate(() => Math.max(...allWorkouts.map(w => +w.date)));
    await page.clock.install({ time: latest + 86400000 });
    await page.evaluate(() => {
      _userSubscription = { status: 'active' };
      _prefs.sex = 'male'; _prefs.age = 35; _prefs.bodyweight = 80;
      setPeriod(84);
    });
    return errors;
  }

  test('period comparison and standards navigate and refresh independently', async ({ page }) => {
    const errors = await prepareAnalytics(page);
    await openAnalytics(page, 'comparison');
    await expect(page.locator('#cmp-period-content')).toBeVisible();
    await expect(page.locator('#std-bars-container')).toBeHidden();
    expect(await page.locator('#cmp-summary-grid .cmp-summary-card').count()).toBeGreaterThan(0);

    await openAnalytics(page, 'standards');
    await expect(page.locator('#cmp-period-section')).toBeHidden();
    await expect(page.locator('#std-bars-container .std-card').first()).toBeVisible();
    await page.getByRole('button', { name: 'True Max', exact: true }).click();
    expect(await page.evaluate(() => _stdMetric)).toBe('true-max');
    await page.evaluate(() => setPeriod(null));
    await expect(page.locator('#std-bars-container .std-card').first()).toBeVisible();
    expect(await page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await openAnalytics(page, 'comparison');
    await expect(page.locator('#cmp-no-period')).toBeVisible();
    await page.goBack();
    await expect(page.locator('#tab-standards')).toBeVisible();
    await page.locator('#tab-standards').getByRole('link', { name: 'Edit in Settings' }).click();
    await expect(page.locator('#settings-preferences')).toBeVisible();
    expect(errors.filter(text => !text.includes('Failed to load resource'))).toEqual([]);
  });

  test('conditioning tabs show their own charts and clear stale data for empty periods', async ({ page }, info) => {
    const errors = await prepareAnalytics(page);
    for (const [tab, content] of [['crossfit','crossfit-content'], ['endurance','cardio-content'], ['cardio','hybrid-section']]) {
      await openAnalytics(page, tab);
      await expect(page.locator(`#${content}`)).toBeVisible();
      expect(await page.locator(`#tab-${tab} canvas`).count()).toBeGreaterThan(0);
      expect(await page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth + 1)).toBe(true);
    }
    await expect(page.locator('#hybrid-data-note')).toContainText('Duration recorded for');
    const expected = await page.evaluate(() => ({
      sessions: getFilteredWorkouts().length,
      days: new Set(getFilteredWorkouts().map(w => localDateStr(w.date))).size,
      counted: charts.hybridSplit.data.datasets[0].data.reduce((sum, n) => sum + n, 0)
    }));
    expect(expected.counted).toBe(expected.sessions);
    await expect(page.locator('#hybrid-stats .stat-card').filter({ hasText: 'Training Days' }).locator('.value')).toHaveText(String(expected.days));
    await page.screenshot({ path: `test-results/ui-screenshots/${info.project.name}-hybrid-balance.png`, fullPage: true });
    await page.clock.setSystemTime('2035-01-01T12:00:00Z');
    await page.evaluate(() => setPeriod(7));
    await expect(page.locator('#hybrid-empty')).toBeVisible();
    await expect(page.locator('#hybrid-section')).toBeHidden();
    await openAnalytics(page, 'crossfit');
    await expect(page.locator('#crossfit-empty')).toBeVisible();
    await expect(page.locator('#crossfit-content')).toBeHidden();
    await openAnalytics(page, 'endurance');
    await expect(page.locator('#cardio-empty')).toBeVisible();
    await expect(page.locator('#cardio-content')).toBeHidden();
    expect(errors.filter(text => !text.includes('Failed to load resource'))).toEqual([]);
  });

  test('new analytics keep Pro access and conditioning visibility preferences', async ({ page }) => {
    await prepareAnalytics(page);
    await page.evaluate(() => { _userSubscription = null; });
    for (const tab of ['standards','crossfit','endurance','cardio','comparison']) {
      await openAnalytics(page, tab);
      await page.clock.runFor(1300);
      await expect(page.locator('#pro-teaser-overlay')).toHaveClass(/active/);
      await page.evaluate(() => dismissProTeaser());
      await expect(page.locator('#tab-overview')).toBeVisible();
    }
    await page.evaluate(() => { _prefs.show_hybrid_tab = false; updateHybridTabVisibility(); });
    for (const tab of ['cardio','crossfit','endurance']) {
      await expect(page.locator(`.tab[onclick="switchTab('${tab}')"]`)).toBeHidden();
      await expect(page.locator(`.mob-more-item[data-tab="${tab}"]`)).toBeHidden();
    }
    await page.evaluate(() => {
      _usingSampleData = false; _creds.strava = null; _prefs.show_hybrid_tab = null;
      updateHybridTabVisibility();
    });
    expect(await page.evaluate(() => shouldShowHybridTab())).toBe(true);
  });

  test('duplicate comparison fits the viewport and supports an explicit Combine', async ({page},testInfo) => {
    const errors=await preparePage(page);
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.evaluate(()=>{
      _usingSampleData=false;
      workouts=[];strongWorkouts=[];manualWorkouts=[];
      hevyWorkouts=[{_sourceId:'review-log',date:new Date('2026-01-12T19:30:00Z'),duration:3600,dayName:'Box training with a long descriptive workout title',exercises:[{name:'Kettlebell Swing',sets:[{weight:16,reps:15,unit:'kg'}]}]}];
      stravaActivities=[{id:17,start_date:'2026-01-12T19:36:08Z',date:new Date('2026-01-12T19:36:08Z'),name:'HIIT recording',sport_type:'HIIT',type:'HIIT',elapsed_time:2837,average_heartrate:110}];
      buildAllWorkouts();setPeriod(null);switchTab('workouts');
    });
    expect(await page.evaluate(()=>allWorkouts.map(w=>({key:BarbellisticsWorkoutModel.recordKey(w),day:w._calendarDay,possible:w._possibleDuplicates,records:w._records})))).toEqual(expect.arrayContaining([expect.objectContaining({possible:expect.arrayContaining([expect.any(Object)])})]));
    await expect(page.locator('.workout-duplicate-badge')).toHaveCount(2);
    await page.evaluate(()=>openWorkoutDetail(_wlFiltered.findIndex(w=>w._records.some(r=>r.key==='hevy:review-log'))));
    await expect(page.getByRole('heading',{name:'Possible duplicate',exact:true})).toBeVisible();
    await expect.poll(()=>page.locator('.wd-duplicate-review').evaluate(el=>el.scrollWidth<=el.clientWidth+1 && el.getBoundingClientRect().left>=0 && el.getBoundingClientRect().right<=innerWidth+1)).toBe(true);
    await page.screenshot({path:`test-results/ui-screenshots/${testInfo.project.name}-duplicate-review.png`});
    await page.getByRole('button',{name:'Combine',exact:true}).click();
    await expect(page.locator('#workout-category-status')).toContainText('Saved.');
    expect(await page.evaluate(()=>allWorkouts.length)).toBe(1);
    expect(errors.filter(text=>!text.includes('demo') && !text.includes('Failed to load resource'))).toEqual([]);
  });

});
