// Session effort for the desktop edition.
//
// One unit for every kind of workout: session RPE on Foster's CR-10 scale
// (0 = rest, 10 = maximal). Load = intensity × minutes (arbitrary units), the
// session-RPE training load used across lifting, endurance and mixed sports.
//
// Each workout uses the best evidence it has, in this order:
//   rated    – the athlete's own whole-session rating
//   measured – lifting sets (proximity to failure) or heart-rate reserve
//   rough    – a typical value for the activity, adjusted for duration/sets
// Ratings the athlete gives calibrate the measured and rough estimates.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.BarbellisticsLocalEffort = api;
})(typeof window !== 'undefined' ? window : null, function () {
  const DAY = 86400000;
  const E1RM_WINDOW_DAYS = 180;
  const MAX_E1RM_REPS = 12;          // Rep-max formulas lose accuracy above this.
  const MINUTES_PER_SET = 2.5;       // Used only when a lifting session has no duration.
  const CALIBRATION_PRIOR = 3;       // Ratings needed before a correction carries half weight.
  const CALIBRATION_CAP = 3;
  const DEFAULT_REST_HR = 60;
  const DEFAULT_MAX_HR = 190;
  const GENERIC = new Set(['', 'cardio', 'workout', 'other', 'unknown']);
  // %HRR → CR-10, after the ACSM intensity bands (light <40%, moderate 40–59%,
  // vigorous 60–89%, near-maximal ≥90%) and their usual Borg CR-10 equivalents.
  const HRR_TO_CR10 = [[0, 0], [0.3, 1.5], [0.4, 2.5], [0.5, 3.5], [0.6, 4.5], [0.7, 5.5], [0.8, 7], [0.9, 8.5], [1, 10]];
  const ACTIVITY_PRIORS = [
    [/walk/, 2.5], [/hike/, 3.5], [/yoga|stretch|mobility|meditat/, 2], [/pilates/, 3],
    [/run|jog/, 5], [/ride|cycl|bike|spin/, 4.5], [/swim/, 5], [/row/, 5], [/ski|snowboard/, 4],
    [/elliptical|stair/, 4.5], [/crossfit|hiit|box|kickbox|martial|circuit/, 7],
  ];
  const FOCUS_PRIORS = { strength:6, mixed:7, cardio:4.5, skill:2.5, other:4 };

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const round1 = v => Math.round(v * 10) / 10;
  const finite = v => typeof v === 'number' && Number.isFinite(v);
  const time = w => { const t = new Date(w?.date).getTime(); return Number.isFinite(t) ? t : null; };
  const kg = (weight, unit) => String(unit || '').toLowerCase() === 'lb' ? weight / 2.20462 : weight;
  const exerciseKey = ex => String(ex?.name || '').trim().toLowerCase();
  const epley = (weight, reps) => weight * (1 + reps / 30);
  const ASSUMED_RIR = 2;             // Logged training sets without RPE rarely go to failure.
  // e1RM from a set, counting the reps it likely left in reserve (RPE-adjusted,
  // as in RIR-based autoregulation). Without this, straight sets that never
  // approach failure would make every repeat of that weight look maximal.
  function setE1rm(set) {
    const weight = kg(Number(set.weight), set.unit), reps = Number(set.reps);
    if (!(weight > 0) || !(reps >= 1) || reps > MAX_E1RM_REPS) return 0;
    const rpe = setRpe(set);
    const reserve = rpe !== null ? 10 - rpe : set.amrap ? 0 : ASSUMED_RIR;
    return epley(weight, reps + reserve);
  }

  function heartRate(value, lo = 30, hi = 240) {
    const n = Number(value);
    return Number.isFinite(n) && n >= lo && n <= hi ? n : null;
  }
  function setRpe(set) {
    if (set?.rpe == null || set.rpe === '') return null;
    const n = Number(set.rpe);
    return Number.isFinite(n) && n >= 1 && n <= 10 ? n : null;
  }
  function workSets(w) {
    return (w?.exercises || []).flatMap(ex => (ex.sets || []).map(set => ({ ex, set })));
  }
  function minutesOf(w) {
    const seconds = Number(w?.duration || w?.movingTime);
    return Number.isFinite(seconds) && seconds > 0 ? seconds / 60 : null;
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
  function focusOf(w, annotations) {
    const saved = annotation(w, annotations);
    return saved.focus && saved.focus !== 'auto' ? saved.focus : automaticFocus(w);
  }
  function noteSuggestion(w) {
    const text = [w?.note, w?.stravaData?.description].filter(v => typeof v === 'string').join('\n');
    const matches = [...text.matchAll(/\b(?:rpe\s*(?:séance|seance|session)|(?:séance|seance|session)\s*rpe)\s*[:=]?\s*(10|[0-9])(?!\d|[.,]\d)/giu)];
    const values = [...new Set(matches.map(match => Number(match[1])))];
    return values.length === 1 ? values[0] : null;
  }
  function interpolate(x, table) {
    if (x <= table[0][0]) return table[0][1];
    for (let i = 1; i < table.length; i++) {
      const [x1, y1] = table[i];
      if (x <= x1) {
        const [x0, y0] = table[i - 1];
        return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
      }
    }
    return table[table.length - 1][1];
  }

  // ── Personal context: max/resting HR and each exercise's e1RM history ──
  function heartRateLimits(workouts, prefs) {
    const rest = heartRate(prefs?.resting_hr, 25, 120);
    const setMax = heartRate(prefs?.max_hr, 100, 240);
    const peaks = (workouts || []).map(w => heartRate(w?.maxHeartRate, 100, 230)).filter(v => v !== null).sort((a, b) => b - a);
    // Ignore the single highest reading once there are enough: chest-strap spikes are common.
    const observed = peaks.length >= 5 ? peaks[1] : peaks[0] ?? null;
    const age = Number(prefs?.age);
    const byAge = Number.isFinite(age) && age >= 10 && age <= 100 ? Math.round(208 - 0.7 * age) : null;
    let max;
    if (setMax !== null) max = { value:setMax, source:'your setting' };
    else if (observed !== null && (byAge === null || observed >= byAge)) max = { value:observed, source:'highest recorded' };
    else if (byAge !== null) max = { value:byAge, source:'age estimate (208 − 0.7 × age)' };
    else max = { value:DEFAULT_MAX_HR, source:'default' };
    const restValue = rest ?? DEFAULT_REST_HR;
    if (max.value < restValue + 40) max = { value:restValue + 40, source:max.source };
    return { max, rest:{ value:restValue, source:rest === null ? 'default' : 'your setting' } };
  }
  function e1rmHistory(workouts) {
    const history = new Map();
    for (const w of workouts || []) {
      const t = time(w);
      if (t === null) continue;
      const best = new Map();
      for (const { ex, set } of workSets(w)) {
        const key = exerciseKey(ex), value = setE1rm(set);
        if (key && value > 0) best.set(key, Math.max(best.get(key) || 0, value));
      }
      for (const [key, value] of best) {
        if (!history.has(key)) history.set(key, []);
        history.get(key).push({ t, value });
      }
    }
    for (const list of history.values()) list.sort((a, b) => a.t - b.t);
    return history;
  }
  function priorBest(history, key, t) {
    let best = 0;
    for (const entry of history.get(key) || []) {
      if (entry.t >= t) break;
      if (entry.t >= t - E1RM_WINDOW_DAYS * DAY) best = Math.max(best, entry.value);
    }
    return best;
  }

  // ── Evidence-specific models (no rating, no calibration) ──
  function liftingIntensity(hardHalf, hardSets) {
    // Mean effort of the hardest half of the sets, adjusted for how many hard
    // sets were done (8 hard sets = neutral; doubling adds 0.8, halving removes 0.8).
    return clamp(0.8 * hardHalf + 0.8 * clamp(Math.log2(Math.max(hardSets, 1) / 8), -1, 1.5), 0, 10);
  }
  function durationAdjustment(minutes) {
    return minutes ? clamp(0.5 * Math.log2(minutes / 60), -0.5, 1) : 0;
  }
  function setsModel(w, context) {
    const t = time(w);
    const sets = workSets(w);
    if (!sets.length) return null;
    const sessionBest = new Map();
    for (const { ex, set } of sets) {
      const value = setE1rm(set);
      if (value > 0) sessionBest.set(exerciseKey(ex), Math.max(sessionBest.get(exerciseKey(ex)) || 0, value));
    }
    const efforts = [];
    let logged = 0, inferred = 0;
    for (const { ex, set } of sets) {
      const rpe = setRpe(set);
      if (rpe !== null) { efforts.push(rpe); logged++; continue; }
      if (set.amrap) { efforts.push(10); inferred++; continue; }
      const key = exerciseKey(ex);
      const weight = kg(Number(set.weight), set.unit), reps = Number(set.reps);
      const prior = t === null ? 0 : priorBest(context.e1rm, key, t);
      if (!(weight > 0) || !(reps >= 1) || !(prior > 0)) continue; // A first session for an exercise has no reference.
      const reference = Math.max(prior, sessionBest.get(key) || 0);
      const repsInReserve = Math.max(0, 30 * (reference / weight - 1) - reps);
      efforts.push(clamp(10 - repsInReserve, 4, 10)); // A logged working set is never rest.
      inferred++;
    }
    const measured = efforts.length;
    const total = sets.length;
    const minutes = minutesOf(w);
    const duration = minutes ? { minutes, source:'recorded' } : { minutes:total * MINUTES_PER_SET, source:`estimated from ${total} sets` };
    // Every set known is enough; a partial picture needs 3+ sets and a third of the session.
    if (!measured || (measured < total && (measured < 3 || measured / total < 1 / 3))) {
      return { evidence:'rough', intensity:liftingIntensity(7.5, total), ...duration,
        inputs:[{ label:'Working sets', value:String(total), note:`${measured} with a known effort, too few to measure` },
          { label:'Assumed set effort', value:'7.5 / 10', note:'typical working set' }] };
    }
    const sorted = efforts.slice().sort((a, b) => b - a);
    const top = sorted.slice(0, Math.ceil(sorted.length / 2));
    const hardHalf = top.reduce((a, b) => a + b, 0) / top.length;
    const hardSets = efforts.filter(v => v >= 7).length * (total / measured);
    const inputs = [
      { label:'Hardest half of sets', value:`${round1(hardHalf)} / 10`, note:logged && inferred ? `${logged} logged RPE, ${inferred} from your e1RM` : logged ? 'from logged set RPE' : 'reps left vs your e1RM (unrated sets assumed ~2 in reserve)' },
      { label:'Hard sets', value:String(Math.round(hardSets)), note:'RPE 7 or harder' },
      { label:'Sets measured', value:`${measured} of ${total}`, note:measured < total ? 'others have no reference yet' : 'all sets' },
    ];
    return { evidence:'sets', intensity:liftingIntensity(hardHalf, hardSets), ...duration, inputs };
  }
  function heartRateModel(w, context, focus) {
    const avg = heartRate(w?.avgHeartRate);
    if (avg === null) return null;
    const { max, rest } = context.hr;
    const reserve = clamp((avg - rest.value) / (max.value - rest.value), 0, 1);
    const minutes = minutesOf(w);
    const adjust = durationAdjustment(minutes);
    const mixed = focus === 'mixed' ? 0.5 : 0; // Average HR understates intervals.
    const inputs = [
      { label:'Heart-rate reserve', value:`${Math.round(reserve * 100)}%`, note:`avg ${Math.round(avg)} bpm, rest ${rest.value} (${rest.source}), max ${max.value} (${max.source})` },
    ];
    if (adjust) inputs.push({ label:'Duration', value:`${Math.round(minutes)} min`, note:`${adjust > 0 ? '+' : ''}${round1(adjust)} for length` });
    if (mixed) inputs.push({ label:'Intervals', value:'+0.5', note:'average HR understates interval work' });
    return { evidence:'hr', intensity:clamp(interpolate(reserve, HRR_TO_CR10) + adjust + mixed, 0, 10), minutes, source:minutes ? 'recorded' : null, inputs };
  }
  function roughModel(w, focus) {
    const type = String(w?.stravaType || '').toLowerCase();
    const activity = GENERIC.has(type) ? null : ACTIVITY_PRIORS.find(([pattern]) => pattern.test(type));
    const prior = activity ? activity[1] : FOCUS_PRIORS[focus] ?? FOCUS_PRIORS.other;
    const minutes = minutesOf(w);
    const adjust = focus === 'skill' ? 0 : durationAdjustment(minutes);
    const inputs = [{ label:'Typical effort', value:`${prior} / 10`, note:activity ? `for ${w.stravaType}` : `for ${focus} sessions` }];
    if (adjust) inputs.push({ label:'Duration', value:`${Math.round(minutes)} min`, note:`${adjust > 0 ? '+' : ''}${round1(adjust)} for length` });
    return { evidence:'rough', intensity:clamp(prior + adjust, 0, 10), minutes, source:minutes ? 'recorded' : null, inputs };
  }
  // Strength: sets only (average HR under-reads lifting). Cardio/mixed: heart
  // rate first. Other: whichever is measured. Skill: typical value only.
  function model(w, context, focus) {
    const sets = focus === 'skill' ? null : setsModel(w, context);
    const hr = focus === 'skill' || focus === 'strength' ? null : heartRateModel(w, context, focus);
    const measuredSets = sets?.evidence === 'sets' ? sets : null;
    const order = focus === 'strength' ? [measuredSets, sets]
      : focus === 'other' ? [measuredSets, hr, sets]
      : [hr, measuredSets, sets];
    return order.find(Boolean) || roughModel(w, focus);
  }

  // ── Calibration from the athlete's own ratings ──
  function calibrate(workouts, context, annotations) {
    const sums = { sets:{ sum:0, n:0 }, hr:{ sum:0, n:0 }, rough:{ sum:0, n:0 } };
    const seen = new Set();
    for (const w of workouts || []) {
      const saved = annotation(w, annotations);
      if (!Number.isInteger(saved.rating)) continue;
      const key = recordKeys(w).find(k => annotations?.[k]);
      if (key && seen.has(key)) continue;
      if (key) seen.add(key);
      const m = model(w, context, focusOf(w, annotations));
      sums[m.evidence].sum += saved.rating - m.intensity;
      sums[m.evidence].n++;
    }
    return Object.fromEntries(Object.entries(sums).map(([evidence, { sum, n }]) =>
      [evidence, { offset:n ? clamp(sum / (n + CALIBRATION_PRIOR), -CALIBRATION_CAP, CALIBRATION_CAP) : 0, n }]));
  }

  function buildContext(workouts, annotations, prefs) {
    const context = { hr:heartRateLimits(workouts, prefs), e1rm:e1rmHistory(workouts) };
    context.calibration = calibrate(workouts, context, annotations);
    return context;
  }

  function estimate(w, context, annotations) {
    const saved = annotation(w, annotations);
    const focus = saved.focus && saved.focus !== 'auto' ? saved.focus : automaticFocus(w);
    const m = model(w, context, focus);
    const calibration = context.calibration?.[m.evidence] || { offset:0, n:0 };
    const modelled = clamp(m.intensity + calibration.offset, 0, 10);
    const rated = Number.isInteger(saved.rating);
    const intensity = rated ? saved.rating : round1(modelled);
    const minutes = m.minutes ?? minutesOf(w);
    return {
      focus, intensity, score:Math.round(intensity * 10),
      source:rated ? 'rated' : m.evidence === 'rough' ? 'rough' : 'measured',
      evidence:m.evidence, model:round1(modelled), uncalibrated:round1(m.intensity), calibration,
      minutes:minutes ?? null, durationSource:minutes ? (m.source || 'recorded') : null,
      load:minutes ? Math.round(minutes * intensity) : null, inputs:m.inputs,
    };
  }

  // Scores every workout once. Returns a Map(workout → estimate) and the context.
  function scoreAll(workouts, annotations, prefs) {
    const context = buildContext(workouts, annotations, prefs);
    const results = new Map();
    for (const w of workouts || []) results.set(w, estimate(w, context, annotations));
    return { results, context };
  }
  function percentileRank(value, values) {
    if (!values.length) return null;
    const below = values.filter(v => v < value).length, equal = values.filter(v => v === value).length;
    return Math.round(100 * (below + 0.5 * equal) / values.length);
  }

  return { HRR_TO_CR10, automaticFocus, recordKeys, annotation, noteSuggestion, heartRateLimits, buildContext, model, estimate, scoreAll, percentileRank };
});
