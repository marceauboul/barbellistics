// Desktop-only analysis for the CrossFit and Hyrox tabs (js/local-sports.js). Pure functions over
// merged workouts and saved results: no DOM, no globals except the optional benchmark catalog.
// Exposes window.BarbellisticsSportAnalysis.
(() => {
  const root = typeof window === 'undefined' ? globalThis : window;
  const DAY = 86400000;

  // ── Movements ─────────────────────────────────────────────────
  // CrossFit's three modalities (Glassman 2003): M monostructural, G gymnastics (body weight),
  // W weightlifting (external load). Order matters: the first pattern that matches wins.
  const LOADED = /barbell|dumbbell|kettlebell|machine|cable|plate|sandbag|weighted|smith|trap ?bar|landmine|ez ?bar|\bdb\b|\bkb\b|medicine ball|vest|goblet/;
  const MOVEMENTS = [
    ['ski', 'SkiErg', 'M', /\bski ?erg\b/],
    ['sled-push', 'Sled push', 'W', /\bsled\b.*\bpush|\bpush\b.*\bsled|prowler/],
    ['sled-pull', 'Sled pull', 'W', /\bsled\b.*\b(pull|drag)|\b(pull|drag)\b.*\bsled/],
    ['burpee-broad-jump', 'Burpee broad jump', 'G', /burpee broad ?jump/],
    ['wall-ball', 'Wall ball', 'W', /wall ?ball/],
    ['farmers-carry', 'Farmers carry', 'W', /farmer/],
    ['sandbag', 'Sandbag carry & lunge', 'W', /sandbag/],
    ['clean-jerk', 'Clean and jerk', 'W', /clean (and|&|\+) ?jerk|\bc ?& ?j\b/],
    ['thruster', 'Thruster', 'W', /thruster/],
    ['db-snatch-clean', 'Dumbbell / kettlebell snatch & clean', 'W', /(dumbbell|kettlebell|\bdb\b|\bkb\b|single arm|one arm).*(snatch|clean)|devil'?s press/],
    ['snatch', 'Snatch', 'W', /snatch/],
    ['clean', 'Clean', 'W', /\bcleans?\b/],
    ['bench', 'Bench press', 'W', /bench press|floor press|bench presses/],
    ['press-jerk', 'Press, push press & jerk', 'W', /\bjerks?\b|push press|strict press|overhead press|shoulder press|military press|^press$|landmine press|kettlebell press/],
    ['overhead-squat', 'Overhead squat', 'W', /overhead squat/],
    ['front-squat', 'Front squat', 'W', /front squat/],
    ['pistol', 'Pistol', 'G', /pistol/],
    ['lunge-loaded', 'Weighted lunge, split squat & step-up', 'W', /lunge|split squat|step ?ups?/, 'loaded'],
    ['lunge', 'Lunge & split squat', 'G', /lunge|split squat/],
    ['back-squat', 'Back squat', 'W', /\bsquat\b/, 'loaded'],
    ['air-squat', 'Air squat', 'G', /\bsquats?\b/],
    ['deadlift', 'Deadlift', 'W', /deadlift|\brdl\b/],
    ['kb-swing', 'Kettlebell swing', 'W', /\bswings?\b/],
    ['muscle-up', 'Muscle-up', 'G', /muscle ?ups?/],
    ['chest-to-bar', 'Chest-to-bar pull-up', 'G', /chest to bar|\bc2b\b|sternum pull/],
    ['pull-up', 'Pull-up', 'G', /\bpull ?ups?\b|\bchin ?ups?\b/, null, /scapular/],
    ['hspu', 'Handstand push-up', 'G', /handstand push|\bhspu\b/],
    ['handstand-walk', 'Handstand walk', 'G', /handstand walk/],
    ['wall-walk', 'Wall walk', 'G', /wall walk/],
    ['push-up', 'Push-up', 'G', /\bpush ?ups?\b|\bpress ?ups?\b/],
    ['dip', 'Dip', 'G', /\bdips?\b/],
    ['rope-climb', 'Rope climb', 'G', /rope climb/],
    ['toes-to-bar', 'Toes-to-bar', 'G', /toes to bar|\bt2b\b|\bttb\b/],
    ['knees-to-elbows', 'Knees-to-elbows & leg raise', 'G', /knees to elbows|\bk2e\b|hanging (knee|leg) raise/],
    ['back-extension', 'Back extension', 'G', /back extension|hip extension|hyperextension/],
    ['sit-up', 'Sit-up', 'G', /\bsit ?ups?\b|\bghd\b/],
    ['l-sit', 'L-sit', 'G', /\bl ?sit/],
    ['box-jump', 'Box jump', 'G', /box jump|box step/],
    ['burpee', 'Burpee', 'G', /burpee/],
    ['double-under', 'Double-under', 'M', /double ?unders?/],
    ['single-under', 'Jump rope', 'M', /single ?unders?|jump ?rope|skipping/],
    ['row', 'Row (erg)', 'M', /\browing\b|\brower\b|\brow ?erg\b|concept ?2|^row$|\d ?(m|km|meters?) row\b|\brow \d/],
    ['run', 'Run', 'M', /\brun(s|ning)?\b|\bjog|treadmill|\bsprint/],
    ['bike', 'Bike', 'M', /\bbike|cycling|airdyne|assault|echo/],
    ['swim', 'Swim', 'M', /\bswim/],
  ].map(([id, name, modality, pattern, requires = null, exclude = null]) => Object.freeze({ id, name, modality, pattern, requires, exclude }));
  const MOVEMENT_BY_ID = new Map(MOVEMENTS.map(m => [m.id, m]));
  const MODALITY_NAMES = Object.freeze({ M: 'Cardio', G: 'Gymnastics', W: 'Weightlifting' });
  // Movements counted in coverage (the Hyrox-only ones live in station coverage instead).
  const COVERAGE = MOVEMENTS.filter(m => !['sled-push', 'sled-pull', 'burpee-broad-jump', 'sandbag', 'ski'].includes(m.id));

  const fold = text => String(text || '').slice(0, 200).normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[-_/]+/g, ' ').replace(/\s+/g, ' ').trim();
  const isLoaded = (name, equipment) => LOADED.test(fold(equipment)) || LOADED.test(name);

  // One movement for one exercise name (with its equipment), or null.
  function movementOf(name, equipment = '') {
    const text = fold(name);
    if (!text) return null;
    const loaded = isLoaded(text, equipment);
    for (const m of MOVEMENTS) {
      if (!m.pattern.test(text) || m.exclude?.test(text)) continue;
      if (m.requires === 'loaded' && !loaded) continue;
      return m;
    }
    return null;
  }
  // Every movement named in a free text such as a benchmark prescription.
  function movementsIn(text) {
    const found = new Set();
    for (const part of String(text || '').split(/[,:;]|\bthen\b|\bwith a\b/i)) {
      const m = movementOf(part.replace(/\b\d+(\.\d+)?\s*\/\s*\d+(\.\d+)?\s*(lb|kg|in|ft)\b/gi, ''));
      if (m) found.add(m.id);
    }
    return [...found];
  }
  // A recorded activity's own type: Strava/Garmin sports that are a movement on their own.
  function activityMovement(w) {
    const type = String(w?.stravaData?.sport_type || w?.stravaType || w?.garminType || '').toLowerCase();
    if (/run/.test(type)) return 'run';
    if (/ride|cycl|bik/.test(type)) return 'bike';
    if (/row/.test(type)) return 'row';
    if (/swim/.test(type)) return 'swim';
    return null;
  }
  const isRun = w => w?.workoutType === 'cardio' && activityMovement(w) === 'run';

  // ── Dates ─────────────────────────────────────────────────────
  const pad = n => String(n).padStart(2, '0');
  const dayOf = date => { const d = new Date(date); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const parseDay = day => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d); };
  function weekOf(date) {
    const d = new Date(date); d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return dayOf(d);
  }
  const daysBetween = (a, b) => Math.round((parseDay(b) - parseDay(a)) / DAY);
  const recordKeys = w => (w?._records || []).map(r => r.key).filter(Boolean);
  const keyOf = w => recordKeys(w)[0] || null;
  const push = (list, key) => { if (key && !list.includes(key)) list.push(key); };
  const eightWeeks = () => Array.from({ length: 8 }, () => []);

  // What each session shows of M, G and W, and which named movements, from its exercises,
  // its activity type and any benchmark result saved for it.
  function sessionDetail(w, { resolve = e => e, resultsBySession = new Map() } = {}) {
    const modalities = new Set(), movements = new Set();
    for (const exercise of w.exercises || []) {
      const identity = resolve(exercise) || exercise;
      const m = movementOf(identity.name, identity.equipment);
      if (m) { movements.add(m.id); modalities.add(m.modality); }
      else if (isLoaded(fold(identity.name), identity.equipment)) modalities.add('W');
      else if (/^(none|bodyweight|body weight)$/i.test(String(identity.equipment || '').trim())) modalities.add('G');
    }
    const activity = activityMovement(w);
    if (activity && w.workoutType === 'cardio') { movements.add(activity); modalities.add('M'); }
    // A Strava "WeightTraining" activity without logged sets still says external load.
    if (!w.exercises?.length && w.workoutType === 'weightlifting') modalities.add('W');
    for (const key of recordKeys(w)) for (const id of resultsBySession.get(key) || []) {
      movements.add(id); modalities.add(MOVEMENT_BY_ID.get(id).modality);
    }
    return { modalities, movements };
  }

  function prescriptionMovements(results, catalog) {
    const byId = new Map((catalog || []).map(b => [b.id, b]));
    return results.filter(r => r.kind === 'crossfit' && byId.has(r.workout))
      .map(r => ({ result: r, movements: movementsIn(byId.get(r.workout).prescription) }));
  }
  function indexResults(results, catalog) {
    const bySession = new Map(), unlinked = [];
    for (const { result, movements } of prescriptionMovements(results, catalog)) {
      if (result.session) bySession.set(result.session, [...(bySession.get(result.session) || []), ...movements]);
      else unlinked.push({ date: result.date, movements });
    }
    return { bySession, unlinked };
  }

  // M / G / W balance over the sessions of a period.
  function balance(workouts, { results = [], catalog = [], resolve, from = null, to = null } = {}) {
    const { bySession, unlinked } = indexResults(results, catalog);
    const keys = new Set(workouts.flatMap(recordKeys));
    const totals = { M: 0, G: 0, W: 0 }, mix = { 1: 0, 2: 0, 3: 0 };
    const weeks = new Map();
    let noDetail = 0, sessions = 0;
    const week = key => { if (!weeks.has(key)) weeks.set(key, { week: key, M: 0, G: 0, W: 0, none: 0, keys: { M: [], G: [], W: [], none: [] } }); return weeks.get(key); };
    const add = (date, modalities, key = null) => {
      sessions++;
      const bucket = week(weekOf(date));
      if (!modalities.size) { noDetail++; bucket.none++; push(bucket.keys.none, key); return; }
      for (const m of modalities) { totals[m]++; bucket[m]++; push(bucket.keys[m], key); }
      mix[modalities.size]++;
    };
    for (const w of workouts) add(w.date, sessionDetail(w, { resolve, resultsBySession: bySession }).modalities, keyOf(w));
    // A result saved without a session counts as its own session, inside the period only.
    for (const u of unlinked) {
      if ((from && u.date < from) || (to && u.date > to)) continue;
      add(parseDay(u.date), new Set(u.movements.map(id => MOVEMENT_BY_ID.get(id).modality)));
    }
    // Results linked to a session outside this list are ignored here.
    void keys;
    const appearances = totals.M + totals.G + totals.W;
    return { sessions, noDetail, totals, appearances, mix, weeks: [...weeks.values()].sort((a, b) => a.week.localeCompare(b.week)) };
  }

  // When each movement was last done, and how often in the last 4 and 8 weeks.
  function coverage(workouts, { results = [], catalog = [], resolve, today = dayOf(new Date()), movements = COVERAGE } = {}) {
    const { bySession, unlinked } = indexResults(results, catalog);
    const stats = new Map(movements.map(m => [m.id, { movement: m, last: null, total: 0, last28: 0, last56: 0, weeks: Array(8).fill(0), weekKeys: eightWeeks() }]));
    const seen = (id, day, key = null) => {
      const s = stats.get(id);
      if (!s || day > today) return;
      s.total++;
      if (!s.last || day > s.last) s.last = day;
      const age = daysBetween(day, today);
      if (age < 28) s.last28++;
      if (age < 56) { s.last56++; s.weeks[7 - Math.floor(age / 7)]++; push(s.weekKeys[7 - Math.floor(age / 7)], key); }
    };
    for (const w of workouts) {
      const day = dayOf(w.date);
      for (const id of sessionDetail(w, { resolve, resultsBySession: bySession }).movements) seen(id, day, keyOf(w));
    }
    for (const u of unlinked) for (const id of new Set(u.movements)) seen(id, u.date);
    return [...stats.values()].map(s => ({ ...s, daysAgo: s.last ? daysBetween(s.last, today) : null }));
  }

  // ── HYROX stations ────────────────────────────────────────────
  const STATIONS = [
    ['ski', 'SkiErg', ['ski'], []],
    ['sled-push', 'Sled push', ['sled-push'], []],
    ['sled-pull', 'Sled pull', ['sled-pull'], []],
    ['burpee-broad-jump', 'Burpee broad jumps', ['burpee-broad-jump'], ['burpee']],
    ['row', 'Row', ['row'], []],
    ['farmers-carry', 'Farmers carry', ['farmers-carry'], []],
    ['sandbag-lunge', 'Sandbag lunges', [], ['sandbag', 'lunge', 'lunge-loaded']],
    ['wall-ball', 'Wall balls', ['wall-ball'], ['thruster']],
  ].map(([id, name, exact, related]) => Object.freeze({ id, name, exact, related }));
  const sandbagLunge = text => /sandbag/.test(text) && /lunge/.test(text);

  function stationCoverage(workouts, { results = [], resolve = e => e, today = dayOf(new Date()) } = {}) {
    const rows = STATIONS.map(s => ({ station: s, last: null, lastSource: null, last28: 0, last56: 0, weeks: Array(8).fill(0), weekKeys: eightWeeks(), related: null }));
    const hit = (row, day, source, relatedOnly, key = null) => {
      if (day > today) return;
      if (relatedOnly) { if (!row.related || day > row.related.day) row.related = { day, source }; return; }
      if (!row.last || day > row.last) { row.last = day; row.lastSource = source; }
      const age = daysBetween(day, today);
      if (age < 28) row.last28++;
      if (age < 56) { row.last56++; row.weeks[7 - Math.floor(age / 7)]++; push(row.weekKeys[7 - Math.floor(age / 7)], key); }
    };
    for (const w of workouts) {
      const day = dayOf(w.date);
      const exact = new Map(), related = new Map();
      for (const exercise of w.exercises || []) {
        const identity = resolve(exercise) || exercise;
        const m = movementOf(identity.name, identity.equipment);
        if (sandbagLunge(fold(identity.name))) exact.set('sandbag-lunge', identity.name);
        if (!m) continue;
        for (const s of STATIONS) {
          if (s.exact.includes(m.id)) exact.set(s.id, identity.name);
          else if (s.related.includes(m.id)) related.set(s.id, identity.name);
        }
      }
      if (w.workoutType === 'cardio' && activityMovement(w) === 'row') exact.set('row', 'Rowing activity');
      for (const row of rows) {
        if (exact.has(row.station.id)) hit(row, day, exact.get(row.station.id), false, keyOf(w));
        else if (related.has(row.station.id)) hit(row, day, related.get(row.station.id), true, keyOf(w));
      }
    }
    // A saved race covers every station on its day.
    for (const r of results) if (r.kind === 'hyrox') for (const row of rows) hit(row, r.date, 'HYROX race', false, r.session || null);
    return rows.map(row => ({ ...row, daysAgo: row.last ? daysBetween(row.last, today) : null,
      related: row.related && (!row.last || row.related.day > row.last) ? { ...row.related, daysAgo: daysBetween(row.related.day, today) } : null }));
  }

  // ── Running vs strength ───────────────────────────────────────
  // Weekly run km and sessions against strength and station sessions. The 1:1 to 2:1 band is a
  // coaching norm across HYROX sources, not an official rule.
  function runVsStrength(workouts, { resolve = e => e, today = dayOf(new Date()), weeks: count = 12 } = {}) {
    const current = weekOf(parseDay(today));
    const weeks = [];
    for (let i = count - 1; i >= 0; i--) {
      const start = parseDay(current); start.setDate(start.getDate() - i * 7);
      weeks.push({ week: dayOf(start), runKm: 0, runs: 0, strength: 0, stations: 0, hiit: 0, partial: i === 0, keys: { runs: [], strength: [], stations: [] } });
    }
    const byWeek = new Map(weeks.map(w => [w.week, w]));
    const stationIds = new Set(STATIONS.flatMap(s => s.exact));
    for (const w of workouts) {
      const bucket = byWeek.get(weekOf(w.date));
      if (!bucket || dayOf(w.date) > today) continue;
      if (isRun(w)) { bucket.runs++; bucket.runKm += Math.max(0, Number(w.distance) || 0) / 1000; push(bucket.keys.runs, keyOf(w)); continue; }
      let station = false, loaded = false;
      for (const exercise of w.exercises || []) {
        const identity = resolve(exercise) || exercise;
        const m = movementOf(identity.name, identity.equipment);
        if ((m && stationIds.has(m.id)) || sandbagLunge(fold(identity.name))) station = true;
        if (isLoaded(fold(identity.name), identity.equipment) || m?.modality === 'W') loaded = true;
      }
      if (w.workoutType === 'cardio' && activityMovement(w) === 'row') station = true;
      if (station) { bucket.stations++; push(bucket.keys.stations, keyOf(w)); }
      else if (w.workoutType === 'weightlifting' || loaded) { bucket.strength++; push(bucket.keys.strength, keyOf(w)); }
      else if (w.workoutType === 'hiit') bucket.hiit++;
    }
    for (const w of weeks) w.runKm = Math.round(w.runKm * 10) / 10;
    // The ratio uses the last four complete weeks.
    const recent = weeks.filter(w => !w.partial).slice(-4);
    const runs = recent.reduce((n, w) => n + w.runs, 0);
    const strength = recent.reduce((n, w) => n + w.strength + w.stations, 0);
    const ratio = strength ? runs / strength : null;
    const status = !runs && !strength ? 'none' : !strength ? 'run-only' : ratio > 2 ? 'run-heavy' : ratio < 1 ? 'strength-heavy' : 'balanced';
    return { weeks, recent: { runs, strength, ratio, status, km: Math.round(recent.reduce((n, w) => n + w.runKm, 0) * 10) / 10 } };
  }

  // ── Compromised runs ──────────────────────────────────────────
  // A run that starts within 30 minutes of the end of a lifting or HIIT session (10 minutes of
  // overlap allowed for clock differences). Only sessions with recorded start times count.
  function compromisedRuns(workouts, { today = dayOf(new Date()), gapMinutes = 30, lookbackDays = 365 } = {}) {
    const timed = workouts.filter(w => w.timePrecision !== 'day' && Number.isFinite(+new Date(w.date)) && dayOf(w.date) <= today)
      .sort((a, b) => new Date(a.date) - new Date(b.date));
    const seconds = w => Number(w.duration) > 0 ? Number(w.duration) : Number(w.movingTime) > 0 ? Number(w.movingTime) : 0;
    const pace = w => { const km = (Number(w.distance) || 0) / 1000; const s = Number(w.movingTime) > 0 ? Number(w.movingTime) : seconds(w); return km >= 1 && s > 0 ? s / km : null; };
    const list = [], fresh = [];
    const since = (() => { const d = parseDay(today); d.setDate(d.getDate() - lookbackDays); return dayOf(d); })();
    for (let i = 0; i < timed.length; i++) {
      const run = timed[i];
      if (!isRun(run) || dayOf(run.date) < since) continue;
      const start = +new Date(run.date);
      let before = null, recentWork = false;
      for (let j = i - 1; j >= 0; j--) {
        const w = timed[j];
        const wStart = +new Date(w.date);
        if (start - wStart > 6 * 3600000) break;
        if (!['weightlifting', 'hiit'].includes(w.workoutType) || !seconds(w)) continue;
        const gap = (start - (wStart + seconds(w) * 1000)) / 60000;
        if (gap <= 180) recentWork = true;
        if (gap >= -10 && gap <= gapMinutes && !before) before = { workout: w, gap: Math.max(0, Math.round(gap)) };
      }
      const p = pace(run);
      if (before) list.push({ run, after: before.workout, gapMinutes: before.gap, pace: p, km: Math.round((Number(run.distance) || 0) / 100) / 10 });
      else if (!recentWork && p) fresh.push({ pace: p, km: (Number(run.distance) || 0) / 1000 });
    }
    const median = values => { if (!values.length) return null; const s = [...values].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
    // Compare like with like: at least 3 compromised runs with distance, against fresh runs of a
    // similar length (half to twice the typical compromised distance).
    const paced = list.filter(x => x.pace);
    const typicalKm = median(paced.map(x => x.km));
    const similar = typicalKm ? fresh.filter(f => f.km >= typicalKm / 2 && f.km <= typicalKm * 2) : [];
    const enough = paced.length >= 3 && similar.length >= 3;
    const compromisedPace = enough ? median(paced.map(x => x.pace)) : null, freshPace = enough ? median(similar.map(f => f.pace)) : null;
    const last56 = list.filter(x => daysBetween(dayOf(x.run.date), today) < 56).length;
    return { runs: list.reverse(), last56, compromisedPace, freshPace, freshCount: similar.length, paced: paced.length, typicalKm,
      difference: compromisedPace && freshPace ? Math.round(compromisedPace - freshPace) : null };
  }

  // ── HYROX splits ──────────────────────────────────────────────
  const STATION_NAMES = Object.freeze(STATIONS.map(s => s.name));
  // Rox Lyfe, "HYROX: from average to elite" (2022 snapshot). Men: per station; women: totals only.
  const SPLIT_REFERENCE = Object.freeze({
    men: { label: "Men's Pro (Rox Lyfe, 2022)", stations: { elite: [227, 165, 194, 141, 238, 97, 183, 265], pro90: [257, 220, 391, 315, 275, 152, 322, 458] },
      runs: { elite: 1846, pro90: 2546 }, roxzone: { elite: 174, pro90: 418 } },
    women: { label: "Women's (Rox Lyfe, 2022)", stations: null, runs: { elite: 2067, pro90: 2649 }, roxzone: { elite: 227, pro90: 372 } },
  });
  // HyroxDataLab, season 8 (n = 12,479).
  const TYPICAL_SHARES = Object.freeze({ runs: 0.52, stations: 0.40, roxzone: 0.08 });
  const referenceFor = division => /_men$/.test(division || '') ? 'men' : /_women$/.test(division || '') ? 'women' : null;

  function validSplits(splits) {
    const okList = list => Array.isArray(list) && list.length === 8 && list.every(s => Number.isInteger(s) && s > 0 && s <= 3600);
    return !!splits && okList(splits.runs) && okList(splits.stations) && (splits.roxzone == null || (Number.isInteger(splits.roxzone) && splits.roxzone > 0 && splits.roxzone <= 3600));
  }
  function splitAnalysis(race) {
    const splits = race?.splits;
    if (!validSplits(splits)) return null;
    const sum = list => list.reduce((a, b) => a + b, 0);
    const runs = sum(splits.runs), stations = sum(splits.stations);
    const total = race.score?.seconds || 0;
    // Without a Roxzone split, the rest of the finish time is the Roxzone.
    const roxzone = splits.roxzone ?? (total > runs + stations ? total - runs - stations : null);
    const counted = runs + stations + (roxzone || 0);
    const shares = counted ? { runs: runs / counted, stations: stations / counted, roxzone: (roxzone || 0) / counted } : null;
    const ordered = splits.runs.map((seconds, index) => ({ index, seconds })).sort((a, b) => a.seconds - b.seconds);
    const firstHalf = sum(splits.runs.slice(0, 4)) / 4, secondHalf = sum(splits.runs.slice(4)) / 4;
    const reference = referenceFor(race.division);
    const ref = reference ? SPLIT_REFERENCE[reference] : null;
    const gap = total ? total - counted : null;
    return {
      runs, stations, roxzone, roxzoneEstimated: splits.roxzone == null && roxzone != null, counted, total, gap,
      shares, typical: TYPICAL_SHARES,
      fastest: ordered[0], slowest: ordered.at(-1), spread: ordered.at(-1).seconds - ordered[0].seconds,
      averageRun: runs / 8, firstHalf, secondHalf, fade: Math.round(secondHalf - firstHalf),
      reference: ref ? { key: reference, ...ref } : null,
      // The station that costs the most time against the faster ~90-minute reference.
      biggestGap: ref?.stations ? splits.stations.map((s, i) => ({ index: i, name: STATION_NAMES[i], seconds: s - ref.stations.pro90[i] }))
        .sort((a, b) => b.seconds - a.seconds)[0] : null,
    };
  }

  // ── Strength levels ───────────────────────────────────────────
  // "Athletic Skill Levels I–IV" (Dave Werner, CrossFit Seattle, 2007). Bodyweight multiples, not
  // split by sex, not an official CrossFit standard.
  const LIFT_LEVELS = [
    ['squat', 'Back squat', [null, 1, 1.5, 2], name => /\bsquat\b/.test(name) && !/front|overhead|split|goblet|pistol|air|bodyweight|jump|sumo|hack|belt|zercher|box|bulgarian|wall/.test(name)],
    ['deadlift', 'Deadlift', [0.75, 1.5, 2, 2.5], name => /deadlift/.test(name) && !/romanian|stiff|single|\brdl\b|high pull|deficit|snatch grip/.test(name)],
    ['clean', 'Clean', [null, 0.75, 1, 1.5], name => /\bclean/.test(name)],
    ['snatch', 'Snatch', [null, 0.5, 1, 1.25], name => /snatch/.test(name)],
    ['press', 'Strict press', [0.25, 0.5, 0.75, 1], name => /(overhead|shoulder|military|strict) press|^press$|^barbell press$/.test(name) && !/push|seated|landmine|behind|z press|bench|incline/.test(name)],
  ].map(([id, name, multiples, test]) => Object.freeze({ id, name, multiples, test, maxReps: ['clean', 'snatch'].includes(id) ? 3 : 10 }));
  const SKILL_LEVELS = [
    ['pull-up', 'Pull-ups', [3, 20, 40, null], ['pull-up', 'chest-to-bar']],
    ['muscle-up', 'Muscle-ups', [null, 1, 10, 15], ['muscle-up']],
    ['hspu', 'Handstand push-ups', [null, null, 10, null], ['hspu']],
  ].map(([id, name, reps, movements]) => Object.freeze({ id, name, reps, movements }));
  const kgOf = (weight, unit) => /lb/i.test(unit || '') ? weight / 2.20462 : weight;
  const nonBarbell = (name, equipment) => /dumbbell|kettlebell|\bdb\b|\bkb\b|single arm|one arm|machine|smith|cable|band/.test(`${name} ${fold(equipment)}`);

  function strengthLevels(workouts, { bodyweightKg = 0, calc1RM = (w, r) => r === 1 ? w : w * (1 + r / 30), resolve = e => e } = {}) {
    const lifts = new Map(LIFT_LEVELS.map(l => [l.id, null]));
    const skills = new Map(SKILL_LEVELS.map(s => [s.id, null]));
    for (const w of workouts) {
      const day = dayOf(w.date);
      for (const exercise of w.exercises || []) {
        const identity = resolve(exercise) || exercise;
        const name = fold(identity.name);
        const movement = movementOf(identity.name, identity.equipment);
        const lift = nonBarbell(name, identity.equipment) ? null : LIFT_LEVELS.find(l => l.test(name));
        const skill = movement && SKILL_LEVELS.find(s => s.movements.includes(movement.id));
        for (const set of exercise.sets || []) {
          const reps = Number(set.reps);
          if (!Number.isInteger(reps) || reps < 1) continue;
          // Estimates from high reps overstate Olympic lifts, so cleans and snatches use triples or less.
          if (lift && Number(set.weight) > 0 && reps <= (lift.maxReps || 10)) {
            const kg = kgOf(Number(set.weight), set.unit);
            const e1rm = calc1RM(kg, reps);
            const best = lifts.get(lift.id);
            if (Number.isFinite(e1rm) && (!best || e1rm > best.e1rm)) lifts.set(lift.id, { e1rm, kg, reps, date: day, exercise: identity.name });
          }
          if (skill && reps <= 200) {
            const best = skills.get(skill.id);
            if (!best || reps > best.reps) skills.set(skill.id, { reps, date: day, exercise: identity.name });
          }
        }
      }
    }
    const levelFrom = (value, thresholds) => {
      let level = 0;
      thresholds.forEach((t, i) => { if (t != null && value >= t) level = i + 1; });
      const nextIndex = thresholds.findIndex((t, i) => i >= level && t != null);
      return { level, next: nextIndex >= 0 ? { level: nextIndex + 1, value: thresholds[nextIndex] } : null };
    };
    return {
      bodyweightKg,
      lifts: LIFT_LEVELS.map(l => {
        const best = lifts.get(l.id);
        if (!best || !bodyweightKg) return { lift: l, best, ratio: null, level: 0, next: null };
        const ratio = best.e1rm / bodyweightKg;
        const { level, next } = levelFrom(ratio + 1e-9, l.multiples);
        return { lift: l, best, ratio, level, next: next && { level: next.level, multiple: next.value, kg: next.value * bodyweightKg } };
      }),
      skills: SKILL_LEVELS.map(s => {
        const best = skills.get(s.id);
        const { level, next } = best ? levelFrom(best.reps, s.reps) : { level: 0, next: null };
        return { skill: s, best, level, next: best && next && { level: next.level, reps: next.value } };
      }),
    };
  }

  root.BarbellisticsSportAnalysis = Object.freeze({
    MOVEMENTS, MOVEMENT_BY_ID, MODALITY_NAMES, COVERAGE, STATIONS, STATION_NAMES, SPLIT_REFERENCE, TYPICAL_SHARES, LIFT_LEVELS, SKILL_LEVELS,
    fold, movementOf, movementsIn, activityMovement, isRun, weekOf, dayOf, sessionDetail,
    balance, coverage, stationCoverage, runVsStrength, compromisedRuns, validSplits, splitAnalysis, referenceFor, strengthLevels,
  });
})();
