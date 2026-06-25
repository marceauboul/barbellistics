import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

const chartStub = `
  window.Chart = class Chart {
    static defaults = { plugins: { legend: {} }, borderColor: '', scale: { grid: {}, border: {} } };
    static register() {}
    constructor(c, cfg){ this.canvas=c; this.config=cfg; this.data=cfg.data||{}; this.options=cfg.options||{}; }
    update(){} destroy(){} resize(){} toBase64Image(){ return ''; }
  };
`;
const supabaseStub = `
  (() => {
    const session = { access_token: 'pw', user: { id: 'pw-user', email: 'ui@example.com' } };
    function resultFor(t){ if(t==='user_preferences'||t==='subscriptions') return null; return []; }
    function query(t){ const b={ select(){return this;},eq(){return this;},gte(){return this;},lt(){return this;},order(){return this;},range(){return this;},update(){return this;},delete(){return this;},upsert(){return Promise.resolve({data:null,error:null});},single(){return Promise.resolve({data:resultFor(t),error:null});},maybeSingle(){return Promise.resolve({data:resultFor(t),error:null});},then(r){return Promise.resolve({data:resultFor(t),error:null}).then(r);},catch(){return Promise.resolve({data:resultFor(t),error:null});} }; return b; }
    window.supabase={ createClient(){ return { auth:{ getSession:()=>Promise.resolve({data:{session},error:null}), onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}), signOut:()=>Promise.resolve({error:null}), updateUser:()=>Promise.resolve({data:{},error:null}) }, from:query, functions:{ invoke:()=>Promise.resolve({data:{},error:null}) } }; } };
  })();
`;

const FILE = join(homedir(), 'Downloads', 'liftosaur-2026-06-24.json');

async function prepare(page) {
  await page.route('https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js', r => r.fulfill({ status:200, contentType:'text/javascript', body:chartStub }));
  await page.route('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js', r => r.fulfill({ status:200, contentType:'text/javascript', body:supabaseStub }));
  await page.route('https://lazpjqivgjjafmyjmvjd.supabase.co/**', r => r.fulfill({ status:200, contentType:'application/json', body:'[]' }));
  await page.goto('/app.html');
  await expect(page.locator('#import-section')).toBeVisible();
}

test('real Liftosaur export: custom exercises get real names + muscle groups', async ({ page }) => {
  test.skip(!existsSync(FILE), `fixture not present: ${FILE}`);
  const raw = readFileSync(FILE, 'utf8');
  await prepare(page);

  const res = await page.evaluate((text) => {
    // eslint-disable-next-line no-undef
    const parsed = parseLiftosaurExport(text);
    const names = [];
    const groupTally = {};
    const gibberishNames = new Set();
    const otherNames = new Set();
    const sample = {};
    for (const w of parsed) {
      for (const ex of w.exercises) {
        names.push(ex.name);
        groupTally[ex.muscleGroup] = (groupTally[ex.muscleGroup] || 0) + 1;
        // gibberish heuristic: single token, length>=6, no vowels-ish lowercase camel id leftover
        if (/^[A-Z][a-z]{5,}$/.test(ex.name) && !/[aeiou]/i.test(ex.name.slice(1, 4))) gibberishNames.add(ex.name);
        if (ex.muscleGroup === 'Other') otherNames.add(ex.name);
        sample[ex.name] = ex.muscleGroup;
      }
    }
    const gibberish = gibberishNames.size;
    return {
      workouts: parsed.length,
      distinctNames: new Set(names).size,
      gibberish,
      otherCount: groupTally['Other'] || 0,
      totalEx: names.length,
      groups: groupTally,
      gibberishNames: [...gibberishNames],
      otherNames: [...otherNames],
      // a few specific customs from this export
      bandPullaparts: sample['Band Pullaparts'] ?? null,
      chestSupportedRow: sample['Chest Supported Row, Dumbbell'] ?? null,
      nordicCurl: sample['Nordic Curl'] ?? null,
    };
  }, raw);

  console.log('REAL EXPORT:', JSON.stringify(res, null, 1));

  expect(res.workouts).toBeGreaterThan(100);
  // No mangled custom ids surfaced as names
  expect(res.gibberish).toBe(0);
  // The three known customs resolve to real names AND real groups
  expect(res.bandPullaparts).not.toBeNull();
  expect(res.bandPullaparts).not.toBe('Other');
  expect(res.chestSupportedRow).toBe('Back');
  expect(res.nordicCurl).toBe('Legs');
  // "Other" should be a small fraction now, not a pile of unclassified customs
  expect(res.otherCount / res.totalEx).toBeLessThan(0.1);
});
