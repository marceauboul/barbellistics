// Logged-set records are independent of 1RM formulas and toolbar date filters.
// Used by the save-time PR celebration; pure functions are also used by the tests.
// No storage or network I/O.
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
