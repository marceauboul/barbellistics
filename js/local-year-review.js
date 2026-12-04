// Desktop-only "Year in review": a read-only summary of one calendar year,
// computed locally from the canonical (already deduplicated) library.
// The pure builder is also loaded by the node tests; no storage or network I/O.
(() => {
  const KG_PER_LB = 1 / 2.20462;
  const LOAD_TOLERANCE_KG = 0.005;
  const positive = n => typeof n === 'number' && Number.isFinite(n) && n > 0;
  const pad = n => String(n).padStart(2, '0');
  const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  function dayOf(workout) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(workout?._calendarDay || '')) return workout._calendarDay;
    const d = new Date(workout?.date);
    return Number.isFinite(+d) ? dayKey(d) : null;
  }
  const atNoon = day => new Date(`${day}T12:00:00`);
  function addDays(day, amount) { const d = atNoon(day); d.setDate(d.getDate() + amount); return dayKey(d); }
  const mondayOf = day => addDays(day, -((atNoon(day).getDay() + 6) % 7));
  const duration = w => positive(w.duration) ? w.duration : positive(w.movingTime) ? w.movingTime : 0;
  const workSet = set => set && set.isCompleted !== false && set.type !== 'warmup' && set.set_type !== 'warmup';
  const assisted = ex => /assisted/i.test(ex.exerciseType || ex.type || ex.name || '');
  function setKg(set) {
    const unit = String(set.unit || '').toLowerCase().replace(/s$/, '');
    if (!positive(set.weight) || !['lb', 'kg'].includes(unit)) return null;
    return unit === 'lb' ? set.weight * KG_PER_LB : set.weight;
  }
  const defaultKey = ex => ex.equipment ? `${ex.name}, ${ex.equipment}` : ex.name;
  // Added load on a bodyweight lift is not its total load, so a % gain would mislead.
  const defaultBodyweight = ex => /^(?:reps_only|bodyweight(?:_weighted|_assisted)?)$/i.test(ex.exerciseType || ex.type || '')
    || /^(?:assisted )?body ?weight$/i.test(ex.equipment || '')
    || /\b(?:pull|chin)[ -]?ups?\b|\bdips?\b|\bpush[ -]?ups?\b|\bmuscle[ -]?ups?\b/i.test(ex.name || '');
  const epley = (kg, reps) => reps === 1 ? kg : kg * (1 + reps / 30);
  const SPORTS = {
    Run:'Running', TrailRun:'Running', VirtualRun:'Running', Ride:'Cycling', VirtualRide:'Cycling',
    MountainBikeRide:'Cycling', GravelRide:'Cycling', EBikeRide:'Cycling', Swim:'Swimming', Rowing:'Rowing',
    Walk:'Walking', Hike:'Hiking',
  };

  function years(workouts, now = new Date()) {
    const today = dayKey(now);
    const found = new Set();
    for (const w of workouts || []) { const day = dayOf(w); if (day && day <= today) found.add(Number(day.slice(0, 4))); }
    return [...found].sort((a, b) => b - a);
  }
  // In January the year that just ended is the one worth celebrating.
  function defaultYear(workouts, now = new Date()) {
    const available = years(workouts, now);
    if (!available.length) return null;
    const year = now.getFullYear();
    if (now.getMonth() === 0 && available.includes(year - 1)) return year - 1;
    return available.includes(year) ? year : available[0];
  }

  function build(workouts, year, { now = new Date(), keyOf = defaultKey, e1rm = epley, isBodyweight = defaultBodyweight } = {}) {
    const today = dayKey(now);
    const start = `${year}-01-01`;
    const yearEnd = `${year}-12-31`;
    const end = yearEnd < today ? yearEnd : today;
    const valid = (workouts || []).filter(w => { const day = dayOf(w); return day && day <= today; });
    const rows = valid.filter(w => { const day = dayOf(w); return day >= start && day <= end; })
      .sort((a, b) => dayOf(a).localeCompare(dayOf(b)));

    const months = Array.from({ length: 12 }, () => ({ count: 0, minutes: 0 }));
    const weekdays = Array(7).fill(0); // Monday first
    const weeks = new Map();
    const types = { weightlifting: 0, cardio: 0, hiit: 0, other: 0 };
    const exercises = new Map();
    const sports = new Map();
    const activeDays = new Set();
    let minutes = 0, timed = 0, loadKg = 0, workSets = 0, longest = null;
    for (const w of rows) {
      const day = dayOf(w), d = atNoon(day);
      activeDays.add(day);
      months[d.getMonth()].count++;
      weekdays[(d.getDay() + 6) % 7]++;
      types[Object.hasOwn(types, w.workoutType) ? w.workoutType : 'other']++;
      const seconds = duration(w);
      if (seconds) { minutes += seconds / 60; timed++; months[d.getMonth()].minutes += seconds / 60; }
      const weekStart = mondayOf(day);
      const week = weeks.get(weekStart) || { start: weekStart, count: 0, loadKg: 0 };
      week.count++;
      for (const ex of w.exercises || []) {
        if (!ex?.name) continue;
        const sets = (ex.sets || []).filter(set => workSet(set) && positive(set.reps));
        if (!sets.length) continue;
        const key = keyOf(ex);
        const entry = exercises.get(key) || { key, sets: 0, sessions: new Set() };
        entry.sets += sets.length; entry.sessions.add(day);
        exercises.set(key, entry);
        workSets += sets.length;
        if (assisted(ex)) continue;
        for (const set of sets) {
          const kg = setKg(set);
          if (kg) { loadKg += kg * set.reps; week.loadKg += kg * set.reps; }
        }
      }
      weeks.set(weekStart, week);
      const sport = SPORTS[w.stravaType];
      if (w.workoutType === 'cardio' && sport && positive(w.distance)) {
        const total = sports.get(sport) || { sport, meters: 0, sessions: 0 };
        total.meters += w.distance; total.sessions++;
        sports.set(sport, total);
        if (!longest || w.distance > longest.meters) longest = { sport, meters: w.distance, day, workout: w };
      }
    }

    // Consecutive Monday-start weeks with at least one workout.
    let streak = null, run = null;
    for (const week of [...weeks.values()].sort((a, b) => a.start.localeCompare(b.start))) {
      run = run && addDays(run.last, 7) === week.start ? { first: run.first, last: week.start, weeks: run.weeks + 1 }
        : { first: week.start, last: week.start, weeks: 1 };
      if (!streak || run.weeks > streak.weeks) streak = run;
    }
    const heaviestWeek = [...weeks.values()].filter(w => w.loadKg > 0)
      .reduce((best, w) => !best || w.loadKg > best.loadKg ? w : best, null);
    const busiestMonthIndex = months.reduce((best, m, i) => m.count > months[best].count ? i : best, 0);
    const favoriteWeekday = weekdays.reduce((best, n, i) => n > weekdays[best] ? i : best, 0);
    const topExercises = [...exercises.values()].sort((a, b) => b.sets - a.sets || a.key.localeCompare(b.key))
      .slice(0, 3).map(({ key, sets, sessions }) => ({ key, sets, sessions: sessions.size }));

    return {
      year, start, end, partial: end < yearEnd,
      count: rows.length, activeDays: activeDays.size, minutes, timed, loadKg, workSets, types, months,
      busiestMonth: rows.length ? { index: busiestMonthIndex, ...months[busiestMonthIndex] } : null,
      favoriteWeekday: rows.length ? { index: favoriteWeekday, count: weekdays[favoriteWeekday] } : null,
      streak, heaviestWeek, topExercises,
      sports: [...sports.values()].sort((a, b) => b.meters - a.meters), longest,
      ...strength(valid, start, end, keyOf, e1rm, isBodyweight),
    };
  }

  // All-time bests use exact reps and logged weight. Gains use estimated 1RM from
  // sets of 10 reps or fewer, where 1RM formulas are reasonably reliable.
  function strength(valid, start, end, keyOf, e1rm, isBodyweight) {
    const entries = [];
    for (const w of valid) {
      const day = dayOf(w);
      if (day > end) continue;
      for (const ex of w.exercises || []) {
        if (!ex?.name || assisted(ex)) continue;
        for (const set of ex.sets || []) {
          if (!workSet(set) || !Number.isInteger(set.reps) || set.reps < 1) continue;
          const kg = setKg(set);
          if (kg) entries.push({ key: keyOf(ex), day, kg, reps: set.reps, workout: w, bodyweight: isBodyweight(ex) });
        }
      }
    }
    entries.sort((a, b) => a.day.localeCompare(b.day));

    const bestByReps = new Map(), recordEvents = new Set(), recordExercises = new Set();
    let i = 0;
    while (i < entries.length) {
      const day = entries[i].day, sameDay = [];
      while (i < entries.length && entries[i].day === day) sameDay.push(entries[i++]);
      const updates = new Map();
      for (const e of sameDay) {
        const id = JSON.stringify([e.key, e.reps]);
        const prior = bestByReps.get(id);
        if (day >= start && prior != null && e.kg > prior + LOAD_TOLERANCE_KG) { recordEvents.add(`${day}|${id}`); recordExercises.add(e.key); }
        if (!updates.has(id) || e.kg > updates.get(id)) updates.set(id, e.kg);
      }
      for (const [id, kg] of updates) if (!bestByReps.has(id) || kg > bestByReps.get(id)) bestByReps.set(id, kg);
    }

    const perKey = new Map();
    for (const e of entries) {
      if (e.reps > 10 || e.bodyweight) continue;
      const value = e1rm(e.kg, e.reps);
      const item = perKey.get(e.key) || { before: null, days: new Map() };
      if (e.day < start) { if (!item.before || value > item.before.value) item.before = { value, day: e.day, workout: e.workout }; }
      else {
        const best = item.days.get(e.day);
        if (!best || value > best.value) item.days.set(e.day, { value, day: e.day, workout: e.workout });
      }
      perKey.set(e.key, item);
    }
    const gains = [];
    for (const [key, { before, days }] of perKey) {
      const sessions = [...days.values()].sort((a, b) => a.day.localeCompare(b.day));
      if (!sessions.length) continue;
      const best = sessions.reduce((top, s) => s.value > top.value ? s : top);
      const baseline = before || (sessions.length >= 3 ? sessions[0] : null);
      if (!baseline || best === baseline || best.value <= baseline.value + LOAD_TOLERANCE_KG) continue;
      const change = (best.value / baseline.value - 1) * 100;
      if (change < 1) continue;
      gains.push({ key, fromKg: baseline.value, toKg: best.value, change, basis: before ? 'before' : 'first',
        fromDay: baseline.day, toDay: best.day, fromWorkout: baseline.workout, toWorkout: best.workout, sessions: sessions.length });
    }
    gains.sort((a, b) => b.change - a.change || a.key.localeCompare(b.key));
    return { records: recordEvents.size, recordExercises: recordExercises.size, gains: gains.slice(0, 3) };
  }

  // Prefer a comparison that lands on a friendly multiple (about 3× to 40×).
  function pickComparison(examples, total) {
    if (!positive(total)) return null;
    let best = null, bestScore = Infinity;
    examples.forEach((example, index) => {
      const ratio = total / example.base;
      if (ratio < 1.5 || ratio > 500) return;
      const score = Math.abs(Math.log(ratio / 12));
      if (score < bestScore) { best = { ...example, index, ratio }; bestScore = score; }
    });
    return best;
  }

  const api = { build, years, defaultYear, pickComparison };
  window.BarbellisticsYearReview = api;
  if (!window.barbellisticsLocal) return;

  // ── Desktop UI ─────────────────────────────────────────────
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });
  const compact = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });
  const ratioFormat = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 2 });
  const monthName = new Intl.DateTimeFormat(undefined, { month: 'long' });
  const monthShort = new Intl.DateTimeFormat(undefined, { month: 'narrow' });
  const weekdayName = new Intl.DateTimeFormat(undefined, { weekday: 'long' });
  const shortDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
  const unit = () => (typeof dispUnit === 'function' ? dispUnit() : 'lb');
  const toUnit = kg => unit() === 'kg' ? kg : kg / KG_PER_LB;
  const weightText = kg => `${number.format(toUnit(kg))} ${unit()}`;
  const tonnage = kg => `${compact.format(toUnit(kg))} ${unit()}`;
  const hours = minutes => minutes >= 90 ? `${number.format(Math.round(minutes / 60))} hr` : `${number.format(Math.round(minutes))} min`;
  const km = meters => `${number.format(meters / 1000)} km`;
  const plural = (n, one, many = `${one}s`) => `${number.format(n)} ${n === 1 ? one : many}`;
  const monthOf = index => monthName.format(new Date(2026, index, 15));
  const weekdayOf = index => weekdayName.format(new Date(2026, 0, 5 + index)); // Jan 5, 2026 is a Monday
  const rangeText = (first, last) => shortDate.formatRange(atNoon(first), atNoon(last));
  const reimagine = pick => pick && (pick.ratio < 1.5 ? `About ${pick.name}` : `About ${ratioFormat.format(Math.round(pick.ratio))} × ${pick.name}`);

  let overlay = null, opener = null, year = null, model = null, evidence = [];
  const library = () => (typeof allWorkouts !== 'undefined' ? allWorkouts : []);
  function compute() {
    model = build(library(), year, {
      keyOf: typeof analyticsExerciseKey === 'function' ? analyticsExerciseKey : defaultKey,
      e1rm: typeof calc1RM === 'function' ? (kg, reps) => calc1RM(kg, reps) : epley,
      isBodyweight: ex => defaultBodyweight(ex) || (typeof BW_MULTIPLIER !== 'undefined' && Object.hasOwn(BW_MULTIPLIER, ex.name)),
    });
    const comparisons = window.BarbellisticsLocalOverview || {};
    model.timeExample = pickComparison(comparisons.timeComparisons || [], model.minutes);
    model.weightExample = pickComparison(comparisons.weightComparisons || [], model.loadKg);
    return model;
  }

  function render() {
    const m = compute();
    evidence = [];
    const evidenceButton = (workout, label) => {
      if (!workout) return '';
      evidence.push(workout);
      return `<button type="button" class="yr-link" data-yr-workout="${evidence.length - 1}">${escape(label)} <span aria-hidden="true">›</span></button>`;
    };
    const available = years(library());
    const yearOptions = available.map(y => `<option value="${y}"${y === m.year ? ' selected' : ''}>${y}</option>`).join('');
    const dates = `${rangeText(m.start, m.end)}${m.partial ? ' · so far' : ''}`;
    const maxMonth = Math.max(1, ...m.months.map(x => x.count));
    const monthBars = m.months.map((month, index) => {
      const future = `${m.year}-${pad(index + 1)}-01` > m.end;
      const busiest = m.busiestMonth && index === m.busiestMonth.index && month.count;
      return `<li class="${busiest ? 'is-peak' : ''}${future ? ' is-future' : ''}" title="${escape(monthOf(index))}: ${plural(month.count, 'session')}">
        <span class="yr-month-bar" style="block-size:${future ? 0 : Math.max(month.count ? 6 : 2, 100 * month.count / maxMonth)}%"></span>
        <b>${month.count || ''}</b><small>${escape(monthShort.format(new Date(2026, index, 15)))}</small></li>`;
    }).join('');
    const categories = { weightlifting: 'Lifting', cardio: 'Cardio', hiit: typeof getHiitLabel === 'function' ? getHiitLabel() : 'HIIT', other: 'Other' };
    const mixEntries = Object.entries(m.types).filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
    const mixBars = mixEntries.map(([type, n]) => `<span data-kind="${type}" style="flex-grow:${n}"></span>`).join('');
    const mix = mixEntries.map(([type, n]) => `<li data-kind="${type}">${escape(categories[type])} <b>${Math.round(100 * n / m.count)}%</b></li>`).join('');
    const gains = m.gains.map(g => `<li><div><strong>${escape(g.key)}</strong>
        <span class="yr-gain-values">${weightText(g.fromKg)} <i aria-hidden="true">→</i> <b>${weightText(g.toKg)}</b></span>
        <small>Est. 1RM · ${g.basis === 'before' ? `best before ${m.year}` : `first ${m.year} session, ${escape(shortDate.format(atNoon(g.fromDay)))}`} → ${escape(shortDate.format(atNoon(g.toDay)))}</small>
        <div class="yr-links">${evidenceButton(g.fromWorkout, g.basis === 'before' ? 'Previous best' : 'First session')}${evidenceButton(g.toWorkout, 'Best session')}</div></div>
        <span class="yr-badge">+${ratioFormat.format(g.change)}%</span></li>`).join('');
    const maxSets = Math.max(1, ...m.topExercises.map(e => e.sets));
    const top = m.topExercises.map(e => `<li><span>${escape(e.key)}</span><b>${plural(e.sets, 'set')}</b>
      <div class="yr-track" aria-hidden="true"><span style="inline-size:${100 * e.sets / maxSets}%"></span></div><small>${plural(e.sessions, 'session')}</small></li>`).join('');
    const sports = m.sports.map(s => `<li><span>${escape(s.sport)}</span><b>${km(s.meters)}</b><small>${plural(s.sessions, 'session')}</small></li>`).join('');
    const totalMeters = m.sports.reduce((sum, s) => sum + s.meters, 0);
    const fun = [
      m.timed && m.timeExample && `<article><span aria-hidden="true">${m.timeExample.icon}</span><div><small>TIME, REIMAGINED</small><strong>${escape(reimagine(m.timeExample))}</strong><p>${hours(m.minutes)} recorded · based on ${escape(m.timeExample.assumption)}.</p></div></article>`,
      m.loadKg && m.weightExample && `<article><span aria-hidden="true">${m.weightExample.icon}</span><div><small>WEIGHT, REIMAGINED</small><strong>${escape(reimagine(m.weightExample))}</strong><p>${tonnage(m.loadKg)} moved · based on ${escape(m.weightExample.assumption)}.</p></div></article>`,
    ].filter(Boolean).join('');

    const body = !m.count ? `<p class="yr-empty">No workouts recorded in ${m.year}.</p>` : `
      <section class="yr-cover" aria-labelledby="yr-title">
        <p class="yr-kicker">YOUR YEAR IN TRAINING</p>
        <h2 id="yr-title">${m.year}</h2>
        <p class="yr-dates">${escape(dates)}</p>
        <div class="yr-cover-stats">
          <div style="--i:0"><strong>${number.format(m.count)}</strong><span>${m.count === 1 ? 'session' : 'sessions'}</span></div>
          <div style="--i:1"><strong>${number.format(m.activeDays)}</strong><span>active days</span></div>
          <div style="--i:2"><strong>${m.timed ? hours(m.minutes) : '—'}</strong><span>${m.timed < m.count ? `recorded (${m.timed} of ${m.count} timed)` : 'recorded'}</span></div>
          <div style="--i:3"><strong>${m.loadKg ? tonnage(m.loadKg) : '—'}</strong><span>weight moved</span></div>
        </div>
      </section>
      <div class="yr-grid">
        <section class="yr-card yr-rhythm" style="--i:4"><p class="yr-eyebrow">YOUR RHYTHM</p><h3>${m.busiestMonth ? `${escape(monthOf(m.busiestMonth.index))} was your busiest month` : 'Month by month'}</h3>
          <ol class="yr-months" aria-label="Sessions per month">${monthBars}</ol>
          <ul class="yr-facts">
            ${m.streak ? `<li><strong>${plural(m.streak.weeks, 'week')} in a row</strong><span>Longest streak of weeks with a workout${m.streak.weeks > 1 ? ` · ${escape(rangeText(m.streak.first, addDays(m.streak.last, 6)))}` : ''}</span></li>` : ''}
            ${m.favoriteWeekday ? `<li><strong>${escape(weekdayOf(m.favoriteWeekday.index))}s</strong><span>Your most common training day · ${plural(m.favoriteWeekday.count, 'session')}</span></li>` : ''}
            ${m.heaviestWeek ? `<li><strong>${tonnage(m.heaviestWeek.loadKg)}</strong><span>Heaviest week · ${escape(rangeText(m.heaviestWeek.start, addDays(m.heaviestWeek.start, 6)))}</span></li>` : ''}
          </ul>
          ${mix ? `<div class="yr-mix"><div class="yr-mix-bars" aria-hidden="true">${mixBars}</div><ul aria-label="Training mix">${mix}</ul></div>` : ''}
        </section>
        <section class="yr-card yr-records" style="--i:5"><p class="yr-eyebrow">YOUR RECORDS</p>
          <h3>${m.records ? `${plural(m.records, 'all-time best')} set` : 'Strength gains'}</h3>
          ${m.records ? `<p class="yr-sub">Heavier than ever at the same reps, across ${plural(m.recordExercises, 'exercise')}.</p>` : ''}
          ${gains ? `<ol class="yr-gains">${gains}</ol>` : `<p class="yr-sub">Log weighted sets across a few sessions to see your strongest gains.</p>`}
        </section>
        ${top ? `<section class="yr-card" style="--i:6"><p class="yr-eyebrow">MOST TRAINED</p><h3>Your go-to lifts</h3><ol class="yr-bars">${top}</ol><p class="yr-sub">${plural(m.workSets, 'work set')} logged in ${m.year}.</p></section>` : ''}
        ${sports ? `<section class="yr-card" style="--i:7"><p class="yr-eyebrow">CONDITIONING</p><h3>${km(totalMeters)} covered</h3><ul class="yr-sports">${sports}</ul>
          ${m.longest ? `<p class="yr-sub">Longest: ${km(m.longest.meters)} ${escape(m.longest.sport.toLowerCase())} on ${escape(shortDate.format(atNoon(m.longest.day)))}.</p><div class="yr-links">${evidenceButton(m.longest.workout, 'Open workout')}</div>` : ''}</section>` : ''}
      </div>
      ${fun ? `<section class="yr-fun" style="--i:8" aria-label="Fun comparisons">${fun}</section>` : ''}
      <p class="yr-footnote">Counts completed work sets and exclude warm-ups. All-time bests compare logged weight at the same reps with everything before that day. Gains use estimated 1RM from sets of 10 reps or fewer. Comparisons are illustrative.</p>`;

    overlay.querySelector('.yr-body').innerHTML = body;
    const select = overlay.querySelector('#yr-year');
    select.innerHTML = yearOptions;
    select.hidden = available.length < 2;
    overlay.querySelectorAll('[data-yr-save]').forEach(button => { button.disabled = !m.count; });
  }

  function mount() {
    if (overlay) return;
    overlay = document.createElement('div');
    overlay.id = 'local-year-review';
    overlay.className = 'yr-overlay';
    overlay.hidden = true;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Year in review');
    overlay.innerHTML = `<div class="yr-sheet">
      <header class="yr-toolbar"><strong>Year in review</strong>
        <select id="yr-year" class="local-unit yr-year" aria-label="Year"></select>
        <div class="yr-save" role="group" aria-label="Save image"><span>Save image</span><button type="button" class="btn btn-secondary" data-yr-save="summary" title="A 4:5 image with your headline numbers">Summary</button><button type="button" class="btn btn-secondary" data-yr-save="full" title="A tall image with every section">Full stats</button></div>
        <button type="button" class="yr-close" data-yr-close aria-label="Close year in review">✕</button></header>
      <div class="yr-body"></div></div>`;
    document.body.append(overlay);
    overlay.addEventListener('click', event => {
      if (event.target === overlay || event.target.closest('[data-yr-close]')) return close();
      const save = event.target.closest('[data-yr-save]');
      if (save) return saveImage(save.dataset.yrSave);
      const open = event.target.closest('[data-yr-workout]');
      if (open) {
        const workout = evidence[Number(open.dataset.yrWorkout)];
        if (!workout || !library().includes(workout)) return;
        close({ restoreFocus: false });
        window.BarbellisticsLocalUI?.openEvidence([workout]);
      }
    });
    overlay.querySelector('#yr-year').addEventListener('change', event => {
      year = Number(event.target.value);
      render();
      overlay.querySelector('.yr-sheet').scrollTop = 0;
    });
    overlay.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.stopPropagation(); close(); return; }
      if (event.key !== 'Tab') return;
      const focusable = [...overlay.querySelectorAll('button:not([disabled]),select:not([hidden])')].filter(el => el.offsetParent);
      if (!focusable.length) return;
      const first = focusable[0], last = focusable.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });
  }

  function open(requestedYear) {
    const workouts = library();
    year = Number(requestedYear) || defaultYear(workouts);
    if (!year) { window.BarbellisticsLocalUI?.status('Log a workout to see your year in review.'); return; }
    mount();
    opener = document.activeElement;
    render();
    overlay.hidden = false;
    document.body.style.overflow = 'hidden';
    overlay.querySelector('.yr-sheet').scrollTop = 0;
    overlay.querySelector('[data-yr-close]').focus();
  }
  function close({ restoreFocus = true } = {}) {
    if (!overlay || overlay.hidden) return;
    overlay.hidden = true;
    document.body.style.overflow = '';
    if (restoreFocus && opener?.isConnected) opener.focus();
  }

  // ── Shareable images: a 4:5 summary and a tall full-stats version ─────
  const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  const INK = '#fff8f1', PEACH = '#ffb88a', ORANGE = '#f19b64', SOFT = '#d2bcb2', DIM = '#bb9f96';
  const W = 1080, P = 84, CW = W - P * 2;
  const MIX_COLORS = { weightlifting: '#ef9a62', cardio: '#6ba8ed', hiit: '#b19adb', other: '#9a8f8a' };
  function fitText(ctx, text, maxWidth, weight, size) {
    let s = size;
    do ctx.font = `${weight} ${s}px ${FONT}`; while (ctx.measureText(text).width > maxWidth && --s > 10);
    return s;
  }
  function text(ctx, value, x, y, { size = 28, weight = 500, color = INK, align = 'left', max } = {}) {
    if (max) fitText(ctx, value, max, weight, size); else ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.fillStyle = color; ctx.textAlign = align; ctx.fillText(value, x, y); ctx.textAlign = 'left';
  }
  // Returns the baseline after the last line.
  function wrap(ctx, value, x, y, maxWidth, { size = 24, weight = 500, color = SOFT, lineHeight = size * 1.4 } = {}) {
    ctx.font = `${weight} ${size}px ${FONT}`; ctx.fillStyle = color;
    let line = '';
    for (const word of value.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > maxWidth) { ctx.fillText(line, x, y); y += lineHeight; line = word; }
      else line = next;
    }
    if (line) ctx.fillText(line, x, y);
    return y;
  }
  const spaced = value => value.toUpperCase().split('').join(' ').replace(/ {3}/g, '   ');
  function kicker(ctx, value, y) { text(ctx, spaced(value), P, y, { size: 24, weight: 700, color: PEACH }); }
  function divider(ctx, y) {
    ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(P, y); ctx.lineTo(W - P, y); ctx.stroke();
  }
  function bar(ctx, x, y, width, height, fill, radius = height / 2) {
    ctx.fillStyle = fill; ctx.beginPath(); ctx.roundRect(x, y, Math.max(width, 0), height, radius); ctx.fill();
  }
  function background(ctx, H, ringY = 1470) {
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#262123'); bg.addColorStop(1, '#342524');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    const glow = ctx.createRadialGradient(W * .86, 135, 0, W * .86, 135, 520);
    glow.addColorStop(0, '#7a4632'); glow.addColorStop(1, 'rgba(122,70,50,0)');
    ctx.fillStyle = glow; ctx.fillRect(0, 0, W, Math.min(H, 700));
    ctx.strokeStyle = 'rgba(255,255,255,.09)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(W + 40, ringY, 560, 0, Math.PI * 2); ctx.stroke();
  }
  // Cover: kicker, year, dates and the four headline numbers. Returns the next free y.
  function drawHeader(ctx, m) {
    kicker(ctx, 'Your year in training', P + 26);
    text(ctx, String(m.year), P - 8, P + 250, { size: 220, weight: 800 });
    text(ctx, `${rangeText(m.start, m.end)}${m.partial ? ' · so far' : ''}`, P, P + 310, { size: 32, color: '#e0cac1' });
    const stats = [
      [number.format(m.count), m.count === 1 ? 'session' : 'sessions'],
      [number.format(m.activeDays), 'active days'],
      [m.timed ? hours(m.minutes) : '—', 'recorded'],
      [m.loadKg ? tonnage(m.loadKg) : '—', 'weight moved'],
    ];
    const colW = CW / 2;
    stats.forEach(([value, label], i) => {
      const x = P + (i % 2) * colW, y = P + 440 + Math.floor(i / 2) * 150;
      text(ctx, value, x, y, { size: 84, weight: 750, max: colW - 30 });
      text(ctx, label, x, y + 44, { color: SOFT });
    });
    return P + 690;
  }
  function drawMonths(ctx, m, top, height, { counts = false } = {}) {
    const gap = 14, barW = (CW - gap * 11) / 12;
    const maxMonth = Math.max(1, ...m.months.map(x => x.count));
    m.months.forEach((month, i) => {
      const future = `${m.year}-${pad(i + 1)}-01` > m.end;
      const h = future ? 0 : month.count ? Math.max(8, height * month.count / maxMonth) : 4;
      const x = P + i * (barW + gap);
      bar(ctx, x, top + height - h, barW, h, m.busiestMonth && i === m.busiestMonth.index && month.count ? ORANGE : 'rgba(255,248,241,.22)', 8);
      if (counts && month.count) text(ctx, number.format(month.count), x + barW / 2, top + height - h - 12, { size: 22, weight: 700, color: INK, align: 'center' });
      text(ctx, monthShort.format(new Date(2026, i, 15)), x + barW / 2, top + height + 34, { size: 22, weight: 600, color: DIM, align: 'center' });
    });
    return top + height + 34;
  }
  function drawGains(ctx, m, y, { detail = false } = {}) {
    for (const g of m.gains) {
      text(ctx, g.key, P, y, { size: 34, weight: 650, max: CW - 330 });
      text(ctx, `+${ratioFormat.format(g.change)}%`, W - P, y, { size: 34, weight: 750, color: ORANGE, align: 'right' });
      text(ctx, `${weightText(g.fromKg)} → ${weightText(g.toKg)}`, W - P - 150, y, { color: SOFT, align: 'right' });
      if (detail) {
        y += 38;
        text(ctx, `Est. 1RM · ${g.basis === 'before' ? `best before ${m.year}` : `first session ${shortDate.format(atNoon(g.fromDay))}`} → ${shortDate.format(atNoon(g.toDay))}`, P, y, { size: 22, color: DIM });
        y += 62;
      } else y += 58;
    }
    return y;
  }

  function drawPoster(m) {
    const H = 1350;
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    background(ctx, H);
    drawHeader(ctx, m);
    let y = drawMonths(ctx, m, P + 690, 150) + 76;
    if (m.gains.length) {
      kicker(ctx, 'Biggest gains', y);
      y = drawGains(ctx, m, y + 52) + 20;
    }
    const pick = m.loadKg ? m.weightExample : m.timeExample;
    if (pick && y < H - P - 110) {
      const line = `${m.loadKg ? 'Lifted' : 'Trained for'} ${reimagine(pick).replace(/^About/, 'about')} ${pick.icon}`;
      text(ctx, line, P, Math.max(y + 10, H - P - 70), { size: 38, weight: 650, max: CW });
    }
    text(ctx, 'Made with Barbellistics', P, H - P + 20, { size: 24, weight: 600, color: DIM });
    return canvas;
  }

  // Every section of the review, drawn on a tall canvas sized to its content.
  function drawFull(m) {
    const draft = document.createElement('canvas');
    draft.width = W; draft.height = 6000;
    const ctx = draft.getContext('2d');
    ctx.textBaseline = 'alphabetic';
    let y = drawHeader(ctx, m);
    const section = (label, headline, sub) => {
      divider(ctx, y); y += 82;
      kicker(ctx, label, y); y += 64;
      if (headline) { text(ctx, headline, P, y, { size: 46, weight: 750, max: CW }); y += 18; }
      if (sub) y = wrap(ctx, sub, P, y + 40, CW, { size: 26 });
      y += 40;
    };

    section('Your rhythm', m.busiestMonth ? `${monthOf(m.busiestMonth.index)} was your busiest month` : 'Month by month',
      m.busiestMonth ? `${plural(m.busiestMonth.count, 'session')} that month.` : '');
    y = drawMonths(ctx, m, y + 30, 200, { counts: true }) + 70;
    const facts = [
      m.streak && [plural(m.streak.weeks, 'week'), 'in a row', m.streak.weeks > 1 ? rangeText(m.streak.first, addDays(m.streak.last, 6)) : ''],
      m.favoriteWeekday && [`${weekdayOf(m.favoriteWeekday.index)}s`, 'favorite day', plural(m.favoriteWeekday.count, 'session')],
      m.heaviestWeek && [tonnage(m.heaviestWeek.loadKg), 'heaviest week', rangeText(m.heaviestWeek.start, addDays(m.heaviestWeek.start, 6))],
    ].filter(Boolean);
    const factW = CW / Math.max(facts.length, 1);
    facts.forEach(([value, label, detail], i) => {
      const x = P + i * factW;
      text(ctx, value, x, y, { size: 46, weight: 750, max: factW - 24 });
      text(ctx, label, x, y + 40, { size: 24, color: SOFT });
      if (detail) text(ctx, detail, x, y + 74, { size: 22, color: DIM, max: factW - 24 });
    });
    if (facts.length) y += 140;
    const mix = Object.entries(m.types).filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
    if (mix.length) {
      let x = P;
      const gap = 6, usable = CW - gap * (mix.length - 1);
      for (const [type, n] of mix) { const w = Math.max(10, usable * n / m.count); bar(ctx, x, y, w, 18, MIX_COLORS[type], 9); x += w + gap; }
      y += 64; x = P;
      const categories = { weightlifting: 'Lifting', cardio: 'Cardio', hiit: typeof getHiitLabel === 'function' ? getHiitLabel() : 'HIIT', other: 'Other' };
      for (const [type, n] of mix) {
        ctx.fillStyle = MIX_COLORS[type]; ctx.beginPath(); ctx.arc(x + 8, y - 9, 8, 0, Math.PI * 2); ctx.fill();
        const label = `${categories[type]} ${Math.round(100 * n / m.count)}% · ${number.format(n)}`;
        text(ctx, label, x + 26, y, { size: 24, color: SOFT });
        ctx.font = `500 24px ${FONT}`; x += 26 + ctx.measureText(label).width + 36;
      }
      y += 30;
    }

    section('Your records', m.records ? `${plural(m.records, 'all-time best')} set` : 'Strength gains',
      m.records ? `Heavier than ever at the same reps, across ${plural(m.recordExercises, 'exercise')}.` : '');
    if (m.gains.length) {
      text(ctx, spaced('Biggest gains'), P, y + 10, { size: 20, weight: 700, color: DIM });
      y = drawGains(ctx, m, y + 70, { detail: true });
    } else y = wrap(ctx, 'Log weighted sets across a few sessions to see your strongest gains.', P, y + 10, CW, { size: 26 }) + 30;

    if (m.topExercises.length) {
      section('Most trained', 'Your go-to lifts', `${plural(m.workSets, 'work set')} logged in ${m.year}.`);
      const maxSets = Math.max(...m.topExercises.map(e => e.sets));
      y += 36;
      for (const e of m.topExercises) {
        text(ctx, e.key, P, y, { size: 32, weight: 650, max: CW - 340 });
        text(ctx, `${plural(e.sets, 'set')} · ${plural(e.sessions, 'session')}`, W - P, y, { size: 26, color: SOFT, align: 'right' });
        bar(ctx, P, y + 22, CW, 14, 'rgba(255,248,241,.12)', 7);
        bar(ctx, P, y + 22, CW * e.sets / maxSets, 14, ORANGE, 7);
        y += 96;
      }
    }

    if (m.sports.length) {
      const total = m.sports.reduce((sum, s) => sum + s.meters, 0);
      section('Conditioning', `${km(total)} covered`,
        m.longest ? `Longest: ${km(m.longest.meters)} ${m.longest.sport.toLowerCase()} on ${shortDate.format(atNoon(m.longest.day))}.` : '');
      const maxMeters = Math.max(...m.sports.map(s => s.meters));
      y += 36;
      for (const s of m.sports) {
        text(ctx, s.sport, P, y, { size: 32, weight: 650 });
        text(ctx, `${km(s.meters)} · ${plural(s.sessions, 'session')}`, W - P, y, { size: 26, color: SOFT, align: 'right' });
        bar(ctx, P, y + 22, CW, 14, 'rgba(255,248,241,.12)', 7);
        bar(ctx, P, y + 22, CW * s.meters / maxMeters, 14, MIX_COLORS.cardio, 7);
        y += 96;
      }
    }

    const fun = [
      m.timed && m.timeExample && [m.timeExample, `${hours(m.minutes)} recorded`],
      m.loadKg && m.weightExample && [m.weightExample, `${tonnage(m.loadKg)} moved`],
    ].filter(Boolean);
    if (fun.length) {
      section('Your year, reimagined');
      for (const [pick, basis] of fun) {
        text(ctx, pick.icon, P, y + 6, { size: 52 });
        text(ctx, reimagine(pick), P + 86, y - 8, { size: 34, weight: 700, max: CW - 86 });
        text(ctx, `${basis} · based on ${pick.assumption}`, P + 86, y + 30, { size: 22, color: DIM, max: CW - 86 });
        y += 110;
      }
    }

    divider(ctx, y); y += 70;
    y = wrap(ctx, 'All-time bests compare logged weight at the same reps with everything before that day. Gains use estimated 1RM from sets of 10 reps or fewer. Comparisons are illustrative.', P, y, CW, { size: 20, color: DIM, lineHeight: 30 });
    text(ctx, 'Made with Barbellistics', P, y + 70, { size: 24, weight: 600, color: DIM });
    const H = Math.ceil(y + 70 + P);

    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const out = canvas.getContext('2d');
    background(out, H, H + 400); // ring peeks in at the bottom, clear of the text
    out.drawImage(draft, 0, 0, W, H, 0, 0, W, H);
    return canvas;
  }

  const VARIANTS = {
    summary: { draw: drawPoster, suffix: '' },
    full: { draw: drawFull, suffix: '-full' },
  };
  async function saveImage(kind) {
    const variant = VARIANTS[kind];
    if (!model?.count || !variant) return;
    const buttons = [...overlay.querySelectorAll('[data-yr-save]')];
    buttons.forEach(button => { button.disabled = true; });
    try {
      const blob = await new Promise((resolve, reject) => variant.draw(model).toBlob(b => b ? resolve(b) : reject(new Error('The image could not be created.')), 'image/png'));
      const name = `barbellistics-${model.year}-in-review${variant.suffix}.png`;
      const bridge = window.barbellisticsLocal;
      if (typeof bridge.saveImage === 'function') {
        const result = await bridge.saveImage(name, new Uint8Array(await blob.arrayBuffer()));
        if (result?.canceled) return;
        window.BarbellisticsLocalUI?.status(`Saved “${result?.name || name}”.`);
      } else {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob); link.download = name; link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 5000);
      }
    } catch (error) {
      console.error('Could not save the year in review image:', error);
      window.BarbellisticsLocalUI?.status(`Could not save the image. ${error.message || ''}`.trim(), true);
    } finally { buttons.forEach(button => { button.disabled = !model?.count; }); }
  }

  Object.assign(api, { open, close, drawPoster: () => model && drawPoster(model), drawFull: () => model && drawFull(model) });
})();
