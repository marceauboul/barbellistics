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

  function setup() {
    document.body.classList.add('local-edition');
    enhanceDesktopAccessibility();
    const loadPreferences = loadPreferencesFromCloud;
    loadPreferencesFromCloud = async function () {
      await loadPreferences();
      effortAnnotations = (await bridge.getPreferences()).effort_annotations || {};
    };
    // The shared score compares incompatible inputs. Keep its consumers empty in
    // the desktop edition and show the recorded signals in each workout instead.
    computeEffortScores = function (workouts) {
      for (const workout of workouts || []) {
        workout.effortScore = null;
        workout._rawEffort = null;
      }
    };
    const originalWorkoutCard = _buildWorkoutCard;
    _buildWorkoutCard = function (workout, index) {
      const annotations = _usingSampleData ? demoEffortAnnotations : effortAnnotations;
      const result = window.BarbellisticsLocalEffort.estimate(workout, allWorkouts, annotations);
      const badge = result.value === null ? '' : `<span class="local-effort-badge">${result.value * 10}/100 · ${result.source === 'reported' ? 'Your rating' : 'Estimated'}</span>`;
      return originalWorkoutCard(workout, index).replace('<span class="workout-chevron"', `${badge}<span class="workout-chevron"`);
    };
    const effortChart = document.getElementById('effortTrendChart')?.closest('.chart-card');
    if (effortChart) {
      effortChart.querySelector('h3').textContent = 'Session effort history';
      effortChart.querySelector('h3').insertAdjacentHTML('afterend', '<label class="local-effort-history-toggle"><input type="checkbox" id="local-effort-show-estimates"> Include estimates</label><p id="local-effort-history-summary" class="local-note"></p>');
      document.getElementById('local-effort-show-estimates').addEventListener('change', () => renderEffortTrend(getFilteredWorkouts()));
    }
    renderEffortTrend = function (filtered) {
      const helper = window.BarbellisticsLocalEffort;
      const annotations = _usingSampleData ? demoEffortAnnotations : effortAnnotations;
      const includeEstimates = !!document.getElementById('local-effort-show-estimates')?.checked;
      const points = [];
      let reported = 0, estimated = 0;
      for (const workout of filtered) {
        const saved = helper.annotation(workout, annotations);
        if (saved.rating === null && !includeEstimates) continue;
        const result = helper.estimate(workout, allWorkouts, annotations);
        if (result.value === null) continue;
        if (result.source === 'reported') reported++; else estimated++;
        points.push({ date:localDateStr(workout.date), score:result.value * 10, source:result.source });
      }
      const summary = document.getElementById('local-effort-history-summary');
      if (summary) summary.textContent = `${reported} rated${includeEstimates ? ` · ${estimated} estimated` : ''} · ${filtered.length - reported - estimated} not shown. Unrated workouts are not zero.`;
      const dates = [...new Set(points.map(p => p.date))].sort();
      upsertChart('effortTrend', { type:'scatter', data:{ labels:dates, datasets:[
        { label:'Your ratings', data:points.filter(p => p.source === 'reported').map(p => ({ x:p.date, y:p.score })), backgroundColor:BRAND.accent, pointRadius:4 },
        { label:'Estimates', data:points.filter(p => p.source === 'estimated').map(p => ({ x:p.date, y:p.score })), backgroundColor:'#6f85a0', pointRadius:4 },
      ] }, options:{ responsive:true, maintainAspectRatio:false, plugins:{ legend:{ display:true, labels:{ color:cv('--muted') } } }, scales:{ x:{ type:'category', ticks:{ color:cv('--muted'), maxTicksLimit:12 } }, y:{ min:0, max:100, ticks:{ color:cv('--muted'), stepSize:25 } } } } });
    };
    _buildEffortCard = function (workout) {
      if (!workout) return '';
      const helper = window.BarbellisticsLocalEffort;
      const annotations = _usingSampleData ? demoEffortAnnotations : effortAnnotations;
      const saved = helper.annotation(workout, annotations);
      const result = helper.estimate(workout, allWorkouts, annotations);
      const observation = helper.summarize(workout, allWorkouts);
      const labels = { cardio:'Cardio / endurance', strength:'Strength', mixed:'Mixed / CrossFit', skill:'Skill / mobility', other:'Other' };
      const options = [['auto', `Automatic (${labels[helper.automaticFocus(workout)]})`], ...Object.entries(labels)].map(([id, label]) => `<option value="${id}"${saved.focus === id ? ' selected' : ''}>${label}</option>`).join('');
      const scores = ['<option value="">Not rated</option>', ...Array.from({ length:11 }, (_, n) => `<option value="${n}"${saved.rating === n ? ' selected' : ''}>${n}/10 (${n * 10}/100)</option>`)].join('');
      const lines = [];
      if (observation.hr !== null) lines.push(`Average heart rate: <strong>${Math.round(observation.hr)} bpm</strong>`);
      if (observation.median !== null) lines.push(`Your median for the same activity: <strong>${Math.round(observation.median)} bpm</strong> across ${observation.peerCount} recorded workouts, including this one.`);
      else if (observation.hr !== null) lines.push('A comparison needs at least 5 workouts of the same specific activity with recorded heart rate.');
      if (observation.rpe !== null) lines.push(`Average recorded set RPE: <strong>${observation.rpe.toFixed(1)} / 10</strong> (${observation.ratedSets} of ${observation.totalSets} sets rated). This is not a whole-workout rating.`);
      const minutes = Number(workout.duration || workout.movingTime) / 60;
      if (result.source === 'reported' && Number.isFinite(minutes) && minutes > 0) lines.push(`Session load: <strong>${Math.round(minutes * result.value)}</strong> (minutes × your rating; arbitrary units).`);
      const headline = result.value === null ? 'Not enough comparable ratings to estimate' : `${result.value * 10} / 100 · ${result.source === 'reported' ? 'Your rating' : 'Estimated'}`;
      const explanation = result.source === 'estimated' ? `Estimated from ${result.peerCount} comparable rated workouts; checked against ${result.tested} of those ratings. Similar ratings ranged ${result.range[0]}–${result.range[1]}/10; this is not a confidence interval. An estimate can be wrong.` : 'Rate the whole workout from 0 (rest) to 10 (maximal effort). The app estimates only when comparable ratings pass its internal check.';
      const confirm = result.source === 'estimated' ? `<button type="button" class="btn btn-secondary" id="local-effort-confirm" data-rating="${result.value}" data-focus="${saved.focus}">Confirm ${result.value}/10 estimate</button>` : '';
      const suggestion = saved.rating === null ? helper.noteSuggestion(workout) : null;
      const noteButton = suggestion === null ? '' : `<p>A note mentions session RPE ${suggestion}/10. Check the note before confirming. <button type="button" class="btn btn-secondary" id="local-effort-note" data-rating="${suggestion}">Confirm note rating</button></p>`;
      // Compact by default: one line under the workout content that opens to
      // the focus/rating controls and the explanation.
      const scored = result.value !== null;
      const action = !scored ? 'Rate' : result.source === 'reported' ? 'Edit' : 'Review';
      const meta = !scored
        ? (suggestion !== null ? `A note mentions session RPE ${suggestion}/10` : '')
        : result.source === 'estimated' ? `Similar ratings ${result.range[0]}–${result.range[1]}/10 · not confirmed`
        : (Number.isFinite(minutes) && minutes > 0 ? `Session load ${Math.round(minutes * result.value)}` : '');
      const summary = `<summary class="wd-effort-summary"><span class="wd-effort-summary-label">Session effort</span><span class="wd-effort-summary-value${scored ? ' is-scored' : ''}">${scored ? headline : 'Not rated'}</span>${meta ? `<span class="wd-effort-summary-meta">${meta}</span>` : ''}<span class="wd-effort-summary-action">${action}</span></summary>`;
      return `<details class="wd-effort-card wd-effort-compact" id="local-effort-panel">${summary}<div class="wd-effort-info wd-effort-body">${scored ? '' : `<p class="local-effort-headline">${headline}</p>`}<p>${explanation}</p><div class="local-effort-fields"><label>Workout focus<select id="local-effort-focus">${options}</select></label><label>Your whole-session rating<select id="local-effort-rating">${scores}</select></label><button type="button" class="btn btn-primary" id="local-effort-save">Save focus and rating</button>${confirm}</div>${noteButton}<p class="local-note">${lines.join('<br>')}</p><details class="wd-effort-formula"><summary>How it's calculated</summary><div class="wd-effort-formula-body">Your session rating is multiplied by 10 for the score. Estimates use the median of nearby confirmed ratings for the same focus and activity, using average heart rate for cardio or mixed sessions and recorded set RPE for matching strength exercises. The app requires at least eight rated comparisons and checks predictions against withheld ratings; the check is not a guarantee of accuracy.</div></details><p class="local-note">Heart rate and set ratings are context; the score does not measure recovery or predict injury. Changing a rating overrides the estimate.</p></div></details>`;
    };
    _buildEffortHeroStat = function (workout) {
      if (!workout) return '';
      const annotations = _usingSampleData ? demoEffortAnnotations : effortAnnotations;
      const result = window.BarbellisticsLocalEffort.estimate(workout, allWorkouts, annotations);
      if (result.value === null) return '';
      return `<div class="wd-hero-stat wd-hero-effort"><div class="wd-hs-val">${result.value * 10}</div><div class="wd-hs-lbl">Effort / 100</div><div class="wd-hs-sub">${result.source === 'reported' ? 'Your rating' : 'Estimated'}</div></div>`;
    };
    document.addEventListener('click', async event => {
      const buttonEl = event.target.closest('#local-effort-save, #local-effort-confirm, #local-effort-note');
      if (!buttonEl) return;
      const workout = _wlFiltered[_wdCurrentIdx];
      if (!workout) return;
      const key = window.BarbellisticsLocalEffort.recordKeys(workout)[0];
      if (!key) { showError(new Error('This workout has no stable recording ID.')); return; }
      const focus = document.getElementById('local-effort-focus').value;
      if (buttonEl.id === 'local-effort-confirm' && focus !== buttonEl.dataset.focus) { showError(new Error('Save the changed focus before confirming an estimate.')); return; }
      const raw = buttonEl.id !== 'local-effort-save' ? buttonEl.dataset.rating : document.getElementById('local-effort-rating').value;
      const current = _usingSampleData ? demoEffortAnnotations : effortAnnotations;
      const next = { ...current, [key]:{ focus, rating:raw === '' ? null : Number(raw) } };
      buttonEl.disabled = true;
      try {
        if (_usingSampleData) demoEffortAnnotations = next;
        else { await bridge.savePreferences({ effort_annotations:next }); effortAnnotations = next; }
        invalidateRenderCache();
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
    const crossfitIntro = document.querySelector('#tab-crossfit .analysis-intro');
    if (crossfitIntro) crossfitIntro.textContent = 'Track session frequency, duration and recorded heart rate. Open a workout to see its recorded effort signals.';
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
