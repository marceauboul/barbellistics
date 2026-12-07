// Runs only in the packaged desktop app. Shared charts and calculations remain
// in app.js; this file owns the local onboarding, backup and manual-entry UI.
(() => {
  const bridge = window.barbellisticsLocal;
  if (!bridge) return;
  const sources = ['liftosaur', 'hevy', 'strong', 'strava', 'manual', 'garmin'];
  let restoreToken = null;
  let noticeTimer;
  let effortAnnotations = {};
  // Sample mode only. Demo ratings and the demo profile stay in memory: they are
  // never passed to bridge.savePreferences and disappear when sample mode ends.
  let demoEffortAnnotations = {};
  let effortHeartRate = { resting_hr:null, max_hr:null };
  let demoEffortCache = { workouts: null, edits: null, merged: {} };
  const DEMO_PROFILE = { sex: 'male', age: 30, bodyweight: 81.65 }; // 180 lb, stored in kg
  const LOCKED_HINT = 'Add or import a workout to unlock';
  const railQuery = window.matchMedia('(max-width: 999px)');
  const icons = {
    overview: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    trainingload: '<path d="M3 13h4l3-8 4 14 3-6h4"/>',
    races: '<path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/>',
    workouts: '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 8h8M8 12h8M8 16h5"/>',
    volume: '<path d="M5 20V11M12 20V4M19 20V8"/>',
    musclemap: '<circle cx="12" cy="4" r="2"/><path d="M8 9l4-2 4 2 2 5M8 9l-2 5m2-5 1 6-1 6m8-12-1 6 1 6m-7-6h6"/>',
    prs: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9Z"/>',
    progress: '<path d="M3 17 9 11l4 4 8-10M15 5h6v6"/>',
    cardio: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>',
    hiit: '<path d="M12 3c1 4 5 5.5 5 10a5 5 0 0 1-10 0c0-2.5 1.5-4 2.5-5 .3 1.7 1 2.6 2 3 0-3 .5-5.5.5-8Z"/>',
    crossfit: '<path d="m13 2-3 8H5l6 12 3-8h5Z"/>',
    hyrox: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 2.5M9.5 2.5h5M12 2.5V6"/>',
    endurance: '<path d="M3 17 8 7l5 10 4-7 4 7M3 21h18"/>',
    standards: '<path d="M5 20V12M12 20V7M19 20V3M3 20h18"/>',
    comparison: '<rect x="3" y="5" width="7" height="15" rx="2"/><rect x="14" y="3" width="7" height="17" rx="2"/>',
    settings: '<path d="m10 3-1 3-3 1-3 3 2 2-1 4 3 1 2 4h4l1-3 4-1 3-3-2-2 1-4-3-1-2-4Z"/><circle cx="12" cy="12" r="3"/>',
    sidebar: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/>',
    import: '<path d="M12 3v12m-4-4 4 4 4-4M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4M17 3v4M3 11h18"/>',
    shield: '<path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6Z"/><path d="m8 12 3 3 5-6"/>',
  };
  const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || icons.overview}</svg>`;
  const navigation = [
    ['overview', 'Overview'],
    ['trainingload', 'Training Load'],
    ['workouts', 'All Workouts'],
    ['races', 'Races & Competitions'],
    ['comparison', 'Period vs Period'],
    ['volume', 'Volume & Frequency'],
    ['musclemap', 'Muscle Map'],
    ['prs', 'Personal Records'],
    ['progress', 'Strength Progress'],
    ['standards', 'Strength Standards'],
    ['hiit', 'HIIT'],
    ['crossfit', 'CrossFit'],
    ['hyrox', 'Hyrox'],
    ['endurance', 'Endurance'],
    ['settings', 'Settings'],
  ];
  const button = (label, action, primary = false) => {
    const el = document.createElement('button');
    el.type = 'button'; el.className = `btn btn-${primary ? 'primary' : 'secondary'}`;
    el.textContent = label;
    el.addEventListener('click', () => Promise.resolve().then(action).catch(showError));
    return el;
  };
  function status(message, error = false, celebrate = false) {
    let el = document.getElementById('local-status');
    if (!el) { el = document.createElement('div'); el.id = 'local-status'; document.body.prepend(el); }
    el.className = `local-status${error ? ' local-error' : ''}`;
    el.setAttribute('role', error ? 'alert' : 'status');
    el.textContent = message;
    const notice = document.getElementById('desktop-notice');
    if (notice) {
      notice.textContent = message;
      notice.setAttribute('role', error ? 'alert' : 'status');
      notice.classList.toggle('local-error', error);
      notice.classList.toggle('local-pr-celebration', celebrate);
      notice.hidden = false;
      clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => { notice.hidden = true; }, error ? 12000 : celebrate ? 10000 : 6000);
    }
  }
  function showError(error) { status(error?.message || String(error), true); }

  // Realistic, deterministic whole-session ratings for the sample library.
  function buildDemoEffort(list) {
    const helper = window.BarbellisticsLocalEffort;
    const sorted = [...list].sort((a, b) => a.date - b.date);
    const volumes = {};
    for (const w of sorted) if (w.workoutType === 'weightlifting') (volumes[w.dayName || w.name] ||= []).push(workoutVolume(w));
    const median = values => { const s = [...values].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
    const out = {};
    sorted.forEach((w, index) => {
      if (index % 5 === 4) return; // Leave some sessions unrated, as real logs do.
      const key = helper.recordKeys(w)[0];
      if (!key) return;
      const hr = Number(w.avgHeartRate) || 0;
      const seconds = Number(w.duration || w.movingTime) || 0;
      const type = String(w.stravaType || '').toLowerCase();
      let rating;
      if (w.workoutType === 'hiit') rating = hr >= 170 ? 9 : hr >= 166 ? 8 : 7;
      else if (w.workoutType === 'cardio') {
        if (type.includes('ride')) rating = hr >= 146 ? 6 : 5;
        else rating = seconds >= 3900 || hr >= 155 ? 7 : hr >= 150 ? 6 : hr >= 147 ? 5 : 4;
      } else {
        const name = String(w.dayName || w.name || '');
        rating = /leg|lower|pull|deadlift/i.test(name) ? 7 : 6;
        if (workoutVolume(w) > median(volumes[name] || [])) rating++;
      }
      out[key] = { focus: 'auto', rating };
    });
    return out;
  }
  function currentAnnotations() {
    if (!_usingSampleData) return effortAnnotations;
    if (demoEffortCache.workouts !== allWorkouts || demoEffortCache.edits !== demoEffortAnnotations) {
      const generated = demoEffortCache.workouts === allWorkouts ? demoEffortCache.generated : buildDemoEffort(allWorkouts);
      demoEffortCache = { workouts: allWorkouts, edits: demoEffortAnnotations, generated, merged: { ...generated, ...demoEffortAnnotations } };
    }
    return demoEffortCache.merged;
  }

  function returnToMyData() {
    // Sample mode is memory-only; a reload restores saved data. Drop the demo's
    // tab from the URL so the reload opens the library (or Welcome), not Settings.
    try { history.replaceState(null, '', location.pathname); }
    catch (error) { console.error('Could not reset the view before returning to saved data:', error); }
    window.location.reload();
  }

  function showSources() {
    document.getElementById('import-section').style.display = 'none';
    document.getElementById('dashboard').style.display = 'block';
    switchTab('settings'); switchSettingsTab('sources');
  }
  async function leaveDemo() {
    if (!_usingSampleData) return;
    _usingSampleData = false;
    demoEffortAnnotations = {};
    window.BarbellisticsLocalRaces?.resetDemo();
    localStorage.removeItem('barbellistics_sample_data');
    [workouts, hevyWorkouts, strongWorkouts, stravaActivities, manualWorkouts] =
      await Promise.all(sources.filter(source => source !== 'garmin').map(source => loadWorkoutsFromCloud(source)));
    await window.BarbellisticsLocalIntegrations.load();
    buildAllWorkouts();
    document.getElementById('sample-data-banner').style.display = 'none';
    await window.BarbellisticsLocalIntegrations.refreshStatus();
  }
  async function importFile(kind) {
    await leaveDemo();
    if (kind === 'strong') _strongUnit = document.getElementById('local-csv-unit').value;
    const input = document.getElementById(kind === 'strong' ? 'strong-file-input' : 'file-input');
    input.value = ''; input.click();
  }
  async function exportBackup() {
    const result = await bridge.exportBackup();
    window.BarbellisticsLocalSettings?.backupSaved(result);
    status(result.canceled ? 'Backup canceled.' : 'Backup saved. It includes your saved workouts and preferences.');
    return result;
  }
  async function previewRestore() {
    const preview = await bridge.previewRestore();
    if (preview.canceled) return;
    restoreToken = preview.token;
    showSources();
    const box = document.getElementById('local-restore-preview');
    box.replaceChildren();
    const text = document.createElement('p');
    text.className = 'local-note';
    const counts = Object.entries(preview.sources).map(([name, count]) => `${name}: ${count}`).join(', ');
    text.textContent = `${preview.workouts} workouts (${counts || 'empty backup'}). ${preview.duplicates} repeated IDs combined. Merge updates matching workouts; replace removes current workouts and preferences. A safety backup is saved first.`;
    const actions = document.createElement('div'); actions.className = 'local-tools';
    actions.append(button('Merge into my data', () => restore('merge'), true), button('Replace my data', () => restore('replace')),
      button('Cancel', () => { restoreToken = null; box.replaceChildren(); }));
    box.append(text, actions);
    box.scrollIntoView({ block: 'center' });
  }
  // "Where are your workouts now?" Each source leads with its easiest path and
  // reuses the existing importers and connection cards; nothing new is parsed here.
  const importSources = [
    { id:'strong', name:'Strong', summary:'Export a CSV file', title:'Import from Strong',
      intro:'Strong exports your whole history as one CSV file.',
      steps:['In Strong, open Settings (on iPhone: Profile → Settings).',
        'Choose Export Strong Data (Android: Export Data), then save or send the CSV file to this computer.',
        'Pick the weight unit used in your export and choose the file below.'],
      unit:true, action:['Choose Strong CSV…', () => importFile('strong')],
      help:['Strong export instructions', () => bridge.openProviderHelp('strong')],
      note:'Strong has no live sync. Import a newer export any time: workouts already imported are updated, not duplicated.' },
    { id:'hevy', name:'Hevy', summary:'Connect with Hevy Pro', title:'Bring in your Hevy history',
      intro:'Hevy’s own file export can’t be read yet, so the quickest route is Hevy’s API. It needs Hevy Pro and takes about 2 minutes.',
      steps:['Choose Connect Hevy below, then Setup help on the Hevy card to open Hevy’s developer page.',
        'Sign in and create a personal API key.',
        'Paste the key and choose Save and test key. Your history downloads straight away, and new workouts sync by themselves after that.'],
      action:['Connect Hevy', () => openProviderSetup('hevy')],
      note:'Used Hevy with the Barbellistics web app? Its export already contains that history: choose Barbellistics export instead.' },
    { id:'liftosaur', name:'Liftosaur', summary:'Export a history file', title:'Import from Liftosaur',
      intro:'Liftosaur exports your history as a file you can import in one step.',
      steps:['In Liftosaur, open Settings and choose Export data.',
        'Save the downloaded .json file (or the copied history text) to this computer.',
        'Choose the file below.'],
      action:['Choose Liftosaur file…', () => importFile('liftosaur')],
      advanced:['Liftosaur Premium members can connect a personal API key so new workouts sync automatically.', 'Set up Liftosaur sync', 'liftosaur'] },
    { id:'strava', name:'Strava', summary:'Advanced · about 10 minutes', title:'Connect Strava',
      intro:'Strava files can’t be imported here. Connecting uses your own free Strava API application: a one-time setup of about 10 minutes, with no coding.',
      steps:['Choose Set up Strava below to open the Strava card in Settings.',
        'Follow its numbered steps to create your Strava API application, then paste its Client ID and Client Secret.',
        'Choose Connect in browser and approve access. Your history downloads straight away, and new activities sync by themselves after that.'],
      action:['Set up Strava', () => openProviderSetup('strava')] },
    { id:'garmin', name:'Garmin', summary:'Personal API key · about 5 minutes', title:'Connect Garmin',
      intro:'Garmin activity files can’t be imported here. Garmin’s official Personal API key brings in your activity summaries.',
      steps:['Choose Set up Garmin below, then Setup help on the Garmin card to open Garmin Connect’s Personal API page.',
        'Accept Garmin’s terms and create a key for your own data.',
        'Paste the key, pick your account region and choose Save and test key. Your history downloads straight away and keeps syncing by itself.'],
      action:['Set up Garmin', () => openProviderSetup('garmin')] },
    { id:'barbellistics', name:'Barbellistics export', summary:'Web app export or a local backup', title:'Import a Barbellistics export',
      intro:'Bring over everything you stored in the Barbellistics web app, from any source.',
      steps:['On barbellistics.com, open Settings → Data → Export My Data.',
        'Move the downloaded .json file to this computer.',
        'Choose the file below. You see what it contains and choose merge or replace before anything changes.'],
      action:['Choose export file…', () => previewRestore()],
      note:'This also restores a Barbellistics Local backup. API keys and logins are never included.' },
    { id:'other', name:'Other', summary:'Log workouts by hand', title:'Log workouts by hand',
      intro:'No export? Log your sessions directly. A workout takes about a minute to enter.',
      steps:['Choose Log a workout and add each exercise with its sets, reps and weight.',
        'Cardio and HIIT can be saved with just a duration.',
        'Optional: fill a workout from a photo or text with your own Claude API key (Settings → AI).'],
      action:['Log a workout', async () => { await leaveDemo(); openWorkout(); }] },
  ];
  let importReturnFocus = null;
  function closeImportPicker({ restoreFocus = true } = {}) {
    const overlay = document.getElementById('local-import-overlay');
    if (!overlay?.classList.contains('open')) return;
    overlay.classList.remove('open');
    overlay.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    if (restoreFocus && importReturnFocus?.isConnected && !importReturnFocus.disabled) importReturnFocus.focus();
    importReturnFocus = null;
  }
  function importFocusables(overlay) {
    return [...overlay.querySelectorAll('button, select, a[href], input, [tabindex]:not([tabindex="-1"])')]
      .filter(el => !el.disabled && el.getClientRects().length);
  }
  function renderImportList(overlay, focusId) {
    const title = overlay.querySelector('#local-import-title');
    title.textContent = 'Where are your workouts now?';
    const body = overlay.querySelector('.log-sheet-body');
    body.replaceChildren();
    const intro = document.createElement('p'); intro.className = 'local-note local-import-intro';
    intro.textContent = 'Choose the app you use today. You’ll see the quickest way to bring your history over.';
    const list = document.createElement('ul'); list.className = 'local-import-options';
    for (const source of importSources) {
      const item = document.createElement('li');
      const option = document.createElement('button'); option.type = 'button'; option.className = 'local-import-option';
      option.dataset.importSource = source.id;
      const name = document.createElement('strong'); name.textContent = source.name;
      const summary = document.createElement('span'); summary.textContent = source.summary;
      option.append(name, summary);
      option.addEventListener('click', () => renderImportSource(overlay, source));
      item.append(option); list.append(item);
    }
    body.append(intro, list);
    const target = focusId ? list.querySelector(`[data-import-source="${focusId}"]`) : list.querySelector('button');
    target?.focus();
  }
  function renderImportSource(overlay, source) {
    overlay.querySelector('#local-import-title').textContent = source.title;
    const body = overlay.querySelector('.log-sheet-body');
    body.replaceChildren();
    const back = document.createElement('button'); back.type = 'button'; back.className = 'local-import-back';
    back.textContent = '‹ All sources';
    back.addEventListener('click', () => renderImportList(overlay, source.id));
    const intro = document.createElement('p'); intro.className = 'local-note local-import-intro'; intro.textContent = source.intro;
    const steps = document.createElement('ol'); steps.className = 'local-import-steps';
    for (const text of source.steps) { const li = document.createElement('li'); li.textContent = text; steps.append(li); }
    const tools = document.createElement('div'); tools.className = 'local-tools local-import-actions';
    let unit;
    if (source.unit) {
      const label = document.createElement('label'); label.className = 'local-import-unit'; label.textContent = 'Weights in your export';
      unit = document.createElement('select'); unit.id = 'local-import-unit';
      unit.innerHTML = '<option value="lb">lb</option><option value="kg">kg</option>';
      unit.value = dispUnit() === 'kg' ? 'kg' : 'lb';
      label.append(unit); tools.append(label);
    }
    const [actionLabel, run] = source.action;
    tools.append(button(actionLabel, async () => {
      if (unit) document.getElementById('local-csv-unit').value = unit.value;
      closeImportPicker({ restoreFocus: false });
      await run();
    }, true));
    if (source.help) tools.append(button(source.help[0], source.help[1]));
    body.append(back, intro, steps, tools);
    if (source.note) { const note = document.createElement('p'); note.className = 'local-note'; note.textContent = source.note; body.append(note); }
    if (source.advanced) {
      const [text, label, provider] = source.advanced;
      const advanced = document.createElement('section'); advanced.className = 'local-import-advanced';
      advanced.setAttribute('aria-labelledby', 'local-import-advanced-title');
      const heading = document.createElement('h3'); heading.id = 'local-import-advanced-title'; heading.textContent = 'Advanced: keep it synced';
      const copy = document.createElement('p'); copy.className = 'local-note'; copy.textContent = text;
      advanced.append(heading, copy, button(label, () => openProviderSetup(provider)));
      body.append(advanced);
    }
    overlay.querySelector('#local-import-title').focus();
  }
  function openImportPicker() {
    window.BarbellisticsLocalAI.cancel();
    closeLogWorkout();
    // The detail overlay marks every other body child inert; close it first.
    if (document.getElementById('wd-overlay')?.classList.contains('open')) closeWorkoutDetail();
    let overlay = document.getElementById('local-import-overlay');
    if (!overlay) {
      overlay = document.createElement('div'); overlay.id = 'local-import-overlay'; overlay.className = 'log-overlay local-import-overlay';
      overlay.innerHTML = `<div class="log-sheet local-sheet local-import-sheet" role="dialog" aria-modal="true" aria-labelledby="local-import-title">
        <div class="log-sheet-head"><h2 id="local-import-title" tabindex="-1">Where are your workouts now?</h2><button type="button" class="log-sheet-close" aria-label="Close">×</button></div>
        <div class="log-sheet-body"></div></div>`;
      overlay.addEventListener('keydown', event => {
        if (event.key === 'Escape') { event.preventDefault(); closeImportPicker(); return; }
        if (event.key !== 'Tab') return;
        const items = importFocusables(overlay);
        if (!items.length) { event.preventDefault(); return; }
        const inside = overlay.contains(document.activeElement) && items.includes(document.activeElement);
        if (event.shiftKey && (!inside || document.activeElement === items[0])) { event.preventDefault(); items.at(-1).focus(); }
        else if (!event.shiftKey && (!inside || document.activeElement === items.at(-1))) { event.preventDefault(); items[0].focus(); }
      });
      overlay.querySelector('.log-sheet-close').addEventListener('click', () => closeImportPicker());
      overlay.addEventListener('click', event => { if (event.target === overlay) closeImportPicker(); });
      document.body.append(overlay);
    }
    if (!overlay.classList.contains('open')) importReturnFocus = document.activeElement;
    // Opened from the workout detail, the page may still be inert; the picker sits above it.
    overlay.inert = false;
    overlay.classList.add('open'); overlay.removeAttribute('aria-hidden');
    document.body.style.overflow = 'hidden';
    renderImportList(overlay);
  }
  async function openProviderSetup(name) {
    closeImportPicker({ restoreFocus: false });
    await leaveDemo();
    showSources();
    const card = document.getElementById(`local-provider-${name}`);
    if (!card) throw new Error('This connection is not available.');
    card.scrollIntoView({ block: 'center' });
    card.classList.add('local-provider-highlight');
    setTimeout(() => card.classList.remove('local-provider-highlight'), 2400);
    const field = card.querySelector('[data-credential]:not(:disabled)');
    (field || card.querySelector('button:not(:disabled)'))?.focus({ preventScroll: true });
  }

  async function restore(mode) {
    const token = restoreToken; restoreToken = null;
    const result = await bridge.restoreBackup(token, mode);
    if (result.canceled) { document.getElementById('local-restore-preview').replaceChildren(); return; }
    localStorage.removeItem('barbellistics_sample_data');
    window.location.reload();
  }
  async function clearWorkouts() {
    if (_usingSampleData) { returnToMyData(); return; }
    if (!confirm('Clear all locally saved workouts? A safety backup will be kept. Preferences stay saved.')) return;
    // Serial deletes preserve recoverable full-history backups.
    for (const source of sources) await bridge.deleteWorkouts(source);
    window.location.reload();
  }

  function updateDataSection() {
    const list = document.getElementById('local-data-list');
    if (!list) return;
    const groups = { liftosaur: workouts, hevy: hevyWorkouts, strong: strongWorkouts, strava: stravaActivities, manual: manualWorkouts, garmin: window.BarbellisticsLocalIntegrations.rows() };
    list.replaceChildren();
    for (const [source, rows] of Object.entries(groups)) {
      if (!rows.length) continue;
      const row = document.createElement('div'); row.className = 'data-source-row';
      const label = document.createElement('span'); label.textContent = `${source === 'manual' ? 'Logged' : source}: ${rows.length} workouts`;
      row.append(label);
      if (!_usingSampleData) row.append(button('Clear', async () => {
        if (!confirm(`Clear ${rows.length} ${source} workouts? A safety backup will be saved.`)) return;
        await bridge.deleteWorkouts(source); window.location.reload();
      }));
      list.append(row);
    }
    if (!list.children.length) list.textContent = 'No locally saved workouts yet.';
    const clear = document.getElementById('clear-all-data-btn');
    clear.textContent = _usingSampleData ? 'Return to my data' : 'Clear all local workouts';
  }

  function showWelcome() {
    document.getElementById('dashboard').style.display = 'none';
    document.getElementById('import-section').style.display = '';
    syncNavigation('welcome');
  }

  function navigate(name) {
    closeLogWorkout();
    closeImportPicker({ restoreFocus: false });
    if (document.getElementById('wd-overlay')?.classList.contains('open')) closeWorkoutDetail();
    if (!allWorkouts.length && name !== 'settings') { showWelcome(); return; }
    document.getElementById('import-section').style.display = 'none';
    document.getElementById('dashboard').style.display = 'block';
    switchTab(name);
    if (name === 'settings') switchSettingsTab('preferences');
    document.scrollingElement.scrollTop = 0;
  }

  function toggleSidebar() {
    const collapsed = document.body.classList.toggle('desktop-sidebar-collapsed');
    const toggle = document.getElementById('desktop-sidebar-toggle');
    toggle.setAttribute('aria-expanded', String(!collapsed));
    toggle.setAttribute('aria-label', collapsed ? 'Show sidebar' : 'Hide sidebar');
    document.getElementById('desktop-sidebar').inert = collapsed;
  }

  function updateNavigationFade() {
    const nav = document.querySelector('#desktop-sidebar .desktop-navigation');
    if (!nav) return;
    nav.classList.toggle('desktop-scroll-up', nav.scrollTop > 1);
    nav.classList.toggle('desktop-scroll-down', nav.scrollTop + nav.clientHeight < nav.scrollHeight - 1);
  }

  function syncNavigation(name) {
    if (!document.getElementById('desktop-sidebar')) return;
    // The title and selection follow what is on screen. Startup can restore a tab
    // from the URL (e.g. ?tab=settings after a reload) while Welcome is showing.
    const dashboard = document.getElementById('dashboard');
    if (dashboard && getComputedStyle(dashboard).display === 'none') name = 'welcome';
    const locked = !allWorkouts.length;
    const rail = railQuery.matches;
    const current = name === 'welcome' ? 'overview' : name;
    const view = navigation.find(([key]) => key === current) || navigation[0];
    document.body.dataset.desktopTab = name;
    document.getElementById('desktop-toolbar-title').textContent = name === 'welcome' ? 'Welcome' : view[1];
    document.getElementById('desktop-page-title').textContent = view[1];
    document.querySelectorAll('[data-desktop-nav]').forEach(item => {
      const selected = item.dataset.desktopNav === current;
      item.classList.toggle('active', selected);
      if (selected) item.setAttribute('aria-current', 'page'); else item.removeAttribute('aria-current');
      item.disabled = locked && !['overview','settings'].includes(item.dataset.desktopNav);
      item.hidden = CONDITIONING_TABS.includes(item.dataset.desktopNav) && !isConditioningTabVisible(item.dataset.desktopNav);
      const label = item.querySelector('span')?.textContent || '';
      // Disabled buttons keep a tooltip and a description pointing at the visible hint.
      if (item.disabled) { item.title = rail ? `${label}: ${LOCKED_HINT.toLowerCase()}` : LOCKED_HINT; item.setAttribute('aria-describedby', 'desktop-nav-hint'); }
      else { item.removeAttribute('aria-describedby'); if (rail) item.title = label; else item.removeAttribute('title'); }
    });
    document.getElementById('desktop-nav-hint').hidden = !locked || _usingSampleData;
    updateNavigationFade();
    document.getElementById('desktop-library-count').textContent = _usingSampleData ? 'Sample library' :
      `${allWorkouts.length.toLocaleString()} workout${allWorkouts.length === 1 ? '' : 's'} in your library`;
    const newWorkout = document.getElementById('desktop-new-workout');
    newWorkout.disabled = _usingSampleData;
    newWorkout.title = _usingSampleData ? 'Return to your data to log a workout' : 'New workout';
  }

  function applyWindowState(state) {
    document.body.dataset.platform = state.platform;
    document.body.classList.toggle('desktop-unfocused', !state.focused);
    document.body.classList.toggle('desktop-fullscreen', state.fullScreen);
    document.body.classList.toggle('desktop-reduce-transparency', state.reducedTransparency);
    const theme = state.dark ? 'dark' : 'light';
    if (document.documentElement.dataset.theme !== theme) applyTheme(theme, false);
    const select = document.getElementById('desktop-appearance');
    if (select) select.value = state.appearance;
  }

  async function applyAppearance() {
    applyWindowState(await bridge.getWindowState());
    updateChartDefaults();
  }

  function desktopCommand(command) {
    if (command === 'updates') window.BarbellisticsLocalUpdates.open(true);
    else if (command === 'new-workout') openWorkout();
    else if (command === 'import') openImportPicker();
    else if (command === 'backup') exportBackup().catch(showError);
    else if (command === 'toggle-sidebar') toggleSidebar();
    else if (command === 'year-review') window.BarbellisticsYearReview?.open();
    else if (command === 'sync') {
      if (_usingSampleData) status('Return to your data before syncing.');
      else window.BarbellisticsLocalSync.syncAll('manual').catch(showError);
    }
    else if (command === 'search') { navigate('workouts'); document.getElementById('workout-search').focus(); }
    else if (navigation.some(([name]) => name === command)) navigate(command);
  }

  function mountDesktopShell() {
    document.documentElement.classList.add('local-app');
    document.body.dataset.platform = bridge.platform;
    const sidebar = document.createElement('aside');
    sidebar.id = 'desktop-sidebar'; sidebar.setAttribute('aria-label', 'Training library');
    sidebar.innerHTML = `<div class="desktop-brand"><img src="icon.svg" alt="" width="32" height="32"><div><strong>Barbellistics</strong><span>Your personal training library</span></div></div>
      <nav class="desktop-navigation" aria-label="Main navigation"><p id="desktop-nav-hint" class="desktop-nav-hint" hidden>${LOCKED_HINT} the other views.</p><div class="desktop-nav-label">Your training</div><div id="desktop-library-nav"></div><div class="desktop-nav-label">Strength</div><div id="desktop-strength-nav"></div><div data-conditioning-nav><div class="desktop-nav-label">Conditioning</div><div id="desktop-conditioning-nav"></div></div></nav>
      <div class="desktop-sidebar-bottom"><div id="desktop-settings-nav"></div><div class="desktop-local-status">${icon('shield')}<div><strong>Private by default</strong><span id="desktop-library-count">Your data stays on this computer</span></div></div><div id="desktop-edition-label"></div></div>`;
    for (const [name, label] of navigation) {
      const item = button(label, () => navigate(name));
      item.className = 'desktop-nav-item'; item.dataset.desktopNav = name;
      item.innerHTML = `${icon(name)}<span>${label}</span>`;
      const group = name === 'settings' ? 'settings' : ['overview','trainingload','workouts','races','comparison'].includes(name) ? 'library' :
        CONDITIONING_TABS.includes(name) ? 'conditioning' : 'strength';
      sidebar.querySelector(`#desktop-${group}-nav`).append(item);
    }
    const navigationList = sidebar.querySelector('.desktop-navigation');
    navigationList.addEventListener('scroll', updateNavigationFade, { passive: true });
    new ResizeObserver(updateNavigationFade).observe(navigationList);
    railQuery.addEventListener('change', () => syncNavigation(document.body.dataset.desktopTab || 'welcome'));
    sidebar.addEventListener('keydown', event => {
      if (!['ArrowUp','ArrowDown','Home','End'].includes(event.key)) return;
      const items = [...sidebar.querySelectorAll('.desktop-nav-item:not(:disabled):not([hidden])')];
      const index = items.indexOf(document.activeElement);
      if (index < 0) return;
      event.preventDefault();
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 :
        (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items[next].focus();
    });
    document.body.prepend(sidebar);
    sidebar.querySelector('#desktop-edition-label').append(document.querySelector('.local-badge'));
    const header = document.getElementById('app-header');
    const leading = document.createElement('div'); leading.className = 'desktop-toolbar-leading';
    const toggle = button('Hide sidebar', toggleSidebar); toggle.id = 'desktop-sidebar-toggle'; toggle.className = 'desktop-icon-button';
    toggle.innerHTML = icon('sidebar'); toggle.setAttribute('aria-label', 'Hide sidebar'); toggle.setAttribute('aria-controls', sidebar.id); toggle.setAttribute('aria-expanded', 'true');
    leading.append(toggle);
    const title = document.createElement('span'); title.id = 'desktop-toolbar-title'; leading.append(title);
    header.prepend(leading);
    const period = document.getElementById('header-period-sel');
    period.setAttribute('aria-label', 'Training period');
    period.querySelector('option[value="28"]').textContent = 'Last 28 days';
    period.querySelector('option[value="28"]').before(new Option('Last 7 days', '7'));
    const startDate = document.getElementById('custom-start-mobile');
    const endDate = document.getElementById('custom-end-mobile');
    startDate.setAttribute('aria-label', 'Training period start');
    endDate.setAttribute('aria-label', 'Training period end');
    syncPeriodSelect();
    document.getElementById('header-period').insertAdjacentHTML('afterbegin', icon('calendar'));
    // Personal Records: the trend and change columns cover the last year or the full history.
    const prModeToggle = document.querySelector('#tab-prs .chart-hdr .metric-toggle');
    const prActions = document.createElement('div'); prActions.className = 'chart-hdr-actions';
    prModeToggle.replaceWith(prActions);
    prActions.insertAdjacentHTML('beforeend', '<div class="metric-toggle pr-trend-range" role="group" aria-label="Trend window"><button type="button" class="mtog" data-pr-trend="1y" aria-pressed="false">1 year</button><button type="button" class="mtog" data-pr-trend="all" aria-pressed="false">All time</button></div>');
    prActions.append(prModeToggle);
    prActions.addEventListener('click', event => { const b = event.target.closest('[data-pr-trend]'); if (b) setPRTrendRange(b.dataset.prTrend); });
    syncPRTrendHeaders();
    const empty = document.createElement('p');
    empty.className = 'desktop-period-empty-message cmp-no-data';
    empty.textContent = 'No workouts in this period. Choose a wider training period to see more.';
    document.getElementById('tab-volume').prepend(empty);
    const importButton = button('Import workouts', openImportPicker); importButton.id = 'desktop-import-workouts'; importButton.className = 'desktop-icon-button';
    importButton.innerHTML = icon('import'); importButton.title = 'Import workouts'; importButton.setAttribute('aria-label', 'Import workouts');
    const newWorkout = button('New workout', openWorkout, true); newWorkout.id = 'desktop-new-workout';
    newWorkout.setAttribute('aria-label', 'Log a workout'); newWorkout.innerHTML = `${icon('plus')}<span>New workout</span>`;
    header.querySelector('.header-right').append(importButton, newWorkout);
    const heading = document.createElement('div'); heading.className = 'desktop-page-heading';
    heading.innerHTML = '<h1 id="desktop-page-title">Overview</h1>';
    document.getElementById('dashboard').prepend(heading);
    document.querySelector('.landing-hero').insertAdjacentHTML('afterbegin', '<img class="desktop-welcome-icon" src="icon.svg" alt="" width="80" height="80"><div class="desktop-welcome-eyebrow">WELCOME TO BARBELLISTICS</div>');
    document.querySelector('.landing-logo').textContent = 'Your training library';
    document.querySelector('.landing-tagline').textContent = 'Workouts and analytics on your computer.';
    document.querySelector('.landing-sub').textContent = 'Import your workouts or start with sample data.';
    document.querySelector('.landing-hint').innerHTML = `${icon('shield')}<span>Free to use. Works offline.</span>`;
    const sample = document.getElementById('sample-data-banner');
    sample.querySelector('span').textContent = 'You are viewing sample workouts.';
    const sampleImport = sample.querySelector('a');
    sampleImport.textContent = 'Import your history';
    sampleImport.removeAttribute('onclick');
    sampleImport.addEventListener('click', event => { event.preventDefault(); openImportPicker(); });
    const returnButton = button('Return to my data', returnToMyData); returnButton.className = 'desktop-demo-return'; sample.append(returnButton);
    window.BarbellisticsLocalPersonalization.setup();
    const notice = document.createElement('div'); notice.id = 'desktop-notice'; notice.hidden = true; notice.setAttribute('aria-live', 'polite'); document.body.append(notice);
    if (typeof Chart !== 'undefined') {
      Chart.defaults.font.family = '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      Chart.defaults.elements.bar.borderRadius = 4;
    }
    bridge.onWindowState(applyWindowState);
    bridge.onCommand(desktopCommand);
    syncNavigation('welcome');
  }

  // Desktop-only accessibility for shared analytics and workout details.
  function enhanceDesktopAccessibility() {
    document.querySelector('.progress-exercise-bar > label')?.setAttribute('for', 'exercise-combo-input');
    _initExerciseCombo();
    document.querySelector('label + #progress-metric')?.previousElementSibling.setAttribute('for', 'progress-metric');
    const labels = {
      'workout-search': 'Search workouts, exercises, and muscles',
      'exercise-combo-input': 'Search exercises',
      'settings-bodyweight': 'Bodyweight',
      'settings-hiit-label': 'High-intensity category name',
    };
    Object.entries(labels).forEach(([id, label]) => document.getElementById(id)?.setAttribute('aria-label', label));

    const detail = document.getElementById('wd-overlay');
    // On desktop the detail is a pane over the content area only: the sidebar and
    // toolbar stay usable, and choosing another section closes it (see switchTab).
    detail.setAttribute('role', 'dialog');
    detail.setAttribute('aria-modal', 'false');
    const stayLive = new Set(['desktop-sidebar', 'app-header']);
    detail.setAttribute('aria-labelledby', 'wd-title');
    detail.inert = true;
    let returnFocus = null;
    let background = [];
    new MutationObserver(() => {
      const open = detail.classList.contains('open');
      if (open && detail.inert) {
        returnFocus = document.activeElement;
        background = [...document.body.children].filter(el => el !== detail && !stayLive.has(el.id)).map(el => [el, el.inert]);
        background.forEach(([el]) => { el.inert = true; });
        detail.inert = false;
        detail.querySelector('.wd-back')?.focus();
      } else if (!open && !detail.inert) {
        detail.inert = true;
        background.forEach(([el, wasInert]) => { el.inert = wasInert; });
        background = [];
        // Restore focus only if nothing else (e.g. a sheet opened over it) has taken it.
        const active = document.activeElement;
        const free = !active || active === document.body || detail.contains(active);
        if (free && returnFocus?.isConnected && !returnFocus.inert) returnFocus.focus();
        returnFocus = null;
      }
    }).observe(detail, { attributes: true, attributeFilter: ['class'] });
    detail.addEventListener('keydown', event => {
      if (event.key !== 'Tab') return;
      const items = [...detail.querySelectorAll('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
        .filter(el => !el.disabled && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden');
      if (!items.length) { event.preventDefault(); return; }
      if (event.shiftKey && document.activeElement === items[0]) { event.preventDefault(); items.at(-1).focus(); }
      else if (!event.shiftKey && document.activeElement === items.at(-1)) { event.preventDefault(); items[0].focus(); }
    });

    function enhanceCharts() {
      // Some shared chart headings are replaced after startup. Reinstall their menus.
      injectChartMenus();
      document.querySelectorAll('.chart-info-btn:not(button)').forEach(old => {
        const control = document.createElement('button');
        control.type = 'button'; control.className = old.className;
        control.innerHTML = old.innerHTML;
        const title = old.closest('.chart-card, .cal-outer')?.querySelector('h3')?.childNodes[0]?.textContent.trim() || 'chart';
        control.setAttribute('aria-label', `${title} options`);
        control.setAttribute('aria-expanded', 'false');
        old.replaceWith(control);
      });
      document.querySelectorAll('.chart-card').forEach(card => {
        const canvas = card.querySelector('canvas');
        const heading = card.querySelector('h3');
        if (!canvas || !heading || card.querySelector('.desktop-chart-data')) return;
        const title = heading.childNodes[0]?.textContent.trim() || 'Chart';
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', `${title} chart`);
        const details = document.createElement('details');
        details.className = 'desktop-chart-data';
        const summary = document.createElement('summary');
        summary.textContent = 'View chart data';
        summary.setAttribute('aria-label', `View data for ${title}`);
        details.append(summary);
        details.addEventListener('toggle', () => {
          if (!details.open) return;
          details.querySelector('.desktop-chart-data-content')?.remove();
          const content = document.createElement('div'); content.className = 'desktop-chart-data-content';
          const chart = Chart.getChart(canvas);
          if (!chart?.data?.datasets?.length) { content.textContent = 'No chart data available for this period.'; details.append(content); return; }
          const table = document.createElement('table');
          const caption = document.createElement('caption'); caption.textContent = title; table.append(caption);
          const head = table.createTHead().insertRow();
          for (const name of ['Series', 'Category', 'Value']) { const th = document.createElement('th'); th.scope = 'col'; th.textContent = name; head.append(th); }
          const body = table.createTBody();
          chart.data.datasets.forEach((series, index) => (series.data || []).forEach((value, i) => {
            const row = body.insertRow();
            const category = chart.data.labels?.[i] ?? (typeof value === 'object' && value !== null ? value.x : i + 1);
            const number = typeof value === 'object' && value !== null ? (value.y ?? value.r ?? JSON.stringify(value)) : value;
            for (const text of [series.label || `Series ${index + 1}`, category ?? '', number ?? 'No value']) row.insertCell().textContent = String(text);
          }));
          if (!body.rows.length) content.textContent = 'No chart data available for this period.';
          else content.append(table);
          details.append(content);
        });
        card.append(details);
      });
    }
    enhanceCharts();
    const observer = new MutationObserver(() => enhanceCharts());
    observer.observe(document.getElementById('dashboard'), { childList: true, subtree: true });
    document.addEventListener('click', () => {
      document.querySelectorAll('.chart-info-btn[aria-expanded]').forEach(control => {
        control.setAttribute('aria-expanded', String(control.nextElementSibling?.classList.contains('show') || false));
      });
    });
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      const open = document.querySelector('.chart-info-tooltip.show');
      if (!open) return;
      open.classList.remove('show');
      const control = open.previousElementSibling;
      control?.setAttribute('aria-expanded', 'false'); control?.focus();
      event.preventDefault();
    });
  }

  // ── Session effort (js/local-effort.js): one CR-10 scale for every workout ──
  const EFFORT_LABELS = { rated:'Your rating', measured:'Measured', rough:'Rough estimate' };
  const FOCUS_LABELS = { cardio:'Cardio / endurance', strength:'Strength', mixed:'Mixed / CrossFit', skill:'Skill / mobility', other:'Other' };
  let effortState = { results:new Map(), context:null };
  const effortPrefs = () => ({ age:_prefs.age, ...effortHeartRate });
  const effortOf = workout => effortState.results.get(workout) || null;

  function rescoreEffort() {
    computeEffortScores(allWorkouts);
    invalidateRenderCache();
  }

  function fillHeartRateSettings() {
    const rest = document.getElementById('local-resting-hr'), max = document.getElementById('local-max-hr');
    if (rest) rest.value = effortHeartRate.resting_hr ?? '';
    if (max) max.value = effortHeartRate.max_hr ?? '';
    const used = document.getElementById('local-hr-used');
    const hr = effortState.context?.hr;
    if (used && hr) used.textContent = `Currently using resting ${hr.rest.value} bpm (${hr.rest.source}) and maximum ${hr.max.value} bpm (${hr.max.source}).`;
  }

  async function saveHeartRateSettings() {
    const read = (id, lo, hi, label) => {
      const raw = document.getElementById(id).value.trim();
      if (raw === '') return null;
      const value = Number(raw);
      if (!Number.isInteger(value) || value < lo || value > hi) throw new Error(`${label} must be a whole number from ${lo} to ${hi} bpm.`);
      return value;
    };
    try {
      const next = { resting_hr:read('local-resting-hr', 25, 120, 'Resting heart rate'), max_hr:read('local-max-hr', 100, 240, 'Maximum heart rate') };
      if (next.resting_hr !== null && next.max_hr !== null && next.max_hr < next.resting_hr + 40) throw new Error('Maximum heart rate must be at least 40 bpm above resting heart rate.');
      await bridge.savePreferences(next);
      effortHeartRate = next;
      rescoreEffort();
      fillHeartRateSettings();
      status('Heart-rate settings saved. Effort scores were recalculated.');
    } catch (error) { showError(error); }
  }

  function mountHeartRateSettings() {
    const host = document.getElementById('settings-preferences');
    if (!host || document.getElementById('local-hr-settings')) return;
    const section = document.createElement('div');
    section.className = 'settings-section'; section.id = 'local-hr-settings';
    section.innerHTML = `<h3>Heart rate for effort</h3>
      <p class="local-note">Effort from heart rate uses your heart-rate reserve (between resting and maximum). Changes save as you edit; leave a field empty to use the automatic value.</p>
      <div class="local-effort-fields">
        <label>Resting heart rate (bpm)<input id="local-resting-hr" type="number" inputmode="numeric" min="25" max="120" step="1" placeholder="60"></label>
        <label>Maximum heart rate (bpm)<input id="local-max-hr" type="number" inputmode="numeric" min="100" max="240" step="1" placeholder="Automatic"></label>
      </div>
      <p class="local-note" id="local-hr-used"></p>`;
    host.append(section);
    // Saves as you edit, like the other desktop preferences.
    for (const id of ['local-resting-hr', 'local-max-hr']) document.getElementById(id).addEventListener('change', saveHeartRateSettings);
    fillHeartRateSettings();
  }

  function effortTiles(result) {
    const tiles = [
      { label:'Intensity', value:`${result.intensity} / 10`, note:'session RPE scale' },
      result.load !== null ? { label:'Load', value:String(result.load), note:`${Math.round(result.minutes)} min × intensity${result.durationSource && result.durationSource !== 'recorded' ? ` (${result.durationSource})` : ''}` } : null,
      ...result.inputs,
    ].filter(Boolean);
    return tiles.map(t => `<div class="wd-ef-tile"><div class="wd-ef-label">${escapeHtml(t.label)}</div><div class="wd-ef-value">${escapeHtml(t.value)}</div><div class="wd-ef-note">${escapeHtml(t.note || '')}</div></div>`).join('');
  }

  function comparisonLine(workout, result) {
    const peers = allWorkouts.filter(other => other !== workout).map(effortOf).filter(r => r && r.focus === result.focus).map(r => r.intensity);
    if (peers.length < 5) return '';
    const rank = window.BarbellisticsLocalEffort.percentileRank(result.intensity, peers);
    return `Harder than ${rank}% of your other ${FOCUS_LABELS[result.focus].toLowerCase()} sessions.`;
  }

  function setupEffort() {
    computeEffortScores = function (workouts) {
      effortState = window.BarbellisticsLocalEffort.scoreAll(workouts || [], currentAnnotations(), effortPrefs());
      for (const workout of workouts || []) {
        const result = effortState.results.get(workout);
        workout.effortScore = result ? result.score : null;
        workout._rawEffort = result ? result.load : null;
      }
      fillHeartRateSettings();
    };
    _effortTooltip = function (workout) {
      const result = effortOf(workout);
      if (!result) return '';
      return [`Effort ${result.score}/100 · ${EFFORT_LABELS[result.source]}`, result.load !== null ? `Load ${result.load}` : '',
        ...result.inputs.map(i => `${i.label}: ${i.value}`)].filter(Boolean).join('\n');
    };
    const originalWorkoutCard = _buildWorkoutCard;
    _buildWorkoutCard = function (workout, index) {
      const result = effortOf(workout);
      const html = originalWorkoutCard(workout, index);
      return result ? html.replace('class="effort-badge ', `aria-label="Effort ${result.score} out of 100, ${EFFORT_LABELS[result.source]}" class="effort-badge local-effort-${result.source} `) : html;
    };

    const effortCanvas = document.getElementById('effortTrendChart');
    const effortChart = effortCanvas.closest('.chart-card');
    const effortWrap = effortCanvas.closest('.chart-wrap');
    effortWrap.classList.add('tall');
    _validTabs.add('trainingload');
    _tabDirty.trainingload = true;
    // Turning AI notes on or off redraws the note slot next time the tab is shown.
    window.BarbellisticsLocalAI?.onChange?.(() => {
      _tabDirty.trainingload = true;
      if (_getActiveTab() === 'trainingload') renderEffortTrend(getFilteredWorkouts());
    });
    const tabButton = document.createElement('button');
    tabButton.className = 'tab';
    tabButton.hidden = true;
    tabButton.setAttribute('onclick', "switchTab('trainingload')");
    document.querySelector('.tabs').append(tabButton);
    const tab = document.createElement('section');
    tab.id = 'tab-trainingload';
    tab.className = 'tab-content';
    tab.innerHTML = `<div class="local-load-heading"><div><p>Session minutes × effort rated or estimated on a 0–10 scale.</p></div>
      <div class="local-load-filter"><label for="local-load-activity">Activity</label><select id="local-load-activity"><option value="all">All training</option><option value="weightlifting">Lifting</option><option value="hiit" class="hiit-label">CrossFit / HIIT</option><option value="cardio">Cardio</option><option value="other">Other</option></select></div></div>
      <div id="local-ai-note-trainingload" class="local-ai-note" hidden></div>
      <div class="stats-grid" id="local-load-stats"></div>
      <section class="chart-card local-load-sessions" hidden><div class="chart-hdr"><h3>Highest-load sessions <span class="local-load-scope"></span></h3><div class="chart-hdr-actions"><button type="button" class="btn btn-secondary local-load-all" hidden>Show whole period</button></div></div><ul class="glance-recent"></ul></section>`;
    const stats = tab.querySelector('#local-load-stats');
    const sessionsCard = tab.querySelector('.local-load-sessions');
    const sessionList = sessionsCard.querySelector('ul');
    stats.after(effortChart);
    document.getElementById('tab-overview').after(tab);
    const heading = effortChart.querySelector('h3');
    heading.firstChild.textContent = 'Load and session intensity ';
    // Same header as every chart card: title left, controls right, context below.
    let header = heading.closest('.chart-hdr');
    if (!header) {
      header = document.createElement('div');
      header.className = 'chart-hdr';
      heading.replaceWith(header);
      header.append(heading);
    }
    header.insertAdjacentHTML('beforeend', '<div class="chart-hdr-actions"><label class="desktop-check"><input type="checkbox" id="local-effort-show-estimates" checked> Include rough estimates</label></div>');
    header.after(Object.assign(document.createElement('p'), {id:'local-effort-history-summary', className:'chart-subtitle'}));
    const summary = tab.querySelector('#local-effort-history-summary');
    const activity = tab.querySelector('#local-load-activity');
    const rough = tab.querySelector('#local-effort-show-estimates');
    const weekLabel = new Intl.DateTimeFormat(undefined, {month:'short', day:'numeric'});
    for (const control of [activity, rough]) control.addEventListener('change', () => renderEffortTrend(getFilteredWorkouts()));
    let sessionEvidence = [];
    // A clicked bar narrows the list to that week or month; the key survives re-renders while it exists.
    let loadBucket = null;
    const scopeLabel = sessionsCard.querySelector('.local-load-scope');
    const showAll = sessionsCard.querySelector('.local-load-all');
    showAll.addEventListener('click', () => { loadBucket = null; renderEffortTrend(getFilteredWorkouts()); });
    sessionList.addEventListener('click', event => {
      const item = event.target.closest('[data-load-workout]');
      if (item) window.BarbellisticsLocalUI.openEvidence(sessionEvidence, Number(item.dataset.loadWorkout));
    });
    const trendTip = document.getElementById('info-tip-effortTrend');
    if (trendTip) trendTip.textContent = 'Bars: total load (minutes × session intensity) per week or month, split by how each score was obtained. Line: average session intensity on the 0–10 session RPE scale.';

    renderEffortTrend = function (filtered) {
      const includeRough = rough.checked;
      const workouts = filtered.filter(workout => activity.value === 'all' || workout.workoutType === activity.value);
      const counts = { rated:0, measured:0, rough:0 };
      const monthly = isMonthlyMode(filtered);
      const {start, end} = getPeriodBounds(filtered);
      const keys = workouts.length ? (monthly ? generateMonthKeys(start,end) : generateWeekKeys(start,end)) : [];
      const buckets = new Map(keys.map(key => [key, { rated:null, measured:null, rough:null, intensity:0, n:0 }]));
      const loaded = [];
      let totalIntensity = 0;
      for (const workout of workouts) {
        const result = effortOf(workout);
        if (!result || (!includeRough && result.source === 'rough')) continue;
        counts[result.source]++;
        const date = workoutDisplayDate(workout);
        const bucket = buckets.get(monthly ? localMonthStr(date) : getWeekKey(date));
        if (result.load !== null) {
          loaded.push({workout, load:result.load, source:result.source});
          if (bucket) bucket[result.source] = (bucket[result.source] ?? 0) + result.load;
        }
        totalIntensity += result.intensity;
        if (!bucket) continue;
        bucket.intensity += result.intensity; bucket.n++;
      }
      const labels = keys.map(key => {
        if (monthly) return fmtMonthLabel(key);
        const first = new Date(`${key}T00:00:00`);
        const last = new Date(first);
        last.setDate(last.getDate()+6);
        last.setHours(23,59,59,999);
        return weekLabel.formatRange(new Date(Math.max(start,first)), new Date(Math.min(end,last)));
      });
      const shown = counts.rated + counts.measured + counts.rough;
      const totalLoad = loaded.reduce((sum,item) => sum + item.load, 0);
      stats.innerHTML = `<div class="stat-card accent"><div class="label">Total training load</div><div class="value">${loaded.length ? fmtNum(totalLoad) : '—'}</div><div class="sub">From ${loaded.length} of ${workouts.length} sessions</div></div>
        <div class="stat-card"><div class="label">Average session intensity</div><div class="value">${shown ? `${(totalIntensity/shown).toFixed(1)} / 10` : '—'}</div><div class="sub">${shown} scored sessions</div></div>`;
      summary.textContent = !workouts.length ? 'No sessions match this period and activity.'
        : !shown ? 'No session scores match these settings.'
        : [`${counts.rated} rated`, `${counts.measured} measured`, includeRough ? `${counts.rough} rough` : '',
          workouts.length > shown ? `${workouts.length - shown} excluded` : '',
          shown > loaded.length ? `${shown - loaded.length} without recorded duration` : ''].filter(Boolean).join(' · ');
      effortWrap.hidden = !shown;
      // The AI note reads the whole period (never the clicked bar), so selecting a bar costs nothing.
      const series = keys.map((key, index) => {
        const bucket = buckets.get(key);
        const load = ['rated', 'measured', 'rough'].reduce((sum, source) => sum + (bucket[source] ?? 0), 0);
        return { period: labels[index], load: Math.round(load), sessions: bucket.n, intensity: bucket.n ? Math.round(bucket.intensity / bucket.n * 10) / 10 : null };
      }).slice(-16);
      window.BarbellisticsLocalAI?.note(tab.querySelector('#local-ai-note-trainingload'), 'trainingload', shown >= 3 ? {
        grouping: monthly ? 'month' : 'week', activity: activity.selectedOptions[0]?.textContent || 'All training',
        includesRoughEstimates: includeRough, sessions: workouts.length, scoredSessions: shown, totalLoad: Math.round(totalLoad),
        averageIntensity: Math.round(totalIntensity / shown * 10) / 10, series } : null,
        { footer: `Based on ${series.length} ${monthly ? 'months' : 'weeks'} · ${shown} scored sessions` });
      if (loadBucket && !buckets.has(loadBucket)) loadBucket = null;
      const bucketOf = workout => { const date = workoutDisplayDate(workout); return monthly ? localMonthStr(date) : getWeekKey(date); };
      const inScope = loadBucket ? loaded.filter(item => bucketOf(item.workout) === loadBucket) : loaded;
      const highestLoads = inScope.sort((a,b) => b.load-a.load || b.workout.date-a.workout.date).slice(0,5);
      sessionEvidence = highestLoads.map(item => item.workout);
      sessionsCard.hidden = !loaded.length;
      scopeLabel.textContent = loadBucket ? `· ${labels[keys.indexOf(loadBucket)]}` : '';
      showAll.hidden = !loadBucket;
      if (!highestLoads.length) sessionList.innerHTML = `<li class="local-load-empty">No sessions with a load in this ${monthly ? 'month' : 'week'}.</li>`;
      const bar = (label, source, color) => ({ label, data:keys.map(k => buckets.get(k)[source]), backgroundColor:color, stack:'load', yAxisID:'y', borderRadius:3, order:2 });
      if (highestLoads.length) sessionList.innerHTML = highestLoads.map(({workout,load,source},index) => `<li><button type="button" data-load-workout="${index}">
        <span><strong>${escapeHtml(workout.dayName || workout.name || 'Workout')}</strong><small>${fmtDate(workoutDisplayDate(workout))} · ${EFFORT_LABELS[source]}</small></span><strong>${fmtNum(load)}</strong></button></li>`).join('');
      const onBar = (event, elements) => {
        if (!elements.length) return;
        const key = keys[elements[0].index];
        loadBucket = loadBucket === key ? null : key;
        renderEffortTrend(getFilteredWorkouts());
        if (loadBucket) sessionsCard.scrollIntoView({block:'nearest', behavior:'smooth'});
      };
      upsertChart('effortTrend', { type:'bar', data:{ labels, datasets:[
        bar('Your ratings', 'rated', BRAND.accent),
        bar('Measured', 'measured', '#6f85a0'),
        ...(includeRough ? [bar('Rough', 'rough', 'rgba(111,133,160,.35)')] : []),
        { type:'line', label:'Avg intensity (0–10)', data:keys.map(k => {
          const bucket = buckets.get(k);
          return bucket.n ? Math.round(bucket.intensity / bucket.n * 10) / 10 : null;
        }), yAxisID:'y1', borderColor:cv('--text'), backgroundColor:cv('--text'), borderWidth:2, pointRadius:2, tension:0.3, order:1 },
      ] }, options:{ responsive:true, maintainAspectRatio:false, interaction:{ mode:'index', intersect:false }, onClick:onBar,
        onHover:(event, elements) => { event.native.target.style.cursor = elements.length ? 'pointer' : 'default'; },
        plugins:{ legend:{ display:true, labels:{ color:cv('--muted'), usePointStyle:true, pointStyle:'circle', font:{ size:11 } } } },
        scales:{ x:{ stacked:true, ticks:{ color:cv('--muted'), maxTicksLimit:12 } },
          y:{ stacked:true, beginAtZero:true, title:{ display:true, text:'Load', color:cv('--muted') }, ticks:{ color:cv('--muted') } },
          y1:{ position:'right', min:0, max:10, grid:{ display:false }, title:{ display:true, text:'Intensity', color:cv('--muted') }, ticks:{ color:cv('--muted'), stepSize:2 } } } } });
    };
    // Strength Standards needs a profile. Sample mode lends a demo profile for the
    // duration of this synchronous render only; _prefs is restored before any save
    // can run, so the demo values are never written to saved preferences.
    const originalStandards = renderStrengthStandards;
    const stdProfile = document.getElementById('std-bw-display');
    if (stdProfile) stdProfile.insertAdjacentHTML('afterend', ' <span id="local-std-sample-note" class="local-sample-tag" hidden>Sample profile</span>');
    renderStrengthStandards = function (fw) {
      const note = document.getElementById('local-std-sample-note');
      if (note) note.hidden = !_usingSampleData;
      if (!_usingSampleData) return originalStandards(fw);
      const saved = Object.keys(DEMO_PROFILE).map(key => [key, Object.prototype.hasOwnProperty.call(_prefs, key), _prefs[key]]);
      Object.assign(_prefs, DEMO_PROFILE);
      try { return originalStandards(fw); }
      finally { for (const [key, had, value] of saved) { if (had) _prefs[key] = value; else delete _prefs[key]; } }
    };
    _buildEffortCard = function (workout) {
      if (!workout) return '';
      const helper = window.BarbellisticsLocalEffort;
      const saved = helper.annotation(workout, currentAnnotations());
      const result = effortOf(workout) || helper.scoreAll([workout], currentAnnotations(), effortPrefs()).results.get(workout);
      const options = [['auto', `Automatic (${FOCUS_LABELS[helper.automaticFocus(workout)]})`], ...Object.entries(FOCUS_LABELS)].map(([id, label]) => `<option value="${id}"${saved.focus === id ? ' selected' : ''}>${label}</option>`).join('');
      const scores = ['<option value="">Not rated</option>', ...Array.from({ length:11 }, (_, n) => `<option value="${n}"${saved.rating === n ? ' selected' : ''}>${n}/10 (${n * 10}/100)</option>`)].join('');
      const sub = [result.load === null ? 'No duration recorded, so no load' : '', comparisonLine(workout, result)].filter(Boolean).join(' · ');
      let explanation;
      if (result.source === 'rated') explanation = `You rated this session. Without your rating the app would estimate ${result.model}/10 from ${result.evidence === 'sets' ? 'its sets' : result.evidence === 'hr' ? 'heart rate' : 'its activity type'}.`;
      else if (result.source === 'measured') explanation = result.evidence === 'sets' ? 'Measured from how close your sets were to failure.' : 'Measured from your heart-rate reserve.';
      else explanation = 'Rough estimate: there is no heart rate and too few sets with a known effort, so a typical value for this kind of session is used.';
      if (result.source !== 'rated' && result.calibration.n) explanation += ` Adjusted ${result.calibration.offset >= 0 ? '+' : ''}${(Math.round(result.calibration.offset * 10) / 10)} from ${result.calibration.n} of your ratings of similar estimates.`;
      const confirmValue = Math.round(result.intensity);
      const confirm = result.source === 'rated' ? '' : `<button type="button" class="btn btn-secondary" id="local-effort-confirm" data-rating="${confirmValue}" data-focus="${escapeHtml(saved.focus)}">Use ${confirmValue}/10 as my rating</button>`;
      const suggestion = saved.rating === null ? helper.noteSuggestion(workout) : null;
      const noteButton = suggestion === null ? '' : `<p>A note mentions session RPE ${suggestion}/10. <button type="button" class="btn btn-secondary" id="local-effort-note" data-rating="${suggestion}">Use note rating</button></p>`;
      // Compact by default (from the desktop usability pass): one line under the
      // workout content that opens to the inputs, controls and explanation.
      const action = result.source === 'rated' ? 'Edit' : 'Review';
      const meta = [result.load !== null ? `Load ${result.load}` : '', result.source !== 'rated' && suggestion !== null ? `A note mentions session RPE ${suggestion}/10` : ''].filter(Boolean).join(' · ');
      const summary = `<summary class="wd-effort-summary"><span class="wd-effort-summary-label">Session effort</span><span class="wd-effort-summary-value is-scored">${result.score} / 100 · ${EFFORT_LABELS[result.source]}</span>${meta ? `<span class="wd-effort-summary-meta">${escapeHtml(meta)}</span>` : ''}<span class="wd-effort-summary-action">${action}</span></summary>`;
      return `<details class="wd-effort-card wd-effort-compact" id="local-effort-panel">${summary}<div class="wd-effort-info wd-effort-body">
        ${sub ? `<p class="local-note">${escapeHtml(sub)}</p>` : ''}
        <div class="wd-effort-factors local-effort-tiles">${effortTiles(result)}</div>
        <p>${escapeHtml(explanation)}</p>
        <div class="local-effort-fields"><label>Workout focus<select id="local-effort-focus">${options}</select></label><label>Your whole-session rating<select id="local-effort-rating">${scores}</select></label><button type="button" class="btn btn-primary" id="local-effort-save">Save focus and rating</button>${confirm}</div>
        ${noteButton}
        <details class="wd-effort-formula"><summary>How it's calculated</summary><div class="wd-effort-formula-body">
          <p>Every workout is scored on one scale: session RPE (0 = rest, 10 = maximal), shown ×10. <strong>Load</strong> = minutes × intensity, so a long easy session and a short hard one can be compared.</p>
          <p><strong>Your rating</strong> always wins. Otherwise: <strong>strength</strong> sessions use how close each set was to failure, from your logged set RPE or from reps in reserve against your best estimated 1RM for that exercise over the previous 180 days. That 1RM assumes sets you did not rate stopped about 2 reps short of failure; light sets count as easy. The score is the hardest half of your sets, adjusted for how many hard sets you did. <strong>Cardio and mixed</strong> sessions use heart-rate reserve (average heart rate between your resting and maximum heart rate), adjusted for duration; mixed sessions get +0.5 because average heart rate understates intervals. Without either, a typical value for the activity is used and marked rough.</p>
          <p>Each rating you give corrects later estimates of the same kind. The correction starts small and grows as you rate more sessions.</p>
        </div></details>
        <p class="local-note">Effort describes how hard a session was. It does not measure recovery or predict injury.</p>
      </div></details>`;
    };
    // HIIT effort distribution on the same session-effort scale as everything else.
    const originalCrossfitCharts = renderCrossfitCharts;
    renderCrossfitCharts = function (acts) {
      originalCrossfitCharts(acts);
      const levels = [['Light (0–25)', '#9ca3af'], ['Moderate (26–50)', '#2196f3'], ['Hard (51–75)', BRAND.accent], ['Intense (76–100)', '#ef4444']];
      const counts = [0, 0, 0, 0];
      const sessions = getFilteredWorkouts().filter(w => w.workoutType === 'hiit' && effortOf(w));
      for (const w of sessions) { const score = effortOf(w).score; counts[score > 75 ? 3 : score > 50 ? 2 : score > 25 ? 1 : 0]++; }
      upsertChart('crossfitEffortDist', {
        type: 'doughnut',
        data: { labels: levels.map(l => l[0]), datasets: [{ data: counts, backgroundColor: levels.map(l => l[1]), borderWidth: 0 }] },
        options: { responsive: true, maintainAspectRatio: false, cutout: '40%',
          plugins: {
            legend: { display: true, position: 'bottom', labels: { color: cv('--muted'), font: { size: 11 }, padding: 10, usePointStyle: true, pointStyle: 'circle' } },
            tooltip: { callbacks: { label: ctx => ` ${ctx.label}: ${ctx.raw} session${ctx.raw === 1 ? '' : 's'} (${sessions.length ? Math.round(ctx.raw / sessions.length * 100) : 0}%)` } },
          } },
      });
      const tip = document.getElementById('info-tip-crossfitEffort');
      if (tip) tip.textContent = 'How your HIIT sessions spread across session effort (0–100): your session ratings where you gave them, otherwise measured from heart rate or estimated from the activity.';
    };
    _buildEffortHeroStat = function (workout) {
      const result = effortOf(workout);
      if (!result) return '';
      return `<div class="wd-hero-stat wd-hero-effort"><div class="wd-hs-val">${result.score}</div><div class="wd-hs-lbl">Effort / 100</div><div class="wd-hs-sub">${EFFORT_LABELS[result.source]}</div></div>`;
    };

    document.addEventListener('click', async event => {
      const buttonEl = event.target.closest('#local-effort-save, #local-effort-confirm, #local-effort-note');
      if (!buttonEl) return;
      const workout = _wlFiltered[_wdCurrentIdx];
      if (!workout) return;
      const key = window.BarbellisticsLocalEffort.recordKeys(workout)[0];
      if (!key) { showError(new Error('This workout has no stable recording ID.')); return; }
      const focus = document.getElementById('local-effort-focus').value;
      if (buttonEl.id === 'local-effort-confirm' && focus !== buttonEl.dataset.focus) { showError(new Error('Save the changed focus before using the estimate.')); return; }
      const raw = buttonEl.id !== 'local-effort-save' ? buttonEl.dataset.rating : document.getElementById('local-effort-rating').value;
      const current = currentAnnotations();
      const next = { ...current, [key]:{ focus, rating:raw === '' ? null : Number(raw) } };
      buttonEl.disabled = true;
      try {
        if (_usingSampleData) demoEffortAnnotations = next;
        else { await bridge.savePreferences({ effort_annotations:next }); effortAnnotations = next; }
        rescoreEffort();
        renderWorkoutsList(getFilteredWorkouts());
        // The effort panel sits below the workout content: keep it open and keep
        // the reader's place instead of jumping back to the top after a save.
        const overlay = document.getElementById('wd-overlay');
        const scrollTop = overlay ? overlay.scrollTop : 0;
        openWorkoutDetail(_wdCurrentIdx, { skipHashUpdate:true });
        const panel = document.getElementById('local-effort-panel');
        if (panel) panel.open = true;
        if (overlay) overlay.scrollTop = scrollTop;
        status('Workout focus and effort rating saved.');
      } catch (error) { showError(error); buttonEl.disabled = false; }
    });

    const info = document.querySelector('#effort-info-panel .info-drawer');
    if (info) {
      info.querySelectorAll('.info-section').forEach(section => section.remove());
      info.insertAdjacentHTML('beforeend', `<div class="info-section"><h3>One scale for every workout</h3><p class="local-note">Effort is session RPE (0–10, shown ×10): how hard the whole session was. A 60 means "hard" whether it was squats or a run, and scores do not change when you add more history.</p></div>
        <div class="info-section"><h3>Where each score comes from</h3><p class="local-note"><strong>Your rating</strong> first. Then <strong>measured</strong>: lifting from how close sets were to failure; cardio and mixed sessions from heart-rate reserve. Otherwise a <strong>rough</strong> typical value for the activity. Rating sessions improves later estimates.</p></div>
        <div class="info-section"><h3>Load</h3><p class="local-note">Load = minutes × intensity. Use it for weekly totals; use intensity to compare single sessions.</p></div>`);
    }
    mountHeartRateSettings();
  }

  function setup() {
    document.body.classList.add('local-edition');
    setupEffort();
    window.BarbellisticsLocalRaces.setup(bridge); // After setupEffort: wraps the detail's effort card.
    window.BarbellisticsExerciseGuide?.setup(); // Exercise names in a workout open history + technique.
    enhanceDesktopAccessibility();
    const loadPreferences = loadPreferencesFromCloud;
    loadPreferencesFromCloud = async function () {
      await loadPreferences();
      const saved = await bridge.getPreferences();
      window.BarbellisticsLocalPersonalization.load(saved);
      effortAnnotations = saved.effort_annotations || {};
      window.BarbellisticsLocalRaces.load(saved);
      effortHeartRate = { resting_hr:saved.resting_hr ?? null, max_hr:saved.max_hr ?? null };
      fillHeartRateSettings();
    };
    // Desktop-specific explanations: these describe the existing calculations,
    // not clinical measurements or individual training prescriptions.
    const explanations = {
      'info-tip-weeklyVolume': 'Load lifted is sets × reps × weight. It helps track work over time, but does not directly measure muscle growth. Working sets, effort and exercise selection also matter.',
      'info-tip-freq': 'Training frequency shows how often you work out. Spreading sessions across the week can help fit your schedule and distribute training volume.',
      'info-tip-muscle': 'Compare recorded work across muscle groups. Your goals, exercise choices and muscle classifications affect the distribution; it cannot predict injury.',
      'info-tip-repRange': 'Different rep ranges can build muscle. Heavier loads generally favor maximal strength, while lighter loads can also support muscle growth when sets are sufficiently challenging.',
      'info-tip-freqMuscle': 'Sessions per muscle group can help you see how training is distributed. More frequent sessions do not necessarily produce more growth when weekly volume is the same.',
      'info-tip-ppl': 'Compare recorded pushing, pulling and lower-body work. The right distribution depends on your goals and exercises; this chart cannot predict injury or joint health.',
      'info-tip-mevMrv': 'These adjustable reference lines are planning estimates, not measurements of your personal minimum effective or maximum recoverable volume.',
    };
    for (const [id, copy] of Object.entries(explanations)) {
      const element = document.getElementById(id);
      if (element) element.textContent = copy;
    }
    _usingSampleData = false; // Demo never replaces saved data or resumes after restart.
    localStorage.removeItem('barbellistics_sample_data');
    const badge = document.createElement('span'); badge.className = 'local-badge'; badge.textContent = 'LOCAL · FREE';
    document.querySelector('#app-header').append(badge);
    const logo = document.querySelector('#app-header .logo');
    logo.removeAttribute('href');
    logo.addEventListener('click', () => navigate('overview'));
    document.querySelectorAll('[data-premium]').forEach(el => el.classList.remove('premium-locked'));
    const welcome = document.querySelector('.landing-sub');
    welcome.textContent = 'Your workout history, on your computer. Import a file or log a workout. All analytics are free and work offline.';
    document.querySelector('.landing-tagline').textContent = 'Your training. Your data. Your computer.';
    document.querySelector('.landing-ctas').replaceChildren(
      button('Import my history', openImportPicker, true), button('Log a workout', openWorkout), button('Try sample data', loadSampleData));
    // The sidebar already says "Private by default"; no separate account card.
    document.getElementById('settings-user-email')?.closest('.settings-section')?.remove();
    document.getElementById('data-source-list').closest('.settings-section').querySelector('p').textContent = 'Workouts are stored on this computer. Clearing data here does not affect the original source.';
    const localList = document.createElement('div'); localList.id = 'local-data-list'; localList.className = 'local-note';
    document.getElementById('data-source-list').after(localList);
    const exportSection = document.getElementById('export-data-btn').closest('.settings-section');
    exportSection.querySelector('h3').textContent = 'Backup and restore';
    exportSection.querySelector('p').textContent = 'Save a portable JSON backup of your workouts and preferences, or restore a local backup or a Barbellistics cloud export. API keys and login details are not imported.';
    const exportButton = document.getElementById('export-data-btn');
    exportButton.textContent = 'Save backup';
    const backupActions = document.createElement('div'); backupActions.className = 'local-tools';
    backupActions.append(button('Import / restore backup', previewRestore), button('Open automatic backups', () => bridge.showBackupFolder()));
    exportSection.append(backupActions);
    document.querySelector('[onclick="showDeleteAccountModal()"]')?.closest('.settings-section').remove();
    const card = document.createElement('div'); card.className = 'settings-section'; card.id = 'local-import-card';
    card.innerHTML = `<h3>Import your workout history</h3>
      <p class="local-note">Import Liftosaur exports (.json or history text), Strong CSV, or a Barbellistics export containing any supported source. Reimporting a workout updates its saved source ID.</p>
      <label class="local-note" for="local-csv-unit">Weights in your Strong CSV</label>
      <select id="local-csv-unit" class="local-unit" style="max-width:160px"><option value="lb">lb</option><option value="kg">kg</option></select>
      <div id="local-import-actions" class="local-tools"></div>
      <p class="local-note">Connect Hevy, Liftosaur, Strava or Garmin above, or import files below. Optional Claude workout parsing is available in Settings → AI.</p>
      <div id="local-restore-preview"></div><div id="local-status" class="local-status" role="status"></div>`;
    document.getElementById('settings-sources').prepend(card);
    document.getElementById('local-import-actions').append(button('Import Liftosaur file', () => importFile('liftosaur'), true),
      button('Import Strong CSV', () => importFile('strong')), button('Import Barbellistics export', previewRestore), button('Log a workout', openWorkout));
    const demoClear = document.querySelector('#sample-data-banner button');
    if (demoClear) { demoClear.removeAttribute('onclick'); demoClear.textContent = 'Return to my data'; demoClear.onclick = returnToMyData; }
    document.querySelector('#clear-demo-data-btn')?.addEventListener('click', event => {
      event.stopImmediatePropagation(); returnToMyData();
    }, true);
    mountDesktopShell();
    window.BarbellisticsLocalAI.setup();
    window.BarbellisticsLocalIntegrations.setup();
    window.BarbellisticsLocalSyncStatus.setup();
    window.BarbellisticsLocalSync.start().catch(error => console.error('Sync could not start:', error));
    window.BarbellisticsLocalUpdates.setup();
    window.BarbellisticsLocalSettings.setup();
    window.BarbellisticsExerciseAliases.setup();
    window.BarbellisticsMuscleMap.setup();
    for (const [section, title, subtitle] of [['ai', 'AI', 'Providers, voice, notes'], ['updates', 'Updates', 'App version']]) {
      const tab = document.querySelector(`.settings-sidebar-item[onclick="switchSettingsTab('${section}')"]`);
      if (tab) tab.innerHTML = `<span class="settings-nav-copy"><span>${title}</span><small>${subtitle}</small></span>`;
    }
  }

  async function reloadSavedData({ keepView = false } = {}) {
    // Reload through the same hydration path used on startup after an atomic sync.
    [workouts, hevyWorkouts, strongWorkouts, stravaActivities, manualWorkouts] =
      await Promise.all(sources.filter(source => source !== 'garmin').map(source => loadWorkoutsFromCloud(source)));
    await window.BarbellisticsLocalIntegrations.load();
    buildAllWorkouts();
    _localWorkoutHistoryReady = true;
    if (allWorkouts.length) showDashboard();
    // Background syncs keep the person where they are; imports open Sources to show the result.
    if (!keepView || !allWorkouts.length) showSources();
    updateDataSection();
  }

  // ── Log-workout sheet: one card per exercise, each with its own set table ──
  const EQUIPMENT = ['Barbell', 'Dumbbell', 'Kettlebell', 'Machine', 'Cable', 'Bodyweight', 'Band'];
  const MAX_SETS = 100, MAX_EXERCISES = 60;
  const METERS_PER = { km: 1000, mi: 1609.344 };
  const MAX_DISTANCE_METERS = 10000 * 1000;
  const exerciseOrigins = new WeakMap(); // card -> saved exercise, so edits keep fields the form does not show
  let exerciseCatalog = { names: [], canonical: new Map(), equipment: new Map() };
  let sheetState = { editId: null, original: null, distance: null };

  // Exercise names from the user's own history (most used first), then the built-in list.
  // Matching is case-insensitive so "bench press" is saved as the existing "Bench Press".
  function buildExerciseCatalog() {
    const seen = new Map();
    for (const workout of allWorkouts || []) {
      for (const exercise of workout?.exercises || []) {
        const name = String(exercise?.name || '').trim().replace(/\s+/g, ' ');
        if (!name) continue;
        const key = name.toLowerCase();
        const entry = seen.get(key) || { name, count: 0, equipment: new Map() };
        entry.count++;
        if (exercise.equipment) entry.equipment.set(exercise.equipment, (entry.equipment.get(exercise.equipment) || 0) + 1);
        seen.set(key, entry);
      }
    }
    const history = [...seen.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    const canonical = new Map(history.map(entry => [entry.name.toLowerCase(), entry.name]));
    const builtin = typeof BUILTIN_EXERCISE_DB === 'object' && BUILTIN_EXERCISE_DB ? Object.keys(BUILTIN_EXERCISE_DB) : [];
    for (const name of builtin.filter(name => !name.includes(',')).sort((a, b) => a.localeCompare(b))) {
      if (!canonical.has(name.toLowerCase())) canonical.set(name.toLowerCase(), name);
    }
    const equipment = new Map(history.filter(entry => entry.equipment.size)
      .map(entry => [entry.name.toLowerCase(), [...entry.equipment].sort((a, b) => b[1] - a[1])[0][0]]));
    return { names: [...canonical.values()], canonical, equipment };
  }

  function formError(message, field) {
    const error = new Error(message); error.field = field || null; return error;
  }
  function showFormError(message, field) {
    const box = document.getElementById('local-workout-error');
    if (box) box.textContent = message;
    if (field) { field.setAttribute('aria-invalid', 'true'); field.focus(); }
  }
  const displayNumber = value => (value === null || value === undefined || value === '' || !Number.isFinite(Number(value))) ? '' : String(Math.round(Number(value) * 100) / 100);

  function renumberSets(card) {
    const rows = [...card.querySelectorAll('.local-set')];
    const name = card.querySelector('[data-field="name"]').value.trim() || 'this exercise';
    rows.forEach((row, index) => {
      const n = index + 1;
      row.querySelector('.local-set-number').textContent = n;
      row.querySelector('[data-field="reps"]').setAttribute('aria-label', `Set ${n} reps`);
      row.querySelector('[data-field="weight"]').setAttribute('aria-label', `Set ${n} weight`);
      row.querySelector('[data-field="unit"]').setAttribute('aria-label', `Set ${n} weight unit`);
      row.querySelector('[data-field="rpe"]').setAttribute('aria-label', `Set ${n} RPE (optional)`);
      const remove = row.querySelector('.local-set-remove');
      remove.setAttribute('aria-label', `Remove set ${n} of ${name}`);
      remove.title = rows.length === 1 ? 'An exercise needs at least one set' : `Remove set ${n}`;
      remove.disabled = rows.length === 1;
    });
    const add = card.querySelector('.local-add-set');
    add.disabled = rows.length >= MAX_SETS;
    add.title = add.disabled ? `Up to ${MAX_SETS} sets per exercise` : 'Add a set with the same reps and weight';
    add.setAttribute('aria-label', `Add set to ${name}`);
  }

  function addSet(card, initial = {}) {
    const row = document.createElement('div'); row.className = 'local-set';
    row.dataset.amrap = initial.amrap ? 'true' : 'false';
    row.innerHTML = `<span class="local-set-number" aria-hidden="true"></span>
      <input data-field="reps" type="number" inputmode="numeric" min="0" max="1000" step="1">
      <input data-field="weight" type="number" inputmode="decimal" min="0" max="10000" step="any" placeholder="0">
      <select data-field="unit"><option value="lb">lb</option><option value="kg">kg</option></select>
      <input data-field="rpe" type="number" inputmode="decimal" min="1" max="10" step="any" placeholder="–">
      <button type="button" class="local-set-remove"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>`;
    row.querySelector('[data-field="reps"]').value = initial.reps === null || initial.reps === undefined ? '' : displayNumber(initial.reps);
    row.querySelector('[data-field="weight"]').value = Number(initial.weight) ? displayNumber(initial.weight) : '';
    row.querySelector('[data-field="unit"]').value = ['lb', 'kg'].includes(initial.unit) ? initial.unit : dispUnit();
    row.querySelector('[data-field="rpe"]').value = initial.rpe === null || initial.rpe === undefined ? '' : displayNumber(initial.rpe);
    row.querySelector('.local-set-remove').addEventListener('click', () => {
      const rows = [...card.querySelectorAll('.local-set')];
      if (rows.length <= 1) return;
      const index = rows.indexOf(row);
      row.remove(); renumberSets(card);
      const remaining = [...card.querySelectorAll('.local-set')];
      (remaining[Math.min(index, remaining.length - 1)]?.querySelector('.local-set-remove:not(:disabled)') || card.querySelector('.local-add-set')).focus();
    });
    card.querySelector('.local-set-list').append(row);
    return row;
  }

  function setsFromInitial(initial) {
    if (Array.isArray(initial?.sets) && initial.sets.length) return initial.sets.slice(0, MAX_SETS);
    // Legacy contract: { sets: N, reps, weight, unit, rpe } means N identical sets.
    const count = Math.min(MAX_SETS, Math.max(1, Math.floor(Number(initial?.sets)) || 1));
    const set = { reps: initial?.reps ?? 5, weight: initial?.weight ?? 0, unit: initial?.unit, rpe: initial?.rpe ?? null };
    return Array.from({ length: count }, () => ({ ...set }));
  }

  function setEquipment(select, value) {
    if (value && ![...select.options].some(option => option.value === value)) select.add(new Option(value, value));
    select.value = value || '';
  }

  function addExerciseCard(initial, origin) {
    const list = document.getElementById('local-exercises');
    if (!list) return null;
    if (list.querySelectorAll('.local-exercise').length >= MAX_EXERCISES) {
      showFormError(`A workout can have up to ${MAX_EXERCISES} exercises.`);
      return null;
    }
    const card = document.createElement('section'); card.className = 'local-exercise';
    card.innerHTML = `<div class="local-exercise-head">
        <label class="local-exercise-name">Exercise<input data-field="name" maxlength="200" list="local-exercise-suggestions" autocomplete="off" spellcheck="false" placeholder="e.g. Back Squat"></label>
        <label class="local-exercise-equipment">Equipment<select data-field="equipment"><option value="">None</option></select></label>
        <button type="button" class="btn btn-secondary local-exercise-remove">Remove</button>
      </div>
      <div class="local-set-head" aria-hidden="true"><span>Set</span><span>Reps</span><span>Weight</span><span>Unit</span><span>RPE</span><span></span></div>
      <div class="local-set-list"></div>
      <button type="button" class="btn btn-secondary local-add-set">+ Add set</button>`;
    const nameInput = card.querySelector('[data-field="name"]');
    const equipment = card.querySelector('[data-field="equipment"]');
    for (const value of EQUIPMENT) equipment.add(new Option(value, value));
    nameInput.value = String(initial?.name || '').slice(0, 200);
    setEquipment(equipment, initial?.equipment || '');
    if (origin) exerciseOrigins.set(card, origin);
    list.append(card);
    for (const set of setsFromInitial(initial)) addSet(card, set);
    renumberSets(card);
    nameInput.addEventListener('change', () => {
      const typed = nameInput.value.trim().replace(/\s+/g, ' ');
      const key = typed.toLowerCase();
      nameInput.value = exerciseCatalog.canonical.get(key) || typed;
      if (!equipment.value && exerciseCatalog.equipment.has(key)) setEquipment(equipment, exerciseCatalog.equipment.get(key));
      renumberSets(card);
    });
    card.querySelector('.local-add-set').addEventListener('click', () => {
      const rows = card.querySelectorAll('.local-set');
      if (rows.length >= MAX_SETS) return;
      const last = rows[rows.length - 1];
      const value = field => last?.querySelector(`[data-field="${field}"]`).value ?? '';
      const row = addSet(card, last ? { reps: value('reps'), weight: value('weight'), unit: value('unit'), rpe: value('rpe') } : { reps: 5 });
      renumberSets(card);
      row.querySelector('[data-field="reps"]').focus();
    });
    card.querySelector('.local-exercise-remove').addEventListener('click', () => {
      const cards = [...list.querySelectorAll('.local-exercise')];
      const index = cards.indexOf(card);
      card.remove();
      const next = [...list.querySelectorAll('.local-exercise')][index] || [...list.querySelectorAll('.local-exercise')].at(-1);
      (next?.querySelector('[data-field="name"]') || document.getElementById('local-add-exercise'))?.focus();
    });
    card.addEventListener('input', event => event.target.removeAttribute('aria-invalid'));
    return card;
  }
  // Public contract (also used by optional AI parsing): one call adds one exercise card.
  // initial.sets may be an array of { reps, weight, unit, rpe } or a legacy set count.
  function addExercise(initial) { return addExerciseCard(initial && typeof initial === 'object' ? initial : null); }

  function openWorkout(options) {
    const { prefill = null, editId = null, title = null } = options && typeof options === 'object' && !(options instanceof Event) ? options : {};
    window.BarbellisticsLocalAI.cancel();
    if (_usingSampleData) { showSources(); status('Return to your data before logging a workout.'); return; }
    let original = null;
    if (editId !== null && editId !== undefined) {
      original = manualWorkouts.find(workout => String(workout._sourceId ?? workout.id) === String(editId));
      if (!original) { showError(new Error('This workout is no longer in your library, so it cannot be edited.')); return; }
    }
    const source = original || prefill || {};
    exerciseCatalog = buildExerciseCatalog();
    let overlay = document.getElementById('log-overlay');
    if (!overlay) { overlay = document.createElement('div'); overlay.id = 'log-overlay'; overlay.className = 'log-overlay'; document.body.append(overlay); }
    const today = localDateStr(new Date());
    const originalDay = original ? localDateStr(original.date) : null;
    const maxDay = originalDay && originalDay > today ? originalDay : today;
    const heading = original ? 'Edit workout' : (title || 'Log a workout');
    overlay.innerHTML = `<div class="log-sheet local-sheet" role="dialog" aria-modal="true">
      <div class="log-sheet-head"><h2 id="local-workout-heading"></h2><button type="button" class="log-sheet-close" aria-label="Close">×</button></div>
      <div class="log-sheet-body"><form id="local-workout-form" class="local-form" novalidate>
        <label>Workout name<input id="local-workout-name" maxlength="100" placeholder="e.g. Upper body"></label>
        <div class="local-fields"><label>Date<input id="local-workout-date" type="date" max="${maxDay}" required></label>
          <label>Type<select id="local-workout-type"><option value="weightlifting">Lifting</option><option value="hiit">HIIT / CrossFit</option><option value="cardio">Cardio</option></select></label></div>
        <div class="local-fields"><label>Duration (minutes, optional)<input id="local-workout-duration" type="number" inputmode="decimal" min="0" max="10080" step="0.1"></label>
          <label for="local-workout-distance">Distance (optional)<span class="local-distance-field"><input id="local-workout-distance" type="number" inputmode="decimal" min="0" step="0.01" aria-label="Distance (optional)">
            <select id="local-workout-distance-unit" aria-label="Distance unit"><option value="km">km</option><option value="mi">mi</option></select></span></label></div>
        <p class="local-note">Add each exercise once, then one row per set. “+ Add set” copies the previous set. Cardio and HIIT may be saved with duration only.</p>
        <div id="local-exercises" class="local-form"></div>
        <datalist id="local-exercise-suggestions"></datalist>
        <button id="local-add-exercise" type="button" class="btn btn-secondary">Add exercise</button>
        <label>Notes (optional)<textarea id="local-workout-notes" rows="2" maxlength="5000"></textarea></label>
        <div id="local-workout-error" class="local-error" role="alert"></div>
        <div class="local-tools"><button type="submit" class="btn btn-primary">${original ? 'Save changes' : 'Save workout'}</button></div>
      </form></div></div>`;
    const sheet = overlay.querySelector('.log-sheet');
    overlay.querySelector('#local-workout-heading').textContent = heading;
    sheet.setAttribute('aria-labelledby', 'local-workout-heading');
    const suggestions = overlay.querySelector('#local-exercise-suggestions');
    for (const name of exerciseCatalog.names) suggestions.append(new Option(name, name));
    const field = id => document.getElementById(id);
    field('local-workout-name').value = String(source.dayName || source.name || '').slice(0, 100);
    field('local-workout-date').value = originalDay || today;
    if (['weightlifting', 'hiit', 'cardio'].includes(source.workoutType || source.type)) field('local-workout-type').value = source.workoutType || source.type;
    const distanceUnit = dispUnit() === 'lb' ? 'mi' : 'km';
    field('local-workout-distance-unit').value = distanceUnit;
    sheetState = { editId: original ? String(original._sourceId ?? original.id) : null, original, distance: null };
    if (original) {
      if (Number(original.duration) > 0) field('local-workout-duration').value = String(Math.round(original.duration / 6) / 10);
      if (Number.isFinite(Number(original.distance)) && original.distance !== null) {
        const text = String(Math.round(original.distance / METERS_PER[distanceUnit] * 100) / 100);
        field('local-workout-distance').value = text;
        // Unchanged distance keeps its exact stored meters instead of a rounded round-trip.
        sheetState.distance = { text, unit: distanceUnit, meters: original.distance };
      }
      field('local-workout-notes').value = original.note || '';
    }
    // The workout detail marks the rest of the page inert while open; the sheet opens above it.
    overlay.inert = false;
    overlay.classList.add('open'); document.body.style.overflow = 'hidden';
    const previousFocus = document.activeElement;
    const close = () => {
      closeLogWorkout();
      // The detail overlay underneath keeps its own scroll lock.
      if (document.getElementById('wd-overlay')?.classList.contains('open')) document.body.style.overflow = 'hidden';
      if (previousFocus?.isConnected) previousFocus.focus();
    };
    overlay.onkeydown = event => {
      // Keys typed in the sheet must not reach the workout detail behind it (Escape, arrow navigation).
      event.stopPropagation();
      if (event.key === 'Escape') { event.preventDefault(); close(); }
      if (event.key === 'Tab') {
        const fields = [...overlay.querySelectorAll('input, select, textarea, button, summary')].filter(el => !el.disabled && el.getClientRects().length);
        if (event.shiftKey && document.activeElement === fields[0]) { event.preventDefault(); fields.at(-1).focus(); }
        else if (!event.shiftKey && document.activeElement === fields.at(-1)) { event.preventDefault(); fields[0].focus(); }
      }
    };
    overlay.querySelector('.log-sheet-close').onclick = close;
    overlay.onclick = event => { if (event.target === overlay) close(); };
    field('local-add-exercise').onclick = () => { addExercise()?.querySelector('[data-field="name"]').focus(); };
    const form = field('local-workout-form');
    if (original?._aiParsed) form.dataset.aiParsed = 'true';
    window.BarbellisticsLocalAI.mountWorkout(form, addExercise);
    form.addEventListener('submit', event => { event.preventDefault(); saveWorkout(form); });
    const exercises = (source.exercises || []).filter(exercise => exercise && String(exercise.name || '').trim());
    if (exercises.length) for (const exercise of exercises.slice(0, MAX_EXERCISES)) addExerciseCard(exercise, original ? exercise : null);
    else if (!original || original.workoutType === 'weightlifting') addExercise();
    field('local-workout-name').focus();
  }

  function readNumber(input, { label, min, max, integer = false, blank }) {
    const raw = input.value.trim();
    if (input.validity?.badInput) throw formError(`${label} must be a number.`, input);
    if (raw === '') {
      if (blank !== undefined) return blank;
      throw formError(`${label} is required.`, input);
    }
    const value = Number(raw);
    if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
      throw formError(`${label} must be ${integer ? 'a whole number ' : ''}from ${min} to ${max}.`, input);
    }
    return value;
  }

  function collectExercises() {
    const exercises = [];
    const cards = [...document.querySelectorAll('#local-exercises .local-exercise')];
    cards.forEach((card, cardIndex) => {
      const nameInput = card.querySelector('[data-field="name"]');
      const typed = nameInput.value.trim().replace(/\s+/g, ' ');
      const name = exerciseCatalog.canonical.get(typed.toLowerCase()) || typed;
      const rows = [...card.querySelectorAll('.local-set')];
      if (!name) {
        // An untouched blank card is ignored; a blank name with entered data is a mistake.
        const touched = rows.some(row => Number(row.querySelector('[data-field="weight"]').value) > 0 || row.querySelector('[data-field="rpe"]').value.trim());
        if (touched) throw formError(`Name exercise ${cardIndex + 1}, or remove it.`, nameInput);
        return;
      }
      if (!rows.length) throw formError(`Add at least one set to ${name}.`, card.querySelector('.local-add-set'));
      if (rows.length > MAX_SETS) throw formError(`${name} can have up to ${MAX_SETS} sets.`, card.querySelector('.local-add-set'));
      const sets = rows.map((row, index) => {
        const label = `${name}, set ${index + 1}:`;
        const input = key => row.querySelector(`[data-field="${key}"]`);
        const unit = input('unit').value;
        if (!['lb', 'kg'].includes(unit)) throw formError(`${label} choose lb or kg.`, input('unit'));
        return {
          reps: readNumber(input('reps'), { label: `${label} reps`, min: 0, max: 1000, integer: true }),
          weight: readNumber(input('weight'), { label: `${label} weight`, min: 0, max: 10000, blank: 0 }),
          unit,
          rpe: readNumber(input('rpe'), { label: `${label} RPE`, min: 1, max: 10, blank: null }),
          amrap: row.dataset.amrap === 'true',
        };
      });
      const equipment = card.querySelector('[data-field="equipment"]').value || null;
      const existing = exercises.find(exercise => exercise.name === name && exercise.equipment === equipment);
      if (existing) {
        if (existing.sets.length + sets.length > MAX_SETS) throw formError(`${name} can have up to ${MAX_SETS} sets.`, card.querySelector('.local-add-set'));
        existing.sets.push(...sets);
        return;
      }
      const mg = getMuscleGroup(name, equipment);
      const origin = exerciseOrigins.get(card);
      const base = origin ? { warmupSets: [], targetSets: [], note: null, ...origin } : { warmupSets: [], targetSets: [], note: null };
      exercises.push({ ...base, name, equipment, muscleGroup: mg.primary, secondaryMuscleGroups: mg.secondaryGroups, sets });
    });
    return exercises;
  }

  function readDistance() {
    const input = document.getElementById('local-workout-distance');
    const unit = document.getElementById('local-workout-distance-unit').value === 'mi' ? 'mi' : 'km';
    const raw = input.value.trim();
    if (input.validity?.badInput) throw formError('Distance must be a number.', input);
    if (raw === '') return null;
    const saved = sheetState.distance;
    if (saved && saved.text === raw && saved.unit === unit) return saved.meters;
    const value = Number(raw);
    const max = Math.round(MAX_DISTANCE_METERS / METERS_PER[unit]);
    if (!Number.isFinite(value) || value < 0 || value * METERS_PER[unit] > MAX_DISTANCE_METERS) throw formError(`Distance must be from 0 to ${max} ${unit}.`, input);
    return value * METERS_PER[unit];
  }

  function celebrateWorkoutRecord(sourceId, history) {
    if (!_localWorkoutHistoryReady || !history) return false;
    // A linked workout already existed in the collection. Only celebrate a new session.
    const workout = allWorkouts.find(item => item._records?.length === 1 &&
      item._records[0].source === 'manual' && item._records[0].sourceId === sourceId);
    const records = workout && window.BarbellisticsLocalRecords?.improvements(workout, history);
    if (!records?.length) return false;

    const formatSet = ({ weight, unit, reps }) => `${weight.toLocaleString()} ${unit} × ${reps}`;
    const details = records.slice(0, 3).map(({ record, prior }) =>
      `${record.key} · ${formatSet(record)} (previously ${formatSet(prior)})`);
    if (records.length > details.length) details.push(`Plus ${records.length - details.length} more in Personal Records.`);
    status(['New personal ' + (records.length === 1 ? 'record!' : 'records!'), ...details].join('\n'), false, true);
    return true;
  }

  async function saveWorkout(form) {
    const save = form.querySelector('[type="submit"]'); save.disabled = true;
    const errorBox = document.getElementById('local-workout-error'); errorBox.textContent = '';
    form.querySelectorAll('[aria-invalid]').forEach(el => el.removeAttribute('aria-invalid'));
    try {
      const { editId, original } = sheetState;
      const type = document.getElementById('local-workout-type').value;
      if (!['weightlifting', 'hiit', 'cardio'].includes(type)) throw formError('Choose a workout type.', document.getElementById('local-workout-type'));
      const dateInput = document.getElementById('local-workout-date');
      const day = dateInput.value;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(new Date(`${day}T12:00:00`).getTime())) throw formError('Choose the workout date.', dateInput);
      if (day > dateInput.max) throw formError('The workout date cannot be in the future.', dateInput);
      const minutes = readNumber(document.getElementById('local-workout-duration'), { label: 'Duration (minutes)', min: 0, max: 10080, blank: null });
      const distance = readDistance();
      const exercises = collectExercises();
      if (!exercises.length && (type === 'weightlifting' || !minutes)) throw formError('Add an exercise, or enter a duration for cardio / HIIT.');
      // Editing keeps the saved time of day unless the date itself changed.
      const date = original && localDateStr(original.date) === day ? new Date(original.date) : new Date(`${day}T12:00:00`);
      const name = document.getElementById('local-workout-name').value.trim() || _defaultManualName(type, date);
      const note = document.getElementById('local-workout-notes').value.trim() || null;
      const fields = { date, name, dayName: name, workoutType: type, duration: minutes ? minutes * 60 : null, distance, exercises, note,
        _aiParsed: form.dataset.aiParsed === 'true' };
      const workout = original
        ? { warmupSets: [], ...original, ...fields, _sourceId: original._sourceId ?? String(original.id), source: 'manual' }
        : { _sourceId: crypto.randomUUID(), source: 'manual', ...fields, warmupSets: [] };
      await syncWorkoutsToCloud('manual', [workout]); // Upsert by (source, source_id): an edit replaces the saved row.
      const recordHistory = !original && _localWorkoutHistoryReady ? allWorkouts : null;
      if (original) {
        const index = manualWorkouts.findIndex(item => String(item._sourceId ?? item.id) === editId);
        if (index >= 0) manualWorkouts[index] = workout; else manualWorkouts.push(workout);
      } else manualWorkouts.push(workout);
      const detailOpen = document.getElementById('wd-overlay')?.classList.contains('open');
      if (detailOpen) closeWorkoutDetail();
      buildAllWorkouts(); closeLogWorkout();
      showDashboard(); switchTab('workouts');
      if (original) {
        const index = _wlFiltered.findIndex(item => item._records?.some(record => record.source === 'manual' && record.sourceId === editId) || (item.source === 'manual' && String(item._sourceId) === editId));
        if (detailOpen && index >= 0) openWorkoutDetail(index);
        status('Workout updated.');
      } else if (!celebrateWorkoutRecord(workout._sourceId, recordHistory)) status(`Saved “${name}”.`);
    } catch (error) {
      console.error('Barbellistics: saving the workout failed', error);
      showFormError(error.message || String(error), error.field);
    } finally { save.disabled = false; }
  }

  // Edit and Repeat live in the workout detail header (desktop only).
  const actionIcons = {
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    repeat: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
  };
  function manualRecordFor(workout) {
    if (!workout) return null;
    const id = workout._records?.find(record => record.source === 'manual')?.sourceId ?? (workout.source === 'manual' ? workout._sourceId ?? workout.id : null);
    if (id === null || id === undefined || id === '') return null;
    return manualWorkouts.find(item => String(item._sourceId ?? item.id) === String(id)) || null;
  }
  function detailActions() {
    let group = document.getElementById('local-detail-actions');
    if (group) return group;
    const anchor = document.getElementById('wd-save-btn');
    if (!anchor) return null;
    group = document.createElement('div'); group.id = 'local-detail-actions'; group.className = 'local-detail-actions';
    for (const [id, label, action] of [['edit', 'Edit', editCurrentWorkout], ['repeat', 'Repeat', repeatCurrentWorkout]]) {
      const control = document.createElement('button');
      control.type = 'button'; control.id = `local-detail-${id}`; control.className = 'local-detail-action';
      control.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${actionIcons[id]}</svg><span>${label}</span>`;
      control.addEventListener('click', () => { try { action(); } catch (error) { showError(error); } });
      group.append(control);
    }
    anchor.before(group);
    return group;
  }
  function syncDetailActions(workout) {
    if (!detailActions()) return;
    const edit = document.getElementById('local-detail-edit');
    const repeat = document.getElementById('local-detail-repeat');
    edit.hidden = !manualRecordFor(workout); // Imported sources stay read-only.
    repeat.hidden = !(workout?.exercises || []).some(exercise => (exercise?.sets || []).length);
    for (const [control, verb] of [[edit, 'edit'], [repeat, 'repeat']]) {
      control.disabled = _usingSampleData;
      control.title = _usingSampleData ? `Return to your data to ${verb} a workout` : verb === 'edit' ? 'Edit this workout' : 'Log this workout again today';
      control.setAttribute('aria-label', _usingSampleData ? control.title : verb === 'edit' ? 'Edit workout' : 'Repeat workout today');
    }
  }
  function currentDetailWorkout() {
    const workout = _wlFiltered[_wdCurrentIdx];
    if (!workout) throw new Error('Open a workout first.');
    return workout;
  }
  function editCurrentWorkout() {
    const record = manualRecordFor(currentDetailWorkout());
    if (!record) throw new Error('Only workouts you logged in Barbellistics can be edited. Imported workouts are read-only.');
    openWorkout({ editId: record._sourceId ?? record.id });
  }
  function repeatCurrentWorkout() {
    const workout = currentDetailWorkout();
    const exercises = (workout.exercises || []).filter(exercise => (exercise?.sets || []).length).map(exercise => ({
      name: exercise.name, equipment: exercise.equipment || null,
      sets: exercise.sets.map(set => ({ reps: set.reps ?? 0, weight: set.weight ?? 0, unit: set.unit, rpe: set.rpe ?? null, amrap: !!set.amrap })),
    }));
    if (!exercises.length) throw new Error('This workout has no sets to repeat.');
    openWorkout({ title: 'Repeat workout', prefill: { name: workout.dayName || workout.name || '', workoutType: workout.workoutType === 'hiit' ? 'hiit' : 'weightlifting', exercises } });
  }
  let previousWorkoutList = null;
  const closeDetail = closeWorkoutDetail;
  closeWorkoutDetail = function (...args) {
    closeDetail.apply(this, args);
    if (previousWorkoutList) {
      _wlFiltered = previousWorkoutList;
      previousWorkoutList = null;
    }
  };
  function openEvidence(workouts, index = 0) {
    if (!workouts[index]) return;
    if (!previousWorkoutList) previousWorkoutList = _wlFiltered;
    _wlFiltered = workouts;
    openWorkoutDetail(index);
  }
  window.BarbellisticsLocalUI = { setup, status, effortOf, openWorkout, openEvidence, addExercise, syncDetailActions, showError, exportBackup, clearWorkouts, updateDataSection, syncNavigation, applyAppearance, reloadSavedData };
})();
