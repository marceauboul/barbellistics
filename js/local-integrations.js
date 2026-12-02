// Desktop-only setup and sync UI. Provider passwords are never requested.
(() => {
  const bridge = window.barbellisticsLocal;
  if (!bridge) return;
  const names = { hevy:'Hevy', liftosaur:'Liftosaur', strava:'Strava', garmin:'Garmin' };
  let garmin = [];
  const generations = new Map();
  const busy = new Set();
  const operations = new Map();
  async function load() { garmin = hydrateSavedWorkouts(await bridge.loadWorkouts('garmin')); }
  function rows() { return _usingSampleData ? [] : garmin; }
  function remove(id) { garmin = garmin.filter(row => String(row.id) !== String(id)); }
  function updateSourceFilters(workouts) {
    const row = document.getElementById('source-filter-inline');
    const present = new Set(workouts.flatMap(w => w._sources || [w.source]));
    row.style.display = present.size >= 2 ? '' : 'none';
    for (const name of ['liftosaur','hevy','strong','strava','manual','garmin']) {
      let button = document.getElementById(`src-btn-${name}`);
      if (!button) {
        button = document.createElement('button'); button.id = `src-btn-${name}`; button.type = 'button';
        button.className = 'segmented-item'; button.setAttribute('role', 'tab');
        button.textContent = names[name] || name; button.onclick = () => setWorkoutSourceFilter(name, button); row.append(button);
      }
      button.style.display = present.has(name) ? '' : 'none';
    }
  }
  function message(name, text, error = false) {
    const el = document.getElementById(`local-${name}-message`);
    el.textContent = text; el.classList.toggle('local-error', error);
    el.setAttribute('role', error ? 'alert' : 'status');
  }
  async function refreshStatus() {
    const statuses = await bridge.getProviderStatus();
    for (const state of statuses) {
      const card = document.getElementById(`local-provider-${state.provider}`);
      if (!card) continue;
      const active = busy.has(state.provider) || !!state.busy;
      const badge = card.querySelector('[data-status]');
      badge.textContent = active ? (operations.get(state.provider) === 'connecting' ? 'Connecting…' : 'Syncing…')
        : state.error ? 'Needs attention' : state.connected ? (state.lastSync ? 'Synced' : 'Connected · not synced') : 'Not connected';
      badge.dataset.state = active ? 'syncing' : state.error ? 'error' : state.connected ? (state.lastSync ? 'synced' : 'saved') : 'disconnected';
      badge.classList.toggle('connected', state.connected && !!state.lastSync && !state.error && !active);
      card.setAttribute('aria-busy', String(active));
      // Indicate that protected storage contains a key without reading it back.
      card.querySelectorAll('input[type="password"]').forEach(field => {
        field.placeholder = state.connected ? '••••••••••••' : 'Enter your key';
        field.disabled = active || _usingSampleData;
      });
      card.querySelector('[data-saved-key]').hidden = !state.connected;
      card.querySelector('[data-sync]').disabled = !state.connected || active || _usingSampleData;
      card.querySelector('[data-connect]').disabled = active || _usingSampleData;
      card.querySelector('[data-disconnect]').hidden = !state.connected;
      card.querySelector('[data-disconnect]').disabled = active;
      card.querySelector('[data-cancel]').hidden = !active;
      card.querySelector('[data-last-sync]').textContent = state.lastSync ? `Last successful sync: ${new Date(state.lastSync).toLocaleString()}` : 'Not synced yet';
      if (state.error) message(state.provider, state.error, true);
      else if (state.progress) message(state.provider, state.progress);
    }
  }
  function action(label, handler, attribute) {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'btn btn-secondary'; button.textContent = label;
    if (attribute) button.setAttribute(attribute, '');
    button.onclick = () => Promise.resolve().then(handler).catch(window.BarbellisticsLocalUI.showError);
    return button;
  }
  async function run(name, operation, kind = 'connecting') {
    if (busy.has(name)) return;
    if (_usingSampleData) { message(name, 'Return to your data before connecting or syncing.', true); return; }
    busy.add(name); operations.set(name, kind);
    const generation = (generations.get(name) || 0) + 1; generations.set(name, generation);
    let polling = false;
    const poll = setInterval(async () => {
      if (polling) return; polling = true;
      try { await refreshStatus(); } catch { /* The operation reports failures. */ }
      finally { polling = false; }
    }, 1500);
    try {
      message(name, 'Connecting…'); await refreshStatus();
      await operation(() => generations.get(name) === generation && !_usingSampleData);
    } catch (error) { await bridge.cancelProvider(name).catch(() => {}); message(name, error.message, true); }
    finally { busy.delete(name); operations.delete(name); clearInterval(poll); await refreshStatus().catch(window.BarbellisticsLocalUI.showError); }
  }
  async function connect(name) {
    const card = document.getElementById(`local-provider-${name}`);
    const input = {};
    card.querySelectorAll('[data-credential]').forEach(field => { input[field.dataset.credential] = field.value.trim(); if (field.type === 'password') field.value = ''; });
    await run(name, async current => {
      await bridge.connectProvider(name, input);
      if (current()) message(name, 'Connected. Choose Sync workouts to download your history.');
    });
  }
  async function sync(name) {
    await run(name, async current => {
      message(name, 'Downloading workout history…');
      const { ticket, records } = await bridge.prepareProviderSync(name);
      if (!current()) { await bridge.cancelProvider(name); return; }
      let workouts;
      if (name === 'hevy') {
        workouts = parseHevyWorkouts(records);
      } else if (name === 'liftosaur') {
        workouts = records.map(record => {
          const parsed = parseLiftoHistory(record.text);
          if (parsed.length !== 1) throw new Error('A Liftosaur workout could not be read. Nothing was imported.');
          return { ...parsed[0], _providerId:String(record.id) };
        });
      } else workouts = records;
      if (!current()) { await bridge.cancelProvider(name); return; }
      const result = await bridge.commitProviderSync(name, ticket, workouts);
      await window.BarbellisticsLocalUI.reloadSavedData();
      message(name, result.warning || `Synced ${result.count.toLocaleString()} workout${result.count === 1 ? '' : 's'}. Matching source IDs were updated.`);
    }, 'syncing');
  }
  async function cancel(name) {
    generations.set(name, (generations.get(name) || 0) + 1);
    await bridge.cancelProvider(name); message(name, 'Canceled. Saved workouts remain.');
  }
  async function disconnect(name) {
    generations.set(name, (generations.get(name) || 0) + 1);
    await bridge.removeProvider(name); await refreshStatus();
    message(name, 'Disconnected. Saved credentials removed; imported workouts remain. Revoke access at the provider too if desired.');
  }
  function setup() {
    const section = document.createElement('section'); section.id = 'local-connections'; section.className = 'settings-section';
    section.innerHTML = '<h3>Connected apps</h3><p class="local-note">Bring your history together. Sync reads your workouts and saves them on this computer. Nothing is written back to a provider. Keys stay in protected storage and are excluded from backups.</p><div class="local-provider-grid"></div>';
    const descriptions = {
      hevy:'Requires Hevy Pro. Create a personal API key on the Hevy developer page, then paste it here.',
      liftosaur:'Requires Liftosaur Premium. Open Liftosaur → Settings → API Keys → Create API Key.',
      strava:'One-time advanced setup: create your own Strava API application. Set Website to https://www.barbellistics.com and Authorization Callback Domain to 127.0.0.1. Paste its Client ID and Client Secret below, then authorize in your browser.',
      garmin:'Create a Garmin Connect Personal API key for your own data. Activity summaries include duration, distance, heart rate and calories when recorded. Sleep, HRV and recovery are not imported.',
    };
    for (const [name, label] of Object.entries(names)) {
      const card = document.createElement('article'); card.id = `local-provider-${name}`; card.className = 'local-provider-card';
      card.innerHTML = `<div class="local-provider-heading"><h4>${label}</h4><span data-status class="source-status-pill" role="status">Not connected</span></div><p class="local-note"></p><p data-saved-key class="local-note" hidden>Key saved securely. Enter a new key below only to replace it.</p><form class="local-provider-form" autocomplete="off"><div class="local-form"></div><div class="local-tools"></div></form><p data-last-sync class="local-note">Not synced yet</p><p id="local-${name}-message" class="local-provider-message" role="status" aria-live="polite"></p>`;
      card.querySelector('p').textContent = descriptions[name];
      if (name === 'strava') {
        // Same OAuth flow; the setup is presented as plain numbered steps.
        const intro = card.querySelector('p');
        const tag = document.createElement('span'); tag.className = 'local-provider-tag'; tag.textContent = 'Advanced · about 10 minutes';
        intro.replaceChildren(tag, 'Strava needs your own free API application. You do this once, with no coding.');
        const steps = document.createElement('ol'); steps.className = 'local-provider-steps';
        for (const text of [
          'Choose Setup help to open Strava’s My API Application page, and sign in.',
          'Create an application. Any name works, for example “My Barbellistics”. Set Website to https://www.barbellistics.com and Authorization Callback Domain to 127.0.0.1.',
          'Copy the Client ID and Client Secret from that page into the fields below.',
          'Choose Connect in browser and approve access. Back here, choose Sync workouts.',
        ]) { const item = document.createElement('li'); item.textContent = text; steps.append(item); }
        intro.after(steps);
      }
      const fields = name === 'strava' ? [['clientId','Client ID','text'],['clientSecret','Client Secret','password']] : [['key','Personal API key','password']];
      for (const [key, title, type] of fields) {
        const field = document.createElement('label'); field.textContent = title;
        const input = document.createElement('input'); input.type = type; input.dataset.credential = key;
        input.autocomplete = 'off'; input.spellcheck = false; input.maxLength = 8192; input.required = true;
        if (key === 'clientId') input.inputMode = 'numeric';
        field.append(input); card.querySelector('.local-form').append(field);
      }
      if (name === 'garmin') {
        const label = document.createElement('label'); label.textContent = 'Garmin account region';
        const select = document.createElement('select'); select.dataset.credential = 'region';
        select.innerHTML = '<option value="global">Global</option><option value="china">China</option>'; label.append(select); card.querySelector('.local-form').append(label);
      }
      const tools = card.querySelector('.local-tools');
      const connectButton = action(name === 'strava' ? 'Connect in browser' : 'Save and test key', () => {}, 'data-connect');
      connectButton.type = 'submit'; connectButton.onclick = null;
      tools.append(connectButton, action('Sync workouts', () => sync(name), 'data-sync'), action('Cancel', () => cancel(name), 'data-cancel'),
        action('Disconnect', () => disconnect(name), 'data-disconnect'), action('Setup help', () => bridge.openProviderHelp(name)));
      card.querySelector('form').onsubmit = event => { event.preventDefault(); connect(name).catch(window.BarbellisticsLocalUI.showError); };
      section.querySelector('.local-provider-grid').append(card);
    }
    section.append(action('Strong export instructions', () => bridge.openProviderHelp('strong')));
    const strong = document.createElement('p'); strong.className = 'local-note';
    strong.textContent = 'Strong uses CSV export: Settings → Export Strong Data (iOS), or Export Data (Android). Import below, choosing the weight unit in your export. Import it again to update your history; Strong has no connected sync here.';
    section.append(strong);
    document.getElementById('settings-sources').prepend(section);
    refreshStatus().catch(window.BarbellisticsLocalUI.showError);
  }
  window.BarbellisticsLocalIntegrations = { setup, load, rows, remove, refreshStatus, updateSourceFilters };
})();
