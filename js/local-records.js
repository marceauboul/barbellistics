// Logged-set records are independent of 1RM formulas and toolbar date filters.
// Pure functions are also used by the headless tests. No storage or network I/O.
(() => {
  function unitOf(unit) {
    const normalized = String(unit || '').toLowerCase().replace(/s$/, '');
    return normalized === 'lb' || normalized === 'kg' ? normalized : null;
  }
  const keyOf = exercise => window.BarbellisticsExerciseAliases?.keyFor(exercise)
    ?? (exercise.equipment ? `${exercise.name}, ${exercise.equipment}` : exercise.name);
  const kgOf = (weight, unit) => unit === 'lb' ? weight / 2.20462 : weight;
  const weightIn = (record, unit) => unit === 'lb' ? record.kg * 2.20462 : record.kg;
  // Rounding an equivalent lb/kg entry to two decimal places can move it by up to 0.005 kg.
  const LOAD_TOLERANCE_KG = 0.005;
  const sameLoad = (a, b) => Math.abs(a - b) <= LOAD_TOLERANCE_KG;
  function calendarDay(date) {
    return new Date(+date - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }
  function collect(workouts, { now = Date.now(), days = 0 } = {}) {
    const result = [];
    const end = Number(now), start = days ? end - days * 86400000 : -Infinity;
    const today = calendarDay(new Date(end));
    for (const workout of workouts || []) {
      if (workout.date == null) continue;
      const date = new Date(workout.date), time = date.getTime();
      if (!Number.isFinite(time) || time < start) continue;
      const day = workout._calendarDay || calendarDay(date);
      if (day > today || (time > end && workout.timePrecision !== 'day')) continue;
      for (const exercise of workout.exercises || []) for (const set of exercise.sets || []) {
        if (!exercise.name || /assisted/i.test(exercise.exerciseType || exercise.type || exercise.name)) continue;
        const weight = Number(set.weight), reps = Number(set.reps), unit = unitOf(set.unit);
        if (!unit || !Number.isFinite(weight) || weight <= 0 || !Number.isInteger(reps) || reps <= 0) continue;
        if (set.isCompleted === false || set.type === 'warmup' || set.set_type === 'warmup') continue;
        result.push({ key:keyOf(exercise), kg:kgOf(weight, unit), reps, weight, unit, date, day, workout });
      }
    }
    return result.sort((a, b) => a.date - b.date);
  }
  // Keep the first achievement on ties, rather than presenting a repeat as a new PR.
  function bestForReps(records, reps) {
    return records.filter(r => r.reps === reps).reduce((best, r) => !best || r.kg > best.kg + LOAD_TOLERANCE_KG ? r : best, null);
  }
  function bestAtWeight(records, kg) {
    return records.filter(r => sameLoad(r.kg, kg)).reduce((best, r) => !best || r.reps > best.reps ? r : best, null);
  }
  function loads(records) {
    const result = [];
    for (const r of records) if (!result.some(kg => sameLoad(kg, r.kg))) result.push(r.kg);
    return result.sort((a, b) => a - b);
  }
  function improvements(workout, history, { now = Date.now() } = {}) {
    const today = calendarDay(new Date(now));
    const sets = collect([workout], { now }).filter(record => record.day === today);
    if (!sets.length) return [];
    const matches = new Map(sets.map(record => [record.key, []]));
    for (const record of collect(history, { now })) matches.get(record.key)?.push(record);

    const achievements = new Map();
    for (const [key, previous] of matches) {
      const earlier = previous.filter(record => record.day < today);
      if (!earlier.length) continue;
      const current = sets.filter(record => record.key === key);
      for (const reps of new Set(current.map(record => record.reps))) {
        const best = bestForReps(current, reps);
        const prior = bestForReps(previous, reps);
        if (prior && best.kg > prior.kg + LOAD_TOLERANCE_KG && bestForReps(earlier, reps)) achievements.set(best, prior);
      }
      for (const kg of loads(current)) {
        const best = bestAtWeight(current, kg);
        const prior = bestAtWeight(previous, kg);
        if (prior && best.reps > prior.reps && bestAtWeight(earlier, kg) && !achievements.has(best)) achievements.set(best, prior);
      }
    }
    return [...achievements].map(([record, prior]) => ({ record, prior }));
  }
  window.BarbellisticsLocalRecords = { collect, bestForReps, bestAtWeight, loads, weightIn, improvements };
  if (!window.barbellisticsLocal) return;

  let selectedExercise = '', selectedReps = null, selectedLoad = null, days = 0;
  let visibleRecords = [];
  let previousWorkoutList = null;
  const originalCloseDetail = closeWorkoutDetail;
  closeWorkoutDetail = function(...args) {
    const result = originalCloseDetail(...args);
    if (previousWorkoutList) { _wlFiltered = previousWorkoutList; previousWorkoutList = null; }
    return result;
  };
  const pretty = value => Number(value.toFixed(2)).toLocaleString();
  const weightText = record => `${pretty(weightIn(record, dispUnit()))} ${dispUnit()}`;
  let cabinet;
  function mount() {
    if (cabinet?.isConnected) return;
    cabinet = document.createElement('section');
    cabinet.id = 'local-records-cabinet';
    cabinet.className = 'chart-card local-records-cabinet';
    cabinet.setAttribute('aria-labelledby', 'local-records-title');
    cabinet.innerHTML = `<div class="local-records-heading"><div><h3 id="local-records-title">Your record cabinet</h3><p>Real sets you logged. More ways to see your strength grow.</p></div><span class="local-records-tag">Logged · no estimates</span></div>
      <div class="local-records-controls">
        <label>Exercise<select id="local-records-exercise"></select></label>
        <label>Records from<select id="local-records-period"><option value="0">All time</option><option value="90">Last 90 days</option></select></label>
      </div><p id="local-records-scope" class="local-records-note"></p>
      <div class="local-records-grid">
        <article><h4>Heaviest set for your reps</h4><label>Exact reps<input id="local-records-reps" type="number" min="1" step="1" value="5"></label><div id="local-records-rep-result" aria-live="polite"></div></article>
        <article><h4>Most reps at your weight</h4><label>Logged weight<select id="local-records-weight"></select></label><div id="local-records-weight-result" aria-live="polite"></div></article>
      </div><p class="local-records-note">Weighted work sets only, with known lb/kg units and positive whole reps. Equipment stays separate unless you link exercise names in Settings. Assisted, bodyweight-only, warm-up, unfinished, invalid and future sets are excluded. Ties show the first achievement. Your 1RM estimates remain below.</p>`;
    document.getElementById('tab-prs').prepend(cabinet);
    cabinet.addEventListener('change', event => {
      if (event.target.id === 'local-records-exercise') { selectedExercise = event.target.value; selectedLoad = null; selectedReps = null; render(); }
      if (event.target.id === 'local-records-period') { days = Number(event.target.value); selectedLoad = null; render(); }
      if (event.target.id === 'local-records-reps') {
        selectedReps = Number(event.target.value);
        renderResults();
      }
      if (event.target.id === 'local-records-weight') { selectedLoad = Number(event.target.value); renderResults(); }
    });
    cabinet.addEventListener('click', event => {
      const button = event.target.closest('[data-record-workout]');
      if (!button) return;
      const workout = visibleRecords[Number(button.dataset.recordWorkout)]?.workout;
      if (!workout) return;
      // Open from the canonical library, even if the workouts tab has a date/search filter.
      if (!previousWorkoutList) previousWorkoutList = _wlFiltered;
      _wlFiltered = allWorkouts.slice().sort((a, b) => b.date - a.date);
      const index = _wlFiltered.indexOf(workout);
      if (index >= 0) openWorkoutDetail(index);
    });
  }
  function resultHTML(record, empty) {
    if (!record) return `<p class="local-records-empty">${empty}</p>`;
    const index = visibleRecords.indexOf(record);
    const original = record.unit !== dispUnit() ? `<span>Logged as ${pretty(record.weight)} ${record.unit}</span>` : '';
    return `<div class="local-records-value">${weightText(record)} <span>× ${record.reps}</span></div><div class="local-records-evidence"><span>${escapeHtml(fmtDate(record.date))} · Logged set</span>${original}<button class="btn btn-secondary" type="button" data-record-workout="${index}">View workout</button></div>`;
  }
  function renderResults() {
    const validReps = Number.isInteger(selectedReps) && selectedReps > 0;
    document.getElementById('local-records-rep-result').innerHTML = resultHTML(validReps ? bestForReps(visibleRecords, selectedReps) : null,
      validReps ? `No logged ${selectedReps}-rep set in this window. Try another rep count.` : 'Enter a positive whole rep count.');
    document.getElementById('local-records-weight-result').innerHTML = resultHTML(selectedLoad === null ? null : bestAtWeight(visibleRecords, selectedLoad), 'No weighted sets recorded in this window.');
  }
  function render() {
    mount();
    const all = collect(allLiftWorkouts());
    const keys = [...new Set(all.map(r => r.key))].sort((a, b) => a.localeCompare(b));
    if (!keys.includes(selectedExercise)) { selectedExercise = keys[0] || ''; selectedReps = null; }
    const exerciseSelect = document.getElementById('local-records-exercise');
    exerciseSelect.innerHTML = keys.length ? keys.map(key => `<option value="${escapeHtml(key)}">${escapeHtml(key)}</option>`).join('') : '<option value="">No weighted records yet</option>';
    exerciseSelect.value = selectedExercise;
    exerciseSelect.disabled = !keys.length;
    visibleRecords = collect(allLiftWorkouts(), { days }).filter(r => r.key === selectedExercise);
    if (selectedReps === null) {
      const counts = new Map();
      for (const record of visibleRecords) counts.set(record.reps, (counts.get(record.reps) || 0) + 1);
      selectedReps = [...counts.keys()].sort((a,b) => counts.get(b) - counts.get(a) || Math.abs(a-5) - Math.abs(b-5) || a-b)[0] ?? 5;
    }
    document.getElementById('local-records-reps').value = selectedReps;
    document.getElementById('local-records-scope').textContent = `${days ? 'Last 90 days' : 'All time'} · ${visibleRecords.length} eligible logged sets for this exercise · independent of the toolbar period${_usingSampleData ? ' · Sample data' : ''}`;
    const options = loads(visibleRecords);
    if (selectedLoad === null || !options.some(kg => sameLoad(kg, selectedLoad))) selectedLoad = options.at(-1) ?? null;
    const select = document.getElementById('local-records-weight');
    select.innerHTML = options.length ? options.map(kg => `<option value="${kg}">${pretty(dispUnit() === 'lb' ? kg * 2.20462 : kg)} ${dispUnit()}</option>`).join('') : '<option value="">No logged weights</option>';
    select.disabled = !options.length;
    if (selectedLoad !== null) select.value = String(selectedLoad);
    renderResults();
  }
  const originalRender = renderPRTable;
  renderPRTable = function(...args) { const result = originalRender(...args); render(); return result; };
  // The existing True Max toggle must use the same all-time basis as the table.
  const originalSetMode = setPRMode;
  setPRMode = function(mode, button) {
    originalSetMode(mode, button);
    const fw = allLiftWorkouts();
    renderPRStats(fw);
    window._allPRs = mode === 'true' ? getAllTrueMaxes(fw) : getAllPRs(fw);
    const group = document.querySelector('#pr-filters .filter-btn.active')?.textContent?.trim();
    renderPRRows(group && group !== 'All' ? window._allPRs.filter(p => p.muscleGroup === group) : window._allPRs);
  };
})();
