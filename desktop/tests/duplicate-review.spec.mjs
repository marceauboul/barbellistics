import {test,expect,_electron as electron} from '@playwright/test';
import { dismissFirstRun } from './helpers/first-run.mjs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(fileURLToPath(new URL('../../',import.meta.url)));
let app,page,directory;const errors=[];
async function launch(){
 app=await electron.launch({timeout:30000,...(process.env.BARBELLISTICS_TEST_EXECUTABLE?{executablePath:process.env.BARBELLISTICS_TEST_EXECUTABLE,args:[]}:{args:[root]}),env:{...process.env,BARBELLISTICS_TEST_DATA_DIR:directory}});
 page=await app.firstWindow();await page.emulateMedia({reducedMotion:'reduce'});errors.length=0;page.on('pageerror',e=>errors.push(e.message));
 await expect(page.locator('.local-badge')).toHaveText('LOCAL · FREE');await expect.poll(()=>page.evaluate(()=>_historyFullyLoaded)).toBe(true);
 await dismissFirstRun(page);
 await page.evaluate(()=>setPeriod(null));
}
async function fixtures(){
 await page.evaluate(async()=>{
  await barbellisticsLocal.saveWorkouts('hevy',[{_sourceId:'box',date:'2026-01-12T19:30:00Z',dayName:'Box training with kettlebells',duration:3600,exercises:[{name:'Kettlebell Swing',sets:[{reps:15,weight:16,unit:'kg'}]}]}]);
  const activity={start_date:'2026-01-12T19:36:08Z',name:'HIIT recording',type:'HIIT',sport_type:'HIIT',elapsed_time:2837,moving_time:2800,average_heartrate:110,distance:0};
  await barbellisticsLocal.saveWorkouts('garmin',[{...activity,id:7}]);await barbellisticsLocal.saveWorkouts('strava',[{...activity,id:17}]);
  await BarbellisticsLocalUI.reloadSavedData();setPeriod(null);switchTab('workouts');
 });
}
async function openLog(){await page.evaluate(()=>{switchTab('workouts');openWorkoutDetail(_wlFiltered.findIndex(w=>w._records.some(r=>r.key==='hevy:box')));});}
async function saved(){await expect(page.locator('#workout-category-status')).toContainText('Saved.');}
test.beforeEach(async()=>{directory=await mkdtemp(join(tmpdir(),'barbellistics-duplicate-review-'));await launch();await fixtures();});
test.afterEach(async()=>{if(app)await app.close();await rm(directory,{recursive:true,force:true});});

test('review filters use the existing flags and work with search',async()=>{
 await expect(page.locator('#desktop-new-workout')).toBeVisible();
 await expect(page.locator('#log-workout-btn')).toBeHidden();
 await page.evaluate(()=>{_workoutsListFW[0]._classification={..._workoutsListFW[0]._classification,review:true};_workoutsListFW[1]._classification={..._workoutsListFW[1]._classification,review:false};});
 await page.getByLabel('Review filter').selectOption('duplicate');
 await expect(page.locator('.workout-item')).toHaveCount(2);
 await page.locator('#workout-search').fill('Box training');
 await expect(page.locator('.workout-item')).toHaveCount(1);
 await page.locator('#workout-search').fill('');
 await page.getByLabel('Review filter').selectOption('category');
 await expect(page.locator('.workout-item')).toHaveCount(1);
 await expect(page.locator('.workout-item .workout-title .workout-review')).toHaveText('Review category');
 await page.getByLabel('Review filter').selectOption('all');
 await expect(page.locator('.workout-item')).toHaveCount(2);
 expect(errors).toEqual([]);
});

test('compare, combine and undo persist correctly without rewriting any imported recordings',async({},info)=>{
 await expect(page.locator('.workout-duplicate-badge')).toHaveCount(2);
 const before=await page.evaluate(async()=>JSON.stringify(await Promise.all(['hevy','garmin','strava'].map(s=>barbellisticsLocal.loadWorkouts(s)))));
 await openLog();await expect(page.getByRole('heading',{name:'Possible duplicate',exact:true})).toBeVisible();
 await expect(page.locator('.duplicate-comparison')).toContainText('Hevy');await expect(page.locator('.duplicate-comparison')).toContainText('Garmin + Strava');
 await expect(page.locator('.duplicate-comparison')).toContainText('1h 0m');await expect(page.locator('.duplicate-comparison')).toContainText('48m');
 await page.screenshot({path:info.outputPath('duplicate-comparison.png')});
 await page.getByRole('button',{name:'Combine',exact:true}).click();await saved();
 expect(await page.evaluate(()=>allWorkouts.map(w=>({count:w._records.length,duration:w.duration,hr:w.avgHeartRate,sets:w.exercises[0].sets.length,type:w.workoutType})))).toEqual([{count:3,duration:2837,hr:110,sets:1,type:'hiit'}]);
 await expect(page.getByRole('button',{name:'Undo combine',exact:true})).toBeVisible();
 await expect(page.locator('#wd-meta-bar')).toContainText('Combined by you');await page.locator('#wd-meta-bar').screenshot({path:info.outputPath('combined-bar.png')});
 await app.close();app=null;await launch();await openLog();
 await page.getByRole('button',{name:'Undo combine',exact:true}).click();await saved();
 expect(await page.evaluate(()=>allWorkouts.length)).toBe(2);await expect(page.getByRole('heading',{name:'Possible duplicate',exact:true})).toBeVisible();
 expect(await page.evaluate(async()=>JSON.stringify(await Promise.all(['hevy','garmin','strava'].map(s=>barbellisticsLocal.loadWorkouts(s)))))).toBe(before);expect(errors).toEqual([]);
});
test('keep separate and its Undo survive restart in saved preferences',async()=>{
 await openLog();await page.getByRole('button',{name:'Keep separate',exact:true}).click();await saved();
 await expect(page.getByRole('heading',{name:'Possible duplicate',exact:true})).toHaveCount(0);await expect(page.locator('.duplicate-decision')).toContainText('Kept separate');
 expect(await page.evaluate(async()=>(await barbellisticsLocal.getPreferences()).workout_source_preferences.separatePairs.length)).toBe(2);
 await app.close();app=null;await launch();await openLog();await expect(page.getByRole('heading',{name:'Possible duplicate',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:/Undo keep separate/}).click();await saved();
 await expect(page.getByRole('heading',{name:'Possible duplicate',exact:true})).toBeVisible();expect(await page.evaluate(()=>allWorkouts.length)).toBe(2);expect(errors).toEqual([]);
});
test('source timing defaults and individual overrides survive restart and prefer reliable device timing',async()=>{
 await page.evaluate(()=>{switchTab('settings');switchSettingsTab('preferences');});
 await page.locator('.source-timing-defaults > summary').click();await page.getByLabel('Hevy timing is approximate',{exact:true}).check();
 await expect(page.locator('#workout-source-status')).toContainText('Saved.');await expect(page.getByLabel('Hevy timing is approximate',{exact:true})).toBeChecked();
 await openLog();await page.locator('#wd-source-details > summary').click();
 await expect(page.locator('[data-recording-timing="hevy"]')).toHaveValue('default');await expect(page.locator('.duplicate-comparison')).toContainText('Approximate timing');
 await page.locator('[data-recording-timing="hevy"]').selectOption('recorded');await saved();
 expect(await page.evaluate(()=>_prefs.workout_source_preferences.timingOverrides['hevy:box'])).toBe('recorded');
 await page.locator('[data-recording-timing="hevy"]').selectOption('approximate');await saved();
 await page.getByRole('button',{name:'Combine',exact:true}).click();await saved();
 expect(await page.evaluate(()=>allWorkouts[0]._fieldSources.duration)).toBe('garmin');
 await app.close();app=null;await launch();await openLog();
 await page.locator('#wd-source-details > summary').click();await expect(page.locator('[data-recording-timing="hevy"]')).toHaveValue('approximate');
 expect(await page.evaluate(()=>_prefs.workout_source_preferences.approximateSources)).toContain('hevy');expect(errors).toEqual([]);
});
test('a failed preference save keeps both sessions and reports the error',async()=>{
 await openLog();await page.evaluate(()=>{savePreferencesToCloud=async()=>({ok:false,error:'Synthetic save failure'});});
 await page.getByRole('button',{name:'Combine',exact:true}).click();
 await expect(page.locator('#workout-review-status')).toContainText('Synthetic save failure');expect(await page.evaluate(()=>allWorkouts.length)).toBe(2);
 await expect(page.getByRole('button',{name:'Combine',exact:true})).toBeEnabled();expect(errors).toEqual([]);
});
test('comparison and timing controls fit narrow and wide windows with long imported titles',async({},info)=>{
 await page.evaluate(async()=>{
  const rows=await barbellisticsLocal.loadWorkouts('hevy');rows[0].dayName='A long workout title with <unsafe markup> and "quotes" '.repeat(6);
  await barbellisticsLocal.saveWorkouts('hevy',rows);await BarbellisticsLocalUI.reloadSavedData();setPeriod(null);switchTab('workouts');
 });
 for(const width of [780,1280]){
  await page.setViewportSize({width,height:1000});await openLog();
  await expect(page.getByRole('button',{name:'Combine',exact:true})).toBeVisible();
  expect(await page.locator('.wd-duplicate-review').evaluate(el=>el.scrollWidth<=el.clientWidth+1 && el.getBoundingClientRect().right<=innerWidth+1)).toBe(true);
  await page.locator('#wd-source-details > summary').click();expect(await page.locator('.wd-source-info').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  await page.screenshot({path:info.outputPath(`duplicate-review-${width}.png`)});
 }expect(errors).toEqual([]);
});
