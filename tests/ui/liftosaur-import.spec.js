import { expect, test } from '@playwright/test';

const chartStub = `
  window.Chart = class Chart {
    static defaults = { plugins: { legend: {} }, borderColor: '', scale: { grid: {}, border: {} } };
    static register() {}
    constructor(canvas, config) { this.canvas = canvas; this.config = config; this.data = config.data || {}; this.options = config.options || {}; }
    update() {} destroy() {} resize() {} toBase64Image() { return ''; }
  };
`;

const supabaseStub = `
  (() => {
    const session = { access_token: 'pw-token', user: { id: 'pw-user', email: 'ui-test@example.com' } };
    function resultFor(table) { if (table === 'user_preferences') return { onboarding_complete: true }; if (table === 'subscriptions') return null; return []; }
    function query(table) {
      const b = {
        select(){return this;}, eq(){return this;}, gte(){return this;}, lt(){return this;}, order(){return this;}, range(){return this;}, update(){return this;}, delete(){return this;},
        upsert(){return Promise.resolve({data:null,error:null});},
        single(){return Promise.resolve({data:resultFor(table),error:null});},
        maybeSingle(){return Promise.resolve({data:resultFor(table),error:null});},
        then(r){return Promise.resolve({data:resultFor(table),error:null}).then(r);},
        catch(){return Promise.resolve({data:resultFor(table),error:null});}
      };
      return b;
    }
    window.supabase = { createClient(){ return {
      auth: { getSession: () => Promise.resolve({data:{session},error:null}), onAuthStateChange: () => ({data:{subscription:{unsubscribe(){}}}}), signOut: () => Promise.resolve({error:null}), updateUser: () => Promise.resolve({data:{},error:null}) },
      from: query,
      functions: { invoke: () => Promise.resolve({data:{},error:null}) }
    };}};
  })();
`;

async function prepare(page) {
  await page.route('https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js', r => r.fulfill({ status:200, contentType:'text/javascript', body:chartStub }));
  await page.route('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js', r => r.fulfill({ status:200, contentType:'text/javascript', body:supabaseStub }));
  await page.route('https://lazpjqivgjjafmyjmvjd.supabase.co/**', r => r.fulfill({ status:200, contentType:'application/json', body:'[]' }));
  const errs = [];
  const dialogs = [];
  page.on('console', m => { if (m.type()==='error') errs.push(m.text()); });
  page.on('pageerror', e => errs.push('PAGEERROR: '+e.message));
  page.on('dialog', async d => { dialogs.push(d.message()); await d.dismiss(); });
  await page.goto('/app.html');
  await expect(page.locator('#import-section')).toBeVisible();
  return { errs, dialogs };
}

const MULTILINE = `2026-03-01T10:00:00Z / program: "5/3/1" / dayName: "Push Day" / week: 1 / duration: 3600s / exercises: {
  Bench Press, Barbell / 3x5 185lb
  Overhead Press / 3x10 95lb
}`;

// The real Liftosaur "Export data" file: JSON.stringify(IStorage)
const JSON_EXPORT = JSON.stringify({
  version: '20240101000000',
  settings: { units: 'lb' },
  history: [
    {
      vtype: 'history_record', id: 1, date: '2026-03-01T10:00:00.000Z',
      programName: '5/3/1', dayName: 'Push Day', day: 1, week: 1, dayInWeek: 1,
      startTime: 1740823200000, endTime: 1740826800000,
      entries: [
        {
          vtype: 'history_entry', index: 1, id: 'e1',
          exercise: { id: 'benchPress', equipment: 'barbell' },
          warmupSets: [ { reps: 5, weight: { value: 95, unit: 'lb' }, isCompleted: true } ],
          sets: [
            { reps: 5, weight: { value: 185, unit: 'lb' }, completedReps: 5, completedWeight: { value: 185, unit: 'lb' }, isCompleted: true },
            { reps: 5, weight: { value: 185, unit: 'lb' }, completedReps: 3, completedWeight: { value: 185, unit: 'lb' }, isCompleted: true, isAmrap: true, completedRpe: 9 },
            { reps: 5, weight: { value: 185, unit: 'lb' }, isCompleted: false } // skipped — should be dropped
          ]
        },
        {
          vtype: 'history_entry', index: 2, id: 'e2',
          exercise: { id: 'tricepsDip' }, // bodyweight, no equipment
          warmupSets: [],
          sets: [ { reps: 12, completedReps: 12, weight: { value: 0, unit: 'lb' }, isCompleted: true } ]
        }
      ]
    }
  ]
});

async function importViaLoadData(page, text) {
  return await page.evaluate(async (t) => {
    document.getElementById('paste-input').value = t;
    let threw = null, ret;
    try { ret = await window.loadData(t); } catch (e) { threw = String(e); }
    // `workouts` is a top-level lexical binding in app.js — read it by bare name.
    // eslint-disable-next-line no-undef
    const w = (typeof workouts !== 'undefined') ? workouts : [];
    return {
      ret,
      workoutCount: w.length,
      firstName: w[0]?.exercises?.[0]?.name ?? null,
      firstEquip: w[0]?.exercises?.[0]?.equipment ?? null,
      firstSetCount: w[0]?.exercises?.[0]?.sets?.length ?? null,
      firstWarmupCount: w[0]?.exercises?.[0]?.warmupSets?.length ?? null,
      firstSetWeight: w[0]?.exercises?.[0]?.sets?.[0]?.weight ?? null,
      amrapReps: w[0]?.exercises?.[0]?.sets?.[1]?.reps ?? null,
      amrapRpe: w[0]?.exercises?.[0]?.sets?.[1]?.rpe ?? null,
      secondName: w[0]?.exercises?.[1]?.name ?? null,
      duration: w[0]?.duration ?? null,
      muscleGroup: w[0]?.exercises?.[0]?.muscleGroup ?? null,
      dashboardVisible: getComputedStyle(document.getElementById('dashboard')).display !== 'none',
      threw,
    };
  }, text);
}

test('multiline text still imports (regression)', async ({ page }) => {
  const { dialogs, errs } = await prepare(page);
  const res = await importViaLoadData(page, MULTILINE);
  console.log('MULTILINE:', JSON.stringify(res), 'dialogs:', JSON.stringify(dialogs), 'errs:', JSON.stringify(errs));
  expect(res.ret).toBe(true);
  expect(res.workoutCount).toBe(1);
  expect(res.firstName).toBe('Bench Press');
});

test('JSON export file now imports correctly (the fix)', async ({ page }) => {
  const { dialogs, errs } = await prepare(page);
  const res = await importViaLoadData(page, JSON_EXPORT);
  console.log('JSON:', JSON.stringify(res), 'dialogs:', JSON.stringify(dialogs), 'errs:', JSON.stringify(errs));
  expect(res.ret).toBe(true);
  expect(res.workoutCount).toBe(1);
  expect(res.firstName).toBe('Bench Press');
  expect(res.firstEquip).toBe('Barbell');
  expect(res.firstSetCount).toBe(2);          // 3rd set isCompleted:false → dropped
  expect(res.firstWarmupCount).toBe(1);
  expect(res.amrapReps).toBe(3);              // completedReps wins over planned reps
  expect(res.amrapRpe).toBe(9);
  expect(res.secondName).toBe('Triceps Dip'); // id→name map
  expect(res.duration).toBe(3600);            // (endTime-startTime)/1000
  expect(res.dashboardVisible).toBe(true);
  expect(dialogs).toEqual([]);                // no "No workout data found" alert
});

test('garbage JSON surfaces a friendly error, not a silent fail', async ({ page }) => {
  const { dialogs } = await prepare(page);
  const res = await importViaLoadData(page, '{ this is not valid json ]');
  console.log('BADJSON:', JSON.stringify(res), 'dialogs:', JSON.stringify(dialogs));
  expect(res.ret).toBe(false);
  expect(dialogs.length).toBe(1);
  expect(dialogs[0]).toContain('No workout data found');
});
