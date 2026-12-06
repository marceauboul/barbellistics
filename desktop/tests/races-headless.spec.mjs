import { test, expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

// Saved library (not sample mode), so race marks go through savePreferences like the real app.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const day = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString(); };
    const strava = (id, name, daysAgo, extra) => ({ id, start_date:day(daysAgo), name, type:'Run', sport_type:'Run', elapsed_time:3000, moving_time:2950, distance:10050, average_heartrate:171, ...extra });
    const raceDay = new Date(); raceDay.setDate(raceDay.getDate() - 100); raceDay.setHours(7, 0, 0, 0);
    const leg = (id, name, minutes, type, distance, elapsed, extra) => ({ id, start_date:new Date(+raceDay + minutes * 60000).toISOString(), name, type, sport_type:type,
      elapsed_time:elapsed, moving_time:elapsed, distance, average_heartrate:150, ...extra });
    const rows = {
      strava:[strava(1, 'Paris 10K', 40, { elapsed_time:2580 }), strava(2, 'Morning Run', 10), strava(3, '10 km de Lille', 300, { elapsed_time:2700 }),
        strava(4, 'Race pace intervals', 5), strava(5, 'Saturday Run', 2, { workout_type:1, distance:5020, elapsed_time:1260 }),
        leg(11, 'Ironman 70.3 Test - Swim', 0, 'Swim', 1900, 2400), leg(12, 'Ironman 70.3 Test - Bike', 45, 'Ride', 90000, 10800, { summary_polyline:'_p~iF~ps|U_ulLnnqC' }),
        leg(13, 'Ironman 70.3 Test - Run', 230, 'Run', 21100, 7200, { summary_polyline:'_ulLnnqC_mqNvxq`@' }),
        strava(14, 'First HYROX ✅ 1:03', 200, { elapsed_time:3800, moving_time:3790, distance:8000 })],
      // Garmin keeps a triathlon as one multisport activity around the legs Strava has; and
      // a HYROX race named on Strava only, combined with Garmin's "Indoor Running".
      garmin:[{ id:21, start_date:raceDay.toISOString(), name:'Testville Multisport', type:'Other', sport_type:'Other', garminType:'multi_sport',
        elapsed_time:21000, moving_time:20500, distance:113000, calories:3100 },
        { id:22, start_date:day(200), name:'Indoor Running', type:'Other', sport_type:'Other', elapsed_time:3800, moving_time:3790, distance:8000 }],
      hevy:[{ _sourceId:'meet', date:day(60), dayName:'Powerlifting meet', duration:7200, note:'Opener felt light, knee sleeves on', exercises:[{ name:'Squat (Barbell)', equipment:'Barbell', sets:[{ weight:180, unit:'kg', reps:1 }] }] }],
    };
    window.__saved = {};
    const preferences = { onboarding_complete:true };
    const noop = async () => ({});
    window.barbellisticsLocal = new Proxy({ platform:'darwin',
      getPreferences:async () => preferences,
      savePreferences:async value => { Object.assign(preferences, value); Object.assign(window.__saved, value); return preferences; },
      loadWorkouts:async (source, { until } = {}) => until ? [] : structuredClone(rows[source] || []),
      getStandards:async () => ({ strength_standards:[], age_multipliers:[] }),
      getWindowState:async () => ({ platform:'darwin', focused:true, fullScreen:false, dark:false, appearance:'light' }),
      // The swim (11) was recorded without GPS on Strava; every other recording has a route.
      getActivityDetails:async (id, kind) => kind === 'streams' ? { time:{ data:[0, 60, 120, 180] }, heartrate:{ data:[150, 155, 160, 165] },
        velocity_smooth:{ data:[3, 3.2, 3.4, 3.1] }, distance:{ data:[0, 600, 1200, 1800] }, route_requested:true,
        ...(String(id) === '11' ? {} : { latlng:{ data:[[45.5, -73.6], [45.501, -73.601], [45.502, -73.603], [45.503, -73.604]] } }) } : { id, calories:500 },
      // Garmin's multisport file: GPS through the swim (the only leg without a Strava route) and into T1.
      getGarminRoute:async id => { window.__garminRoutes = [...(window.__garminRoutes || []), id]; const t0 = +raceDay / 1000;
        return { time:{ data:[t0 + 10, t0 + 600, t0 + 1200, t0 + 2300, t0 + 2600] }, route_requested:true,
          latlng:{ data:[[45.40, -79.30], [45.401, -79.301], [45.402, -79.302], [45.403, -79.303], [45.6, -79.6]] } }; },
      openMapPage:async page => { window.__mapPage = page; },
      getAIStatus:async () => ({ configured:false }), getProviderStatus:async () => [], getUpdateStatus:async () => ({ phase:'idle' }),
      onWindowState:() => {}, onCommand:() => {}, onUpdateState:() => {} }, { get:(target, key) => target[key] || noop });
  });
  await page.setViewportSize({ width:1380, height:900 });
  await page.goto(pathToFileURL(resolve('desktop/ui/app.html')).href);
  await expect.poll(() => page.evaluate(() => _historyFullyLoaded)).toBe(true);
  await page.locator('[data-desktop-nav="races"]').click();
});

test('races are suggested from names and race flags, confirmed from the table, and personal bests follow', async ({ page }) => {
  await expect(page.locator('#desktop-toolbar-title')).toHaveText('Races & Competitions');
  const timed = page.locator('#local-race-timed tbody tr');
  await expect(timed).toHaveCount(5); // The three Ironman legs are one event.
  await expect(timed.filter({ hasText:'First HYROX' })).toContainText('HYROX'); // Named on Strava, shown as Garmin's "Indoor Running".
  await expect(timed.filter({ hasText:'Saturday Run' })).toContainText('Marked as a race on Strava');
  await expect(timed.filter({ hasText:'Paris 10K' })).toContainText('Suggested');
  await expect(page.locator('#local-race-timed')).not.toContainText('Morning Run');
  await expect(page.locator('#local-race-timed')).not.toContainText('Race pace intervals');
  await expect(page.locator('#local-race-comps tbody tr')).toContainText('Powerlifting meet');
  await expect(page.locator('#local-race-comps tbody tr')).toContainText('Squat (Barbell) 180 kg × 1');
  await expect(page.locator('#local-race-bests')).toBeHidden(); // Only confirmed races set bests.

  await page.getByRole('button', { name:'Confirm Paris 10K as a race' }).click();
  await expect(timed.filter({ hasText:'Paris 10K' })).toContainText('Confirmed');
  await expect(timed.filter({ hasText:'Paris 10K' })).toContainText('43:00');
  await expect(timed.filter({ hasText:'Paris 10K' })).toContainText('4:17 /km');
  expect(Object.values(await page.evaluate(() => window.__saved.race_annotations))).toEqual(['race']);
  await expect(page.locator('#local-race-bests')).toBeVisible();
  await expect(page.locator('.local-race-best')).toContainText('10K');
  await expect(page.locator('.local-race-best')).toContainText('43:00');

  await page.getByRole('button', { name:'10 km de Lille is not a race' }).click();
  await expect(page.locator('#local-race-timed')).not.toContainText('10 km de Lille');
  await page.getByRole('combobox', { name:'Show', exact:true }).selectOption('confirmed');
  await expect(timed).toHaveCount(1);
  await expect(page.locator('#local-race-stats')).toContainText('To review');
});

test('a workout is marked as a race from the header toggle and appears on the page', async ({ page }) => {
  await page.locator('[data-desktop-nav="workouts"]').click();
  await page.locator('.workout-header').filter({ hasText:'Morning Run' }).first().click();
  const toggle = page.locator('#local-race-toggle');
  await expect(toggle).toHaveAccessibleName('Race');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(toggle).toContainText('Mark race');
  await expect(page.locator('#local-race-panel')).toHaveCount(0); // Plain workouts get no banner.
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await page.locator('[data-desktop-nav="races"]').click();
  await expect(page.locator('#local-race-timed tbody tr').filter({ hasText:'Morning Run' })).toContainText('Confirmed');
  await page.locator('#local-race-timed').getByRole('button', { name:'Morning Run', exact:true }).click();
  await expect(page.locator('#wd-title')).toHaveText('Morning Run');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
});

test('a suggested race leads the workout view and is confirmed or dismissed there', async ({ page }) => {
  await page.locator('#local-race-timed').getByRole('button', { name:'Paris 10K', exact:true }).click();
  const panel = page.locator('#local-race-panel');
  await expect(panel).toContainText('Looks like a race');
  await expect(panel).toContainText('“10k” in the name');
  // The banner is the first thing in the workout view.
  expect(await page.evaluate(() => document.getElementById('wd-content').firstElementChild?.id)).toBe('local-race-panel');
  await panel.getByRole('button', { name:'Not a race' }).click();
  await expect(panel).toHaveCount(0);
  await expect(page.locator('#local-race-toggle')).toHaveAttribute('aria-pressed', 'false');
  await page.locator('#local-race-toggle').click();
  await expect(page.locator('#local-race-toggle')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#local-race-panel')).toHaveCount(0);
});

test('same-day legs are one event with its own page, timeline, transitions and course map', async ({ page }) => {
  const row = page.locator('#local-race-timed tbody tr').filter({ hasText:'Ironman 70.3 Test' });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('3 workouts'); // Garmin's multisport activity is not a fourth.
  await expect(row).toContainText('Triathlon');
  await expect(row).toContainText('113 km');
  await expect(row).toContainText('5:50:00'); // Start to finish: 40 + 5 + 180 + 5 + 120 minutes.
  await page.locator('#local-race-timed').getByRole('button', { name:'Ironman 70.3 Test', exact:true }).click();
  const view = page.locator('#local-race-event');
  await expect(view.getByRole('heading', { name:'Ironman 70.3 Test' })).toBeVisible();
  await expect(page.locator('.local-race-list')).toBeHidden();
  await expect(view.locator('.race-tl-seg')).toHaveCount(3);
  await expect(view.locator('.race-tl-gap')).toHaveCount(2);
  await expect(view.locator('.race-event-combined')).toContainText('Also recorded as one activity, not counted twice: Testville Multisport');
  await expect(view.locator('.stat-card').filter({ hasText:'Calories' })).toContainText('3,100');
  await view.locator('.race-event-combined').getByRole('button', { name:'Testville Multisport' }).click();
  await expect(page.locator('#local-race-panel')).toContainText('Race · Ironman 70.3 Test');
  await expect(page.locator('#local-race-panel')).toContainText("around the event's 3 workouts");
  await page.keyboard.press('Escape');
  await expect(view.getByRole('heading', { name:'Ironman 70.3 Test' })).toBeVisible();
  await expect(view.locator('.race-transition')).toHaveText(['T1 · 5:00', 'T2 · 5:00']);
  await expect(view).toContainText('Start to finish, transitions included');
  await expect(view.locator('.race-event-course')).toBeVisible();
  await expect(view.locator('.race-event-legend')).toContainText('Bike');
  await expect(view.locator('.race-event-legend')).toContainText('Run');
  // The swim has no Strava route: it is cut from the Garmin multisport recording, read once.
  await expect(view.locator('.race-event-legend span').filter({ hasText:'Swim' })).toHaveText('Swim');
  await expect(view.locator('.race-event-legend .is-missing')).toHaveCount(0);
  expect(await page.evaluate(() => window.__garminRoutes)).toEqual(['21']);
  await expect(view.locator('.race-event-map polyline.route-casing')).toHaveCount(3); // Swim, bike and run.
  await view.getByRole('button', { name:'Confirm race' }).click();
  await expect(view).toContainText('Confirmed');
  // The legs and the multisport activity around them are all marked.
  expect(Object.keys(await page.evaluate(() => window.__saved.race_annotations)).sort()).toEqual(['garmin:21', 'strava:11', 'strava:12', 'strava:13']);
  await view.getByRole('button', { name:'Remove Ironman 70.3 Test - Swim from this event' }).click();
  await expect(view.locator('.race-tl-seg')).toHaveCount(2);
  await view.getByRole('button', { name:'‹ All races' }).click();
  await expect(page.locator('.local-race-list')).toBeVisible();
  await expect(row).toContainText('2 workouts');
  await page.locator('#local-race-timed').getByRole('button', { name:'Ironman 70.3 Test', exact:true }).click();
  await expect(view.locator('.race-event-course')).toBeVisible();
  expect(await page.evaluate(() => window.__garminRoutes)).toEqual(['21']); // Saved locally, not downloaded again.
});

test('the workout view draws the GPS route, coloured by pace and linked to the chart', async ({ page }) => {
  await page.locator('#local-race-timed').getByRole('button', { name:'Ironman 70.3 Test', exact:true }).click();
  await page.locator('#local-race-event').getByRole('button', { name:'Ironman 70.3 Test - Run', exact:true }).click();
  await expect(page.locator('#local-race-panel')).toContainText('Looks like a race');
  await expect(page.locator('#local-race-panel').getByRole('button', { name:'View event' })).toBeVisible();
  const route = page.locator('.wd-route');
  await expect(route.locator('svg.route-svg')).toBeVisible({ timeout:10000 });
  await expect(route.getByRole('button', { name:'Pace' })).toHaveAttribute('aria-pressed', 'true');
  await expect(route.locator('.wd-route-legend')).toContainText('/km');
  await expect(route.locator('.route-mark')).toHaveCount(1); // 1 km mark.
  const finish = await route.locator('.route-finish').boundingBox();
  await page.mouse.move(finish.x + finish.width / 2, finish.y + finish.height / 2);
  await expect(route.locator('.wd-route-tip')).toContainText('3:00 elapsed');
  await expect(route.locator('.wd-route-tip')).toContainText('165 bpm');
  await route.getByRole('button', { name:'Heart rate' }).click();
  await expect(route.locator('.wd-route-legend')).toContainText('bpm');
});

test('a workout without GPS borrows the route of the Garmin recording around it, downloaded once', async ({ page }) => {
  await page.locator('#local-race-timed').getByRole('button', { name:'Ironman 70.3 Test', exact:true }).click();
  const view = page.locator('#local-race-event');
  await view.getByRole('button', { name:'Ironman 70.3 Test - Swim', exact:true }).click();
  const route = page.locator('#wd-recording .wd-route');
  await expect(route.locator('svg.route-svg')).toBeVisible({ timeout:10000 });
  await expect(route.locator('.wd-route-title')).toHaveText('Route · Garmin · Testville Multisport');
  await expect(page.locator('#wd-recording [data-series="heartrate"]')).toBeVisible(); // Strava's readings stay.
  expect(await page.evaluate(() => window.__garminRoutes)).toEqual(['21']);
  await page.keyboard.press('Escape');
  await view.locator('.race-event-combined').getByRole('button', { name:'Testville Multisport' }).click();
  // A Garmin-only workout draws its own whole route, from the copy already saved.
  await expect(page.locator('#wd-recording .wd-recording-source')).toHaveText('GARMIN');
  await expect(page.locator('#wd-recording .wd-route-title')).toHaveText('Route · Garmin');
  await expect(page.locator('#wd-recording .wd-recording-status')).toContainText('Route from your Garmin recording');
  expect(await page.evaluate(() => window.__garminRoutes)).toEqual(['21']);
});

test('workout search finds every title of a combined workout and the notes', async ({ page }) => {
  await page.locator('[data-desktop-nav="workouts"]').click();
  await page.evaluate(() => setPeriod(null));
  const search = page.locator('#workout-search');
  await search.fill('hyrox');
  await expect(page.locator('.workout-item')).toHaveCount(1); // Garmin's "Indoor Running" + Strava's "First HYROX".
  await search.fill('Squat (Barbell)');
  await expect(page.locator('.workout-item')).toHaveCount(1);
  await search.fill('knee sleeves'); // A workout note.
  await expect(page.locator('.workout-item')).toHaveCount(1);
  await search.fill('testville');
  await expect(page.locator('.workout-item')).toHaveCount(1);
  await search.fill('nothing like this');
  await expect(page.locator('.workout-item')).toHaveCount(0);
});

test('the street map shows OpenStreetMap tiles under the route by default and can be turned off', async ({ page }) => {
  // The page is a file:// copy here, so tile requests go nowhere; the desktop process
  // serves them in the real app (desktop/tests/map-tiles.test.mjs).
  await page.locator('#local-race-timed').getByRole('button', { name:'Ironman 70.3 Test', exact:true }).click();
  await page.locator('#local-race-event').getByRole('button', { name:'Ironman 70.3 Test - Run', exact:true }).click();
  const route = page.locator('.wd-route');
  await expect(route.locator('svg.route-svg')).toBeVisible({ timeout:10000 });
  await expect(route.getByRole('button', { name:'Street map' })).toHaveAttribute('aria-pressed', 'true');
  const images = route.locator('.route-tiles image');
  expect(await images.count()).toBeGreaterThan(0);
  const hrefs = await images.evaluateAll(list => list.map(image => image.getAttribute('href')));
  expect(hrefs.every(href => /^map-tiles\/1[5-9]\/\d+\/\d+\.png$/.test(href))).toBe(true); // Same-origin, street-level zoom.
  expect(await page.evaluate(() => 'map_tiles' in window.__saved)).toBe(false); // The default is not written.
  // Colour modes keep the map; hover still finds the route.
  await route.getByRole('button', { name:'Heart rate' }).click();
  await expect(images.first()).toBeAttached();
  const finish = await route.locator('.route-finish').boundingBox();
  await page.mouse.move(finish.x + finish.width / 2, finish.y + finish.height / 2);
  await expect(route.locator('.wd-route-tip')).toContainText('165 bpm');
  await route.getByRole('button', { name:'© OpenStreetMap contributors' }).click();
  expect(await page.evaluate(() => window.__mapPage)).toBe('copyright');

  // Off: back to the plain grid, nothing outside the app, and the choice is saved.
  await route.getByRole('button', { name:'Street map' }).click();
  await expect(route.getByRole('button', { name:'Street map' })).toHaveAttribute('aria-pressed', 'false');
  await expect(route.locator('image, [href^="http"]')).toHaveCount(0);
  await expect(route.getByRole('button', { name:'© OpenStreetMap contributors' })).toHaveCount(0);
  expect(await page.evaluate(() => window.__saved.map_tiles)).toBe(false);
  await route.getByRole('button', { name:'Street map' }).click();
  expect(await page.evaluate(() => window.__saved.map_tiles)).toBe(true);
});
