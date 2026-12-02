// Recorded observations only: no estimated effort is inferred from missing data.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.BarbellisticsLocalEffort = api;
})(typeof window !== 'undefined' ? window : null, function () {
  function heartRate(w) {
    const value = Number(w?.avgHeartRate);
    return Number.isFinite(value) && value >= 30 && value <= 240 ? value : null;
  }
  function sport(w) {
    if (!['cardio', 'hiit'].includes(w?.workoutType)) return null;
    const value = String(w.stravaType || '').trim().toLowerCase();
    return value && !['cardio', 'workout', 'other', 'unknown'].includes(value) ? `${w.workoutType}:${value}` : null;
  }
  function summarize(w, workouts) {
    const hr = heartRate(w);
    const key = sport(w);
    const peers = key ? (workouts || []).filter(other => sport(other) === key).map(heartRate).filter(v => v !== null).sort((a, b) => a - b) : [];
    const median = peers.length >= 5 ? (peers[Math.floor((peers.length - 1) / 2)] + peers[Math.floor(peers.length / 2)]) / 2 : null;
    const sets = (w?.exercises || []).flatMap(ex => ex.sets || []);
    const rpes = sets.map(set => set.rpe == null || set.rpe === '' ? NaN : Number(set.rpe)).filter(v => Number.isFinite(v) && v >= 1 && v <= 10);
    return { hr, peerCount: peers.length, median, rpe: rpes.length ? rpes.reduce((a, b) => a + b, 0) / rpes.length : null, ratedSets: rpes.length, totalSets: sets.length };
  }
  function automaticFocus(w) {
    const type = String(w?.stravaType || '').toLowerCase();
    if (/yoga|pilates|stretch|mobility/.test(type)) return 'skill';
    if (w?.workoutType === 'weightlifting') return 'strength';
    if (w?.workoutType === 'hiit') return 'mixed';
    if (w?.workoutType === 'cardio') return 'cardio';
    return 'other';
  }
  function recordKeys(w) {
    const keys = (w?._records || []).map(record => record.key).filter(Boolean);
    const primary = w?.source && (w._sourceId ?? w.id) != null ? `${w.source}:${w._sourceId ?? w.id}` : null;
    return [...new Set([primary, ...keys].filter(Boolean))];
  }
  function annotation(w, annotations) {
    for (const key of recordKeys(w)) if (annotations?.[key]) return annotations[key];
    return { focus:'auto', rating:null };
  }
  function noteSuggestion(w) {
    const text = [w?.note, w?.stravaData?.description].filter(v => typeof v === 'string').join('\n');
    const matches = [...text.matchAll(/\b(?:rpe\s*(?:séance|seance|session)|(?:séance|seance|session)\s*rpe)\s*[:=]?\s*(10|[0-9])(?!\d|[.,]\d)/giu)];
    const values = [...new Set(matches.map(match => Number(match[1])))];
    return values.length === 1 ? values[0] : null;
  }
  function feature(w, focus) {
    if (focus === 'cardio' || focus === 'mixed') {
      const name = String(w?.stravaType || '').trim().toLowerCase();
      if (!name || ['cardio','workout','other','unknown'].includes(name)) return null;
      const hr = heartRate(w);
      return hr === null ? null : { group:`${focus}:${name}`, value:hr, radius:10 };
    }
    if (focus === 'strength') {
      const summary = summarize(w, []);
      const names = (w.exercises || []).map(ex => String(ex.name || '').trim().toLowerCase()).filter(Boolean).sort();
      if (!names.length || summary.ratedSets < 2 || summary.ratedSets / summary.totalSets < 0.5) return null;
      return { group:`strength:${[...new Set(names)].join('|')}`, value:summary.rpe, radius:1 };
    }
    return null;
  }
  function estimate(w, workouts, annotations) {
    const selected = annotation(w, annotations);
    const focus = selected.focus === 'auto' ? automaticFocus(w) : selected.focus;
    if (selected.rating !== null && Number.isInteger(selected.rating)) return { focus, value:selected.rating, source:'reported' };
    const target = feature(w, focus);
    if (!target) return { focus, value:null, source:'insufficient' };
    const targetKeys = new Set(recordKeys(w));
    const peers = (workouts || []).filter(other => other !== w && !recordKeys(other).some(key => targetKeys.has(key))).flatMap(other => {
      const saved = annotation(other, annotations);
      if (!Number.isInteger(saved.rating)) return [];
      const otherFocus = saved.focus === 'auto' ? automaticFocus(other) : saved.focus;
      const f = feature(other, otherFocus);
      return f && f.group === target.group ? [{ x:f.value, y:saved.rating }] : [];
    });
    if (peers.length < 8) return { focus, value:null, source:'insufficient' };
    function predict(x, points) {
      const near = points.filter(p => Math.abs(p.x-x) <= target.radius).sort((a,b) => Math.abs(a.x-x)-Math.abs(b.x-x)).slice(0, 5);
      if (near.length < 3) return null;
      const values = near.map(p => p.y).sort((a,b) => a-b);
      if (values.at(-1) - values[0] > 3) return null;
      return values[Math.floor(values.length / 2)];
    }
    const errors = peers.flatMap((p, i) => {
      const prediction = predict(p.x, peers.filter((_, j) => j !== i));
      return prediction === null ? [] : [Math.abs(prediction - p.y)];
    });
    const prediction = predict(target.value, peers);
    // A conservative internal check, not a guarantee or a clinical validation.
    if (errors.length < 6 || errors.length / peers.length < 0.8 || errors.reduce((a,b) => a+b, 0) / errors.length > 1 || prediction === null) return { focus, value:null, source:'insufficient' };
    const nearest = peers.filter(p => Math.abs(p.x-target.value) <= target.radius).sort((a,b) => Math.abs(a.x-target.value)-Math.abs(b.x-target.value)).slice(0,5);
    return { focus, value:prediction, source:'estimated', peerCount:peers.length, tested:errors.length, range:[Math.min(...nearest.map(p => p.y)), Math.max(...nearest.map(p => p.y))] };
  }
  return { summarize, automaticFocus, recordKeys, annotation, noteSuggestion, estimate };
});
