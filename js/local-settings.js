// Desktop-only Settings behaviour, loaded by the desktop build only (see
// desktop/prepare.mjs). Preferences save as they change through the shared
// saveAllPreferences() batch; the hosted app keeps its Save Preferences button.
// Also owns the inline Strength Standards profile, backup recency and the
// offline signal. Saves only ever start from user input/change events, so
// fields filled in by code (including demo profiles) are never persisted.
(() => {
  const bridge = window.barbellisticsLocal;
  if (!bridge) return;
  const DEBOUNCE_MS = 400;
  const NUDGE_AFTER_WORKOUTS = 20;
  const STALE_BACKUP_DAYS = 30;
  const ui = () => window.BarbellisticsLocalUI;
  const reportError = message => ui()?.status?.(message, true);
  const svg = paths => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

  // ── Validation ────────────────────────────────────────────────
  const FIELDS = ['settings-sex', 'settings-age', 'settings-bodyweight', 'settings-bw-toggle', 'settings-mev', 'settings-mrv',
    'settings-goal-monthly', 'settings-goal-weekly', 'settings-1rm-formula', 'settings-hiit-label', 'settings-hybrid-tab'];
  const TYPED = new Set(['settings-age', 'settings-bodyweight', 'settings-mev', 'settings-mrv', 'settings-goal-monthly', 'settings-goal-weekly', 'settings-hiit-label']);
  const whole = (min, max, label) => value => {
    if (value === '') return null;
    const number = Number(value);
    return Number.isInteger(number) && number >= min && number <= max ? null : `${label} must be a whole number from ${min} to ${max}.`;
  };
  const RULES = {
    'settings-age': whole(10, 120, 'Age'),
    'settings-bodyweight': value => {
      if (value === '') return null;
      const [min, max] = dispUnit() === 'kg' ? [10, 450] : [20, 1000];
      const number = Number(value);
      return Number.isFinite(number) && number >= min && number <= max ? null : `Bodyweight must be from ${min} to ${max} ${dispUnit()}.`;
    },
    'settings-mev': whole(1, 50, 'MEV'),
    'settings-mrv': whole(1, 50, 'MRV'),
    'settings-goal-monthly': whole(1, 60, 'Monthly goal'),
    'settings-goal-weekly': whole(1, 14, 'Weekly goal'),
    'settings-hiit-label': value => value.trim().length > 100 ? 'Use 100 characters or fewer.' : null,
  };
  const field = id => document.getElementById(id);
  const editorField = id => document.querySelector(`#std-profile-editor [data-pref="${id}"]`);

  function validate(source) {
    const errors = new Map();
    for (const [id, rule] of Object.entries(RULES)) {
      const el = field(id);
      if (!el) continue;
      const message = el.validity?.badInput ? 'Enter a number.' : rule(el.value);
      if (message) errors.set(id, message);
    }
    if (!errors.has('settings-mev') && !errors.has('settings-mrv')) {
      const mev = Number(field('settings-mev')?.value || 10), mrv = Number(field('settings-mrv')?.value || 20);
      if (mev > mrv) {
        const target = source === 'settings-mev' ? 'settings-mev' : 'settings-mrv';
        errors.set(target, target === 'settings-mev' ? `MEV can't be above your MRV (${mrv}).` : `MRV can't be below your MEV (${mev}).`);
        errors.set(target === 'settings-mev' ? 'settings-mrv' : 'settings-mev', null); // Excluded from the save, no message.
      }
    }
    for (const id of Object.keys(RULES)) for (const el of [field(id), editorField(id)]) showFieldError(el, id, errors.get(id));
    return errors;
  }

  function showFieldError(el, id, message) {
    if (!el) return;
    const errorId = `${el.closest('#std-profile-editor') ? 'std-profile' : 'settings'}-${id}-error`;
    let note = document.getElementById(errorId);
    if (!message) {
      el.removeAttribute('aria-invalid');
      note?.remove();
      return;
    }
    if (!note) {
      note = document.createElement('p');
      note.id = errorId; note.className = 'desktop-field-error'; note.setAttribute('role', 'alert');
      (el.closest('.settings-field, .settings-section, .std-profile-fields > label') || el.parentElement).append(note);
    }
    note.textContent = message;
    el.setAttribute('aria-invalid', 'true');
    el.setAttribute('aria-describedby', errorId);
  }

  // ── Save indicator ────────────────────────────────────────────
  let indicator;
  let indicatorTimer;
  function indicate(state, anchor, message = '') {
    if (!indicator) {
      indicator = document.createElement('span');
      indicator.id = 'desktop-save-state'; indicator.className = 'desktop-save-state';
      indicator.setAttribute('role', 'status'); indicator.setAttribute('aria-live', 'polite');
    }
    const heading = anchor?.matches?.('h3, h4') ? anchor : anchor?.querySelector?.('h3, h4');
    if (heading && indicator.parentElement !== heading) heading.append(indicator);
    clearTimeout(indicatorTimer);
    indicator.dataset.state = state;
    indicator.textContent = state === 'saving' ? 'Saving…' : state === 'saved' ? 'Saved ✓' : message;
    if (state === 'saved') indicatorTimer = setTimeout(() => { indicator.textContent = ''; delete indicator.dataset.state; }, 2500);
  }
  const anchorFor = el => el?.closest('#std-profile-editor') || el?.closest('.settings-section') || document.querySelector('#settings-preferences .settings-section');

  // ── Auto-save ─────────────────────────────────────────────────
  let timer = null;
  let saving = false;
  let again = false;
  let lastSource = null;
  let lastAnchor = null;
  // Only fields the user edited are written, so values filled in by code are
  // never persisted. Versions keep edits made during an in-flight save dirty.
  const dirty = new Map();

  function schedule(source, anchor, delay) {
    lastSource = source; lastAnchor = anchor;
    dirty.set(source, (dirty.get(source) || 0) + 1);
    clearTimeout(timer);
    timer = delay ? setTimeout(flush, delay) : null;
    if (!delay) flush();
  }

  async function flush() {
    clearTimeout(timer); timer = null;
    if (saving) { again = true; return; }
    const errors = validate(lastSource);
    if (errors.has(lastSource)) {
      indicate('error', lastAnchor, 'Not saved — check the highlighted value');
      return;
    }
    const included = new Map([...dirty].filter(([id]) => !errors.has(id)));
    if (!included.size) return;
    saving = true;
    indicate('saving', lastAnchor);
    try {
      const result = await saveAllPreferences({ exclude: FIELDS.filter(id => !included.has(id)) });
      if (!result?.ok) throw new Error(result?.error || 'Could not save preferences.');
      for (const [id, version] of included) if (dirty.get(id) === version) dirty.delete(id);
      indicate('saved', lastAnchor);
      syncEditor();
    } catch (error) {
      const message = error?.message || String(error);
      indicate('error', lastAnchor, "Couldn't save");
      reportError(`Preferences were not saved: ${message}`);
    } finally {
      saving = false;
      if (again) { again = false; flush(); }
    }
  }

  function setupAutosave() {
    document.getElementById('prefs-save-bar')?.remove();
    const intro = document.querySelector('#settings-preferences .settings-section-heading p');
    if (intro) intro.textContent = 'Set up your profile, training targets, and how your dashboard looks. Changes save automatically.';
    for (const id of FIELDS) {
      const el = field(id);
      if (!el) continue;
      if (TYPED.has(id)) el.addEventListener('input', () => {
        // Clearing the label to retype it shouldn't snap back to the default mid-edit.
        if (id === 'settings-hiit-label' && !el.value.trim()) return;
        schedule(id, anchorFor(el), DEBOUNCE_MS);
      });
      el.addEventListener('change', () => {
        if (TYPED.has(id) && !dirty.has(id)) {
          // Already saved while typing; a cleared label shows the saved one again.
          if (id === 'settings-hiit-label' && !el.value.trim()) applyHiitLabel();
          return;
        }
        schedule(id, anchorFor(el), 0);
      });
    }
    // Weight unit buttons save immediately; report the result like other fields.
    saveUnitPref = async function (unit) {
      const anchor = anchorFor(field('unit-toggle'));
      indicate('saving', anchor);
      const result = await savePreferencesToCloud({ unit_pref: unit });
      if (!result?.ok) {
        indicate('error', anchor, "Couldn't save");
        reportError(`Weight unit was not saved: ${result?.error || 'Unknown error.'}`);
        return;
      }
      _prefs.unit_pref = unit;
      document.querySelectorAll('.unit-btn').forEach(b => b.classList.toggle('active', b.dataset.unit === unit));
      applyBodyweightDisplay();
      if (document.getElementById('dashboard').style.display !== 'none') refreshAllCharts();
      validate(null);
      syncEditor();
      indicate('saved', anchor);
    };
  }

  // ── Strength Standards inline profile ─────────────────────────
  let editor;
  let editButton;
  let editorOpen = false;
  const profileIncomplete = () => !_prefs.sex || !getBodyweightKg();

  function syncEditor() {
    if (!editor) return;
    const values = { 'settings-sex': _prefs.sex || '', 'settings-age': _prefs.age ?? '', 'settings-bodyweight': getBodyweightDisplay() || '' };
    for (const [id, value] of Object.entries(values)) {
      const el = editorField(id);
      const source = field(id);
      if (!el || el === document.activeElement) continue;
      // Keep a rejected value visible until it is corrected.
      el.value = source?.getAttribute('aria-invalid') === 'true' ? source.value : String(value);
    }
    editor.querySelector('[data-unit]').textContent = dispUnit();
  }

  function mountStandardsEditor() {
    const row = document.querySelector('#tab-standards .std-config-row');
    if (!row) return;
    const info = row.querySelector('.std-info');
    info.querySelector('a')?.remove(); // "Edit in Settings": editing now happens here.
    editButton = document.createElement('button');
    editButton.type = 'button'; editButton.className = 'std-profile-edit'; editButton.id = 'std-profile-edit';
    editButton.textContent = 'Edit'; editButton.setAttribute('aria-label', 'Edit sex, age and bodyweight');
    editButton.setAttribute('aria-controls', 'std-profile-editor'); editButton.setAttribute('aria-expanded', 'false');
    info.append(editButton);
    editor = document.createElement('section');
    editor.id = 'std-profile-editor'; editor.className = 'std-profile-editor'; editor.hidden = true;
    editor.setAttribute('aria-labelledby', 'std-profile-title');
    editor.innerHTML = `<div class="std-profile-head"><h4 id="std-profile-title">Your profile</h4>
        <p class="local-note">Standards are adjusted for sex, age and bodyweight. Age is optional. Changes save automatically and also update Settings.</p></div>
      <div class="std-profile-fields">
        <label>Sex<select data-pref="settings-sex"><option value="">Select…</option><option value="male">Male</option><option value="female">Female</option></select></label>
        <label>Age<input data-pref="settings-age" type="number" inputmode="numeric" min="10" max="120" step="1" placeholder="e.g. 28"></label>
        <label>Bodyweight<span class="std-profile-bw"><input data-pref="settings-bodyweight" type="number" inputmode="decimal" min="0" step="0.1" placeholder="e.g. 180"><span data-unit>lb</span></span></label>
      </div>`;
    row.after(editor);
    editButton.addEventListener('click', () => {
      editorOpen = editButton.getAttribute('aria-expanded') !== 'true';
      updateEditorVisibility();
      if (editorOpen) editor.querySelector('select').focus();
    });
    // A form kept open only because it had focus closes once focus leaves it.
    editor.addEventListener('focusout', event => {
      if (event.relatedTarget === editButton || editor.contains(event.relatedTarget)) return;
      setTimeout(updateEditorVisibility);
    });
    editor.querySelectorAll('[data-pref]').forEach(el => {
      const id = el.dataset.pref;
      // The Settings field is the single source the save reads; keep it in sync.
      const copy = () => { const target = field(id); if (target) target.value = el.value; };
      if (el.tagName === 'INPUT') el.addEventListener('input', () => { copy(); schedule(id, editor, DEBOUNCE_MS); });
      el.addEventListener('change', () => {
        if (el.tagName === 'INPUT' && !dirty.has(id)) return; // Already saved while typing.
        copy(); schedule(id, editor, 0);
      });
    });
    const render = renderStrengthStandards;
    renderStrengthStandards = function (fw) {
      render(fw);
      // Sample mode lends an in-memory demo profile during render (local-edition.js);
      // the real profile's gaps must not hide the sample comparison.
      if (!_usingSampleData && profileIncomplete()) {
        const container = document.getElementById('std-bars-container');
        if (container) container.innerHTML = '<div class="std-prompt">Add your sex and bodyweight above to see how your lifts compare.</div>';
      }
      updateEditorVisibility();
      syncEditor();
    };
  }

  function updateEditorVisibility() {
    if (!editor) return;
    // The real profile isn't edited from the sample view.
    const sample = _usingSampleData;
    const incomplete = !sample && profileIncomplete();
    // Completing the profile while typing keeps the form open instead of yanking focus.
    const visible = !sample && (incomplete || editorOpen || editor.contains(document.activeElement));
    editor.hidden = !visible;
    editButton.hidden = sample || incomplete;
    editButton.textContent = visible ? 'Done' : 'Edit';
    editButton.setAttribute('aria-expanded', String(visible));
  }

  // ── Backup recency ────────────────────────────────────────────
  let lastBackupAt = null;
  let backupStatusError = false;

  function relativeTime(date) {
    const seconds = Math.round((Date.now() - date.getTime()) / 1000);
    if (seconds < 60) return 'just now';
    const format = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
    if (seconds < 3600) return format.format(-Math.floor(seconds / 60), 'minute');
    if (seconds < 86400) return format.format(-Math.floor(seconds / 3600), 'hour');
    if (seconds < 7 * 86400) return format.format(-Math.floor(seconds / 86400), 'day');
    const sameYear = date.getFullYear() === new Date().getFullYear();
    return `on ${date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) })}`;
  }

  function renderBackupStatus() {
    const label = document.getElementById('desktop-last-backup');
    const detail = document.getElementById('desktop-backup-detail');
    const nudge = document.getElementById('desktop-backup-nudge');
    if (!label) return;
    const saved = _usingSampleData ? 0 : allWorkouts.length;
    let text;
    let warn = false;
    if (backupStatusError) text = 'Last backup unknown';
    else if (lastBackupAt) {
      text = `Last backup: ${relativeTime(lastBackupAt)}`;
      warn = saved > 0 && Date.now() - lastBackupAt.getTime() > STALE_BACKUP_DAYS * 86400000;
    } else {
      text = 'No backup saved yet';
      warn = saved >= NUDGE_AFTER_WORKOUTS;
    }
    label.textContent = text;
    label.title = lastBackupAt ? lastBackupAt.toLocaleString() : '';
    label.classList.toggle('desktop-backup-warn', warn);
    if (nudge) nudge.hidden = !warn;
    if (detail) detail.textContent = lastBackupAt
      ? `${text} (${lastBackupAt.toLocaleString()}). Automatic safety backups are also kept on this computer.`
      : 'No portable backup saved yet. Save one to another disk or cloud folder to protect against losing this computer.';
  }

  async function refreshBackupStatus() {
    try {
      const status = await bridge.getBackupStatus();
      const value = status?.lastManualBackupAt;
      lastBackupAt = typeof value === 'string' && Number.isFinite(Date.parse(value)) ? new Date(value) : null;
      backupStatusError = false;
    } catch (error) {
      console.error('Could not read backup status:', error);
      backupStatusError = true;
    }
    renderBackupStatus();
  }

  function backupSaved(result) {
    if (result?.canceled) return;
    const value = result?.lastManualBackupAt;
    lastBackupAt = typeof value === 'string' && Number.isFinite(Date.parse(value)) ? new Date(value) : new Date();
    backupStatusError = false;
    renderBackupStatus();
  }

  function runBackup() {
    Promise.resolve().then(() => ui().exportBackup()).catch(error => ui().showError(error));
  }

  function setupBackup() {
    const status = document.querySelector('.desktop-local-status > div');
    if (status) {
      status.insertAdjacentHTML('beforeend', '<span id="desktop-last-backup">Checking last backup…</span><button type="button" id="desktop-backup-nudge" class="desktop-backup-nudge" hidden>Back up now</button>');
      status.querySelector('#desktop-backup-nudge').addEventListener('click', runBackup);
    }
    const newWorkout = document.getElementById('desktop-new-workout');
    if (newWorkout) {
      const backup = document.createElement('button');
      backup.type = 'button'; backup.id = 'desktop-backup-button'; backup.className = 'desktop-icon-button desktop-backup-button';
      const shortcut = bridge.platform === 'darwin' ? '⇧⌘S' : 'Ctrl+Shift+S';
      backup.title = `Back up all workouts and preferences to a file (${shortcut})`;
      backup.setAttribute('aria-label', 'Back up your library');
      backup.innerHTML = `${svg('<rect x="3" y="4" width="18" height="5" rx="1.5"/><path d="M5 9v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9"/><path d="M12 12v5m-2.5-2.5L12 17l2.5-2.5"/>')}<span>Back up</span>`;
      backup.addEventListener('click', runBackup);
      const first = newWorkout.parentElement.querySelector('.desktop-icon-button');
      newWorkout.parentElement.insertBefore(backup, first || newWorkout);
    }
    const exportButton = document.getElementById('export-data-btn');
    exportButton?.closest('.settings-section')?.querySelector('p')?.insertAdjacentHTML('afterend', '<p id="desktop-backup-detail" class="local-note" role="status"></p>');
    const localUI = window.BarbellisticsLocalUI;
    const sync = localUI.syncNavigation;
    localUI.syncNavigation = (...args) => { sync(...args); renderBackupStatus(); };
    setInterval(renderBackupStatus, 60000);
    refreshBackupStatus();
  }

  // ── Offline signal ────────────────────────────────────────────
  function setupOffline() {
    const leading = document.querySelector('.desktop-toolbar-leading');
    if (!leading) return;
    const chip = document.createElement('span');
    chip.id = 'desktop-offline'; chip.className = 'desktop-offline-chip'; chip.setAttribute('role', 'status');
    chip.title = 'Offline — everything still works; syncs and AI need internet';
    chip.innerHTML = `${svg('<path d="M2 8.8a15 15 0 0 1 4.2-2.6M10 5.1A15 15 0 0 1 22 8.8M5 12.5a10 10 0 0 1 4-2.2M15.5 10.6A10 10 0 0 1 19 12.5M8.5 16a5 5 0 0 1 7 0M12 20h.01M3 3l18 18"/>')}<span>Offline</span><span class="desktop-offline-detail"> — everything still works; syncs and AI need internet</span>`;
    leading.append(chip);
    const update = () => { chip.hidden = navigator.onLine !== false; };
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    update();
  }

  // ── Settings tabs: Preferences first, and the default ─────────
  function orderSettingsTabs() {
    const preferences = document.querySelector('.settings-sidebar-item[data-section="preferences"]');
    const connections = document.querySelector('.settings-sidebar-item[data-section="sources"]');
    if (preferences && connections) connections.before(preferences);
  }

  function setup() {
    orderSettingsTabs();
    setupAutosave();
    mountStandardsEditor();
    setupBackup();
    setupOffline();
  }

  window.BarbellisticsLocalSettings = { setup, indicate, backupSaved, refreshBackupStatus };
})();
