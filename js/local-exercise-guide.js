// Exercise sheet (desktop): click an exercise in a workout's Set Breakdown to see your history
// with it, then how to perform it. Technique text and drawings come from Everkinetic
// (CC BY-SA 4.0), bundled in desktop/exercise-guide and loaded on first use; nothing is fetched.
// The matcher is pure and exported for the Node tests.
(() => {
  // ── Name matching ──────────────────────────────────────────────────────────
  // Phrases first, so "dead lift", "pull-up" and "shoulder press" become one token each.
  const PHRASES = [
    [/\brdls?\b/g, 'romanian deadlift'], [/\bohp\b/g, 'shoulderpress'], [/\bdb\b/g, 'dumbbell'], [/\bbb\b/g, 'barbell'], [/\bkb\b/g, 'kettlebell'],
    [/\bdead\s*lifts?\b/g, 'deadlift'], [/\bpull\s*ups?\b/g, 'pullup'], [/\bchin\s*ups?\b/g, 'chinup'], [/\bpush\s*ups?\b/g, 'pushup'],
    [/\bsit\s*ups?\b/g, 'situp'], [/\bpull\s*downs?\b/g, 'pulldown'], [/\bpush\s*downs?\b/g, 'pushdown'], [/\bskull\s*crushers?\b/g, 'skullcrusher'],
    // "Overhead press" is a standing lift unless it says seated; the dataset's presses are seated.
    [/\bseated\s+(?:overhead|military|shoulder)\s+press(?:es)?\b/g, 'seated shoulderpress'], [/\boverhead\s+press(?:es)?\b/g, 'standing shoulderpress'],
    [/\b(?:military|shoulder)\s+press(?:es)?\b/g, 'shoulderpress'], [/\bfl(?:y|ie)e?s?\b/g, 'fly'],
    [/\bbody\s*weight\b/g, 'bodyweight'], [/\bez\s*bar\b/g, 'ezbar'], [/\b(?:one|single)\s*arm(?:ed)?\b/g, 'onearm'], [/\b(?:one|single)\s*leg(?:ged)?\b/g, 'oneleg'],
    [/\bt\s*bar\b/g, 'tbar'], [/\bv\s*bar\b/g, 'vbar'], [/\bsmith\s*machine\b/g, 'smith'], [/\breverse\s+lunges?\b/g, 'rear lunge'],
    [/\bhyper\s*extensions?\b/g, 'hyperextension'], [/\bback\s+extensions?\b/g, 'hyperextension'], [/\btriceps\b/g, 'tricep'], [/\bbiceps\b/g, 'bicep'],
    [/\bcalves\b/g, 'calf'], [/\bfarmers?\b/g, 'farmer'],
  ];
  const EQUIPMENT = new Set(['barbell', 'dumbbell', 'cable', 'machine', 'smith', 'band', 'kettlebell', 'bodyweight']);
  // Words that never decide a match on either side.
  const GENERIC = new Set(['with', 'using', 'on', 'the', 'and', 'of', 'to', 'a', 'an', 'for', 'in', 'bicep', 'tricep', 'chest', 'exercise', 'weight',
    'weighted', 'body', 'standard', 'regular', 'version', 'or', 'olympic', 'bar', 'movement', 'grip', 'm', 'kg', 'lb']);
  // A candidate that adds one of these changes the movement: never shown for a plainer name.
  const MODIFIERS = new Set(['incline', 'decline', 'front', 'rear', 'reverse', 'lateral', 'side', 'close', 'wide', 'narrow', 'onearm', 'oneleg', 'alternating',
    'seated', 'standing', 'lying', 'kneeling', 'hammer', 'preacher', 'concentration', 'overhead', 'upright', 'sumo', 'deficit', 'jefferson', 'zecher',
    'speed', 'hack', 'sissy', 'pile', 'cross', 'drag', 'spider', 'zottman', 'tate', 'jm', 'crossover', 'high', 'low', 'inner', 'prone', 'supine', 'stiff',
    'straight', 'stability', 'ball', 'bosu', 'dome', 'medicine', 'towel', 'plate', 'pronated', 'supinated', 'twist', 'biased', 'elevated', 'quick',
    'lunge', 'squat', 'curl', 'extension', 'press', 'step', 'stork', 'balance', 'bowling', 'raised', 'sit', 'v', 'behind', 'head', 'face', 'chin', 'neck',
    'flexor', 'rocking', 'donkey', 'oblique', 'snatch', 'single', 'gironda', 'sternum', 'pullover', 'shrug', 'row', 'raise', 'bench', 'leg', 'arm',
    'rope', 'vbar', 'tbar', 'ezbar', 'smith', 'band', 'machine', 'kettlebell', 'circle', 'wall', 'abdominal', 'ab']);
  // Implements a plain name never implies.
  const NICHE = /\b(band|stability ball|exercise ball|bosu|medicine ball|towel|weight plate|balance board)\b/;
  // Names whose plain-token match would be wrong, or that need a pointer: required tokens → slug (null blocks).
  const ALIASES = {
    'air bike': null, 'wall ball': null, 'bike': null, 'assault bike': null, 'echo bike': null, 'running': null, 'rowing': null, 'cycling': null,
    'inverted row': { '*': 'body-row' }, 'australian pullup': { '*': 'body-row' },
    'lat pulldown': { '*': 'wide-grip-lat-pull-down' }, 'straight arm lat pulldown': { '*': 'straight-arm-push-down' },
    'straight arm pulldown': { '*': 'straight-arm-push-down' }, 'sternum pullup': { '*': 'gironda-sternum-chins' },
    'hyperextension': { '*': 'hyperextensions' }, 'crunch': { cable: 'seated-ab-crunch-with-cable', '*': 'crunches' },
    'skullcrusher': { dumbbell: 'lying-triceps-extension-with-dumbbells', '*': 'lying-triceps-press-with-barbell' },
    'dip': { '*': 'tricep-dips-using-body-weight' }, 'tricep dip': { '*': 'tricep-dips-using-body-weight' }, 'bench dip': { '*': 'bench-dips' },
    'calf raise': { machine: 'standing-calf-raises-using-machine', dumbbell: 'standing-calf-raise-with-dumbbell', barbell: 'standing-barbell-calf-raise', '*': 'standing-calf-raises-using-machine' },
    'leg curl': { '*': 'lying-leg-curl-machine' }, 'shrug': { barbell: 'barbell-shrugs', smith: 'smith-machine-shoulder-shrugs', '*': 'shoulder-shrugs' },
    'romanian deadlift': { dumbbell: 'romanian-dead-lift', '*': 'romanian-dead-lift' },
  };

  const fold = text => String(text ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function normalize(text) {
    let value = ` ${fold(text).replace(/[’'`]/g, '').replace(/[^a-z0-9]+/g, ' ')} `;
    for (const [pattern, replacement] of PHRASES) value = value.replace(pattern, replacement);
    return value.replace(/\s+/g, ' ').trim();
  }
  const singular = word => word.length > 4 && /(ch|sh|x)es$/.test(word) ? word.slice(0, -2)
    : word.length > 3 && word.endsWith('s') && !word.endsWith('ss') && !word.endsWith('us') ? word.slice(0, -1) : word;
  const tokens = text => normalize(text).split(' ').filter(Boolean).map(singular);
  const equipmentOf = list => new Set(list.map(e => e === 'body' ? 'bodyweight' : e).filter(e => EQUIPMENT.has(e)));

  // Precomputed candidate tokens for the dataset (title + slug).
  const indexCache = new WeakMap();
  function indexOf(data) {
    if (indexCache.has(data)) return indexCache.get(data);
    const entries = data.exercises.map(exercise => {
      const words = new Set([...tokens(exercise.title), ...tokens(exercise.slug.replace(/-\d+$/, '').replace(/-/g, ' '))]);
      const gear = exercise.equipment.flatMap(item => tokens(item));
      const equipment = equipmentOf(gear);
      for (const word of gear) if (EQUIPMENT.has(word)) words.delete(word);
      words.delete('bodyweight');
      const significant = new Set([...words].filter(word => !GENERIC.has(word) && !EQUIPMENT.has(word)));
      // Posture the steps assume, so a barbell/dumbbell swap never turns a standing lift into a seated one.
      const opening = fold(`${exercise.title} ${exercise.steps[0] || ''}`);
      const posture = /\b(sit|sitting|seated)\b/.test(opening) ? 'seated' : /\b(lie|lying)\b/.test(opening) ? 'lying' : null;
      return { exercise, significant, equipment, posture, niche: NICHE.test(fold(exercise.equipment.join(' '))) };
    });
    const bySlug = new Map(entries.map(entry => [entry.exercise.slug, entry]));
    const index = { entries, bySlug };
    indexCache.set(data, index);
    return index;
  }

  // Lexicographic: fewer approximations, then fewer extra words, then the shorter title.
  const better = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i]; return false; };
  // { exercise, approximate, note } or null. `exercise` is a dataset entry.
  function match(name, equipment, data) {
    if (!data?.exercises?.length || !String(name || '').trim()) return null;
    const { entries, bySlug } = indexOf(data);
    const nameWords = tokens(name), gearWords = tokens(equipment || '');
    const userEquipment = equipmentOf([...nameWords, ...gearWords]);
    const required = [...new Set(nameWords.filter(word => !GENERIC.has(word) && !EQUIPMENT.has(word)))];
    if (!required.length) return null;
    const gear = userEquipment.size === 1 ? [...userEquipment][0] : null;
    const key = [...required].join(' ');
    if (Object.hasOwn(ALIASES, key)) {
      const alias = ALIASES[key];
      const slug = alias && (alias[gear] || alias['*']);
      const entry = slug && bySlug.get(slug);
      if (!entry) return null;
      return describe(entry, userEquipment);
    }
    let best = null;
    for (const entry of entries) {
      if (!required.every(word => entry.significant.has(word))) continue;
      const extras = [...entry.significant].filter(word => !required.includes(word));
      if (extras.some(word => MODIFIERS.has(word))) continue;
      let approximate = false;
      if (userEquipment.size) {
        const shared = [...userEquipment].some(item => entry.equipment.has(item));
        if (!shared) {
          const weights = new Set(['barbell', 'dumbbell']);
          const swap = [...userEquipment].every(item => weights.has(item)) && [...entry.equipment].some(item => weights.has(item));
          if (!swap || (entry.posture && !required.includes(entry.posture))) continue;
          approximate = true;
        }
      } else if (entry.niche) continue;
      const score = [approximate ? 1 : 0, extras.length, entry.exercise.title.length];
      if (!best || better(score, best.score)) best = { entry, score };
    }
    return best ? describe(best.entry, userEquipment) : null;
  }
  function describe(entry, userEquipment) {
    const weights = ['barbell', 'dumbbell'];
    const user = [...userEquipment].find(item => weights.includes(item));
    const shown = [...entry.equipment].find(item => weights.includes(item));
    const approximate = !!(user && shown && user !== shown && !entry.equipment.has(user));
    return { exercise: entry.exercise, approximate, note: approximate ? `Shown with a ${shown}. Same movement pattern.` : '' };
  }

  const api = window.BarbellisticsExerciseGuide = { normalize, tokens, match };
  if (typeof document === 'undefined' || !window.barbellisticsLocal) return;

  // ── History ────────────────────────────────────────────────────────────────
  const keyOf = exercise => typeof analyticsExerciseKey === 'function' ? analyticsExerciseKey(exercise)
    : exercise.equipment ? `${exercise.name}, ${exercise.equipment}` : exercise.name;
  const day = value => value.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const ago = value => {
    const days = Math.round((Date.now() - value) / 86400000);
    return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : days < 60 ? `${days} d ago` : days < 730 ? `${Math.round(days / 30.4)} mo ago` : `${Math.round(days / 365)} y ago`;
  };
  const num = value => Number.isInteger(value) ? String(value) : value.toFixed(1).replace(/\.0$/, '');

  // Every workout with this exercise, oldest first, one row per workout.
  function sessionsFor(exercise) {
    const key = keyOf(exercise);
    const bwMult = typeof BW_MULTIPLIER === 'object' ? BW_MULTIPLIER[exercise.name] : null;
    const rows = [];
    for (const workout of allWorkouts) {
      const sets = [];
      for (const item of workout.exercises || []) {
        if (keyOf(item) !== key) continue;
        for (const set of item.sets || []) {
          const reps = Number(set.reps) || 0;
          if (reps <= 0) continue;
          const weight = toDisplayWeight(set.weight, set.unit);
          const load = effectiveSetWeight(item.name, set.weight, set.unit);
          sets.push({ weight, reps, load, e1rm: load > 0 ? calc1RM(load, reps) : 0, rpe: set.rpe ?? null });
        }
      }
      if (sets.length) rows.push({ workout, date: workoutDisplayDate(workout), sets });
    }
    rows.sort((a, b) => a.date - b.date);
    const loaded = rows.some(row => row.sets.some(set => set.load > 0));
    const trueMax = typeof _prMode !== 'undefined' && _prMode === 'true';
    for (const row of rows) {
      row.top = row.sets.reduce((a, b) => (loaded ? (trueMax ? b.load > a.load || (b.load === a.load && b.reps > a.reps) : b.e1rm > a.e1rm) : b.reps > a.reps) ? b : a);
      row.metric = loaded ? (trueMax ? row.top.load : row.top.e1rm) : row.top.reps;
      row.totalReps = row.sets.reduce((a, set) => a + set.reps, 0);
    }
    return { rows, loaded, trueMax, bodyweight: bwMult != null };
  }

  const setLabel = (set, bodyweight, u) => set.weight > 0 ? `${bodyweight ? 'BW +' : ''}${num(set.weight)} ${u} × ${set.reps}` : `${bodyweight ? 'BW' : '—'} × ${set.reps}`;

  function trendSVG(rows, currentWorkout) {
    const points = rows.slice(-30);
    if (points.length < 2) return '<p class="ex-guide-muted">First logged session. The trend starts with the next one.</p>';
    const W = 520, H = 120, pad = 8;
    const values = points.map(row => row.metric);
    const min = Math.min(...values), max = Math.max(...values), range = max - min || 1;
    const xy = points.map((row, i) => [pad + i * (W - pad * 2) / (points.length - 1), H - pad - (row.metric - min) / range * (H - pad * 2)]);
    const line = xy.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
    const dots = xy.map(([x, y], i) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${points[i].workout === currentWorkout ? 5 : 2.5}" class="${points[i].workout === currentWorkout ? 'is-current' : ''}"><title>${escapeHtml(day(points[i].date))}: ${escapeHtml(num(points[i].metric))}</title></circle>`).join('');
    // Highest and lowest values on a right-hand scale, rounded like the tables.
    const round = value => num(Math.round(value));
    const scale = `<div class="ex-guide-trend-scale" aria-hidden="true"><span>${escapeHtml(round(max))}</span><span>${escapeHtml(round(min))}</span></div>`;
    return `<div class="ex-guide-trend-wrap"><svg class="ex-guide-trend" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Trend over your last ${points.length} sessions, from ${escapeHtml(round(min))} to ${escapeHtml(round(max))}"><polygon points="${pad},${H} ${line} ${W - pad},${H}" class="area"/><polyline points="${line}"/>${dots}</svg>${max > min ? scale : ''}</div>`;
  }

  // ── Shared data ────────────────────────────────────────────────────────────
  let dataPromise;
  function loadData() {
    if (window.BarbellisticsExerciseGuideData) return Promise.resolve(window.BarbellisticsExerciseGuideData);
    dataPromise ??= new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'exercise-guide/data.js';
      script.onload = () => window.BarbellisticsExerciseGuideData ? resolve(window.BarbellisticsExerciseGuideData) : reject(new Error('The technique guide is empty.'));
      script.onerror = () => { dataPromise = null; reject(new Error('The technique guide could not be loaded.')); };
      document.head.append(script);
    });
    return dataPromise;
  }

  function historyHTML(exercise, history, workout) {
    const u = dispUnit();
    const { rows, loaded, trueMax, bodyweight } = history;
    const current = rows.find(row => row.workout === workout);
    if (!rows.length) return { html: '<p class="ex-guide-muted">No logged sets for this exercise yet.</p>', shown: [] };
    const last = rows.at(-1), first = rows[0];
    const bestRow = rows.reduce((a, b) => b.metric > a.metric ? b : a);
    const heaviest = rows.flatMap(row => row.sets.map(set => ({ set, row }))).reduce((a, b) => (loaded ? b.set.load > a.set.load || (b.set.load === a.set.load && b.set.reps > a.set.reps) : b.set.reps > a.set.reps) ? b : a);
    const sessionReps = rows.reduce((a, b) => b.totalReps > a.totalReps ? b : a);
    const isBest = current && current === bestRow && rows.length > 1;
    const versus = value => current && bestRow.metric > 0 ? `This workout: ${num(Math.round(value * 10) / 10)} (${Math.round(value / bestRow.metric * 100)}%)` : '';
    const tile = (label, value, sub, extra = '') => `<div class="ex-guide-tile"><span class="ex-guide-tile-label">${escapeHtml(label)}</span><span class="ex-guide-tile-value">${value}${extra}</span><span class="ex-guide-tile-sub">${escapeHtml(sub)}</span></div>`;
    const pb = isBest ? ' <span class="local-race-pb">PR</span>' : '';
    const metricLabel = loaded ? (trueMax ? 'Heaviest' : (bodyweight ? 'Best e1RM (incl. BW)' : 'Best e1RM')) : 'Most reps';
    const tiles = loaded ? [
      tile(metricLabel, `${escapeHtml(num(Math.round(bestRow.metric)))} <small>${escapeHtml(u)}</small>`, versus(current?.metric ?? 0) || day(bestRow.date), pb),
      tile('Heaviest set', escapeHtml(setLabel(heaviest.set, bodyweight, u)), day(heaviest.row.date)),
    ] : [
      tile('Most reps in a set', escapeHtml(String(bestRow.metric)), current ? `This workout: ${current.metric}` : day(bestRow.date), pb),
      tile('Most reps in a session', escapeHtml(String(sessionReps.totalReps)), day(sessionReps.date)),
    ];
    tiles.push(tile('Sessions', escapeHtml(String(rows.length)), `Since ${day(first.date)}`));
    const previous = rows.filter(row => row.workout !== workout).at(-1);
    tiles.push(tile(current ? 'Previous' : 'Last done', escapeHtml(ago((current ? previous : last)?.date ?? last.date)), previous || !current ? day((current ? previous : last).date) : 'First time'));

    const shown = rows.slice(-5).reverse();
    const recent = shown.map((row, i) => `<tr class="${row.workout === workout ? 'is-current' : ''}"><td>${row.workout === workout ? `<span class="ex-guide-session is-current">${escapeHtml(day(row.date))}</span>` : `<button type="button" class="ex-guide-session" data-ex-session="${i}">${escapeHtml(day(row.date))}</button>`}</td><td>${escapeHtml(setLabel(row.top, bodyweight, u))}</td><td class="num ex-guide-sets">${row.sets.length}</td><td class="num">${escapeHtml(num(Math.round(row.metric)))}</td></tr>`).join('');
    const trendLabel = loaded ? (trueMax ? `Heaviest set per session (${u})` : `Estimated 1RM per session (${u})`) : 'Most reps in a set per session';
    return { shown, html: `<div class="ex-guide-tiles">${tiles.join('')}</div>
      <section class="ex-guide-section"><h4>${escapeHtml(trendLabel)}</h4>${trendSVG(rows, workout)}</section>
      <section class="ex-guide-section"><h4>Recent sessions</h4><table class="ex-guide-table"><thead><tr><th>Date</th><th>Top set</th><th class="num ex-guide-sets">Sets</th><th class="num">${loaded ? (trueMax ? 'Max' : 'e1RM') : 'Reps'}</th></tr></thead><tbody>${recent}</tbody></table></section>` };
  }

  function framesHTML(exercise) {
    const img = index => /^\d{4}$/.test(exercise.id) ? `exercise-guide/img/${exercise.id}-${index}.webp` : '';
    return exercise.frames >= 2
      ? exercise.side ? `<div class="ex-guide-frames is-side" role="img" aria-label="${escapeHtml(exercise.title)}: the two positions of the movement"><img src="${img(1)}" alt="" class="frame-a"><img src="${img(2)}" alt="" class="frame-b"></div>`
      : `<button type="button" class="ex-guide-frames" aria-label="${escapeHtml(exercise.title)}: the two positions of the movement. Click to pause."><img src="${img(1)}" alt="" class="frame-a"><img src="${img(2)}" alt="" class="frame-b"></button>`
      : exercise.frames === 1 ? `<div class="ex-guide-frames is-single"><img src="${img(1)}" alt="${escapeHtml(exercise.title)}"></div>` : '';
  }
  const musclesHTML = exercise => [...exercise.primary.map(m => `<span class="ex-guide-chip is-primary">${escapeHtml(m)}</span>`), ...exercise.secondary.map(m => `<span class="ex-guide-chip">${escapeHtml(m)}</span>`)].join('');
  const stepsHTML = exercise => exercise.steps.length ? `<h4>How to</h4><ol class="ex-guide-steps">${exercise.steps.map(step => `<li>${escapeHtml(step)}</li>`).join('')}</ol>` : '';
  const tipsHTML = exercise => exercise.tips.length ? `<h4>Form tips</h4><ul class="ex-guide-tips">${exercise.tips.map(tip => `<li>${escapeHtml(tip)}</li>`).join('')}</ul>` : '';
  const creditHTML = data => `<p class="ex-guide-credit">Text and drawings: <button type="button" data-ex-page="source">${escapeHtml(data.source)}</button>, <button type="button" data-ex-page="license">${escapeHtml(data.license)}</button>. ${escapeHtml(data.changes)}</p>`;
  const noteHTML = found => found.note ? `<p class="ex-guide-note">Closest guide: ${escapeHtml(found.exercise.title)}. ${escapeHtml(found.note)}</p>` : '';
  const NONE = '<p class="ex-guide-muted ex-guide-none">No technique guide for this exercise.</p>';

  function techniqueHTML(found, data) {
    if (!found) return NONE;
    const { exercise } = found;
    const muscles = musclesHTML(exercise);
    return `${noteHTML(found)}
      <div class="ex-guide-technique">${framesHTML(exercise)}<div class="ex-guide-how">
        <p class="ex-guide-guide-title">${escapeHtml(exercise.title)}</p>
        ${exercise.primer ? `<p class="ex-guide-primer">${escapeHtml(exercise.primer)}</p>` : ''}
        ${muscles ? `<div class="ex-guide-chips">${muscles}</div>` : ''}
      </div></div>
      ${stepsHTML(exercise)}${tipsHTML(exercise)}${creditHTML(data)}`;
  }

  // Clicks shared by the workout panel and the Strength Progress card.
  function handleGuideClick(event) {
    const page = event.target.closest('[data-ex-page]');
    if (page) { window.barbellisticsLocal.openGuidePage(page.dataset.exPage).catch(error => window.BarbellisticsLocalUI?.showError(error)); return true; }
    const loop = event.target.closest('.ex-guide-frames');
    if (loop) { loop.classList.toggle('is-paused'); return true; }
    return false;
  }

  async function fillTechnique(target, exercise, isCurrent) {
    try {
      const data = await loadData();
      if (!isCurrent()) return;
      target.innerHTML = techniqueHTML(match(exercise.name, exercise.equipment, data), data);
    } catch (error) {
      console.error('Exercise guide', error);
      if (isCurrent()) target.innerHTML = `<p class="ex-guide-muted">${escapeHtml(error.message || 'The technique guide could not be loaded.')}</p>`;
    }
  }

  // ── Workout view: a panel inside each exercise of Set Breakdown ───────────
  const CHEVRON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  let panelSeq = 0;

  // The view is replaced on every open and on prev/next (after an animation), so watch the container.
  function enhance(content) {
    const workout = _wlFiltered[_wdCurrentIdx];
    const cells = content.querySelectorAll('.wd-intensity-cell');
    if (!workout?.exercises?.length || cells.length !== workout.exercises.length) return;
    cells.forEach((cell, i) => {
      const name = cell.querySelector('.wd-ic-name');
      const exercise = workout.exercises[i];
      if (!name || cell.dataset.exIndex) return;
      cell.dataset.exIndex = String(i);
      cell.dataset.exName = exercise.name;
      cell.classList.add('ex-guide-cell');
      name.classList.add('ex-guide-name');
      const id = `ex-guide-panel-${++panelSeq}`;
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'ex-guide-toggle';
      toggle.setAttribute('aria-expanded', 'false');
      toggle.setAttribute('aria-controls', id);
      toggle.setAttribute('aria-label', `${exercise.name}: history and technique`);
      toggle.innerHTML = `<span>Details</span>${CHEVRON}`;
      name.after(toggle);
      const panel = document.createElement('div');
      panel.className = 'ex-guide-panel';
      panel.id = id;
      panel.hidden = true;
      cell.append(panel);
    });
  }

  function togglePanel(cell) {
    const workout = _wlFiltered[_wdCurrentIdx];
    const index = Number(cell.dataset.exIndex);
    const exercise = workout?.exercises?.[index];
    // The view may still be the previous workout's during a prev/next animation.
    if (exercise?.name !== cell.dataset.exName) return;
    const toggle = cell.querySelector('.ex-guide-toggle');
    const panel = cell.querySelector('.ex-guide-panel');
    const open = panel.hidden;
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    cell.classList.toggle('is-open', open);
    if (!open || panel.dataset.ready) return;
    panel.dataset.ready = '1';
    const history = historyHTML(exercise, sessionsFor(exercise), workout);
    panel._shown = history.shown;
    panel.innerHTML = `<div class="ex-guide-panel-grid">
        <section class="ex-guide-col" aria-label="Your history">${history.html}</section>
        <section class="ex-guide-col ex-guide-technique-section" aria-label="Technique"><p class="ex-guide-muted">Loading the technique guide…</p></section>
      </div>`;
    fillTechnique(panel.querySelector('.ex-guide-technique-section'), exercise, () => panel.isConnected);
  }

  // ── Strength Progress: technique card for the selected exercise ─────────
  function exerciseForKey(key) {
    for (let w = allWorkouts.length - 1; w >= 0; w--) {
      for (const item of allWorkouts[w].exercises || []) if (keyOf(item) === key) return item;
    }
    return null;
  }

  // Hidden or shown, remembered across exercises and launches.
  const COLLAPSE_KEY = 'barbellistics_technique_collapsed';
  const isCollapsed = () => { try { return localStorage.getItem(COLLAPSE_KEY) === '1'; } catch { return false; } };
  function setCollapsed(card, collapsed) {
    try { localStorage.setItem(COLLAPSE_KEY, collapsed ? '1' : '0'); } catch (error) { console.warn('Technique card: could not save the hidden state', error); }
    applyCollapsed(card, collapsed);
  }
  function applyCollapsed(card, collapsed) {
    const body = card.querySelector('.ex-guide-progress-body');
    const toggle = card.querySelector('.ex-guide-progress-toggle');
    card.classList.toggle('is-collapsed', collapsed);
    if (body) body.hidden = collapsed;
    if (toggle) {
      toggle.setAttribute('aria-expanded', String(!collapsed));
      toggle.setAttribute('aria-label', collapsed ? 'Show technique' : 'Hide technique');
      toggle.querySelector('span').textContent = collapsed ? 'Show' : 'Hide';
    }
  }
  const progressHeader = (title = '') => `<div class="chart-hdr"><h3>Technique${title ? ` <span class="ex-guide-progress-title">${escapeHtml(title)}</span>` : ''}</h3>
    <button type="button" class="ex-guide-toggle ex-guide-progress-toggle" aria-controls="progress-technique-body" aria-expanded="true" aria-label="Hide technique"><span>Hide</span>${CHEVRON}</button></div>`;
  const progressBody = html => `<div class="ex-guide-progress-body" id="progress-technique-body">${html}</div>`;

  function progressCard() {
    let card = document.getElementById('progress-technique');
    if (card) return card;
    const anchor = document.getElementById('progress-stats');
    if (!anchor) return null;
    card = document.createElement('section');
    card.id = 'progress-technique';
    card.className = 'chart-card ex-guide-progress';
    card.setAttribute('aria-label', 'Technique');
    card.addEventListener('click', event => {
      if (event.target.closest('.ex-guide-progress-toggle')) { setCollapsed(card, !card.classList.contains('is-collapsed')); return; }
      handleGuideClick(event);
    });
    // Below the AI note when there is one: the note reads the numbers right above it.
    const note = document.getElementById('local-ai-note-progress');
    (note && !note.hidden && note.previousElementSibling === anchor ? note : anchor).after(card);
    return card;
  }

  async function renderProgressTechnique() {
    const card = progressCard();
    if (!card) return;
    const key = typeof _selectedExercise === 'string' ? _selectedExercise : '';
    const exercise = key ? exerciseForKey(key) : null;
    if (!exercise) { card.hidden = true; card.dataset.key = ''; return; }
    if (card.dataset.key === key && !card.hidden) return;
    card.dataset.key = key;
    card.hidden = false;
    const current = () => card.dataset.key === key;
    const show = (title, html) => { card.innerHTML = progressHeader(title) + progressBody(html); applyCollapsed(card, isCollapsed()); };
    show('', '<p class="ex-guide-muted">Loading the technique guide…</p>');
    try {
      const data = await loadData();
      if (!current()) return;
      const found = match(exercise.name, exercise.equipment, data);
      if (!found) { show('', NONE); return; }
      const { exercise: guide } = found;
      const muscles = musclesHTML(guide);
      const frames = framesHTML(guide);
      // Without drawings the text takes the first column instead of leaving it empty.
      const gridClass = `ex-guide-progress-grid${guide.tips.length ? ' has-tips' : ''}${frames ? '' : ' no-frames'}`;
      show(guide.title, `${noteHTML(found)}
        <div class="${gridClass}">
          ${frames}
          <div class="ex-guide-how">${guide.primer ? `<p class="ex-guide-primer">${escapeHtml(guide.primer)}</p>` : ''}${muscles ? `<div class="ex-guide-chips">${muscles}</div>` : ''}${stepsHTML(guide)}</div>
          ${guide.tips.length ? `<div class="ex-guide-how">${tipsHTML(guide)}</div>` : ''}
        </div>
        ${creditHTML(data)}`);
    } catch (error) {
      console.error('Exercise guide', error);
      if (current()) show('', `<p class="ex-guide-muted">${escapeHtml(error.message || 'The technique guide could not be loaded.')}</p>`);
    }
  }

  // ── Strength Progress: recent sessions for the selected exercise ────────
  // The same rows as the workout's exercise sheet, with room for more: total reps, the change
  // from the session before, and a PR mark on each session that beat every earlier one.
  const RECENT_STEP = 8;
  function recentCard() {
    let card = document.getElementById('progress-recent');
    if (card) return card;
    const trend = document.getElementById('progressChart')?.closest('.chart-card');
    if (!trend) return null;
    card = document.createElement('section');
    card.id = 'progress-recent';
    card.className = 'chart-card ex-guide-recent';
    card.setAttribute('aria-label', 'Recent sessions');
    card.addEventListener('click', event => {
      if (event.target.closest('[data-ex-more]')) { card._limit += RECENT_STEP; drawRecent(card); return; }
      const session = event.target.closest('[data-ex-session]');
      if (session) window.BarbellisticsLocalUI?.openEvidence(card._shown.map(row => row.workout), Number(session.dataset.exSession));
    });
    trend.after(card);
    return card;
  }

  function drawRecent(card) {
    const { rows, loaded, trueMax, bodyweight } = card._history;
    const u = dispUnit();
    if (!rows.length) { card._shown = []; card.innerHTML = '<div class="chart-hdr"><h3>Recent sessions</h3></div><p class="ex-guide-muted">No logged sets for this exercise yet.</p>'; return; }
    let best = -Infinity;
    const marked = rows.map((row, i) => {
      const value = Math.round(row.metric), previous = i ? Math.round(rows[i - 1].metric) : null;
      const pr = i > 0 && row.metric > best;
      best = Math.max(best, row.metric);
      return { row, value, delta: previous == null ? null : value - previous, pr };
    });
    const shown = marked.slice(-card._limit).reverse();
    card._shown = shown.map(item => item.row);
    const change = delta => delta == null || delta === 0
      ? `<span class="ex-guide-delta is-flat">${delta == null ? 'First' : '='}</span>`
      : `<span class="ex-guide-delta ${delta > 0 ? 'is-up' : 'is-down'}">${delta > 0 ? '+' : '−'}${escapeHtml(num(Math.abs(delta)))}</span>`;
    const body = shown.map(({ row, value, delta, pr }, i) => {
      const name = row.workout.dayName || row.workout.name || row.workout.title || '';
      return `<tr><td><button type="button" class="ex-guide-session" data-ex-session="${i}">${escapeHtml(day(row.date))}</button>${name ? `<small>${escapeHtml(name)}</small>` : ''}</td>
        <td>${escapeHtml(setLabel(row.top, bodyweight, u))}</td><td class="num ex-guide-sets">${row.sets.length}</td><td class="num ex-guide-sets">${escapeHtml(row.totalReps.toLocaleString())}</td>
        <td class="num">${pr ? '<span class="local-race-pb">PR</span> ' : ''}${escapeHtml(num(value))}</td><td class="num">${change(delta)}</td></tr>`;
    }).join('');
    const metric = loaded ? `${trueMax ? 'Max' : 'e1RM'} (${escapeHtml(u)}${bodyweight ? ', incl. BW' : ''})` : 'Best set';
    const left = rows.length - shown.length;
    card.innerHTML = `<div class="chart-hdr"><h3>Recent sessions</h3><span class="ex-guide-recent-count">${escapeHtml(shown.length < rows.length ? `Latest ${shown.length} of ${rows.length}` : `${rows.length} ${rows.length === 1 ? 'session' : 'sessions'}`)}</span></div>
      <table class="ex-guide-table"><thead><tr><th>Date</th><th>Top set</th><th class="num ex-guide-sets">Sets</th><th class="num ex-guide-sets">Reps</th><th class="num">${metric}</th><th class="num">vs last</th></tr></thead><tbody>${body}</tbody></table>
      ${left > 0 ? `<button type="button" class="btn btn-secondary ex-guide-recent-more" data-ex-more>Show ${Math.min(left, RECENT_STEP)} more</button>` : ''}`;
  }

  function renderProgressRecent() {
    const card = recentCard();
    if (!card) return;
    const key = typeof _selectedExercise === 'string' ? _selectedExercise : '';
    const exercise = key ? exerciseForKey(key) : null;
    if (!exercise) { card.hidden = true; card.dataset.key = ''; return; }
    if (card.dataset.key !== key) card._limit = RECENT_STEP;
    card.dataset.key = key;
    card.hidden = false;
    // Redrawn on every chart render, so new workouts, the unit and the PR mode stay current.
    card._history = sessionsFor(exercise);
    drawRecent(card);
  }

  function setup() {
    const content = document.getElementById('wd-content');
    if (content) {
      new MutationObserver(() => enhance(content)).observe(content, { childList: true });
      content.addEventListener('click', event => {
        const cell = event.target.closest('.ex-guide-cell');
        if (!cell) return;
        if (event.target.closest('.ex-guide-toggle, .ex-guide-name')) { togglePanel(cell); return; }
        const panel = event.target.closest('.ex-guide-panel');
        if (!panel || handleGuideClick(event)) return;
        const session = event.target.closest('[data-ex-session]');
        if (session) window.BarbellisticsLocalUI?.openEvidence(panel._shown.map(row => row.workout), Number(session.dataset.exSession));
      });
    }
    if (typeof renderProgressChart === 'function') {
      const renderChart = renderProgressChart;
      renderProgressChart = function (...args) {
        const result = renderChart.apply(this, args);
        renderProgressTechnique();
        try { renderProgressRecent(); } catch (error) { console.error('Recent sessions', error); }
        return result;
      };
    }
  }
  Object.assign(api, { setup, sessionsFor, renderProgressTechnique, renderProgressRecent });
})();
