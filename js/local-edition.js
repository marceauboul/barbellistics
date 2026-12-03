// Runs only in the packaged desktop app. Shared charts and calculations remain
// in app.js; this file owns the local onboarding, backup and manual-entry UI.
(() => {
  const bridge = window.barbellisticsLocal;
  if (!bridge) return;
  const sources = ['liftosaur', 'hevy', 'strong', 'strava', 'manual', 'garmin'];
  let restoreToken = null;
  let noticeTimer;
  let effortAnnotations = {};
  let demoEffortAnnotations = {};
  let effortHeartRate = { resting_hr:null, max_hr:null };
  const icons = {
    overview: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    workouts: '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 8h8M8 12h8M8 16h5"/>',
    volume: '<path d="M5 20V11M12 20V4M19 20V8"/>',
    prs: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9Z"/>',
    progress: '<path d="M3 17 9 11l4 4 8-10M15 5h6v6"/>',
    cardio: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>',
    crossfit: '<path d="m13 2-3 8H5l6 12 3-8h5Z"/>',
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
    ['workouts', 'All Workouts'],
    ['volume', 'Volume & Frequency'],
    ['prs', 'Personal Records'],
    ['progress', 'Strength Progress'],
    ['standards', 'Strength Standards'],
    ['crossfit', 'CrossFit / HIIT'],
    ['endurance', 'Endurance'],
    ['cardio', 'Hybrid Balance'],
    ['comparison', 'Period vs Period'],
    ['settings', 'Settings'],
  ];
  const button = (label, action, primary = false) => {
    const el = document.createElement('button');
    el.type = 'button'; el.className = `btn btn-${primary ? 'primary' : 'secondary'}`;
    el.textContent = label;
    el.addEventListener('click', () => Promise.resolve().then(action).catch(showError));
    return el;
  };
  function status(message, error = false) {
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
      notice.hidden = false;
      clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => { notice.hidden = true; }, error ? 12000 : 6000);
    }
  }
  function showError(error) { status(error?.message || String(error), true); }

  function showSources() {
    document.getElementById('import-section').style.display = 'none';
    document.getElementById('dashboard').style.display = 'block';
    switchTab('settings'); switchSettingsTab('sources');
  }
  async function leaveDemo() {
    if (!_usingSampleData) return;
    _usingSampleData = false;
    localStorage.removeItem('barbellistics_sample_data');
    [workouts, hevyWorkouts, strongWorkouts, stravaActivities, manualWorkouts] =
      await Promise.all(sources.filter(source => source !== 'garmin').map(source => loadWorkoutsFromCloud(source)));
    await window.BarbellisticsLocalIntegrations.load();
    buildAllWorkouts();
    document.getElementById('sample-data-banner').style.display = 'none';
  }
  async function importFile(kind) {
    await leaveDemo();
    if (kind === 'strong') _strongUnit = document.getElementById('local-csv-unit').value;
    const input = document.getElementById(kind === 'strong' ? 'strong-file-input' : 'file-input');
    input.value = ''; input.click();
  }
  async function exportBackup() {
    const result = await bridge.exportBackup();
    status(result.canceled ? 'Backup canceled.' : 'Backup saved. It includes your saved workouts and preferences.');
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
  async function restore(mode) {
    const token = restoreToken; restoreToken = null;
    const result = await bridge.restoreBackup(token, mode);
    if (result.canceled) { document.getElementById('local-restore-preview').replaceChildren(); return; }
    localStorage.removeItem('barbellistics_sample_data');
    window.location.reload();
  }
  async function clearWorkouts() {
    if (_usingSampleData) { window.location.reload(); return; }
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

  function syncNavigation(name) {
    if (!document.getElementById('desktop-sidebar')) return;
    const current = name === 'welcome' ? 'overview' : name;
    const view = navigation.find(([key]) => key === current) || navigation[0];
    document.body.dataset.desktopTab = name;
    document.getElementById('desktop-toolbar-title').textContent = name === 'welcome' ? 'Welcome' : view[1];
    document.getElementById('desktop-page-title').textContent = view[1];
    document.querySelectorAll('[data-desktop-nav]').forEach(item => {
      const selected = item.dataset.desktopNav === current;
      item.classList.toggle('active', selected);
      if (selected) item.setAttribute('aria-current', 'page'); else item.removeAttribute('aria-current');
      item.disabled = !allWorkouts.length && !['overview','settings'].includes(item.dataset.desktopNav);
      item.hidden = ['cardio','crossfit','endurance'].includes(item.dataset.desktopNav) && !shouldShowHybridTab();
    });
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
    else if (command === 'import') showSources();
    else if (command === 'backup') exportBackup().catch(showError);
    else if (command === 'toggle-sidebar') toggleSidebar();
    else if (command === 'search') { navigate('workouts'); document.getElementById('workout-search').focus(); }
    else if (navigation.some(([name]) => name === command)) navigate(command);
  }

  function mountDesktopShell() {
    document.documentElement.classList.add('local-app');
    document.body.dataset.platform = bridge.platform;
    const sidebar = document.createElement('aside');
    sidebar.id = 'desktop-sidebar'; sidebar.setAttribute('aria-label', 'Training library');
    sidebar.innerHTML = `<div class="desktop-brand"><img src="icon.svg" alt="" width="32" height="32"><div><strong>Barbellistics</strong><span>Your personal training library</span></div></div>
      <nav class="desktop-navigation" aria-label="Main navigation"><div class="desktop-nav-label">Your training</div><div id="desktop-library-nav"></div><div class="desktop-nav-label">Strength</div><div id="desktop-strength-nav"></div><div data-conditioning-nav><div class="desktop-nav-label">Conditioning</div><div id="desktop-conditioning-nav"></div></div></nav>
      <div class="desktop-sidebar-bottom"><div id="desktop-settings-nav"></div><div class="desktop-local-status">${icon('shield')}<div><strong>Private by default</strong><span id="desktop-library-count">Your data stays on this computer</span></div></div><div id="desktop-edition-label"></div></div>`;
    for (const [name, label] of navigation) {
      const item = button(label, () => navigate(name));
      item.className = 'desktop-nav-item'; item.dataset.desktopNav = name;
      item.innerHTML = `${icon(name)}<span>${label}</span>`;
      const group = name === 'settings' ? 'settings' : ['overview','workouts','comparison'].includes(name) ? 'library' :
        ['cardio','crossfit','endurance'].includes(name) ? 'conditioning' : 'strength';
      sidebar.querySelector(`#desktop-${group}-nav`).append(item);
    }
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
    document.getElementById('header-period-sel').setAttribute('aria-label', 'Training period');
    document.getElementById('header-period').insertAdjacentHTML('afterbegin', icon('calendar'));
    const importButton = button('Import workouts', showSources); importButton.className = 'desktop-icon-button';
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
    sample.querySelector('a').textContent = 'Import your history';
    const returnButton = button('Return to my data', () => window.location.reload()); returnButton.className = 'desktop-demo-return'; sample.append(returnButton);
    const appearance = document.createElement('section'); appearance.className = 'settings-section desktop-appearance-section';
    appearance.innerHTML = `<div><h3>Appearance</h3><p class="local-note">Choose a color theme.</p></div><label class="desktop-appearance-label" for="desktop-appearance"><span>Color theme</span><select id="desktop-appearance"><option value="system">Follow system</option><option value="light">Light</option><option value="dark">Dark</option></select></label>`;
    appearance.querySelector('select').addEventListener('change', async event => {
      try { await bridge.savePreferences({ theme: event.target.value === 'system' ? null : event.target.value }); await applyAppearance(); }
      catch (error) { showError(error); }
    });
    document.querySelector('#settings-preferences .settings-section-heading').after(appearance);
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
    const labels = {
      'workout-search': 'Search workouts, exercises, and muscles',
      'exercise-combo-input': 'Search exercises',
      'settings-bodyweight': 'Bodyweight',
      'settings-hiit-label': 'High-intensity category name',
    };
    Object.entries(labels).forEach(([id, label]) => document.getElementById(id)?.setAttribute('aria-label', label));

    const detail = document.getElementById('wd-overlay');
    detail.setAttribute('role', 'dialog');
    detail.setAttribute('aria-modal', 'true');
    detail.setAttribute('aria-labelledby', 'wd-title');
    detail.inert = true;
    let returnFocus = null;
    let background = [];
    new MutationObserver(() => {
      const open = detail.classList.contains('open');
      if (open && detail.inert) {
        returnFocus = document.activeElement;
        background = [...document.body.children].filter(el => el !== detail).map(el => [el, el.inert]);
        background.forEach(([el]) => { el.inert = true; });
        detail.inert = false;
        detail.querySelector('.wd-back')?.focus();
      } else if (!open && !detail.inert) {
        detail.inert = true;
        background.forEach(([el, wasInert]) => { el.inert = wasInert; });
        background = [];
        if (returnFocus?.isConnected && !returnFocus.inert) returnFocus.focus();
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
  const currentAnnotations = () => _usingSampleData ? demoEffortAnnotations : effortAnnotations;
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
      <p class="local-note">Effort from heart rate uses your heart-rate reserve (between resting and maximum). Leave a field empty to use the automatic value.</p>
      <div class="local-effort-fields">
        <label>Resting heart rate (bpm)<input id="local-resting-hr" type="number" inputmode="numeric" min="25" max="120" step="1" placeholder="60"></label>
        <label>Maximum heart rate (bpm)<input id="local-max-hr" type="number" inputmode="numeric" min="100" max="240" step="1" placeholder="Automatic"></label>
      </div>
      <p class="local-note" id="local-hr-used"></p>`;
    const save = button('Save heart-rate settings', saveHeartRateSettings);
    section.querySelector('.local-effort-fields').append(save);
    host.append(section);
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

    const effortChart = document.getElementById('effortTrendChart')?.closest('.chart-card');
    if (effortChart) {
      const heading = effortChart.querySelector('h3');
      heading.firstChild.textContent = 'Training load ';
      heading.insertAdjacentHTML('afterend', '<label class="local-effort-history-toggle"><input type="checkbox" id="local-effort-show-estimates" checked> Include rough estimates</label><p id="local-effort-history-summary" class="local-note"></p>');
      document.getElementById('local-effort-show-estimates').addEventListener('change', () => renderEffortTrend(getFilteredWorkouts()));
    }
    const trendTip = document.getElementById('info-tip-effortTrend');
    if (trendTip) trendTip.textContent = 'Bars: total load (minutes × session intensity) per week or month, split by how each score was obtained. Line: average session intensity on the 0–10 session RPE scale.';

    renderEffortTrend = function (filtered) {
      const includeRough = document.getElementById('local-effort-show-estimates')?.checked !== false;
      const counts = { rated:0, measured:0, rough:0 };
      const monthly = isMonthlyMode(filtered);
      const buckets = new Map();
      for (const workout of filtered) {
        const result = effortOf(workout);
        if (!result || (!includeRough && result.source === 'rough')) continue;
        counts[result.source]++;
        let key;
        if (monthly) key = localMonthStr(workout.date);
        else { const d = new Date(workout.date); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); key = localDateStr(d); }
        if (!buckets.has(key)) buckets.set(key, { rated:0, measured:0, rough:0, intensity:0, n:0 });
        const bucket = buckets.get(key);
        if (result.load !== null) bucket[result.source] += result.load;
        bucket.intensity += result.intensity; bucket.n++;
      }
      const keys = [...buckets.keys()].sort();
      const labels = keys.map(k => monthly ? fmtMonthLabel(k) : fmtDate(new Date(`${k}T00:00:00`)));
      const shown = counts.rated + counts.measured + counts.rough;
      const summary = document.getElementById('local-effort-history-summary');
      if (summary) summary.textContent = `${counts.rated} rated · ${counts.measured} measured${includeRough ? ` · ${counts.rough} rough` : ''} · ${filtered.length - shown} not shown. ${monthly ? 'Monthly' : 'Weekly'} load = minutes × intensity.`;
      const bar = (label, source, color) => ({ label, data:keys.map(k => buckets.get(k)[source] || 0), backgroundColor:color, stack:'load', yAxisID:'y', borderRadius:3, order:2 });
      upsertChart('effortTrend', { type:'bar', data:{ labels, datasets:[
        bar('Your ratings', 'rated', BRAND.accent),
        bar('Measured', 'measured', '#6f85a0'),
        ...(includeRough ? [bar('Rough', 'rough', 'rgba(111,133,160,.35)')] : []),
        { type:'line', label:'Avg intensity (0–10)', data:keys.map(k => Math.round(buckets.get(k).intensity / buckets.get(k).n * 10) / 10), yAxisID:'y1', borderColor:cv('--text'), backgroundColor:cv('--text'), borderWidth:2, pointRadius:2, tension:0.3, order:1 },
      ] }, options:{ responsive:true, maintainAspectRatio:false, interaction:{ mode:'index', intersect:false },
        plugins:{ legend:{ display:true, labels:{ color:cv('--muted'), usePointStyle:true, pointStyle:'circle', font:{ size:11 } } } },
        scales:{ x:{ stacked:true, ticks:{ color:cv('--muted'), maxTicksLimit:12 } },
          y:{ stacked:true, beginAtZero:true, title:{ display:true, text:'Load', color:cv('--muted') }, ticks:{ color:cv('--muted') } },
          y1:{ position:'right', min:0, max:10, grid:{ display:false }, title:{ display:true, text:'Intensity', color:cv('--muted') }, ticks:{ color:cv('--muted'), stepSize:2 } } } } });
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
      return `<div class="wd-effort-card"><div class="wd-effort-info">
        <strong>Session effort</strong>
        <p class="local-effort-headline">${result.score} / 100 · ${EFFORT_LABELS[result.source]}</p>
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
      </div></div>`;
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
        openWorkoutDetail(_wdCurrentIdx, { skipHashUpdate:true });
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
    enhanceDesktopAccessibility();
    const loadPreferences = loadPreferencesFromCloud;
    loadPreferencesFromCloud = async function () {
      await loadPreferences();
      const saved = await bridge.getPreferences();
      effortAnnotations = saved.effort_annotations || {};
      effortHeartRate = { resting_hr:saved.resting_hr ?? null, max_hr:saved.max_hr ?? null };
      fillHeartRateSettings();
    };
    setupEffort();
    const crossfitIntro = document.querySelector('#tab-crossfit .analysis-intro');
    if (crossfitIntro) crossfitIntro.textContent = 'Track session frequency, duration, heart rate and session effort. Open a workout to see how its effort was measured.';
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
      button('Import my history', showSources, true), button('Log a workout', openWorkout), button('Try sample data', loadSampleData));
    const account = document.getElementById('settings-user-email').closest('.settings-section');
    account.innerHTML = '<h3>Local profile</h3><p class="local-note">Workouts and preferences are saved on this computer. No account or subscription is required.</p>';
    document.querySelector('#settings-preferences .settings-section-heading').after(account);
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
    if (demoClear) { demoClear.removeAttribute('onclick'); demoClear.textContent = 'Return to my data'; demoClear.onclick = () => window.location.reload(); }
    document.querySelector('#clear-demo-data-btn')?.addEventListener('click', event => {
      event.stopImmediatePropagation(); window.location.reload();
    }, true);
    mountDesktopShell();
    window.BarbellisticsLocalAI.setup();
    window.BarbellisticsLocalIntegrations.setup();
    window.BarbellisticsLocalUpdates.setup();
    for (const [section, title, subtitle] of [['ai', 'AI', 'Workout parsing'], ['updates', 'Updates', 'App version']]) {
      const tab = document.querySelector(`.settings-sidebar-item[onclick="switchSettingsTab('${section}')"]`);
      if (tab) tab.innerHTML = `<span class="settings-nav-copy"><span>${title}</span><small>${subtitle}</small></span>`;
    }
  }

  async function reloadSavedData() {
    // Reload through the same hydration path used on startup after an atomic sync.
    [workouts, hevyWorkouts, strongWorkouts, stravaActivities, manualWorkouts] =
      await Promise.all(sources.filter(source => source !== 'garmin').map(source => loadWorkoutsFromCloud(source)));
    await window.BarbellisticsLocalIntegrations.load();
    buildAllWorkouts();
    if (allWorkouts.length) showDashboard();
    showSources(); updateDataSection();
  }

  function openWorkout() {
    window.BarbellisticsLocalAI.cancel();
    if (_usingSampleData) { showSources(); status('Return to your data before logging a workout.'); return; }
    let overlay = document.getElementById('log-overlay');
    if (!overlay) { overlay = document.createElement('div'); overlay.id = 'log-overlay'; overlay.className = 'log-overlay'; document.body.append(overlay); }
    const today = new Date();
    const day = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0,10);
    overlay.innerHTML = `<div class="log-sheet local-sheet" role="dialog" aria-modal="true" aria-label="Log a workout">
      <div class="log-sheet-head"><h2>Log a workout</h2><button type="button" class="log-sheet-close" aria-label="Close">×</button></div>
      <div class="log-sheet-body"><form id="local-workout-form" class="local-form">
        <label>Workout name<input id="local-workout-name" maxlength="100" placeholder="e.g. Upper body"></label>
        <div class="local-fields"><label>Date<input id="local-workout-date" type="date" value="${day}" max="${day}" required></label>
          <label>Type<select id="local-workout-type"><option value="weightlifting">Lifting</option><option value="hiit">HIIT / CrossFit</option><option value="cardio">Cardio</option></select></label></div>
        <div class="local-fields"><label>Duration (minutes, optional)<input id="local-workout-duration" type="number" min="0" max="10080" step="0.1"></label>
          <label>Distance (km, optional)<input id="local-workout-distance" type="number" min="0" max="10000" step="0.01"></label></div>
        <p class="local-note">Add exercises below. For different weights or reps, add another row with the same exercise name. Cardio and HIIT may be saved with duration only.</p>
        <div id="local-exercises" class="local-form"></div>
        <button id="local-add-exercise" type="button" class="btn btn-secondary">Add exercise</button>
        <label>Notes (optional)<textarea id="local-workout-notes" rows="2" maxlength="5000"></textarea></label>
        <div id="local-workout-error" class="local-error" role="alert"></div>
        <div class="local-tools"><button type="submit" class="btn btn-primary">Save workout</button></div>
      </form></div></div>`;
    overlay.classList.add('open'); document.body.style.overflow = 'hidden';
    const previousFocus = document.activeElement;
    overlay.onkeydown = event => {
      if (event.key === 'Escape') { event.preventDefault(); closeLogWorkout(); previousFocus?.focus(); }
      if (event.key === 'Tab') {
        const fields = [...overlay.querySelectorAll('input, select, textarea, button, summary')].filter(el => !el.disabled && el.getClientRects().length);
        if (event.shiftKey && document.activeElement === fields[0]) { event.preventDefault(); fields.at(-1).focus(); }
        else if (!event.shiftKey && document.activeElement === fields.at(-1)) { event.preventDefault(); fields[0].focus(); }
      }
    };
    overlay.querySelector('.log-sheet-close').onclick = closeLogWorkout;
    overlay.onclick = event => { if (event.target === overlay) closeLogWorkout(); };
    document.getElementById('local-add-exercise').onclick = () => addExercise();
    const form = document.getElementById('local-workout-form');
    window.BarbellisticsLocalAI.mountWorkout(form, addExercise);
    form.addEventListener('submit', event => { event.preventDefault(); saveWorkout(form); });
    addExercise(); document.getElementById('local-workout-name').focus();
  }
  function addExercise(initial) {
    const row = document.createElement('div'); row.className = 'local-exercise';
    row.dataset.equipment = initial?.equipment || '';
    row.innerHTML = `<label>Exercise<input data-field="name" maxlength="200" placeholder="e.g. Back Squat"></label>
      <label>Sets<input data-field="sets" type="number" min="1" max="100" value="3" required></label>
      <label>Reps<input data-field="reps" type="number" min="0" max="1000" value="5" required></label>
      <label>Weight<span class="local-weight-field"><input data-field="weight" aria-label="Weight" type="number" min="0" max="10000" step="any" value="0" required>
        <select data-field="unit" aria-label="Weight unit"><option value="lb">lb</option><option value="kg">kg</option></select></span></label>
      <label>RPE (optional)<input data-field="rpe" type="number" min="1" max="10" step="any"></label>`;
    row.querySelector('[data-field="unit"]').value = initial?.unit || dispUnit();
    if (initial) for (const field of ['name', 'sets', 'reps', 'weight', 'rpe']) {
      row.querySelector(`[data-field="${field}"]`).value = initial[field] ?? '';
    }
    row.append(button('Remove', () => row.remove()));
    document.getElementById('local-exercises').append(row);
  }
  async function saveWorkout(form) {
    const save = form.querySelector('[type="submit"]'); save.disabled = true;
    try {
      const type = document.getElementById('local-workout-type').value;
      const exercises = [];
      for (const row of document.querySelectorAll('.local-exercise')) {
        const value = field => row.querySelector(`[data-field="${field}"]`).value;
        const name = value('name').trim(); if (!name) continue;
        const equipment = row.dataset.equipment || null;
        const mg = getMuscleGroup(name, equipment);
        const sets = Array.from({ length: Number(value('sets')) }, () => ({ reps: Number(value('reps')), weight: Number(value('weight')),
          unit: value('unit'), rpe: value('rpe') ? Number(value('rpe')) : null, amrap: false }));
        const existing = exercises.find(ex => ex.name === name && ex.equipment === equipment);
        if (existing) existing.sets.push(...sets);
        else exercises.push({ name, equipment, muscleGroup: mg.primary, secondaryMuscleGroups: mg.secondaryGroups, sets, warmupSets: [], targetSets: [], note: null });
      }
      const minutes = document.getElementById('local-workout-duration').value;
      if (!exercises.length && (type === 'weightlifting' || !minutes || Number(minutes) <= 0)) throw new Error('Add an exercise, or enter a duration for cardio / HIIT.');
      const date = new Date(document.getElementById('local-workout-date').value + 'T12:00:00');
      const name = document.getElementById('local-workout-name').value.trim() || _defaultManualName(type, date);
      const workout = { _sourceId: crypto.randomUUID(), source: 'manual', date, name, dayName: name,
        workoutType: type, duration: minutes ? Number(minutes) * 60 : null,
        distance: document.getElementById('local-workout-distance').value ? Number(document.getElementById('local-workout-distance').value) * 1000 : null,
        exercises, warmupSets: [], note: document.getElementById('local-workout-notes').value.trim() || null, _aiParsed: form.dataset.aiParsed === 'true' };
      await syncWorkoutsToCloud('manual', [workout]);
      manualWorkouts.push(workout); buildAllWorkouts(); closeLogWorkout();
      showDashboard(); switchTab('workouts');
    } catch (error) { document.getElementById('local-workout-error').textContent = error.message; }
    finally { save.disabled = false; }
  }
  window.BarbellisticsLocalUI = { setup, openWorkout, showError, exportBackup, clearWorkouts, updateDataSection, syncNavigation, applyAppearance, reloadSavedData };
})();
