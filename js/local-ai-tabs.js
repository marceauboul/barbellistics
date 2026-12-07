// Desktop: a short AI note on the analysis tabs that have none of their own (Strength Progress,
// Personal Records, Volume & Frequency, Muscle Map, Strength Standards, Endurance, Period vs Period, HIIT).
// Each tab sends aggregated numbers only: no titles, notes, dates of single workouts, bodyweight or age.
// The note itself, its cache, the daily limit and the on/off switch live in js/local-ai.js.
(function () {
  'use strict';
  const api = window.BarbellisticsLocalAI;
  if (!api?.note) return;

  const WEEK = 7 * 86400000;
  const MONTH = 30.44 * 86400000;
  const round = (value, places = 1) => Math.round(value * 10 ** places) / 10 ** places;
  const sum = (items, valueOf) => items.reduce((total, item) => total + (valueOf(item) || 0), 0);
  const average = values => values.length ? sum(values, value => value) / values.length : null;
  const timeOf = value => new Date(value).getTime();
  const weeksAgo = date => Math.max(0, Math.floor((Date.now() - timeOf(date)) / WEEK));
  const monthsAgo = date => Math.max(0, Math.floor((Date.now() - timeOf(date)) / MONTH));
  const changePct = (now, before) => now && before ? round((now / before - 1) * 100) : null;
  const plural = (count, word) => `${count.toLocaleString()} ${word}${count === 1 ? '' : 's'}`;
  const workSets = exercise => (exercise.sets || []).filter(set => set && set.isCompleted !== false && set.type !== 'warmup' && set.set_type !== 'warmup');
  const dayOf = workout => (typeof workoutDisplayDate === 'function' ? workoutDisplayDate(workout) : workout.date);

  // A list that must shrink loses its last items, so every list is built most important first
  // (newest first for time series).
  function fit(facts) {
    for (let guard = 0; guard < 80 && JSON.stringify(facts).length > 3800; guard++) {
      const lists = Object.values(facts).filter(value => Array.isArray(value) && value.length > 1);
      if (!lists.length) return null;
      lists.sort((a, b) => JSON.stringify(b).length - JSON.stringify(a).length)[0].pop();
    }
    return facts;
  }

  // The note sits under the tab's summary numbers: first thing read, never a second page title.
  // Checked on every render, since other modules add cards next to the same numbers.
  function slotFor(kind, place) {
    const anchor = place();
    if (!anchor?.element) return null;
    let slot = document.getElementById(`local-ai-note-${kind}`);
    if (!slot) {
      slot = document.createElement('div');
      slot.id = `local-ai-note-${kind}`; slot.className = 'local-ai-note'; slot.dataset.tabNote = kind; slot.hidden = true;
    }
    const where = anchor.where || 'afterend';
    const placed = where === 'afterbegin' ? anchor.element.firstElementChild === slot
      : where === 'beforebegin' ? anchor.element.previousElementSibling === slot : anchor.element.nextElementSibling === slot;
    if (!placed) anchor.element.insertAdjacentElement(where, slot);
    return slot;
  }

  // Only the tab on screen asks for a note; others catch up when they are opened.
  const onScreen = kind => !!document.getElementById(`tab-${kind}`)?.classList.contains('active');

  function show(kind, place, build, footer) {
    if (!onScreen(kind)) return;
    // With notes off (or hidden here) the page keeps its own layout: no empty slot is added.
    if (!api.enabled?.(kind)) { const existing = document.getElementById(`local-ai-note-${kind}`); if (existing) api.note(existing, kind, null); return; }
    const slot = slotFor(kind, place);
    if (!slot) return;
    let facts = null;
    try { facts = build(); if (facts) facts = fit(facts); }
    catch (error) { console.error(`AI note for ${kind}: the tab's numbers could not be summarised.`, error); facts = null; }
    api.note(slot, kind, facts, { footer: facts ? footer(facts) : '' });
  }

  // ── Strength Progress ─────────────────────────────────────────
  // Best per week (3 months) or per month (longer ranges), newest first.
  function progressFacts() {
    const key = typeof _selectedExercise === 'string' ? _selectedExercise : '';
    if (!key) return null;
    const history = getExerciseHistory(key).filter(entry => entry.date).sort((a, b) => a.date - b.date);
    const inRange = progressHistory(key, history);
    if (inRange.length < 3) return null;
    const repBased = history.some(entry => entry.maxRepsInSet > 0) && !history.some(entry => entry.hasExternalLoad);
    const value = entry => repBased ? entry.maxRepsInSet : entry.maxE1RM;
    const weekly = _progressRange === '91';
    const buckets = new Map();
    for (const entry of inRange) {
      const ago = weekly ? weeksAgo(entry.date) : monthsAgo(entry.date);
      const bucket = buckets.get(ago) || { ago, best: 0, sessions: 0, sets: 0, rpe: [] };
      bucket.best = Math.max(bucket.best, value(entry)); bucket.sessions++; bucket.sets += entry.sets;
      if (entry.avgRpe) bucket.rpe.push(entry.avgRpe);
      buckets.set(ago, bucket);
    }
    let best = 0, newBests = 0, bestEntry = null;
    const start = inRange[0].date;
    for (const entry of history) {
      if (value(entry) > best) { if (best > 0 && entry.date >= start) newBests++; best = value(entry); bestEntry = entry; }
    }
    const reps = { reps1to3: 0, reps4to6: 0, reps7to10: 0, reps11to15: 0, reps16plus: 0 };
    for (const set of _getExAllSets(key)) {
      const count = Number(set.reps) || 0;
      if (count <= 0) continue;
      reps[count <= 3 ? 'reps1to3' : count <= 6 ? 'reps4to6' : count <= 10 ? 'reps7to10' : count <= 15 ? 'reps11to15' : 'reps16plus']++;
    }
    const latest = history[history.length - 1];
    return {
      exercise: key, unit: repBased ? 'reps' : dispUnit(), measure: repBased ? 'most reps in one set' : 'estimated max',
      range: PROGRESS_RANGES[_progressRange]?.label || 'your full history', grouping: weekly ? 'week' : 'month',
      sessionsInRange: inRange.length, sessionsAllTime: history.length, newBestsInRange: newBests,
      bestEver: round(best), bestMonth: bestEntry ? localMonthStr(bestEntry.date) : null,
      latest: round(value(latest)), weeksSinceLastSession: weeksAgo(latest.date),
      setsByRepRange: reps,
      series: [...buckets.values()].sort((a, b) => a.ago - b.ago).map(bucket => ({ ago: bucket.ago, best: round(bucket.best),
        sessions: bucket.sessions, sets: bucket.sets, avgRpe: bucket.rpe.length ? round(average(bucket.rpe)) : null })),
    };
  }
  const placeProgress = () => ({ element: document.getElementById('progress-stats') });

  // ── Personal Records ──────────────────────────────────────────
  // The records shown (estimated max or heaviest set), with how recent work compares.
  function recordsFacts() {
    const records = Array.isArray(window._allPRs) ? window._allPRs : [];
    if (records.length < 2) return null;
    const heaviest = _prMode === 'true';
    const recent = new Map();
    for (const workout of allLiftWorkouts()) {
      const ago = weeksAgo(dayOf(workout));
      for (const exercise of workout.exercises || []) {
        const key = analyticsExerciseKey(exercise);
        const item = recent.get(key) || { sessions26w: 0, sessions8w: 0, best4w: 0 };
        if (ago < 26) item.sessions26w++;
        if (ago < 8) item.sessions8w++;
        if (ago < 4) for (const set of exercise.sets || []) {
          if (!set?.weight) continue;
          const weight = toDisplayWeight(set.weight, set.unit);
          item.best4w = Math.max(item.best4w, heaviest ? weight : calc1RM(weight, set.reps));
        }
        recent.set(key, item);
      }
    }
    const rows = records.map(record => ({ record, recent: recent.get(record.key) || { sessions26w: 0, sessions8w: 0, best4w: 0 } }));
    const active = rows.filter(row => row.recent.sessions26w > 0).sort((a, b) => b.recent.sessions26w - a.recent.sessions26w);
    const within = weeks => records.filter(record => weeksAgo(record.date) < weeks).length;
    return {
      unit: dispUnit(), measure: heaviest ? 'heaviest set' : 'estimated max',
      exercisesWithRecords: records.length, recordsLast4Weeks: within(4), recordsLast12Weeks: within(12),
      trainedButNoRecordIn26Weeks: active.filter(row => row.recent.sessions8w > 0 && weeksAgo(row.record.date) >= 26).length,
      notTrainedIn26Weeks: rows.length - active.length,
      lifts: active.slice(0, 14).map(({ record, recent: item }) => ({
        exercise: record.name, muscle: record.muscleGroup || null, record: round(record.e1rm),
        bestSet: `${round(record.weight)} × ${record.reps}`, recordMonth: localMonthStr(record.date), weeksSinceRecord: weeksAgo(record.date),
        sessions26w: item.sessions26w, best4wPctOfRecord: item.best4w ? round(item.best4w / record.e1rm * 100, 0) : null })),
    };
  }
  const placeRecords = () => ({ element: document.getElementById('pr-stats') });

  // ── Volume & Frequency ────────────────────────────────────────
  // Same arithmetic as the MEV/MRV and frequency charts: totals over weeks that have training.
  function volumeFacts() {
    const lifting = getFilteredWorkouts().filter(workout => workout.exercises?.length);
    if (lifting.length < 3) return null;
    const weeks = getWeeklyStats(lifting);
    const weekCount = weeks.length || 1;
    const mev = Number(_prefs?.mev ?? 10), mrv = Number(_prefs?.mrv ?? 20);
    const sets = new Map(), sessions = new Map();
    for (const workout of lifting) {
      const hit = new Set();
      for (const exercise of workout.exercises) {
        const count = exercise.sets?.length || 0;
        if (exercise.muscleGroup) { sets.set(exercise.muscleGroup, (sets.get(exercise.muscleGroup) || 0) + count); hit.add(exercise.muscleGroup); }
        if (_includeSecondary) for (const group of exercise.secondaryMuscleGroups || []) {
          sets.set(group, (sets.get(group) || 0) + count * SECONDARY_WEIGHT); hit.add(group);
        }
      }
      for (const group of hit) sessions.set(group, (sessions.get(group) || 0) + 1);
    }
    const byWeek = new Map();
    for (const workout of lifting) {
      const ago = weeksAgo(getWeekKey(dayOf(workout)));
      const item = byWeek.get(ago) || { weeksAgo: ago, sessions: 0, sets: 0, volume: 0, minutes: 0 };
      item.sessions++; item.sets += sum(workout.exercises, exercise => exercise.sets?.length);
      item.volume += workoutVolume(workout); item.minutes += Number(workout.duration) > 0 ? workout.duration / 60 : 0;
      byWeek.set(ago, item);
    }
    const timed = lifting.filter(workout => Number(workout.duration) > 0);
    return {
      unit: dispUnit(), sessions: lifting.length, weeksWithTraining: weeks.length, secondaryMusclesCountHalf: !!_includeSecondary, mev, mrv,
      avgSessionMinutes: timed.length ? Math.round(sum(timed, workout => workout.duration) / timed.length / 60) : null,
      muscles: [...sets.entries()].map(([group, total]) => {
        const perWeek = round(total / weekCount);
        return { group, setsPerWeek: perWeek, sessionsPerWeek: round((sessions.get(group) || 0) / weekCount), vsGuide: perWeek < mev ? 'below MEV' : perWeek > mrv ? 'above MRV' : 'within' };
      }).sort((a, b) => b.setsPerWeek - a.setsPerWeek),
      weekly: [...byWeek.values()].sort((a, b) => a.weeksAgo - b.weeksAgo).slice(0, 16)
        .map(item => ({ ...item, volume: Math.round(item.volume), minutes: Math.round(item.minutes) })),
    };
  }
  const placeVolume = () => ({ element: document.getElementById('volume-stats') });

  // ── Muscle Map ────────────────────────────────────────────────
  // Spread of sets across the map's broad groups, against the previous period of equal length.
  const MAP_GROUPS = ['Chest', 'Back', 'Shoulders', 'Arms', 'Core', 'Legs'];
  function spread(workouts) {
    const totals = new Map(MAP_GROUPS.concat('Other').map(group => [group, { primary: 0, secondary: 0 }]));
    for (const workout of workouts) for (const exercise of workout.exercises || []) {
      const count = workSets(exercise).length;
      if (!count) continue;
      const primary = MAP_GROUPS.includes(exercise.muscleGroup) ? exercise.muscleGroup : 'Other';
      totals.get(primary).primary += count;
      for (const group of new Set(exercise.secondaryMuscleGroups || [])) if (group !== primary && totals.has(group)) totals.get(group).secondary += count;
    }
    return totals;
  }
  function mapFacts() {
    const lifting = getFilteredWorkouts().filter(workout => workout.exercises?.length);
    if (lifting.length < 3) return null;
    const current = spread(lifting);
    const allPrimary = sum([...current.values()], item => item.primary);
    if (!allPrimary) return null;
    const previousRange = getPreviousPeriodRange();
    const previousWorkouts = previousRange ? workoutsInPeriod(allWorkouts, previousRange.start, previousRange.end).filter(workout => workout.exercises?.length) : [];
    const previous = previousWorkouts.length >= 3 ? spread(previousWorkouts) : null;
    const previousPrimary = previous ? sum([...previous.values()], item => item.primary) : 0;
    return {
      sessions: lifting.length, primarySets: allPrimary, previousPeriodSessions: previous ? previousWorkouts.length : null,
      groups: [...current.entries()].filter(([, item]) => item.primary || item.secondary).map(([group, item]) => ({
        group, primarySets: item.primary, secondarySets: item.secondary, sharePct: round(item.primary / allPrimary * 100, 0),
        previousSharePct: previous && previousPrimary ? round(previous.get(group).primary / previousPrimary * 100, 0) : null,
      })).sort((a, b) => b.primarySets - a.primarySets),
      untrained: MAP_GROUPS.filter(group => !current.get(group).primary && !current.get(group).secondary),
    };
  }
  const placeMap = () => ({ element: document.querySelector('#tab-musclemap .training-map-layout'), where: 'beforebegin' });

  // ── Strength Standards ────────────────────────────────────────
  // Levels and how far toward the next one; no loads, so nothing hints at bodyweight.
  const LEVELS = [['Beginner', null], ['Novice', 'p25'], ['Intermediate', 'p50'], ['Advanced', 'p75'], ['Elite', 'p100']];
  function standing(value, standard) {
    const thresholds = LEVELS.map(([label, field]) => [label, field ? standard[field] : 0]).filter(([, threshold]) => threshold != null);
    let index = 0;
    for (let i = 1; i < thresholds.length; i++) if (value >= thresholds[i][1]) index = i;
    const next = thresholds[index + 1];
    return { level: thresholds[index][0], nextLevel: next ? next[0] : null,
      towardNextPct: next ? round(Math.max(0, Math.min(1, (value - thresholds[index][1]) / (next[1] - thresholds[index][1]))) * 100, 0) : null };
  }
  function standardsFacts() {
    const bodyweight = getBodyweightKg();
    if (!_prefs?.sex || !bodyweight) return null;
    const unitIsKg = dispUnit() === 'kg';
    const weightClass = findWeightClass(_prefs.sex, bodyweight);
    const ageBand = ageBandFromAge(_prefs.age);
    const { cur, prev } = strengthStandardsWindows();
    const best = list => {
      const map = {};
      for (const record of (_stdMetric === 'true-max' ? getAllTrueMaxes(list) : getAllPRs(list))) {
        const lift = EXERCISE_TO_STANDARD[String(record.name).toLowerCase()];
        if (!lift || map[lift] != null) continue;
        let value = record.e1rm;
        if (lift === 'Weighted Pull-Up' || lift === 'Weighted Dip') value += unitIsKg ? bodyweight : bodyweight * 2.205;
        map[lift] = value;
      }
      return map;
    };
    const now = best(cur), before = prev.length ? best(prev) : {};
    const lifts = [];
    for (const lift of ALL_STANDARD_LIFTS) {
      if (lift === '__BIG3_TOTAL__' || now[lift] == null) continue;
      const standard = getAdjustedStandards(lift, _prefs.sex, weightClass, ageBand);
      if (!standard) continue;
      const position = standing(now[lift], standard);
      const earlier = before[lift] != null ? standing(before[lift], standard) : null;
      lifts.push({ lift, ...position, levelBefore: earlier ? earlier.level : null, changePct: changePct(now[lift], before[lift]) });
    }
    if (lifts.length < 2) return null;
    const big3 = BIG3_LIFTS.every(lift => now[lift] != null) ? (() => {
      const standards = BIG3_LIFTS.map(lift => getAdjustedStandards(lift, _prefs.sex, weightClass, ageBand));
      if (standards.some(standard => !standard)) return null;
      const total = field => standards.some(standard => standard[field] == null) ? null : sum(standards, standard => standard[field]);
      return standing(sum(BIG3_LIFTS, lift => now[lift]), { p25: total('p25'), p50: total('p50'), p75: total('p75'), p100: total('p100') });
    })() : null;
    return {
      measure: _stdMetric === 'true-max' ? 'heaviest lift' : 'estimated max',
      window: _stdWindow === 'all' ? 'all-time best vs a year earlier' : 'last 12 months vs the 12 months before',
      big3Total: big3, lifts,
    };
  }
  const placeStandards = () => ({ element: document.getElementById('std-bars-container'), where: 'beforebegin' });

  // ── Endurance ─────────────────────────────────────────────────
  function enduranceFacts() {
    const activities = getFilteredEnduranceActivities();
    if (activities.length < 3) return null;
    const sports = new Map();
    for (const activity of activities) {
      const sport = String(activity.sport_type || activity.type || 'Other').replace(/([a-z])([A-Z])/g, '$1 $2');
      const item = sports.get(sport) || { sport, sessions: 0, km: 0, hours: 0, elevationM: 0, longestKm: 0, heartRates: [], paced: [] };
      const km = (Number(activity.distance) || 0) / 1000, seconds = Number(activity.moving_time) || 0;
      item.sessions++; item.km += km; item.hours += seconds / 3600; item.elevationM += Number(activity.total_elevation_gain) || 0;
      item.longestKm = Math.max(item.longestKm, km);
      if (activity.average_heartrate) item.heartRates.push(activity.average_heartrate);
      if (km >= 1 && seconds > 0) item.paced.push({ time: timeOf(activity.start_date), km, seconds });
      sports.set(sport, item);
    }
    const pace = list => { const km = sum(list, item => item.km); return km ? Math.round(sum(list, item => item.seconds) / km) : null; };
    const byWeek = new Map();
    for (const activity of activities) {
      const ago = weeksAgo(getWeekKey(new Date(activity.start_date)));
      const item = byWeek.get(ago) || { weeksAgo: ago, sessions: 0, km: 0, hours: 0 };
      item.sessions++; item.km += (Number(activity.distance) || 0) / 1000; item.hours += (Number(activity.moving_time) || 0) / 3600;
      byWeek.set(ago, item);
    }
    return {
      sessions: activities.length,
      sports: [...sports.values()].sort((a, b) => b.sessions - a.sessions).slice(0, 6).map(item => {
        const paced = item.paced.sort((a, b) => a.time - b.time);
        const half = Math.floor(paced.length / 2);
        return { sport: item.sport, sessions: item.sessions, km: round(item.km), hours: round(item.hours), elevationM: Math.round(item.elevationM),
          longestKm: round(item.longestKm), avgHeartRate: item.heartRates.length ? Math.round(average(item.heartRates)) : null,
          paceSecondsPerKm: pace(paced),
          paceFirstHalf: paced.length >= 4 ? pace(paced.slice(0, half)) : null, paceSecondHalf: paced.length >= 4 ? pace(paced.slice(half)) : null };
      }),
      weekly: [...byWeek.values()].sort((a, b) => a.weeksAgo - b.weeksAgo).slice(0, 16).map(item => ({ ...item, km: round(item.km), hours: round(item.hours) })),
    };
  }
  const placeEndurance = () => ({ element: document.getElementById('cardio-stats') });

  // ── Period vs Period ──────────────────────────────────────────
  // The whole of both periods, whatever the race chart's filter shows.
  function periodSummary(workouts) {
    const lifting = workouts.filter(workout => workout.exercises?.length);
    return { sessions: workouts.length, liftingSessions: lifting.length,
      hiitSessions: workouts.filter(workout => workout.workoutType === 'hiit').length,
      cardioSessions: workouts.filter(workout => workout.workoutType === 'cardio').length,
      sets: sum(lifting, workout => sum(workout.exercises, exercise => exercise.sets?.length)),
      volume: Math.round(sum(lifting, workoutVolume)),
      minutes: Math.round(sum(workouts, workout => Number(workout.duration) > 0 ? workout.duration / 60 : 0)),
      cardioKm: round(sum(workouts.filter(workout => workout.workoutType === 'cardio'), workout => (Number(workout.distance) || 0) / 1000)) };
  }
  function bests(workouts) {
    const map = new Map();
    for (const workout of workouts) for (const exercise of workout.exercises || []) {
      const key = analyticsExerciseKey(exercise);
      const item = map.get(key) || { exercise: key, best: 0, sets: 0, muscle: exercise.muscleGroup || null };
      item.sets += exercise.sets?.length || 0;
      for (const set of exercise.sets || []) {
        if (!set?.weight || !(set.reps >= 1 && set.reps <= 12)) continue;
        item.best = Math.max(item.best, calc1RM(toDisplayWeight(set.weight, set.unit), set.reps));
      }
      map.set(key, item);
    }
    return map;
  }
  function comparisonFacts() {
    const previousRange = getPreviousPeriodRange();
    if (!previousRange) return null;
    const { start, end } = getPeriodRange();
    const source = allWorkouts.length ? allWorkouts : workouts;
    const current = workoutsInPeriod(source, start, end || new Date());
    const previous = workoutsInPeriod(source, previousRange.start, previousRange.end);
    if (current.length + previous.length < 4) return null;
    const now = bests(current), before = bests(previous);
    const changes = [...now.values()].filter(item => item.best && before.get(item.exercise)?.best)
      .map(item => ({ exercise: item.exercise, now: round(item.best), before: round(before.get(item.exercise).best), changePct: changePct(item.best, before.get(item.exercise).best) }))
      .sort((a, b) => b.changePct - a.changePct);
    const muscles = new Map();
    for (const [map, field] of [[now, 'setsNow'], [before, 'setsBefore']]) for (const item of map.values()) {
      if (!item.muscle) continue;
      const entry = muscles.get(item.muscle) || { group: item.muscle, setsNow: 0, setsBefore: 0 };
      entry[field] += item.sets; muscles.set(item.muscle, entry);
    }
    const days = Math.round((timeOf(previousRange.end) - timeOf(previousRange.start)) / 86400000) + 1;
    return {
      unit: dispUnit(), daysPerPeriod: days, current: periodSummary(current), previous: periodSummary(previous),
      biggestGains: changes.filter(item => item.changePct > 0).slice(0, 6),
      biggestDrops: changes.filter(item => item.changePct < 0).reverse().slice(0, 4),
      exercisesOnlyNow: [...now.keys()].filter(key => !before.has(key)).length,
      exercisesDropped: [...before.keys()].filter(key => !now.has(key)).length,
      muscleSets: [...muscles.values()].sort((a, b) => b.setsNow - a.setsNow).slice(0, 10),
    };
  }
  const placeComparison = () => ({ element: document.getElementById('cmp-summary-grid') });

  // ── HIIT ──────────────────────────────────────────────────────
  function hiitFacts() {
    const sessions = getFilteredWorkouts().filter(workout => workout.workoutType === 'hiit');
    if (sessions.length < 3) return null;
    const effortOf = window.BarbellisticsLocalUI?.effortOf;
    const scores = effortOf ? sessions.map(workout => effortOf(workout)?.score).filter(Number.isFinite) : [];
    const timed = sessions.filter(workout => Number(workout.duration) > 0);
    const heartRates = sessions.map(workout => Number(workout.avgHeartRate)).filter(value => value > 0);
    const kinds = new Map();
    for (const workout of sessions) {
      const kind = String(workout.stravaType || workout.activityType || 'HIIT').replace(/([a-z])([A-Z])/g, '$1 $2');
      kinds.set(kind, (kinds.get(kind) || 0) + 1);
    }
    const all = getFilteredWorkouts();
    const byWeek = new Map();
    for (const workout of all) {
      const ago = weeksAgo(getWeekKey(dayOf(workout)));
      const item = byWeek.get(ago) || { weeksAgo: ago, hiit: 0, lifting: 0, endurance: 0, hiitMinutes: 0 };
      if (workout.workoutType === 'hiit') { item.hiit++; item.hiitMinutes += Number(workout.duration) > 0 ? workout.duration / 60 : 0; }
      else if (workout.workoutType === 'cardio') item.endurance++;
      else if (workout.exercises?.length) item.lifting++;
      byWeek.set(ago, item);
    }
    return {
      sessions: sessions.length,
      avgMinutes: timed.length ? Math.round(sum(timed, workout => workout.duration) / timed.length / 60) : null,
      withHeartRate: heartRates.length, avgHeartRate: heartRates.length ? Math.round(average(heartRates)) : null,
      scoredSessions: scores.length, avgEffort: scores.length ? Math.round(average(scores)) : null,
      hardOrIntense: scores.filter(score => score > 50).length,
      mix: [...kinds.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([kind, count]) => ({ kind, sessions: count })),
      weekly: [...byWeek.values()].sort((a, b) => a.weeksAgo - b.weeksAgo).slice(0, 16).map(item => ({ ...item, hiitMinutes: Math.round(item.hiitMinutes) })),
    };
  }
  const placeHiit = () => ({ element: document.getElementById('crossfit-stats') });

  // ── Hooks ─────────────────────────────────────────────────────
  const notes = {
    progress: () => show('progress', placeProgress, progressFacts, facts => `Based on ${plural(facts.sessionsInRange, 'session')} in ${facts.range}`),
    prs: () => show('prs', placeRecords, recordsFacts, facts => `Based on ${plural(facts.exercisesWithRecords, 'record')}`),
    volume: () => show('volume', placeVolume, volumeFacts, facts => `Based on ${plural(facts.sessions, 'session')} · ${plural(facts.weeksWithTraining, 'week')}`),
    musclemap: () => show('musclemap', placeMap, mapFacts, facts => `Based on ${plural(facts.sessions, 'session')} · ${plural(facts.primarySets, 'set')}`),
    standards: () => show('standards', placeStandards, standardsFacts, facts => `Based on ${plural(facts.lifts.length, 'lift')} · levels only, no loads`),
    endurance: () => show('endurance', placeEndurance, enduranceFacts, facts => `Based on ${plural(facts.sessions, 'session')}`),
    comparison: () => show('comparison', placeComparison, comparisonFacts, facts => `Based on ${plural(facts.current.sessions, 'session')} vs ${facts.previous.sessions}`),
    hiit: () => show('hiit', placeHiit, hiitFacts, facts => `Based on ${plural(facts.sessions, 'session')}`),
  };
  let lastRun = null;
  const run = kind => { lastRun = kind; try { notes[kind]?.(); } catch (error) { console.error(`AI tab notes: the ${kind} note failed.`, error); } };

  // After each render function, wherever it is called from (tab switch, exercise picker, toggles).
  const after = (name, kind) => {
    const original = window[name];
    if (typeof original !== 'function') { console.error(`AI tab notes: ${name} is missing, so the ${kind} tab has no note.`); return; }
    window[name] = function (...args) {
      const result = original.apply(this, args);
      run(kind);
      return result;
    };
  };
  after('renderProgressChart', 'progress');
  after('renderPRTable', 'prs');
  after('setPRMode', 'prs');
  after('renderVolumeTab', 'volume');
  after('setSecondaryMuscles', 'volume');
  after('renderStrengthStandards', 'standards');
  after('renderCardioTab', 'endurance');
  after('renderComparisonTab', 'comparison');
  after('renderCrossfitSection', 'hiit');
  const renderTab = _renderForTab;
  _renderForTab = function (name, workouts) {
    renderTab(name, workouts);
    if (name === 'musclemap') run('musclemap');
  };
  // Opening a tab that needs no redraw still brings its note up to date (a no-op when nothing changed).
  const baseSwitchTab = switchTab;
  switchTab = function (...args) {
    lastRun = null;
    const result = baseSwitchTab.apply(this, args);
    const active = document.body.dataset.activeTab;
    if (lastRun !== active) run(active);
    return result;
  };

  // Turning notes on or off, or switching provider, redraws the open tab's note.
  api.onChange?.(() => run(document.body.dataset.activeTab));
})();
