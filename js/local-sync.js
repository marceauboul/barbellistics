// Desktop-only sync coordinator: one place that downloads connected apps, saves them,
// reloads the library once, and tells every view (Overview, toolbar, Settings) what happened.
// The desktop process decides whether an automatic sync is due and enforces provider limits;
// this page only asks. Provider keys never reach this file.
(() => {
  const bridge = window.barbellisticsLocal;
  if (!bridge) return;
  const NAMES = { hevy:'Hevy', liftosaur:'Liftosaur', strava:'Strava', garmin:'Garmin' };
  const AUTO_CHECK_EVERY = 10 * 60 * 1000; // Cheap: the desktop process skips sources that are not due.
  const STARTUP_DELAY = 4000;
  const listeners = new Set();
  const runs = new Map(); // provider -> { promise, mode }
  let statuses = [];
  let autoEnabled = true;
  let pendingReload = false;
  let lastRun = null; // { manual, finishedAt, failed:[names] } for this app session only
  let poll = null, commits = Promise.resolve(), started = false, loaded = false;

  const plainMessage = error => String(error?.message || error || 'Sync failed.')
    .replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '');
  const isCanceled = error => /canceled/i.test(plainMessage(error));

  function snapshot() {
    return { loaded, statuses, running:[...runs.keys()], pendingReload, autoEnabled, lastRun,
      connected: statuses.filter(s => s.connected) };
  }
  function emit() {
    const value = snapshot();
    for (const listener of listeners) {
      try { listener(value); } catch (error) { console.error('Sync view failed to update:', error); }
    }
  }
  function subscribe(listener) { listeners.add(listener); listener(snapshot()); return () => listeners.delete(listener); }

  async function refresh() {
    try { statuses = await bridge.getProviderStatus(); loaded = true; }
    catch (error) { console.error('Could not read sync status:', error); }
    emit();
    return statuses;
  }
  // Progress text comes from the desktop process while a download runs.
  function startPolling() {
    if (poll) return;
    poll = setInterval(() => { if (runs.size) refresh(); }, 1000);
  }
  function stopPollingIfIdle() { if (!runs.size && poll) { clearInterval(poll); poll = null; } }

  function parse(name, records) {
    if (name === 'hevy') return parseHevyWorkouts(records);
    if (name === 'liftosaur') return records.map(record => {
      const parsed = parseLiftoHistory(record.text);
      if (parsed.length !== 1) throw new Error('A Liftosaur workout could not be read. Nothing was imported.');
      return { ...parsed[0], _providerId:String(record.id) };
    });
    return records;
  }

  // A sheet or detail view that is open keeps its data; the library reloads when it closes.
  const blockingOverlay = () => document.querySelector('.log-overlay.open, #wd-overlay.open');
  async function reloadLibrary() {
    if (blockingOverlay()) {
      pendingReload = true; emit();
      const wait = setInterval(() => {
        if (blockingOverlay()) return;
        clearInterval(wait);
        reloadLibrary().catch(window.BarbellisticsLocalUI.showError);
      }, 1500);
      return;
    }
    pendingReload = false;
    await window.BarbellisticsLocalUI.reloadSavedData({ keepView:true });
    emit();
  }

  // Downloads run in parallel; parsing and saving are one provider at a time.
  function syncProvider(name, mode = 'manual') {
    if (!Object.hasOwn(NAMES, name)) return Promise.reject(new Error('Unknown workout provider.'));
    if (runs.has(name)) return runs.get(name).promise; // Join the sync already running.
    const promise = (async () => {
      const prepared = await bridge.prepareProviderSync(name, mode);
      if (prepared?.skipped) return { skipped:true };
      const save = async () => bridge.commitProviderSync(name, prepared.ticket, parse(name, prepared.records));
      const result = commits.then(save, save);
      commits = result.catch(() => {});
      return result;
    })();
    runs.set(name, { promise, mode });
    startPolling(); refresh();
    return promise.finally(() => { runs.delete(name); stopPollingIfIdle(); });
  }

  async function syncAll(mode = 'manual', names = null) {
    if (_usingSampleData) throw new Error('Return to your data before syncing.');
    await refresh();
    const targets = (names || statuses.filter(s => s.connected).map(s => s.provider));
    if (!targets.length) return { results:{}, changed:false };
    const settled = await Promise.allSettled(targets.map(name => syncProvider(name, mode)));
    const results = {}; let changed = false; const failed = [];
    settled.forEach((outcome, index) => {
      const name = targets[index];
      if (outcome.status === 'fulfilled') {
        results[name] = outcome.value;
        if (outcome.value?.added || outcome.value?.updated) changed = true;
      } else if (!isCanceled(outcome.reason) && !/busy/i.test(plainMessage(outcome.reason))) {
        results[name] = { error:plainMessage(outcome.reason) }; failed.push(name);
      }
    });
    if (Object.values(results).some(r => !r.skipped)) lastRun = { manual:mode !== 'auto', finishedAt:new Date().toISOString(), failed };
    if (changed) await reloadLibrary();
    await refresh();
    if (mode !== 'auto' && !names) announce(results); // Settings cards report their own provider.
    return { results, changed };
  }

  function announce(results) {
    const done = Object.entries(results).filter(([, r]) => !r.skipped && !r.error);
    const failed = Object.entries(results).filter(([, r]) => r.error);
    const added = done.reduce((sum, [, r]) => sum + (r.added || 0), 0);
    const updated = done.reduce((sum, [, r]) => sum + (r.updated || 0), 0);
    if (failed.length) {
      window.BarbellisticsLocalUI.status(`${failed.map(([n]) => NAMES[n]).join(' and ')} could not sync: ${failed[0][1].error}`, true);
    } else if (done.length) {
      window.BarbellisticsLocalUI.status(added
        ? `Sync complete: ${added.toLocaleString()} new ${added === 1 ? 'workout' : 'workouts'}${updated ? `, ${updated.toLocaleString()} updated` : ''}.`
        : updated ? `Sync complete: ${updated.toLocaleString()} ${updated === 1 ? 'workout' : 'workouts'} updated, nothing new.` : 'Sync complete: you are up to date.');
    }
  }

  async function cancelAll() {
    await Promise.all([...runs.keys()].map(name => bridge.cancelProvider(name).catch(error => console.error(`Could not cancel ${name}:`, error))));
    await refresh();
  }

  async function maybeAutoSync() {
    if (!autoEnabled || _usingSampleData || !_historyFullyLoaded || runs.size) return;
    try { await syncAll('auto'); }
    catch (error) { console.error('Automatic sync failed:', error); } // Shown in the Overview strip, never as a pop-up.
  }

  async function setAutoEnabled(value) {
    autoEnabled = value !== false;
    await bridge.savePreferences({ auto_sync:autoEnabled });
    emit();
    if (autoEnabled) maybeAutoSync();
  }

  async function start() {
    if (started) return; started = true;
    try { autoEnabled = (await bridge.getPreferences()).auto_sync !== false; }
    catch (error) { console.error('Could not read the automatic sync preference:', error); }
    await refresh();
    // Wait for the first paint of the library, then catch up on anything that went stale.
    const ready = setInterval(() => {
      if (!_historyFullyLoaded) return;
      clearInterval(ready);
      setTimeout(maybeAutoSync, STARTUP_DELAY);
    }, 500);
    setInterval(maybeAutoSync, AUTO_CHECK_EVERY);
    // Coming back to the app (or waking the computer) is when new workouts usually exist.
    let focused = true;
    bridge.onWindowState(state => {
      if (state.focused && !focused) maybeAutoSync();
      focused = !!state.focused;
    });
    // Relative times ("4 min ago") stay honest while the app sits open.
    setInterval(emit, 30000);
  }

  window.BarbellisticsLocalSync = { NAMES, start, refresh, subscribe, snapshot, syncAll, syncProvider, cancelAll,
    setAutoEnabled, plainMessage, isCanceled };
})();
