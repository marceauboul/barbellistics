// Desktop-only comparison. Work from canonical merged sessions, never raw providers.
(() => {
  const keyFor = (exercise, reps) => JSON.stringify([exercise.name, exercise.equipment || '', reps]);
  const validSet = (set, exercise) => !!exercise.name && !/assisted/i.test(exercise.exerciseType || exercise.type || exercise.name) && set.isCompleted !== false && set.type !== 'warmup' && set.set_type !== 'warmup' && Number.isFinite(set.weight) && set.weight > 0 && Number.isInteger(set.reps) && set.reps > 0 && set.reps <= 30 && ['lb', 'lbs', 'kg', 'kgs'].includes(String(set.unit || '').toLowerCase());
  const dayKey = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  // Day-only imports use UTC midnight internally; keep them on their recorded local calendar day.
  const workoutDate = workout => workout.timePrecision === 'day' && /^\d{4}-\d{2}-\d{2}$/.test(workout._calendarDay || '')
    ? new Date(`${workout._calendarDay}T12:00:00`) : new Date(workout.date);
  function monday(value) {
    const date = new Date(value);
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (date.getDay() + 6) % 7);
    return date;
  }
  function choices(workouts) {
    const strength = new Map(), endurance = new Set();
    for (const workout of workouts) {
      for (const exercise of workout.exercises || []) for (const set of exercise.sets || []) {
        if (!validSet(set, exercise)) continue;
        const key = keyFor(exercise, set.reps);
        if (!strength.has(key)) strength.set(key, { key, label: `${exercise.name}${exercise.equipment ? ` (${exercise.equipment})` : ''} · ${set.reps} reps`, weeks: new Set() });
        strength.get(key).weeks.add(dayKey(monday(workoutDate(workout))));
      }
      if (workout.workoutType === 'cardio' && Number.isFinite(workout.distance) && workout.distance > 0) endurance.add(workout.stravaType || 'Cardio');
    }
    return { strength: [...strength.values()].sort((a, b) => b.weeks.size - a.weeks.size || a.label.localeCompare(b.label)).map(({ key, label, weeks }) => ({ key, label: `${label} · ${weeks.size} recorded week${weeks.size === 1 ? '' : 's'}` })), endurance: [...endurance].sort() };
  }
  function compare(workouts, { strengthKey, enduranceType, unit = 'lb', start, end, now = new Date() } = {}) {
    const dated = workouts.filter(w => Number.isFinite(+workoutDate(w)));
    const last = end ? new Date(end) : new Date(now);
    if (!end) last.setHours(23, 59, 59, 999);
    const first = start ? new Date(start) : dated.reduce((earliest, w) => {
      const date = workoutDate(w);
      return date < earliest ? date : earliest;
    }, new Date(last));
    const weeks = new Map();
    for (const date = monday(first); date <= last; date.setDate(date.getDate() + 7)) {
      weeks.set(dayKey(date), { week: dayKey(date), strength: null, distance: null, strengthSessions: 0, distanceSessions: 0, missingDistance: 0 });
    }
    for (const workout of dated) {
      const date = workoutDate(workout);
      if (date < first || date > last) continue;
      const row = weeks.get(dayKey(monday(date)));
      if (!row) continue;
      let best = null;
      for (const exercise of workout.exercises || []) for (const set of exercise.sets || []) {
        if (!validSet(set, exercise) || keyFor(exercise, set.reps) !== strengthKey) continue;
        const kg = ['kg', 'kgs'].includes(set.unit.toLowerCase()) ? set.weight : set.weight * 0.45359237;
        const load = unit === 'kg' ? kg : kg / 0.45359237;
        best = best === null ? load : Math.max(best, load);
      }
      if (best !== null) {
        row.strength = row.strength === null ? best : Math.max(row.strength, best);
        row.strengthSessions++;
      }
      if (workout.workoutType === 'cardio' && (workout.stravaType || 'Cardio') === enduranceType) {
        if (Number.isFinite(workout.distance) && workout.distance > 0) {
          row.distance = (row.distance ?? 0) + workout.distance / 1000;
          row.distanceSessions++;
        } else row.missingDistance++;
      }
    }
    return [...weeks.values()];
  }
  globalThis.BarbellisticsHybridProgress = { choices, compare };
  if (!globalThis.window?.barbellisticsLocal) return;

  let selection = {};
  let panel;
  function makePanel() {
    panel = document.createElement('section');
    panel.id = 'local-hybrid-progress';
    panel.className = 'local-hybrid-panel';
    panel.setAttribute('aria-labelledby', 'local-hybrid-heading');
    panel.innerHTML = `<h3 id="local-hybrid-heading">Strength & endurance progress</h3>
      <p class="analysis-intro">Compare recorded performance on the same weekly timeline. Load and distance have separate units and scales; these trends do not show cause and effect.</p>
      <div class="local-hybrid-controls"><label>Strength exercise & rep count<select id="local-hybrid-strength"></select></label><label>Endurance activity<select id="local-hybrid-endurance"></select></label></div>
      <p class="analysis-intro" id="local-hybrid-note"></p>
      <div class="local-hybrid-charts"><div><h4 id="local-hybrid-strength-title"></h4><p id="local-hybrid-strength-empty" role="status"></p><div class="chart-wrap"><canvas id="localHybridStrengthChart" role="img" aria-label="Weekly best recorded lifting load; values in the table below"></canvas></div></div><div><h4>Weekly recorded distance (km)</h4><p id="local-hybrid-endurance-empty" role="status"></p><div class="chart-wrap"><canvas id="localHybridEnduranceChart" role="img" aria-label="Weekly recorded endurance distance in kilometres; values in the table below"></canvas></div></div></div>
      <details><summary>Weekly values & missing data</summary><div class="local-hybrid-table"><table><caption>Weeks start Monday. First and last weeks may include only part of the selected period.</caption><thead><tr><th scope="col">Week of</th><th scope="col" id="local-hybrid-load-header">Best load</th><th scope="col">Recorded km</th><th scope="col">Coverage</th></tr></thead><tbody id="local-hybrid-rows"></tbody></table></div></details>`;
    document.getElementById('hybrid-empty').before(panel);
    panel.addEventListener('change', event => {
      if (event.target.id === 'local-hybrid-strength') selection.strengthKey = event.target.value;
      if (event.target.id === 'local-hybrid-endurance') selection.enduranceType = event.target.value;
      render();
    });
  }
  function selectOptions(id, options, selected, empty) {
    const select = document.getElementById(id);
    select.replaceChildren(...options.map(({ value, label }) => new Option(label, value)));
    if (!options.length) select.add(new Option(empty, ''));
    select.disabled = !options.length;
    select.value = options.some(o => o.value === selected) ? selected : select.options[0].value;
    return select.value;
  }
  function chart(id, rows, metric, label, color) {
    destroyChart(id); // Separate scales/labels can change when preferences or selection change.
    upsertChart(id, { type: 'line', data: { labels: rows.map(r => r.week), datasets: [{ label, data: rows.map(r => r[metric]), borderColor: color, backgroundColor: color, pointRadius: 3, spanGaps: false }] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: {
        x: { ticks: { maxTicksLimit: 8, color: cv('--muted') }, title: { display: true, text: 'Week of Monday', color: cv('--muted') } },
        y: { beginAtZero: true, ticks: { color: cv('--muted') }, title: { display: true, text: label, color: cv('--muted') } },
      } } });
  }
  function render() {
    if (!panel) makePanel();
    const { start, end } = getPeriodRange();
    const last = end || new Date();
    if (!end) last.setHours(23, 59, 59, 999);
    const filteredWorkouts = (allWorkouts.length ? allWorkouts : workouts).filter(w => {
      const date = workoutDate(w);
      return Number.isFinite(+date) && (!start || date >= start) && date <= last;
    });
    const available = choices(filteredWorkouts);
    selection.strengthKey = selectOptions('local-hybrid-strength', available.strength.map(s => ({ value: s.key, label: s.label })), selection.strengthKey, 'No recorded weighted sets');
    selection.enduranceType = selectOptions('local-hybrid-endurance', available.endurance.map(t => ({ value: t, label: t === 'Cardio' ? 'Cardio (unspecified activity)' : t })), selection.enduranceType, 'No recorded endurance distance');
    const unit = dispUnit();
    const rows = compare(filteredWorkouts, { ...selection, unit, start, end });
    document.getElementById('local-hybrid-strength-title').textContent = `Weekly best recorded load (${unit})`;
    document.getElementById('local-hybrid-load-header').textContent = `Best load (${unit})`;
    document.getElementById('local-hybrid-note').textContent = 'Uses the selected period and filtered, merged sessions. Strength is the heaviest positive logged load with a known unit for the exact exercise, equipment and reps (1–30), excluding warm-up, unfinished and assisted sets. Distance is recorded km for the selected activity, not a measure of speed or fitness. Gaps mean no observation, not zero training. Boundary weeks may be partial.';
    document.getElementById('local-hybrid-strength-empty').textContent = rows.some(r => r.strength !== null) ? '' : 'Log or import weighted sets to compare strength performance.';
    document.getElementById('local-hybrid-endurance-empty').textContent = rows.some(r => r.distance !== null) ? '' : 'Log or import a cardio workout with distance to compare endurance volume.';
    const tbody = document.getElementById('local-hybrid-rows');
    tbody.replaceChildren(...rows.map(row => {
      const tr = document.createElement('tr');
      const coverage = `${row.strengthSessions} strength session(s) · ${row.distanceSessions} distance recording(s)${row.missingDistance ? ` · ${row.missingDistance} distance unavailable; total incomplete` : ''}`;
      for (const value of [row.week, row.strength === null ? 'No observation' : row.strength.toFixed(1), row.distance === null ? 'No observation' : row.distance.toFixed(2), coverage]) {
        const td = document.createElement('td'); td.textContent = value; tr.append(td);
      }
      return tr;
    }));
    chart('localHybridStrength', rows, 'strength', `Best recorded load (${unit})`, categoryColor('weightlifting'));
    chart('localHybridEndurance', rows, 'distance', `${selection.enduranceType || 'Endurance'} distance (km)`, categoryColor('cardio'));
  }
  const originalRender = renderHybridSection;
  renderHybridSection = function (...args) {
    const result = originalRender.apply(this, args);
    render();
    return result;
  };
})();
