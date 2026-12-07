const { app, BrowserWindow, protocol, net, ipcMain, dialog, session, shell, Menu, nativeTheme, safeStorage, systemPreferences } = require('electron');
const { readFileSync, writeFileSync, renameSync, statSync, mkdirSync } = require('node:fs');
const { join, resolve, sep, basename } = require('node:path');
const { pathToFileURL } = require('node:url');
const { randomUUID } = require('node:crypto');
const { LocalStore, parseBackup, MAX_BYTES } = require('./store.cjs');
const { CredentialVault, ClaudeProvider, LocalAI } = require('./ai.cjs');
const { OpenAIProvider, OpenAIVault } = require('./ai-openai.cjs');
const { ChatGPTProvider, ChatGPTVault } = require('./ai-chatgpt.cjs');
const { ProtectedVault } = require('./credentials.cjs');
const { WorkoutProviders, credentials, sourcePage, PROVIDERS, HELP } = require('./providers.cjs');
const { DesktopUpdates } = require('./updates.cjs');
const { MapTiles } = require('./map-tiles.cjs');

const UI = join(__dirname, 'ui');
const APP_ICON = app.isPackaged ? join(process.resourcesPath, 'app-icon.png') : join(UI, 'app-icon.png');
const HOME = 'barbellistics://app/app.html';
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const CSP = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'none'; object-src 'none'; frame-src 'none'; worker-src 'none'; base-uri 'none'; form-action 'none'";
protocol.registerSchemesAsPrivileged([{ scheme: 'barbellistics', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

// A separate Electron profile keeps desktop data apart from browser/SaaS data.
app.setName('Barbellistics Local');
app.setPath('userData', process.env.BARBELLISTICS_TEST_DATA_DIR || join(app.getPath('appData'), 'Barbellistics Local'));
let store;
let window;
let pendingRestore = null;
let rendererReady = false;
let pendingCommand = null;
let ai;
let providers;
let updates;
let mapTiles;

function windowState() {
  return { platform: process.platform, appearance: nativeTheme.themeSource,
    dark: nativeTheme.shouldUseDarkColors, reducedTransparency: nativeTheme.prefersReducedTransparency,
    focused: window?.isFocused() ?? false, fullScreen: window?.isFullScreen() ?? false };
}

function publishWindowState() {
  if (window && !window.isDestroyed()) window.webContents.send('local:window-state', windowState());
}

function sendCommand(command) {
  pendingCommand = command;
  if (!window || window.isDestroyed()) {
    createWindow().catch(error => dialog.showErrorBox('Barbellistics could not open', error.message));
  } else if (rendererReady) {
    pendingCommand = null;
    window.webContents.send('local:command', command);
  }
}

function installMenu() {
  const mac = process.platform === 'darwin';
  const settings = { id: 'local-settings', label: 'Settings…', accelerator: 'CmdOrCtrl+,', click: () => sendCommand('settings') };
  const checkUpdates = { id:'local-updates', label:'Check for Updates…', click:() => sendCommand('updates') };
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(mac ? [{ label: app.name, submenu: [{ role: 'about' }, checkUpdates, { type: 'separator' }, settings,
      { type: 'separator' }, { role: 'services' }, { type: 'separator' },
      { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }] }] : []),
    { label: 'File', submenu: [
      { id: 'local-new-workout', label: 'New Workout', accelerator: 'CmdOrCtrl+N', click: () => sendCommand('new-workout') },
      { id: 'local-sync', label: 'Sync Now', accelerator: 'CmdOrCtrl+R', click: () => sendCommand('sync') },
      { id: 'local-import', label: 'Import Workouts…', accelerator: 'CmdOrCtrl+O', click: () => sendCommand('import') },
      { id: 'local-backup', label: 'Save Backup…', accelerator: 'CmdOrCtrl+Shift+S', click: () => sendCommand('backup') },
      { id: 'local-search', label: 'Find Workout…', accelerator: 'CmdOrCtrl+F', click: () => sendCommand('search') },
      { type: 'separator' }, ...(!mac ? [settings, { type: 'separator' }] : []), { role: 'close' },
      ...(!mac ? [{ role: 'quit' }] : []),
    ] },
    { role: 'editMenu' },
    { label: 'View', submenu: [
      { id: 'local-toggle-sidebar', label: 'Toggle Sidebar', accelerator: 'CmdOrCtrl+B', click: () => sendCommand('toggle-sidebar') },
      { type: 'separator' },
      ...[['overview','Overview'], ['workouts','All Workouts'], ['volume','Volume & Frequency'],
        ['prs','Personal Records'], ['progress','Strength Progress'], ['cardio','Hybrid Balance'],
        ['comparison','Period vs Period'], ['standards','Strength Standards'], ['crossfit','CrossFit / HIIT'], ['endurance','Endurance']]
        .map(([tab, label], index) => ({ label, ...(index < 9 ? { accelerator: `CmdOrCtrl+${index + 1}` } : {}),
          click: () => sendCommand(tab) })),
      { label: 'Training Load', click: () => sendCommand('trainingload') },
      { type: 'separator' },
      { id: 'local-year-review', label: 'Year in Review', accelerator: 'CmdOrCtrl+Shift+Y', click: () => sendCommand('year-review') },
      { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' },
      { type: 'separator' }, { role: 'togglefullscreen' },
      ...(!app.isPackaged ? [{ role: 'toggleDevTools' }] : []),
    ] },
    { role: 'windowMenu' },
    ...(!mac ? [{ label: 'Help', submenu: [checkUpdates, { role: 'about' }] }] : []),
  ]));
}

function register(channel, handler) {
  ipcMain.handle(channel, (event, ...args) => {
    const url = new URL(event.senderFrame.url);
    if (event.sender !== window?.webContents || event.senderFrame !== event.sender.mainFrame
        || url.protocol !== 'barbellistics:' || url.host !== 'app' || url.pathname !== '/app.html') throw new Error('Untrusted app window.');
    return handler(...args);
  });
}

function installHandlers() {
  register('local:updates:status', () => updates.snapshot());
  register('local:updates:check', () => updates.check());
  register('local:updates:download', () => updates.download());
  register('local:updates:automatic', value => {
    if(typeof value!=='boolean') throw new Error('Choose whether to check for updates.');
    store.savePreferences({check_for_updates:value});updates.setAutomatic(value);return updates.snapshot();
  });
  register('local:updates:releases', () => updates.openReleases());
  register('local:providers:status', () => providers.status());
  register('local:providers:activity-details', (id, kind) => providers.activityDetails(id, kind));
  register('local:providers:garmin-route', id => providers.garminRoute(id));
  register('local:providers:connect', (name, input) => providers.connect(name, input));
  register('local:providers:prepare', (name, mode) => providers.prepare(name, mode));
  register('local:providers:commit', (name, ticket, workouts) => providers.commit(name, ticket, workouts));
  register('local:providers:remove', name => providers.remove(name));
  register('local:providers:cancel', name => providers.cancel(name));
  register('local:providers:help', name => {
    if (!Object.hasOwn(HELP, name)) throw new Error('Unknown provider help page.');
    return shell.openExternal(HELP[name]);
  });
  register('local:ai:status', () => ai.status());
  register('local:ai:connect', (provider, input) => ai.connect(provider, input));
  register('local:ai:test', provider => ai.test(provider));
  register('local:ai:remove', provider => ai.remove(provider));
  register('local:ai:select', provider => ai.select(provider));
  register('local:ai:notes', value => ai.setNotes(value));
  register('local:ai:parse', input => ai.parse(input));
  register('local:ai:transcribe', audio => ai.transcribe(audio));
  register('local:ai:note', (kind, facts, context) => ai.note(kind, facts, context));
  register('local:ai:analyze', (facts, context) => ai.analyze(facts, context));
  register('local:ai:note-limit', value => ai.setNoteLimit(value));
  register('local:ai:cancel', lane => ai.cancel(['notes', 'analysis'].includes(lane) ? lane : 'interactive'));
  register('local:ai:microphone', async () => {
    // macOS asks once; the answer is remembered in System Settings → Privacy → Microphone.
    if (process.platform !== 'darwin') return { granted: true };
    const status = systemPreferences.getMediaAccessStatus('microphone');
    if (status === 'granted') return { granted: true };
    if (status === 'denied' || status === 'restricted') return { granted: false, status };
    return { granted: await systemPreferences.askForMediaAccess('microphone'), status };
  });
  register('local:ai:page', page => {
    const pages = { keys: 'https://platform.claude.com/settings/keys', billing: 'https://platform.claude.com/settings/billing',
      'openai-keys': 'https://platform.openai.com/api-keys', 'openai-billing': 'https://platform.openai.com/settings/organization/billing/overview',
      'chatgpt-usage': 'https://chatgpt.com/settings/usage',
      microphone: process.platform === 'darwin' ? 'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone' : 'ms-settings:privacy-microphone' };
    if (!Object.hasOwn(pages, page)) throw new Error('Unknown AI help page.');
    return shell.openExternal(pages[page]);
  });
  register('local:guide:page', page => {
    // Exercise guide attribution (Everkinetic, CC BY-SA 4.0). Fixed URLs only, never one from the page.
    const pages = { license: 'https://creativecommons.org/licenses/by-sa/4.0/', source: 'https://github.com/everkinetic/data' };
    if (!Object.hasOwn(pages, page)) throw new Error('Unknown exercise guide page.');
    return shell.openExternal(pages[page]);
  });
  register('local:map:page', page => {
    // OpenStreetMap attribution. Fixed URL only, never one from the page.
    const pages = { copyright: 'https://www.openstreetmap.org/copyright' };
    if (!Object.hasOwn(pages, page)) throw new Error('Unknown map page.');
    return shell.openExternal(pages[page]);
  });
  register('local:preferences:get', () => store.getPreferences());
  register('local:preferences:save', updates => {
    const saved = store.savePreferences(updates);
    if (Object.hasOwn(updates, 'theme')) {
      nativeTheme.themeSource = updates.theme || 'system';
      publishWindowState();
    }
    return saved;
  });
  register('local:window-state:get', windowState);
  register('local:renderer:ready', () => {
    rendererReady = true;
    if (pendingCommand) sendCommand(pendingCommand);
  });
  register('local:workouts:load', (source, options) => store.loadWorkouts(source, options));
  register('local:workouts:save', (source, workouts) => store.saveWorkouts(source, workouts));
  register('local:workouts:delete', (source, id) => {
    if (PROVIDERS.includes(source)) providers.cancel(source);
    return store.deleteWorkouts(source, id);
  });
  register('local:standards', () => JSON.parse(readFileSync(join(UI, 'standards.json'), 'utf8')));
  register('local:backup:folder', async () => {
    mkdirSync(store.backupDirectory, { recursive: true, mode: 0o700 });
    const error = await shell.openPath(store.backupDirectory);
    if (error) throw new Error(error);
  });
  register('local:backup:export', async () => {
    const result = await dialog.showSaveDialog(window, {
      title: 'Save Barbellistics backup', defaultPath: `barbellistics-backup-${new Date().toISOString().slice(0,10)}.json`,
      filters: [{ name: 'Barbellistics backup', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePath) return { canceled: true };
    const temporary = result.filePath + '.' + randomUUID() + '.tmp';
    writeFileSync(temporary, JSON.stringify(store.exportData(), null, 2), { mode: 0o600 });
    renameSync(temporary, result.filePath);
    // The backup itself succeeded; a status write failure only affects the reminder.
    try { return { canceled: false, ...store.recordManualBackup() }; }
    catch (error) { console.error('Could not record backup time:', error); return { canceled: false, lastManualBackupAt: new Date().toISOString() }; }
  });
  register('local:image:save', async (name, bytes) => {
    if (!(bytes instanceof Uint8Array) || bytes.length < 8 || bytes.length > MAX_IMAGE_BYTES) throw new Error('The image is empty or too large.');
    if (!PNG_SIGNATURE.every((byte, index) => bytes[index] === byte)) throw new Error('Only PNG images can be saved.');
    const safeName = String(name || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'barbellistics';
    const result = await dialog.showSaveDialog(window, { title: 'Save image',
      defaultPath: join(app.getPath('downloads'), `${safeName.replace(/-png$/, '')}.png`),
      filters: [{ name: 'PNG image', extensions: ['png'] }] });
    if (result.canceled || !result.filePath) return { canceled: true };
    const temporary = result.filePath + '.' + randomUUID() + '.tmp';
    writeFileSync(temporary, bytes);
    renameSync(temporary, result.filePath);
    return { canceled: false, name: basename(result.filePath) };
  });
  register('local:backup:status', () => store.backupStatus());
  register('local:backup:preview', async () => {
    pendingRestore = null;
    const result = await dialog.showOpenDialog(window, { title: 'Import a Barbellistics export or backup',
      properties: ['openFile'], filters: [{ name: 'Barbellistics JSON', extensions: ['json'] }] });
    if (result.canceled || !result.filePaths[0]) return { canceled: true };
    if (statSync(result.filePaths[0]).size > MAX_BYTES) throw new Error('Choose a file smaller than 100 MB.');
    const parsed = parseBackup(readFileSync(result.filePaths[0], 'utf8'));
    const token = randomUUID();
    pendingRestore = { token, parsed };
    return { token, ...parsed.summary };
  });
  register('local:backup:restore', async (token, mode) => {
    if (!pendingRestore || pendingRestore.token !== token) throw new Error('Choose the backup again.');
    if (!['merge', 'replace'].includes(mode)) throw new Error('Choose merge or replace.');
    const pending = pendingRestore;
    pendingRestore = null; // Single-use, including cancel.
    const result = await dialog.showMessageBox(window, { type: 'question', title: 'Restore backup',
      message: mode === 'replace' ? 'Replace your current local data?' : 'Merge these workouts into your local data?',
      detail: `${pending.parsed.summary.workouts} workouts. Matching source IDs are updated. A safety backup is saved first.`,
      buttons: ['Cancel', mode === 'replace' ? 'Replace data' : 'Merge data'], defaultId: 0, cancelId: 0 });
    if (result.response !== 1) return { canceled: true };
    providers.cancelAll();
    return store.restore(pending.parsed, mode);
  });
}

// Automated test runs can keep windows off screen. Honoured only together with the
// isolated test data folder, so a normal launch always shows its window.
const HIDE_WINDOWS = process.env.BARBELLISTICS_HIDE_WINDOWS === '1' && !!process.env.BARBELLISTICS_TEST_DATA_DIR;

async function createWindow() {
  rendererReady = false;
  const mac = process.platform === 'darwin';
  window = new BrowserWindow({ width: 1380, height: 940, minWidth: 780, minHeight: 600,
    title: 'Barbellistics', icon: APP_ICON, show: false, backgroundColor: mac ? '#00000000' : '#f7f7f8',
    ...(mac ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 20, y: 20 },
      vibrancy: 'sidebar', visualEffectState: 'followWindow' } : {}),
    webPreferences: { preload: join(__dirname, 'preload.cjs'), nodeIntegration: false,
      contextIsolation: true, sandbox: true, webSecurity: true, devTools: !app.isPackaged,
      // A never-shown window must still render and run timers at full speed for tests.
      ...(HIDE_WINDOWS ? { backgroundThrottling: false } : {}) } });
  window.webContents.setWindowOpenHandler(({ url }) => {
    const page = sourcePage(url);
    if (page) shell.openExternal(page).catch(error => console.error('Could not open the workout source page:', error));
    else console.warn('Blocked a link that is not a workout source page:', url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event, url) => {
    const target = new URL(url);
    if (target.protocol !== 'barbellistics:' || target.host !== 'app' || target.pathname !== '/app.html') event.preventDefault();
  });
  if (!HIDE_WINDOWS) window.once('ready-to-show', () => window.show());
  window.on('closed', () => { rendererReady = false; ai?.cancel('all'); providers?.cancelAll(); });
  window.webContents.on('render-process-gone', () => { ai?.cancel('all'); providers?.cancelAll(); });
  for (const event of ['focus', 'blur', 'enter-full-screen', 'leave-full-screen']) window.on(event, publishWindowState);
  await window.loadURL(HOME);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (window) { if (window.isMinimized()) window.restore(); window.focus(); } });
  app.whenReady().then(async () => {
    // The development launcher otherwise keeps Electron's default Dock icon.
    if (process.platform === 'darwin') { if (HIDE_WINDOWS) app.dock.hide(); else app.dock.setIcon(APP_ICON); }
    if (process.platform === 'win32') app.setAppUserModelId('com.barbellistics.local');
    app.setAboutPanelOptions({ applicationName: 'Barbellistics', applicationVersion: app.getVersion(),
      iconPath: APP_ICON, copyright: 'Barbellistics contributors' });
    protocol.handle('barbellistics', async request => {
      const url = new URL(request.url);
      if (url.host === 'app' && url.pathname.startsWith('/map-tiles/')) {
        if (!mapTiles) return new Response('', { status: 503 });
        try { return await mapTiles.response(url.pathname); }
        catch (error) { console.warn('Map tile failed:', error.message); return new Response('Map tile failed', { status: 500 }); }
      }
      const path = resolve(UI, '.' + decodeURIComponent(url.pathname));
      if (url.host !== 'app' || !path.startsWith(resolve(UI) + sep)) return new Response('', { status: 403 });
      try {
        const response = await net.fetch(pathToFileURL(path).href);
        const headers = new Headers(response.headers);
        headers.set('Content-Security-Policy', CSP);
        headers.set('X-Content-Type-Options', 'nosniff');
        return new Response(response.body, { status: response.status, headers });
      } catch { return new Response('File not found', { status: 404 }); }
    });
    session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
      callback({ cancel: !['barbellistics:', 'file:', 'devtools:', 'data:', 'blob:'].includes(new URL(details.url).protocol) });
    });
    // Only the app page may use the microphone, audio only, for voice workout logging. Everything else is denied.
    const appFrame = url => { try { const u = new URL(url); return u.protocol === 'barbellistics:' && u.host === 'app' && u.pathname === '/app.html'; } catch { return false; } };
    session.defaultSession.setPermissionRequestHandler((contents, permission, callback, details) => {
      const types = details?.mediaTypes;
      callback(permission === 'media' && contents === window?.webContents && details?.isMainFrame !== false
        && appFrame(details?.requestingUrl) && Array.isArray(types) && types.length > 0 && types.every(type => type === 'audio'));
    });
    session.defaultSession.setPermissionCheckHandler((contents, permission, origin, details) =>
      permission === 'media' && details?.mediaType === 'audio' && contents === window?.webContents && origin === 'barbellistics://app');
    session.defaultSession.setDevicePermissionHandler(() => false);
    store = new LocalStore(join(app.getPath('userData'), 'barbellistics.sqlite'));
    const credentialsDirectory = join(app.getPath('userData'), 'credentials');
    ai = new LocalAI({
      claude: new ClaudeProvider(new CredentialVault(join(credentialsDirectory, 'claude.enc'), safeStorage)),
      openai: new OpenAIProvider(new OpenAIVault(join(credentialsDirectory, 'openai.enc'), safeStorage)),
      chatgpt: new ChatGPTProvider(new ChatGPTVault(join(credentialsDirectory, 'chatgpt.enc'), safeStorage),
        join(credentialsDirectory, 'chatgpt-registration.json'), url => shell.openExternal(url)),
    }, join(app.getPath('userData'), 'ai-settings.json'), join(app.getPath('userData'), 'ai-usage.json'));
    const vaults = Object.fromEntries(PROVIDERS.map(name => [name, new ProtectedVault(
      join(app.getPath('userData'), 'credentials', `${name}.enc`), safeStorage, process.platform,
      { validate: value => credentials(name, value) })]));
    providers = new WorkoutProviders(vaults, store, url => shell.openExternal(url));
    updates = new DesktopUpdates({version:app.getVersion(),platform:process.platform,arch:process.arch,development:!app.isPackaged,
      automatic:store.getPreferences().check_for_updates!==false,
      backup:version => store.backupForUpdate(version),
      openExternal:url => shell.openExternal(url),
    });
    updates.on('state',state => { if(window && !window.isDestroyed()) window.webContents.send('local:updates:state',state); });
    // Street map tiles: on unless the user turned the street map off.
    mapTiles = new MapTiles({ directory: join(app.getPath('userData'), 'map-tiles'), version: app.getVersion(),
      enabled: () => store.getPreference('map_tiles') !== false });
    nativeTheme.themeSource = store.getPreferences().theme || 'system';
    nativeTheme.on('updated', publishWindowState);
    store.automaticBackup();
    installHandlers();
    installMenu();
    await createWindow();
    const check = () => { if(updates.snapshot().automatic) updates.check(); };
    // No unsolicited network traffic in source launches or isolated test profiles.
    if(app.isPackaged && !process.env.BARBELLISTICS_TEST_DATA_DIR) {setTimeout(check,30000).unref();setInterval(check,6*60*60*1000).unref();}
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  }).catch(error => { dialog.showErrorBox('Barbellistics could not start', error.message); app.quit(); });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
  app.on('before-quit', () => {
    ai?.cancel('all');
    providers?.cancelAll();
    if (!store) return;
    const closing = store; store = null;
    try { closing.automaticBackup('shutdown'); }
    catch (error) { dialog.showErrorBox('Automatic backup failed', `Your database is still saved. ${error.message}`); }
    finally { closing.close(); }
  });
}
