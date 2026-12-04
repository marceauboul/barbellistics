import {test,expect,_electron as electron} from '@playwright/test';
import { dismissFirstRun } from './helpers/first-run.mjs';
import {mkdtemp,rm,readdir,readFile,writeFile,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(fileURLToPath(new URL('../../',import.meta.url)));
const installedVersion=JSON.parse(await readFile(join(root,'package.json'),'utf8')).version;
const nextVersion=`${Number(installedVersion.split('.')[0])+1}.0.0`;
let app,page,directory;const errors=[];
async function launch(){
 app=await electron.launch({timeout:30000,...(process.env.BARBELLISTICS_TEST_EXECUTABLE?{executablePath:process.env.BARBELLISTICS_TEST_EXECUTABLE,args:[]}:{args:[root]}),env:{...process.env,BARBELLISTICS_TEST_DATA_DIR:directory}});
 page=await app.firstWindow();errors.length=0;page.on('pageerror',e=>errors.push(e.message));await expect(page.locator('.local-badge')).toHaveText('LOCAL · FREE');await expect.poll(()=>page.evaluate(()=>_historyFullyLoaded)).toBe(true);await expect(page.locator('#app-loading')).toBeHidden();
 await dismissFirstRun(page);
 await app.evaluate(({shell},version)=>{
  const https=process.getBuiltinModule('node:https'),{EventEmitter}=process.getBuiltinModule('node:events'),{PassThrough}=process.getBuiltinModule('node:stream');
  const base=`https://github.com/marceauboul/barbellistics/releases/download/v${version}/`;
  globalThis.__updateTest={calls:[],opened:[],status:200,reply:{tag_name:`v${version}`,draft:false,prerelease:false,body:'Clearer workout charts\n<img src=x onerror="window.updateInjected=true">',assets:['mac-arm64.dmg','mac-x64.dmg','win-x64.exe'].map(suffix=>({name:`Barbellistics-Local-${version}-${suffix}`,state:'uploaded',size:9000,browser_download_url:base+`Barbellistics-Local-${version}-${suffix}`}))}};
  shell.openExternal=async url=>{globalThis.__updateTest.opened.push(url);};
  https.get=(url,options,callback)=>{
   globalThis.__updateTest.calls.push({url,headers:options.headers});const request=new EventEmitter();request.destroy=error=>request.emit('error',error || new Error('closed'));
   setImmediate(()=>{const response=new PassThrough();response.statusCode=globalThis.__updateTest.status;callback(response);response.end(JSON.stringify(globalThis.__updateTest.reply));});return request;
  };
 },nextVersion);
}
async function settings(){await page.getByRole('button',{name:'Settings',exact:true}).click();await page.getByRole('button',{name:/^Updates /}).click();}
async function check(){await page.locator('#local-update-check').click();await expect(page.locator('#local-update-heading')).toHaveText('A new version is available');}
test.beforeEach(async()=>{directory=await mkdtemp(join(tmpdir(),'barbellistics-updates-'));await launch();});
test.afterEach(async()=>{if(app)await app.close();await rm(directory,{recursive:true,force:true});});
test('Updates and native menu check the official feed, choose this computer’s download and preserve the library',async({},info)=>{
 await page.evaluate(async()=>{
  for(const source of ['manual','hevy','liftosaur','strong','strava','garmin'])await barbellisticsLocal.saveWorkouts(source,[{_sourceId:source,id:source,date:'2026-01-12T12:00:00Z',start_date:'2026-01-12T12:00:00Z',name:'Synthetic session',workoutType:'cardio',elapsed_time:1800,duration:1800,exercises:[]}]);
  await barbellisticsLocal.savePreferences({unit_pref:'kg'});
 });
 await mkdir(join(directory,'credentials'));await writeFile(join(directory,'credentials','unchanged.enc'),'synthetic-protected-vault');
 await app.evaluate(({Menu})=>Menu.getApplicationMenu().getMenuItemById('local-updates').click());
 await expect(page.locator('#settings-updates')).toBeVisible();await expect(page.locator('#local-update-heading')).toHaveText('A new version is available');
 await expect(page.locator('#local-update-version')).toHaveText(`Version ${installedVersion}`);expect(await page.locator('#local-update-notes img').count()).toBe(0);expect(await page.evaluate(()=>window.updateInjected)).toBeUndefined();
 await page.locator('#local-update-download').click();await expect(page.locator('#local-update-message')).toContainText('Backup saved.');
 const opened=await app.evaluate(()=>globalThis.__updateTest.opened);expect(opened).toHaveLength(1);expect(opened[0]).toContain(`/v${nextVersion}/Barbellistics-Local-${nextVersion}-`);expect(opened[0]).toMatch(/-(mac-(arm64|x64)\.dmg|win-x64\.exe)$/);
 const folder=join(directory,'backups','updates'),files=await readdir(folder),backup=JSON.parse(await readFile(join(folder,files[0]),'utf8'));expect(backup.workouts).toHaveLength(6);expect(backup.preferences.unit_pref).toBe('kg');expect(await readFile(join(directory,'credentials','unchanged.enc'),'utf8')).toBe('synthetic-protected-vault');
 expect(await page.evaluate(async()=>Promise.all(['manual','hevy','liftosaur','strong','strava','garmin'].map(async source=>(await barbellisticsLocal.loadWorkouts(source)).length)))).toEqual([1,1,1,1,1,1]);
 await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(780,700));await page.screenshot({path:info.outputPath('free-update-settings.png')});
 expect(await page.locator('#settings-updates').evaluate(el=>el.scrollWidth<=el.clientWidth+2)).toBe(true);expect(errors).toEqual([]);
});
test('automatic-check preference survives restart and missing releases are explained without touching data',async()=>{
 await settings();await expect(page.locator('#local-update-automatic')).toBeChecked();await page.locator('#local-update-automatic').uncheck();await expect.poll(()=>page.evaluate(async()=>(await barbellisticsLocal.getPreferences()).check_for_updates)).toBe(false);
 await app.close();app=null;await launch();await settings();await expect(page.locator('#local-update-automatic')).not.toBeChecked();await app.evaluate(()=>globalThis.__updateTest.status=404);await page.locator('#local-update-check').click();await expect(page.locator('#local-update-heading')).toHaveText('No published releases yet');await expect(page.locator('#local-update-download')).toBeHidden();expect(errors).toEqual([]);
});
test('the native Updates command never discards a workout being edited',async()=>{
 await page.getByRole('button',{name:'Log a workout',exact:true}).first().click();await page.locator('#local-workout-name').fill('Still editing');
 await app.evaluate(({Menu})=>Menu.getApplicationMenu().getMenuItemById('local-updates').click());
 await expect(page.locator('#log-overlay')).toHaveClass(/open/);await expect(page.locator('#local-workout-name')).toHaveValue('Still editing');await expect(page.locator('#desktop-notice')).toContainText('Save or close your workout');expect(await app.evaluate(()=>globalThis.__updateTest.calls.length)).toBe(0);expect(errors).toEqual([]);
});
test('failed checks and incomplete platform assets are recoverable and never open an unrelated download',async()=>{
 await settings();await app.evaluate(()=>globalThis.__updateTest.status=500);await page.locator('#local-update-check').click();await expect(page.locator('#local-update-heading')).toHaveText('Could not check for updates');
 await app.evaluate(()=>{globalThis.__updateTest.status=200;globalThis.__updateTest.reply.assets.forEach(a=>a.browser_download_url='https://example.com/unrelated');});await check();await expect(page.locator('#local-update-download')).toBeHidden();await expect(page.locator('#local-update-message')).toContainText('not published yet');
 await page.locator('#local-update-releases').click();await expect.poll(()=>app.evaluate(()=>globalThis.__updateTest.opened)).toEqual([`https://github.com/marceauboul/barbellistics/releases/tag/v${nextVersion}`]);expect(errors).toEqual([]);
});
