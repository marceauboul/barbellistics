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
 page=await app.firstWindow();errors.length=0;page.on('pageerror',e=>errors.push(e.message));
 await expect(page.locator('.local-badge')).toHaveText('LOCAL · FREE');await expect.poll(()=>page.evaluate(()=>_historyFullyLoaded)).toBe(true);
 await dismissFirstRun(page);
 await page.evaluate(()=>setPeriod(null));
}
async function fixtures(){
 await page.evaluate(async()=>{
  const hevy=[{id:'hevy-run',title:'Aerobic session',start_time:'2026-01-12T10:00:00Z',end_time:'2026-01-12T10:30:00Z',exercises:[{title:'Running',sets:[{type:'normal',duration_seconds:1800,distance_meters:5000,reps:null,weight_kg:null}]}]},
   {id:'hevy-bench',title:'Strength session',start_time:'2026-01-12T18:00:00Z',end_time:'2026-01-12T18:30:00Z',exercises:[{title:'Bench Press (Barbell)',sets:[{type:'warmup',weight_kg:20,reps:10},{type:'normal',weight_kg:100,reps:5}]}]},
   {id:'hevy-evening',title:'Separate evening session',start_time:'2026-01-12T21:00:00Z',end_time:'2026-01-12T21:30:00Z',exercises:[{title:'Pull Up',sets:[{type:'normal',weight_kg:0,reps:8}]}]}];
  await barbellisticsLocal.saveWorkouts('hevy',parseHevyWorkouts(hevy));
  await barbellisticsLocal.saveWorkouts('liftosaur',[{_sourceId:'lifto-bench',date:'2026-01-12T18:00:00Z',duration:1800,dayName:'Bench day',exercises:[{name:'Bench Press',sets:[{weight:90,reps:5,unit:'kg'}]}]}]);
  const run={start_date:'2026-01-12T10:00:00Z',name:'Run recording',type:'Run',sport_type:'Run',elapsed_time:1800,moving_time:1800,distance:5000};
  await barbellisticsLocal.saveWorkouts('garmin',[{...run,id:77,average_heartrate:144,calories:300}]);
  await barbellisticsLocal.saveWorkouts('strava',[{...run,id:17,average_heartrate:151,calories:320}]);
  await BarbellisticsLocalUI.reloadSavedData();setPeriod(null);
 });
}
async function openRun(){
 await page.evaluate(()=>{switchTab('workouts');openWorkoutDetail(_wlFiltered.findIndex(w=>w._records.some(r=>r.key==='hevy:hevy-run')));});
 await page.locator('#wd-source-details > summary').click();
}
async function saved(){await expect(page.locator('#workout-source-status')).toContainText('Saved.');}
test.beforeEach(async()=>{directory=await mkdtemp(join(tmpdir(),'barbellistics-sources-'));await launch();await fixtures();});
test.afterEach(async()=>{if(app)await app.close();await rm(directory,{recursive:true,force:true});});

test('cardio Hevy imports join Garmin/Strava once; independent same-day strength sessions and set metadata survive',async({},info)=>{
 expect(await page.evaluate(()=>({count:allWorkouts.length,cardio:allWorkouts.filter(w=>w.workoutType==='cardio').length,lifts:getFilteredLiftWorkouts().length,activities:getFilteredStravaActivities().filter(a=>a.workoutType==='cardio').length})))
  .toEqual({count:3,cardio:1,lifts:2,activities:1});
 const stored=await page.evaluate(()=>hevyWorkouts.find(w=>w._sourceId==='hevy-run').exercises[0].sets[0]);expect(stored.duration).toBe(1800);expect(stored.distance).toBe(5000);
 expect(await page.evaluate(()=>hevyWorkouts.find(w=>w._sourceId==='hevy-bench').exercises[0].warmupSets.length)).toBe(1);
 await openRun();await expect(page.locator('#wd-source-details')).toContainText('Cardio');await expect(page.locator('.workout-provenance')).toContainText('Hevy');await expect(page.locator('.workout-provenance')).toContainText('Garmin');
 await page.screenshot({path:info.outputPath('cardio-category-and-sources.png')});expect(errors).toEqual([]);
});
test('separate priorities change sets and metrics independently, persist across restart and appear in backup preferences',async({},info)=>{
 await page.evaluate(()=>{switchTab('settings');switchSettingsTab('preferences');});
 await page.getByRole('button',{name:'Move Hevy up in exercise details',exact:true}).click();await saved();
 expect(await page.evaluate(()=>allWorkouts.find(w=>w._records.some(r=>r.key==='hevy:hevy-bench')).exercises[0].sets[0].weight)).toBe(100);
 await page.getByRole('button',{name:'Move Strava up in activity measurements',exact:true}).click();await saved();
 expect(await page.evaluate(()=>allWorkouts.find(w=>w.workoutType==='cardio').calories)).toBe(320);
 await page.screenshot({path:info.outputPath('source-priorities.png')});
 await app.close();app=null;await launch();
 expect(await page.evaluate(()=>({weight:allWorkouts.find(w=>w._records.some(r=>r.key==='hevy:hevy-bench')).exercises[0].sets[0].weight,calories:allWorkouts.find(w=>w.workoutType==='cardio').calories}))).toEqual({weight:100,calories:320});
 const prefs=await page.evaluate(()=>barbellisticsLocal.getPreferences());expect(prefs.workout_source_preferences.metricPriority[0]).toBe('strava');
 expect(errors).toEqual([]);
});
test('category corrections and keep-separate decisions survive rebuilds while raw records remain unchanged',async()=>{
 await openRun();await page.locator('#workout-category').selectOption('hiit');
 await expect(page.locator('#workout-category-status')).toContainText('Saved.');expect(await page.evaluate(()=>getFilteredHiitActivities().length)).toBe(1);
 await page.locator('#workout-category').selectOption('auto');await expect(page.locator('#workout-category-status')).toContainText('Saved.');
 await page.locator('#workout-keep-separate').check();await expect(page.locator('#workout-category-status')).toContainText('Saved.');
 expect(await page.evaluate(()=>allWorkouts.length)).toBe(4);await expect(page.locator('.workout-provenance li')).toHaveCount(1);
 await page.locator('#workout-keep-separate').uncheck();await expect(page.locator('#workout-category-status')).toContainText('Saved.');expect(await page.evaluate(()=>allWorkouts.length)).toBe(3);
 expect(await page.evaluate(async()=>[await barbellisticsLocal.loadWorkouts('hevy'),await barbellisticsLocal.loadWorkouts('strava'),await barbellisticsLocal.loadWorkouts('garmin')].map(rows=>rows.length))).toEqual([3,1,1]);
 expect(errors).toEqual([]);
});
test('manually link an uncertain clock match, then keep its recording separate without deleting either source',async()=>{
 await page.evaluate(async()=>{
  const rows=await barbellisticsLocal.loadWorkouts('hevy');rows.find(w=>w._sourceId==='hevy-run').timePrecision='day';await barbellisticsLocal.saveWorkouts('hevy',rows);await BarbellisticsLocalUI.reloadSavedData();setPeriod(null);
 });expect(await page.evaluate(()=>allWorkouts.length)).toBe(4);
 await openRun();const target=await page.evaluate(()=>allWorkouts.findIndex(w=>w.source==='garmin'));
 await page.locator('#workout-link-recording').selectOption(String(target));await expect(page.locator('#workout-category-status')).toContainText('Saved.');expect(await page.evaluate(()=>allWorkouts.length)).toBe(3);await expect(page.locator('#wd-source-details')).toContainText('linked by you');
 await page.locator('#workout-keep-separate').check();await expect(page.locator('#workout-category-status')).toContainText('Saved.');expect(await page.evaluate(()=>allWorkouts.length)).toBe(4);expect(errors).toEqual([]);
});
test('deleting a merged strength session deletes its exact source IDs while retaining the other same-day workouts',async()=>{
 await page.evaluate(()=>{switchTab('workouts');openWorkoutDetail(_wlFiltered.findIndex(w=>w._records.some(r=>r.key==='hevy:hevy-bench')));});
 page.once('dialog',dialog=>dialog.accept());await page.locator('#wd-delete-btn').click();
 await expect.poll(()=>page.evaluate(()=>allWorkouts.length)).toBe(2);
 expect(await page.evaluate(async()=>({hevy:(await barbellisticsLocal.loadWorkouts('hevy')).map(w=>w._sourceId),liftosaur:(await barbellisticsLocal.loadWorkouts('liftosaur')).length}))).toEqual({hevy:['hevy-run','hevy-evening'],liftosaur:0});expect(errors).toEqual([]);
});
