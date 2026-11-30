// Runs only in the packaged desktop app. Shared charts and calculations remain
// in app.js; this file owns the local onboarding, backup and manual-entry UI.
(() => {
  const bridge = window.barbellisticsLocal;
  if (!bridge) return;
  const sources = ['liftosaur', 'hevy', 'strong', 'strava', 'manual'];
  let restoreToken = null;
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
      await Promise.all(sources.map(source => loadWorkoutsFromCloud(source)));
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
    const groups = { liftosaur: workouts, hevy: hevyWorkouts, strong: strongWorkouts, strava: stravaActivities, manual: manualWorkouts };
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

  function setup() {
    document.body.classList.add('local-edition');
    _usingSampleData = false; // Demo never replaces saved data or resumes after restart.
    localStorage.removeItem('barbellistics_sample_data');
    const badge = document.createElement('span'); badge.className = 'local-badge'; badge.textContent = 'LOCAL · FREE';
    document.querySelector('#app-header').append(badge);
    const logo = document.querySelector('#app-header .logo');
    logo.removeAttribute('href');
    logo.addEventListener('click', () => {
      if (allWorkouts.length) { showDashboard(); switchTab('overview'); }
      else { document.getElementById('dashboard').style.display = 'none'; document.getElementById('import-section').style.display = ''; }
    });
    document.querySelectorAll('[data-premium]').forEach(el => el.classList.remove('premium-locked'));
    const welcome = document.querySelector('.landing-sub');
    welcome.textContent = 'Your workout history, on your computer. Import a file or log a workout. All analytics are free and work offline.';
    document.querySelector('.landing-tagline').textContent = 'Your training. Your data. Your computer.';
    document.querySelector('.landing-ctas').replaceChildren(
      button('Import my history', showSources, true), button('Log a workout', openWorkout), button('Try sample data', loadSampleData));
    const account = document.getElementById('settings-user-email').closest('.settings-section');
    account.innerHTML = '<h3>Local profile</h3><p class="local-note">Workouts and preferences are saved on this computer. No account or subscription is required.</p>';
    const data = document.getElementById('settings-data');
    data.querySelector('.settings-section > p').textContent = 'Workouts are stored on this computer. Clearing data here does not affect the original source.';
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
      <p class="local-note">Live Hevy, Liftosaur and Strava connections, AI parsing, cloud sync and email are outside this first local edition. Existing Hevy and Strava history can be imported from a Barbellistics export.</p>
      <div id="local-restore-preview"></div><div id="local-status" class="local-status" role="status"></div>`;
    document.getElementById('settings-sources').prepend(card);
    document.getElementById('local-import-actions').append(button('Import Liftosaur file', () => importFile('liftosaur'), true),
      button('Import Strong CSV', () => importFile('strong')), button('Import Barbellistics export', previewRestore), button('Log a workout', openWorkout));
    const demoClear = document.querySelector('#sample-data-banner button');
    if (demoClear) { demoClear.removeAttribute('onclick'); demoClear.textContent = 'Return to my data'; demoClear.onclick = () => window.location.reload(); }
    document.querySelector('#clear-demo-data-btn')?.addEventListener('click', event => {
      event.stopImmediatePropagation(); window.location.reload();
    }, true);
  }

  function openWorkout() {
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
    overlay.querySelector('.log-sheet-close').onclick = closeLogWorkout;
    overlay.onclick = event => { if (event.target === overlay) closeLogWorkout(); };
    document.getElementById('local-add-exercise').onclick = addExercise;
    const form = document.getElementById('local-workout-form');
    form.addEventListener('submit', event => { event.preventDefault(); saveWorkout(form); });
    addExercise(); document.getElementById('local-workout-name').focus();
  }
  function addExercise() {
    const row = document.createElement('div'); row.className = 'local-exercise';
    row.innerHTML = `<label>Exercise<input data-field="name" maxlength="200" placeholder="e.g. Back Squat"></label>
      <label>Sets<input data-field="sets" type="number" min="1" max="100" value="3" required></label>
      <label>Reps<input data-field="reps" type="number" min="1" max="1000" value="5" required></label>
      <label>Weight (${dispUnit()})<input data-field="weight" type="number" min="0" max="10000" step="0.1" value="0" required></label>
      <label>RPE (optional)<input data-field="rpe" type="number" min="1" max="10" step="0.5"></label>`;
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
        const mg = getMuscleGroup(name, null);
        const sets = Array.from({ length: Number(value('sets')) }, () => ({ reps: Number(value('reps')), weight: Number(value('weight')),
          unit: dispUnit(), rpe: value('rpe') ? Number(value('rpe')) : null, amrap: false }));
        const existing = exercises.find(ex => ex.name === name);
        if (existing) existing.sets.push(...sets);
        else exercises.push({ name, equipment: null, muscleGroup: mg.primary, secondaryMuscleGroups: mg.secondaryGroups, sets, warmupSets: [], targetSets: [], note: null });
      }
      const minutes = document.getElementById('local-workout-duration').value;
      if (!exercises.length && (type === 'weightlifting' || !minutes || Number(minutes) <= 0)) throw new Error('Add an exercise, or enter a duration for cardio / HIIT.');
      const date = new Date(document.getElementById('local-workout-date').value + 'T12:00:00');
      const name = document.getElementById('local-workout-name').value.trim() || _defaultManualName(type, date);
      const workout = { _sourceId: crypto.randomUUID(), source: 'manual', date, name, dayName: name,
        workoutType: type, duration: minutes ? Number(minutes) * 60 : null,
        distance: document.getElementById('local-workout-distance').value ? Number(document.getElementById('local-workout-distance').value) * 1000 : null,
        exercises, warmupSets: [], note: document.getElementById('local-workout-notes').value.trim() || null, _aiParsed: false };
      await syncWorkoutsToCloud('manual', [workout]);
      manualWorkouts.push(workout); buildAllWorkouts(); closeLogWorkout();
      showDashboard(); switchTab('workouts');
    } catch (error) { document.getElementById('local-workout-error').textContent = error.message; }
    finally { save.disabled = false; }
  }
  window.BarbellisticsLocalUI = { setup, openWorkout, showError, exportBackup, clearWorkouts, updateDataSection };
})();
