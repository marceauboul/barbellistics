// Desktop-only CrossFit and Hyrox tabs (loaded by desktop/prepare.mjs before local-edition.js,
// so the Hyrox tab exists when startup restores ?tab=hyrox). Results live in the `sport_results`
// preference, validated by desktop/store.cjs and included in every backup. Nothing is saved
// without an explicit click; session titles only produce suggestions.
(() => {
  const bridge = window.barbellisticsLocal;
  const B = window.BarbellisticsBenchmarks;
  const A = window.BarbellisticsSportAnalysis;
  if (!bridge || !B || !A) return;
  const ui = () => window.BarbellisticsLocalUI;
  const EMPTY = Object.freeze({ version: 1, results: [], dismissed: [] });
  const SAMPLE_HINT = 'Return to your data to record results';

  // ── Tab registration ───────────────────────────────────────────
  // HIIT: every high-intensity session (CrossFit, Hyrox training, classes), like Endurance.
  // It takes the app's HIIT charts; CrossFit and Hyrox are the sport-specific tabs.
  for (const name of ['hiit', 'hyrox']) {
    _validTabs.add(name);
    CONDITIONING_TABS.push(name);
    const tabButton = document.createElement('button');
    tabButton.className = 'tab'; tabButton.hidden = true;
    tabButton.setAttribute('onclick', `switchTab('${name}')`);
    document.querySelector('.tabs').append(tabButton);
  }
  const crossfitPanel = document.getElementById('tab-crossfit');
  const hiitPanel = document.createElement('section');
  hiitPanel.id = 'tab-hiit'; hiitPanel.className = 'tab-content';
  crossfitPanel.before(hiitPanel);
  const hiitIntro = crossfitPanel.querySelector('.analysis-intro');
  if (hiitIntro) hiitIntro.textContent = 'Every HIIT session in the selected period: CrossFit, Hyrox training and classes, from your watch or apps. Frequency, duration, recorded heart rate, and effort compared with your own history.';
  crossfitPanel.querySelector('.analysis-title')?.remove();
  hiitPanel.append(...[hiitIntro, crossfitPanel.querySelector('#crossfit-section')].filter(Boolean));
  // Hybrid Balance (strength, HIIT and endurance in the same weeks) closes the HIIT tab instead of
  // having a tab of its own; old links to it open HIIT.
  const hybridSection = document.getElementById('hybrid-section');
  if (hybridSection) {
    const heading = hybridSection.querySelector('.section-heading');
    if (heading) {
      heading.classList.remove('tab-heading'); heading.id = 'hybrid-heading'; heading.textContent = 'Hybrid balance';
      const intro = document.createElement('p');
      intro.className = 'analysis-intro'; intro.textContent = 'How HIIT fits with your strength and endurance training, week by week. Each merged session counts once.';
      heading.after(intro);
    }
    hybridSection.setAttribute('aria-labelledby', 'hybrid-heading');
    hiitPanel.append(hybridSection);
  }
  const baseSwitchTab = switchTab;
  switchTab = function (name, ...rest) { return baseSwitchTab.call(this, name === 'cardio' ? 'hiit' : name, ...rest); };
  const hyroxPanel = document.createElement('section');
  hyroxPanel.id = 'tab-hyrox'; hyroxPanel.className = 'tab-content';
  crossfitPanel.after(hyroxPanel);

  const crossfitRoot = document.createElement('div');
  crossfitRoot.id = 'sport-crossfit';
  crossfitRoot.className = 'sport-root';
  // The benchmark board is long, so it comes last.
  const boardRoot = document.createElement('div');
  boardRoot.id = 'sport-crossfit-board'; boardRoot.className = 'sport-root sport-board-root';
  crossfitPanel.append(crossfitRoot, boardRoot);
  const hyroxRoot = document.createElement('div');
  hyroxRoot.id = 'sport-hyrox'; hyroxRoot.className = 'sport-root';
  hyroxPanel.append(hyroxRoot);

  // ── State ──────────────────────────────────────────────────────
  let prefs = { crossfit_tab: null, hyrox_tab: null, hyrox_division: null };
  let legacyConditioningOff = false;
  let store = EMPTY;
  let detected = null; // { key, crossfit, hyrox }
  const view = { filter: null, group: 'all', search: '' };
  let undo = null; // { key, title, timer }
  let compromisedCache = null; // compromised runs for the workout detail, cleared with the render cache

  function normalize(value) {
    if (!value || typeof value !== 'object' || value.version !== 1) return EMPTY;
    return { version: 1, results: Array.isArray(value.results) ? value.results : [], dismissed: Array.isArray(value.dismissed) ? value.dismissed : [] };
  }
  // Saved results belong to the athlete's own library, never to the sample library.
  const activeStore = () => _usingSampleData ? EMPTY : store;
  const results = kind => activeStore().results.filter(r => r.kind === kind);
  const unit = () => dispUnit();
  const division = () => B.DIVISION_NAMES[prefs.hyrox_division] ? prefs.hyrox_division : null;

  function load(data = {}) {
    prefs = { crossfit_tab: data.crossfit_tab ?? null, hyrox_tab: data.hyrox_tab ?? null, hyrox_division: data.hyrox_division ?? null };
    // People who had hidden every conditioning tab keep CrossFit hidden until they choose otherwise.
    legacyConditioningOff = data.show_hybrid_tab === false;
    store = normalize(data.sport_results);
    detected = null;
    fillSettings();
  }

  function setting(kind) {
    const value = prefs[`${kind}_tab`];
    if (['auto', 'on', 'off'].includes(value)) return value;
    return kind === 'crossfit' && legacyConditioningOff ? 'off' : 'auto';
  }
  function detection() {
    const key = `${_usingSampleData}|${allWorkouts.length}|${allWorkouts.at(-1)?.date?.valueOf?.() ?? ''}|${activeStore().results.length}`;
    if (detected?.key !== key) detected = { key, ...B.detect(allWorkouts, activeStore()) };
    return detected;
  }
  function visible(kind) {
    const value = setting(kind);
    return value === 'on' || (value === 'auto' && detection()[kind]);
  }
  const baseVisibility = isConditioningTabVisible;
  isConditioningTabVisible = function (name) {
    if (name === 'crossfit' || name === 'hyrox') return visible(name);
    return baseVisibility(name);
  };

  // ── Rendering hooks ────────────────────────────────────────────
  const renderTab = _renderForTab;
  _renderForTab = function (name, workouts) {
    if (name === 'hyrox') { renderHyrox(); return; }
    if (name === 'crossfit') { renderCrossfit(workouts); return; }
    if (name === 'hiit') { renderCrossfitSection(); renderHybridSection(); return; }
    renderTab(name, workouts);
  };
  const invalidate = invalidateRenderCache;
  invalidateRenderCache = function () { invalidate(); compromisedCache = null; _tabDirty.hyrox = true; _tabDirty.crossfit = true; _tabDirty.hiit = true; };
  _tabDirty.hyrox = true; _tabDirty.hiit = true;

  function refresh() {
    detected = null;
    _tabDirty.crossfit = true; _tabDirty.hyrox = true;
    updateHybridTabVisibility();
    const active = document.body.dataset.activeTab;
    if (active === 'crossfit') { renderCrossfit(getFilteredWorkouts()); _tabDirty.crossfit = false; }
    if (active === 'hyrox') { renderHyrox(); _tabDirty.hyrox = false; }
  }

  // ── Saving: one queue, always starting from what is stored ────
  let chain = Promise.resolve();
  function mutate(change) {
    const run = chain.then(async () => {
      if (_usingSampleData) throw new Error(`${SAMPLE_HINT}.`);
      const saved = normalize((await bridge.getPreferences()).sport_results);
      const next = change({ version: 1, results: [...saved.results], dismissed: [...saved.dismissed] });
      const result = await savePreferencesToCloud({ sport_results: next });
      if (!result?.ok) throw new Error(result?.error || 'Could not save.');
      store = next;
      refresh();
      redrawDetail();
      return next;
    });
    chain = run.catch(() => {});
    return run;
  }

  // ── Small helpers ──────────────────────────────────────────────
  const esc = value => escapeHtml(String(value ?? ''));
  const today = () => localDateStr(new Date());
  const dayLabel = day => {
    const [y, m, d] = day.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  };
  const sessionSeconds = w => {
    const value = w?.duration ?? w?.stravaData?.elapsed_time ?? w?.stravaData?.moving_time;
    return Number.isFinite(value) && value > 0 ? value : null;
  };
  function findSession(key) {
    if (!key) return null;
    return allWorkouts.find(w => B.recordKeys(w).includes(key)) || null;
  }
  function openSession(key) {
    const workout = findSession(key);
    if (!workout) { ui()?.status('This session is no longer in your library.', true); return; }
    ui()?.openEvidence([workout], 0);
  }
  // Several sessions open in the workout detail, newest first, with previous / next.
  function openSessions(keys) {
    const list = [...new Set((keys || []).map(findSession).filter(Boolean))].sort((a, b) => new Date(b.date) - new Date(a.date));
    if (!list.length) { ui()?.status('These sessions are no longer in your library.', true); return; }
    ui()?.openEvidence(list, 0);
  }
  function el(html) { const template = document.createElement('template'); template.innerHTML = html.trim(); return template.content.firstElementChild; }
  function tile(label, value, sub = '') {
    return `<div class="stat-card"><div class="label">${esc(label)}</div><div class="value">${esc(value)}</div>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}</div>`;
  }
  const changeHtml = change => change
    ? `<span class="sport-change ${change.better ? 'is-better' : change.worse ? 'is-worse' : ''}">${change.better ? '▲ ' : change.worse ? '▼ ' : ''}${esc(change.text)}</span>` : '<span class="sport-muted">—</span>';
  const recordButton = (label, action, extra = '') => `<button type="button" class="btn btn-primary" data-action="${action}" ${extra}${_usingSampleData ? ` disabled title="${SAMPLE_HINT}"` : ''}>${label}</button>`;

  // ── Suggestions from session titles ───────────────────────────
  function suggestionsFor(kind) {
    if (_usingSampleData) return [];
    return B.suggestions(allWorkouts, store, { hyroxDivision: division() }).filter(s => s.kind === kind);
  }
  function suggestionCard(kind) {
    const list = suggestionsFor(kind);
    if (!list.length && !(undo && undo.kind === kind)) return '';
    const shown = list.slice(0, 5);
    const rows = shown.map(s => {
      const chips = [];
      if (s.kind === 'crossfit') {
        chips.push(`<span class="sport-chip strong">${esc(s.benchmark.name)}</span>`);
        chips.push(s.score ? `<span class="sport-chip">${esc(B.formatScore(s.benchmark.scoreType, s.score))}</span>` : '<span class="sport-chip muted">No score in the title</span>');
        if (s.benchmark.vest && s.vest !== null) chips.push(`<span class="sport-chip">${s.vest ? 'Vest' : 'No vest'}</span>`);
        if (s.rx) chips.push(`<span class="sport-chip">${s.rx === 'rx' ? 'Rx' : 'Scaled'}</span>`);
      } else {
        chips.push('<span class="sport-chip strong">HYROX race</span>');
        chips.push(s.score ? `<span class="sport-chip">${esc(B.clock(s.score.seconds))}</span>` : '<span class="sport-chip muted">No time in the title</span>');
        chips.push(s.division ? `<span class="sport-chip">${esc(B.DIVISION_NAMES[s.division])}</span>` : '<span class="sport-chip muted">Division not in the title</span>');
      }
      const recorded = sessionSeconds(s.workout);
      // Sure enough to save in one click: a score, and the vest where it matters (Rx is assumed unless the title says scaled).
      const sure = s.kind === 'crossfit' ? !!s.score && (!s.benchmark.vest || s.vest !== null) : !!s.score && !!s.division;
      return `<li class="sport-suggestion" data-session="${esc(s.session)}" data-kind="${s.kind}" data-workout="${esc(s.benchmark?.id || '')}">
        <div class="sport-suggestion-main"><span class="sport-suggestion-date">${esc(dayLabel(s.date))}</span>
          <span class="sport-suggestion-title">${esc(s.title)}</span>
          <span class="sport-chips">${chips.join('')}${recorded ? `<span class="sport-chip muted">Recorded session ${esc(B.clock(recorded))}</span>` : ''}</span></div>
        <div class="sport-suggestion-actions">${sure ? '<button type="button" class="btn btn-primary" data-action="save-suggestion">Save</button>' : ''}
          <button type="button" class="btn btn-outline" data-action="review-suggestion">${sure ? 'Edit…' : 'Review…'}</button>
          <button type="button" class="btn btn-outline" data-action="dismiss-suggestion">Dismiss</button></div></li>`;
    }).join('');
    const more = list.length > shown.length ? `<p class="sport-muted">${list.length - shown.length} more after you save or dismiss these.</p>` : '';
    const undoRow = undo && undo.kind === kind ? `<p class="sport-undo" role="status">Dismissed “${esc(undo.title)}”. <button type="button" class="sport-link" data-action="undo-dismiss">Undo</button></p>` : '';
    return `<section class="chart-card sport-suggestions" aria-labelledby="sport-${kind}-suggestions">
      <div class="chart-hdr"><h3 id="sport-${kind}-suggestions">Found in your session titles</h3></div>
      <p class="chart-subtitle">${kind === 'crossfit' ? 'Benchmark names and scores spotted in your session names.' : 'HYROX races spotted in your session names.'} Nothing is saved until you confirm. Check the score: a session's recorded time includes your warm-up.</p>
      ${rows ? `<ul class="sport-suggestion-list">${rows}</ul>` : ''}${more}${undoRow}</section>`;
  }
  function suggestionFrom(row) {
    return suggestionsFor(row.dataset.kind).find(s => s.session === row.dataset.session && (s.kind === 'hyrox' || s.benchmark.id === row.dataset.workout));
  }
  async function handleSuggestion(action, row) {
    const s = suggestionFrom(row);
    if (!s) return;
    if (action === 'dismiss-suggestion') {
      const key = B.dismissKey(s.session, s.kind, s.benchmark?.id);
      await mutate(st => { st.dismissed = [...new Set([...st.dismissed, key])].slice(-10000); return st; });
      clearTimeout(undo?.timer);
      undo = { key, kind: s.kind, title: s.title, timer: setTimeout(() => { undo = null; refresh(); }, 10000) };
      refresh();
      return;
    }
    const draft = s.kind === 'crossfit'
      ? { kind: 'crossfit', workout: s.benchmark.id, date: s.date, score: s.score, rx: s.rx || 'rx', vest: s.benchmark.vest ? !!s.vest : undefined, session: s.session, note: '' }
      : { kind: 'hyrox', division: s.division || division() || 'open_men', date: s.date, score: s.score, session: s.session, note: '' };
    if (action === 'save-suggestion') {
      await mutate(st => { st.results.push(clean({ ...draft, id: crypto.randomUUID() })); return st; });
      const label = s.kind === 'crossfit' ? `${s.benchmark.name} ${B.formatScore(s.benchmark.scoreType, s.score, unit())}` : `HYROX race ${B.clock(s.score.seconds)}`;
      ui()?.status(`${label} saved.`);
      return;
    }
    openSheet(draft);
  }
  const clean = result => { for (const key of Object.keys(result)) if (result[key] === undefined || result[key] === '') delete result[key]; return result; };

  // ── CrossFit tab ───────────────────────────────────────────────
  function renderCrossfit(fw = getFilteredWorkouts()) {
    const summaries = B.summarize(results('crossfit'));
    const girls = B.CATALOG.filter(b => b.group === 'girl'), heroes = B.CATALOG.filter(b => b.group === 'hero');
    const done = list => list.filter(b => summaries.has(b.id)).length;
    const all = [...summaries.values()];
    const latest = all.map(s => s.last).sort((a, b) => b.date.localeCompare(a.date))[0];
    const latestBenchmark = latest && B.BY_ID.get(latest.workout);
    const prs = all.filter(s => s.isPR).sort((a, b) => b.last.date.localeCompare(a.last.date));
    const pr = prs[0];
    const count = results('crossfit').length;
    const tiles = [
      latest ? tile('Latest result', B.formatScore(latestBenchmark.scoreType, latest.score, unit()), `${latestBenchmark.name} · ${B.standardLabel(latestBenchmark, latest)} · ${dayLabel(latest.date)}`)
        : tile('Latest result', '—', 'Record a benchmark to start'),
      pr ? tile('Latest PR', B.formatScore(pr.benchmark.scoreType, pr.last.score, unit()), `${pr.benchmark.name} · ${B.formatChange(pr.benchmark.scoreType, pr.last.score, pr.previous.score, unit()).text}`)
        : tile('Latest PR', '—', 'Repeat a benchmark to see progress'),
      tile('Benchmarks done', `${done(B.CATALOG)} of ${B.CATALOG.length}`, `Girls ${done(girls)} of ${girls.length} · Heroes ${done(heroes)} of ${heroes.length}`),
      tile('Results logged', String(count), latest ? `Last on ${dayLabel(latest.date)}` : 'All time'),
    ].join('');
    if (view.filter === null) view.filter = summaries.size ? 'done' : 'all';
    const cards = [balanceCard(fw), coverageCard(), strengthCard()];
    crossfitRoot.innerHTML = `<div class="sport-intro"><p>Training balance and HIIT sessions follow the selected period. Movements, strength levels and benchmarks are all time.</p></div>
      ${suggestionCard('crossfit')}
      <div class="stats-grid sport-stats">${tiles}</div>
      ${cards.map(card => card.html).join('')}`;
    boardRoot.innerHTML = `
      <section class="chart-card sport-board" aria-labelledby="sport-board-title">
        <div class="chart-hdr"><h3 id="sport-board-title">Benchmarks <span class="sport-scope">All time</span></h3>
          <div class="chart-hdr-actions">${recordButton('Record result', 'record-crossfit')}</div></div>
        <div class="sport-filters">
          <div class="segmented" role="group" aria-label="Show benchmarks">${[['done', 'Done'], ['todo', 'Not yet'], ['all', 'All']].map(([key, label]) =>
            `<button type="button" class="segmented-item${view.filter === key ? ' active' : ''}" data-filter="${key}" aria-pressed="${view.filter === key}">${label}</button>`).join('')}</div>
          <label class="sport-field"><span class="sr-only">Group</span><select id="sport-board-group" aria-label="Benchmark group">
            <option value="all">Girls and Heroes</option><option value="girl">The Girls</option><option value="hero">Hero WODs</option></select></label>
          <label class="sport-field sport-search"><span class="sr-only">Search benchmarks</span><input id="sport-board-search" type="search" placeholder="Search benchmarks" aria-label="Search benchmarks"></label>
        </div>
        <div class="sport-table-wrap"><table class="sport-table"><thead><tr><th scope="col">Workout</th><th scope="col">Best</th><th scope="col" class="sport-col-last">Last</th>
          <th scope="col" class="sport-col-attempts">Attempts</th><th scope="col">Change</th><th scope="col">Level</th></tr></thead><tbody id="sport-board-rows"></tbody></table></div>
        <p class="sport-muted sport-board-note">The ${girls.length} Girls and the ${heroes.length} best-known Hero WODs from CrossFit's official lists. Levels are published for 9 Girls and only rate Rx results. Only equivalent attempts are compared: Rx with Rx, vest with vest.</p>
      </section>`;
    boardRoot.querySelector('#sport-board-group').value = view.group;
    boardRoot.querySelector('#sport-board-search').value = view.search;
    renderBoardRows(summaries);
    for (const card of cards) card.draw?.();
  }

  function renderBoardRows(summaries = B.summarize(results('crossfit'))) {
    const body = boardRoot.querySelector('#sport-board-rows');
    if (!body) return;
    const query = view.search.trim().toLowerCase();
    const rows = B.CATALOG.filter(b => (view.group === 'all' || b.group === view.group)
      && (view.filter === 'all' || (view.filter === 'done') === summaries.has(b.id))
      && (!query || b.name.toLowerCase().includes(query) || b.prescription.toLowerCase().includes(query)));
    // Done first, most recent attempt first; then the catalog order.
    rows.sort((a, b) => (summaries.get(b.id)?.last.date || '').localeCompare(summaries.get(a.id)?.last.date || ''));
    body.innerHTML = rows.map(b => {
      const s = summaries.get(b.id);
      const best = s ? `<strong class="sport-score">${esc(B.formatScore(b.scoreType, s.best.score, unit()))}</strong><span class="sport-standard">${esc(B.standardLabel(b, s.best))}</span>` : '<span class="sport-muted">—</span>';
      const last = s ? `${esc(B.formatScore(b.scoreType, s.last.score, unit()))}<span class="sport-standard">${esc(dayLabel(s.last.date))}</span>` : '<span class="sport-muted">—</span>';
      const change = s?.previous ? changeHtml(B.formatChange(b.scoreType, s.last.score, s.previous.score, unit())) : '<span class="sport-muted">—</span>';
      const levelName = s?.level ? `<span class="sport-level sport-level-${s.level}">${B.LEVEL_NAMES[s.level]}</span>` : '<span class="sport-muted">—</span>';
      return `<tr><th scope="row"><button type="button" class="sport-row-button" data-benchmark="${b.id}">${esc(b.name)}</button>
          <span class="sport-standard">${b.group === 'girl' ? 'Girl' : 'Hero'} · ${b.scoreType === 'time' ? 'For time' : b.scoreType === 'rounds' ? 'Rounds' : b.scoreType === 'reps' ? 'Reps' : 'Load'}</span></th>
        <td>${best}</td><td class="sport-col-last">${last}</td><td class="sport-col-attempts">${s ? s.attempts.length : '<span class="sport-muted">0</span>'}</td><td>${change}</td><td>${levelName}</td></tr>`;
    }).join('') || `<tr><td colspan="6" class="sport-empty">${view.filter === 'done' && !summaries.size
      ? 'No benchmark results yet. Record one, or save one found in your session titles.' : 'No benchmarks match.'}</td></tr>`;
  }

  // ── Shared pieces for the analysis cards ──────────────────────
  const resolveExercise = exercise => window.BarbellisticsExerciseAliases?.resolve(exercise) ?? exercise;
  const charts = new Map();
  const chartData = new Map();
  // keysFor(datasetIndex, index) names the sessions behind a bar or point: a click opens them.
  // Charts are rebuilt on every render. Like the KPI tiles, they grow in on first showing and
  // when their numbers change, and stay still when a render brings the same data.
  function drawChart(id, config, keysFor = null) {
    const data = JSON.stringify([config.data.labels, config.data.datasets.map(dataset => dataset.data)]);
    if (chartData.get(id) === data) config.options.animation = false;
    chartData.set(id, data);
    charts.get(id)?.destroy();
    charts.delete(id);
    const canvas = document.getElementById(id);
    if (!canvas) return;
    if (keysFor) {
      const keysAt = elements => elements[0] ? keysFor(elements[0].datasetIndex, elements[0].index) || [] : [];
      const tooltip = config.options.plugins.tooltip || (config.options.plugins.tooltip = {});
      tooltip.callbacks = { ...tooltip.callbacks, footer: items => {
        const n = items[0] ? (keysFor(items[0].datasetIndex, items[0].dataIndex) || []).length : 0;
        return n ? `Click to open ${n === 1 ? 'the session' : `${n} sessions`}` : '';
      } };
      Object.assign(config.options, {
        onHover: (event, elements) => { event.native.target.style.cursor = keysAt(elements).length ? 'pointer' : ''; },
        onClick: (event, elements) => { const keys = keysAt(elements); if (keys.length) openSessions(keys); },
      });
    }
    charts.set(id, new Chart(canvas, config));
  }
  function ago(days) {
    if (days == null) return 'Never';
    if (days <= 0) return 'Today';
    if (days === 1) return 'Yesterday';
    if (days < 14) return `${days} days ago`;
    if (days < 70) return `${Math.round(days / 7)} weeks ago`;
    if (days < 730) return `${Math.round(days / 30.4)} months ago`;
    return `${Math.round(days / 365)} years ago`;
  }
  const pct = x => `${Math.round(x * 100)}%`;
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const modalityColors = () => ({ M: cv('--blue'), G: cv('--green'), W: cv('--purple') });
  const legend = (display = true) => ({ display, labels: { usePointStyle: true, pointStyle: 'circle', font: { size: 11 }, color: cv('--muted') } });
  const shortDay = day => dayLabel(day).replace(/, \d{4}$/, '');
  const shownWeight = kg => `${toDisplayWeight(kg, 'kg')} ${unit()}`;
  const paceText = seconds => seconds ? `${B.clock(Math.round(seconds))}/km` : '—';
  const ROMAN = ['—', 'I', 'II', 'III', 'IV'];
  const cardHead = (id, title, scope, actions = '') => `<div class="chart-hdr"><h3 id="${id}">${title}${scope ? ` <span class="sport-scope">${scope}</span>` : ''}</h3>${actions ? `<div class="chart-hdr-actions">${actions}</div>` : ''}</div>`;
  const meter = (label, color, share, value, sub = '') => `<div class="sport-meter"><span class="sport-meter-label"><span class="sport-dot" style="background:${color}"></span>${esc(label)}</span>
    <span class="sport-meter-track"><span style="width:${(Math.max(0, Math.min(1, share)) * 100).toFixed(1)}%;background:${color}"></span></span>
    <span class="sport-meter-value">${esc(value)}${sub ? `<span class="sport-standard">${esc(sub)}</span>` : ''}</span></div>`;
  const baseScales = () => ({ x: { stacked: true, ticks: { color: cv('--muted'), maxRotation: 0, autoSkip: true }, grid: { display: false } },
    y: { stacked: true, beginAtZero: true, ticks: { color: cv('--muted'), precision: 0 }, grid: { color: cv('--border') } } });

  // ── CrossFit: training balance (selected period) ──────────────
  function balanceCard(fw) {
    const days = fw.map(w => A.dayOf(w.date)).sort();
    const data = A.balance(fw, { results: results('crossfit'), catalog: B.CATALOG, resolve: resolveExercise, from: days[0] || null, to: days.at(-1) || null });
    const head = cardHead('sport-balance-title', 'Training balance', 'Selected period');
    if (!data.sessions) return { html: `<section class="chart-card" aria-labelledby="sport-balance-title">${head}<p class="sport-empty">No sessions in this period.</p></section>` };
    const colors = modalityColors();
    // One bar split into the three modalities, with the shares underneath.
    const share = m => data.appearances ? data.totals[m] / data.appearances : 0;
    const split = `<div class="sport-split" role="img" aria-label="${['M', 'G', 'W'].map(m => `${A.MODALITY_NAMES[m]} ${pct(share(m))}`).join(', ')}">
      <div class="sport-split-bar">${['M', 'G', 'W'].filter(m => share(m) > 0).map(m => `<span style="width:${(share(m) * 100).toFixed(2)}%;background:${colors[m]}" title="${A.MODALITY_NAMES[m]} ${pct(share(m))}"></span>`).join('')}</div>
      <div class="sport-split-legend">${['M', 'G', 'W'].map(m => `<div><span class="sport-dot" style="background:${colors[m]}"></span><span>${A.MODALITY_NAMES[m]}</span>
        <strong class="sport-num">${data.appearances ? pct(share(m)) : '—'}</strong><span class="sport-standard">${plural(data.totals[m], 'session')}</span></div>`).join('')}</div></div>`;
    const low = data.appearances >= 6 ? ['M', 'G', 'W'].filter(m => data.totals[m] / data.appearances < 0.15) : [];
    const detailed = data.sessions - data.noDetail;
    // Long periods read better by month than by week.
    const monthly = data.weeks.length > 26;
    const buckets = new Map();
    for (const w of data.weeks) {
      const key = monthly ? w.week.slice(0, 7) : w.week;
      const b = buckets.get(key) || { key, M: 0, G: 0, W: 0, none: 0, keys: { M: [], G: [], W: [], none: [] } };
      for (const k of ['M', 'G', 'W', 'none']) { b[k] += w[k]; b.keys[k].push(...w.keys[k]); }
      buckets.set(key, b);
    }
    const series = [...buckets.values()];
    const label = key => monthly ? new Date(`${key}-01T12:00:00`).toLocaleDateString('en-US', { month: 'short', year: '2-digit' }) : shortDay(key);
    return {
      html: `<section class="chart-card" aria-labelledby="sport-balance-title">${head}
        <p class="chart-subtitle">Share of sessions that include cardio, gymnastics (body weight) and weightlifting (external load), CrossFit's three modalities. One session can count in more than one.</p>
        ${split}
        <p class="sport-footnote">${plural(detailed, 'session')} with movement detail: ${data.mix[1]} with one modality, ${data.mix[2]} with two, ${data.mix[3]} with all three.${data.noDetail
          ? ` ${plural(data.noDetail, 'session')} without sets, a known activity or a saved benchmark ${data.noDetail === 1 ? 'is' : 'are'} left out.` : ''}</p>
        ${low.length ? `<p class="sport-note">${low.map(m => A.MODALITY_NAMES[m]).join(' and ')} ${low.length > 1 ? 'are' : 'is'} under 15% of your mix. CrossFit's programming template rotates all three.</p>` : ''}
        ${series.length >= 2 ? `<div class="sport-chart"><canvas id="sport-balance-chart" aria-label="Sessions by modality per ${monthly ? 'month' : 'week'}"></canvas></div><p class="sport-footnote">Click a bar to open its sessions.</p>` : ''}</section>`,
      draw: () => series.length >= 2 && drawChart('sport-balance-chart', {
        type: 'bar',
        data: { labels: series.map(b => label(b.key)), datasets: [
          ...['M', 'G', 'W'].map(m => ({ label: A.MODALITY_NAMES[m], data: series.map(b => b[m]), backgroundColor: colors[m], borderRadius: 3, maxBarThickness: 28 })),
          { label: 'No detail', data: series.map(b => b.none), backgroundColor: cv('--border'), borderRadius: 3, maxBarThickness: 28 }] },
        options: { responsive: true, maintainAspectRatio: false, scales: baseScales(),
          plugins: { legend: legend(), tooltip: { callbacks: { title: items => `${monthly ? 'Month of' : 'Week of'} ${items[0].label}` } } } },
      }, (dataset, index) => series[index]?.keys[['M', 'G', 'W', 'none'][dataset]]),
    };
  }

  // An 8-week strip: one square per week, oldest first, darker for more sessions.
  // A filled square is a button that opens that week's sessions.
  const weekRange = i => {
    const end = new Date(); end.setDate(end.getDate() - (7 - i) * 7);
    const start = new Date(end); start.setDate(start.getDate() - 6);
    const f = d => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    return `${f(start)} – ${f(end)}`;
  };
  const strip = (weeks, color, weekKeys = [], name = '') => `<span class="sport-strip">${weeks.map((n, i) => {
    const style = n ? ` style="background:${color};opacity:${Math.min(1, 0.45 + n * 0.2).toFixed(2)}"` : '';
    const keys = weekKeys[i] || [];
    if (!keys.length) return `<i${style} aria-hidden="true"></i>`;
    const label = `${name ? `${name}, ` : ''}${weekRange(i)}: ${plural(keys.length, 'session')}. Open`;
    return `<button type="button" class="sport-cell"${style} data-sessions="${esc(keys.join('|'))}" title="${esc(label)}" aria-label="${esc(label)}"></button>`;
  }).join('')}</span>`;
  const shortAgo = days => days == null ? '—' : days <= 0 ? 'Today' : days < 14 ? `${days}d` : days < 70 ? `${Math.round(days / 7)}w` : days < 730 ? `${Math.round(days / 30.4)}mo` : `${Math.round(days / 365)}y`;
  const timesIn8 = n => n ? `${n}× in 8 weeks` : 'Not in 8 weeks';

  // ── CrossFit: movement coverage (today, all history) ──────────
  function coverageCard() {
    const rows = A.coverage(allWorkouts, { results: results('crossfit'), catalog: B.CATALOG, resolve: resolveExercise, today: today() });
    const recent = rows.filter(r => r.last56).length;
    // Movements you did regularly this year but not in the last 6 weeks.
    const gaps = rows.filter(r => r.total >= 2 && r.daysAgo >= 42 && r.daysAgo <= 365).sort((a, b) => b.total - a.total).slice(0, 5);
    const colors = modalityColors();
    const order = (a, b) => a.daysAgo - b.daysAgo || a.movement.name.localeCompare(b.movement.name);
    const column = m => {
      const mine = rows.filter(r => r.movement.modality === m);
      const done = mine.filter(r => r.last).sort(order), never = mine.filter(r => !r.last);
      return `<div class="sport-coverage-col">
        <div class="sport-coverage-head"><span class="sport-dot" style="background:${colors[m]}"></span><span>${A.MODALITY_NAMES[m]}</span>
          <span class="sport-coverage-count">${mine.filter(r => r.last56).length} of ${mine.length}</span></div>
        <ul class="sport-coverage-list">${done.map(r => `<li class="${r.last56 ? 'is-recent' : 'is-stale'}" title="${esc(`Last done ${ago(r.daysAgo).toLowerCase()} · ${timesIn8(r.last56)}`)}">
          <span class="sport-coverage-name">${esc(r.movement.name)}</span>${strip(r.weeks, colors[m], r.weekKeys, r.movement.name)}<span class="sport-coverage-age">${esc(shortAgo(r.daysAgo))}</span>
          <span class="sr-only">Last done ${esc(ago(r.daysAgo).toLowerCase())}, ${esc(timesIn8(r.last56).toLowerCase())}</span></li>`).join('')}</ul>
        ${never.length ? `<p class="sport-coverage-never">Never logged: ${never.map(r => esc(r.movement.name)).join(', ')}</p>` : ''}</div>`;
    };
    return { html: `<section class="chart-card" aria-labelledby="sport-coverage-title">${cardHead('sport-coverage-title', 'Movement coverage', 'Last 8 weeks')}
      <p class="chart-subtitle"><strong>${recent} of ${rows.length}</strong> key CrossFit movements done in the last 8 weeks.</p>
      ${gaps.length ? `<p class="sport-gaps"><span class="sport-gaps-label">Not lately</span>${gaps.map(g => `<span class="sport-chip">${esc(g.movement.name)} · ${esc(shortAgo(g.daysAgo))}</span>`).join('')}</p>` : ''}
      <div class="sport-coverage">${['M', 'G', 'W'].map(column).join('')}</div>
      <p class="sport-footnote">Each square is a week, oldest first; darker means more sessions. Click a square to open its sessions. From logged sets, activity types and saved benchmarks; link your own exercise names under Settings → Exercises.</p></section>` };
  }

  // A level bar: the track runs a little past the top level, with a tick at each level.
  function ladder(value, thresholds, format) {
    const top = Math.max(...thresholds.filter(t => t != null));
    const max = Math.max(top * 1.15, (value || 0) * 1.05);
    const at = v => `${Math.min(100, (v / max) * 100).toFixed(1)}%`;
    const ticks = thresholds.map((t, i) => t == null ? '' : `<span class="sport-ladder-tick${value >= t ? ' is-reached' : ''}" style="left:${at(t)}" title="Level ${ROMAN[i + 1]}: ${esc(format(t))}"><b>${ROMAN[i + 1]}</b></span>`).join('');
    return `<div class="sport-ladder" aria-hidden="true"><div class="sport-ladder-track"><span class="sport-ladder-fill" style="width:${value ? at(value) : '0%'}"></span>${ticks}</div></div>`;
  }

  // ── CrossFit: strength levels (all time) ──────────────────────
  function strengthCard() {
    const bodyweight = getBodyweightKg();
    const data = A.strengthLevels(allWorkouts, { bodyweightKg: bodyweight, calc1RM, resolve: resolveExercise });
    const badge = level => level ? `<span class="sport-level${level === 4 ? ' sport-level-elite' : ''}">Level ${ROMAN[level]}</span>` : '<span class="sport-level sport-level-none">Below I</span>';
    const row = ({ name, detail, value, sub, bar, level, next }) => `<li class="sport-ladder-row">
      <div class="sport-ladder-name"><span>${esc(name)}</span><span class="sport-standard">${detail}</span></div>
      <div class="sport-ladder-value"><strong class="sport-score">${value}</strong>${sub ? `<span class="sport-standard">${sub}</span>` : ''}</div>
      ${bar}<div class="sport-ladder-next">${level}${next ? `<span class="sport-standard">${next}</span>` : ''}</div></li>`;
    const lifts = data.lifts.map(r => {
      const best = r.best;
      if (!best) return row({ name: r.lift.name, detail: 'No logged sets', value: '—', bar: '<div class="sport-ladder"></div>', level: '' });
      const toGo = r.next ? r.next.kg - best.e1rm : 0;
      return row({ name: r.lift.name, detail: `${esc(shownWeight(best.kg))} × ${best.reps} · ${esc(dayLabel(best.date))}`, value: esc(shownWeight(best.e1rm)),
        sub: r.ratio != null ? `${(Math.floor(r.ratio * 100) / 100).toFixed(2)}× bodyweight` : '',
        bar: bodyweight ? ladder(r.ratio, r.lift.multiples, v => `${v}× bodyweight · ${shownWeight(v * bodyweight)}`) : '<div class="sport-ladder"></div>',
        level: bodyweight ? badge(r.level) : '', next: bodyweight ? r.next ? (toDisplayWeight(toGo, 'kg') >= 1 ? `${esc(shownWeight(toGo))} to ${ROMAN[r.next.level]}` : `Almost ${ROMAN[r.next.level]}`) : 'Top level' : '' });
    }).join('');
    const skills = data.skills.map(r => r.best
      ? row({ name: r.skill.name, detail: `${esc(r.best.exercise)} · ${esc(dayLabel(r.best.date))}`, value: String(r.best.reps), sub: 'reps in a set',
        bar: ladder(r.best.reps, r.skill.reps, v => `${v} reps`), level: badge(r.level), next: r.next ? `${r.next.reps - r.best.reps} more for ${ROMAN[r.next.level]}` : 'Top level here' })
      : row({ name: r.skill.name, detail: 'No logged sets', value: '—', bar: '<div class="sport-ladder"></div>', level: '' })).join('');
    return { html: `<section class="chart-card" aria-labelledby="sport-strength-title">${cardHead('sport-strength-title', 'Strength levels', 'All time')}
      ${bodyweight ? `<p class="chart-subtitle">Best estimated one-rep max as a multiple of your bodyweight (${esc(shownWeight(bodyweight))}).</p>`
        : `<p class="sport-note">Add your bodyweight to see levels. <button type="button" class="sport-link" data-action="open-settings">Open Settings</button></p>`}
      <h4 class="sport-subhead">Barbell</h4><ul class="sport-ladder-list">${lifts}</ul>
      <h4 class="sport-subhead">Gymnastics</h4><ul class="sport-ladder-list">${skills}</ul>
      <p class="sport-footnote">Levels I–IV from "Athletic Skill Levels" (CrossFit Seattle, 2007): one scale for everyone, not an official CrossFit standard. Estimates use your 1RM formula on sets of 10 reps or fewer (3 for cleans and snatches); barbell lifts only, any clean or snatch variant counts.</p></section>` };
  }

  // ── Benchmark detail ───────────────────────────────────────────
  let detailChart = null;
  function openBenchmark(id) {
    const benchmark = B.BY_ID.get(id);
    if (!benchmark) return;
    const summary = B.summarize(results('crossfit')).get(id);
    const tiers = B.TIERS[id];
    const tierText = tiers ? Object.entries(tiers).map(([name, value]) => `${B.LEVEL_NAMES[name]} ${benchmark.scoreType === 'time'
      ? `${name === 'elite' ? 'under' : 'up to'} ${B.clock(value)}` : `${value}+ rounds`}`).join(' · ') : '';
    const attempts = summary?.attempts || [];
    const rows = attempts.map(a => {
      const previous = attempts.slice(attempts.indexOf(a) + 1).find(p => B.standardKey(benchmark, p) === B.standardKey(benchmark, a));
      const best = summary.bestByStandard.get(B.standardKey(benchmark, a)) === a;
      return `<tr><td>${esc(dayLabel(a.date))}</td><td><strong class="sport-score">${esc(B.formatScore(benchmark.scoreType, a.score, unit()))}</strong>${best ? '<span class="sport-pr">Best</span>' : ''}</td>
        <td>${esc(B.standardLabel(benchmark, a))}</td><td>${previous ? changeHtml(B.formatChange(benchmark.scoreType, a.score, previous.score, unit())) : '<span class="sport-muted">First</span>'}</td>
        <td class="sport-note-cell">${esc(a.note || '')}${a.session ? ` <button type="button" class="sport-link" data-open-session="${esc(a.session)}">Open session</button>` : ''}</td>
        <td><button type="button" class="btn btn-outline" data-edit="${esc(a.id)}">Edit</button></td></tr>`;
    }).join('');
    const sheet = showSheet(`${esc(benchmark.name)}`, `
      <p class="sport-standard">${benchmark.group === 'girl' ? 'The Girls' : 'Hero WOD'} · ${benchmark.scoreType === 'time' ? 'Scored by time' : benchmark.scoreType === 'rounds' ? 'Scored by rounds and reps' : benchmark.scoreType === 'reps' ? 'Scored by reps' : 'Scored by load'}</p>
      <p class="sport-prescription">${esc(B.prescriptionIn(benchmark.prescription, unit()))}</p>
      ${tierText ? `<p class="sport-muted">Levels (WODprep, Rx, one scale for everyone): ${esc(tierText)}.</p>` : ''}
      <div class="sport-tools">${recordButton('Record result', 'record-this')}</div>
      ${attempts.length >= 2 ? '<div class="sport-chart"><canvas id="sport-attempts-chart" aria-label="Attempts over time"></canvas></div>' : ''}
      ${attempts.length ? `<div class="sport-table-wrap"><table class="sport-table"><thead><tr><th scope="col">Date</th><th scope="col">Score</th><th scope="col">Standard</th><th scope="col">Change</th><th scope="col">Notes</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead><tbody>${rows}</tbody></table></div>`
        : '<p class="sport-empty">No attempts recorded yet.</p>'}`, { onClose: () => { detailChart?.destroy(); detailChart = null; } });
    sheet.querySelector('[data-action="record-this"]')?.addEventListener('click', () => openSheet({ kind: 'crossfit', workout: id }));
    sheet.querySelectorAll('[data-edit]').forEach(button => button.addEventListener('click', () => openSheet(attempts.find(a => a.id === button.dataset.edit))));
    sheet.querySelectorAll('[data-open-session]').forEach(button => button.addEventListener('click', () => { closeSheet(); openSession(button.dataset.openSession); }));
    const canvas = sheet.querySelector('#sport-attempts-chart');
    if (canvas) drawAttempts(canvas, benchmark, attempts);
  }
  function drawAttempts(canvas, benchmark, attempts) {
    const value = a => benchmark.scoreType === 'time' ? a.score.seconds / 60 : benchmark.scoreType === 'rounds' ? a.score.rounds + a.score.reps / 1000
      : benchmark.scoreType === 'reps' ? a.score.reps : B.kgOf(a.score) * (unit() === 'lb' ? 2.20462 : 1);
    const groups = new Map();
    for (const a of [...attempts].reverse()) {
      const key = B.standardLabel(benchmark, a);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(a);
    }
    const colors = [cv('--accent'), cv('--muted'), '#2196f3', '#8b5cf6'];
    const lists = [...groups.values()];
    const attemptAt = element => lists[element.datasetIndex]?.[element.index];
    detailChart = new Chart(canvas, {
      type: 'line',
      data: { datasets: [...groups].map(([label, list], i) => ({ label, data: list.map(a => ({ x: a.date, y: value(a), attempt: a })),
        borderColor: colors[i % colors.length], backgroundColor: colors[i % colors.length], pointRadius: 4, tension: 0 })) },
      options: { responsive: true, maintainAspectRatio: false, parsing: { xAxisKey: 'x', yAxisKey: 'y' },
        onHover: (event, elements) => { event.native.target.style.cursor = elements[0] && attemptAt(elements[0])?.session ? 'pointer' : ''; },
        onClick: (event, elements) => { const a = elements[0] && attemptAt(elements[0]); if (a?.session) { closeSheet(); openSession(a.session); } },
        scales: { x: { type: 'category', labels: [...new Set([...attempts].reverse().map(a => a.date))], ticks: { color: cv('--muted'), callback(v) { return dayLabel(this.getLabelForValue(v)); } }, grid: { display: false } },
          y: { reverse: benchmark.scoreType === 'time', ticks: { color: cv('--muted'), callback: v => benchmark.scoreType === 'time' ? B.clock(v * 60) : v }, grid: { color: cv('--border') },
            title: { display: true, text: benchmark.scoreType === 'time' ? 'Time (faster is higher)' : benchmark.scoreType === 'load' ? `Load (${unit()})` : benchmark.scoreType === 'rounds' ? 'Rounds' : 'Reps', color: cv('--muted') } } },
        plugins: { legend: { display: groups.size > 1, labels: { usePointStyle: true, pointStyle: 'circle', font: { size: 11 }, color: cv('--muted') } },
          tooltip: { callbacks: { label: ctx => ` ${ctx.dataset.label}: ${B.formatScore(benchmark.scoreType, ctx.raw.attempt.score, unit())}`, title: items => dayLabel(items[0].raw.x) } } } },
    });
  }

  // ── Hyrox tab ──────────────────────────────────────────────────
  const profileAge = () => (typeof _prefs !== 'undefined' && _prefs.age) || null;
  const profileSex = () => typeof _prefs === 'undefined' ? null : _prefs.sex === 'male' ? 'men' : _prefs.sex === 'female' ? 'women' : null;
  const SEX_NAMES = { men: 'Men', women: 'Women' };
  // How a finish compares: the athlete's age group for Open races (sex from the division, age
  // from the profile), otherwise the division median. Null when neither is published.
  function raceReference(division, seconds) {
    const age = B.hyroxAgeReference(division, profileAge());
    if (age) return { scope: 'age', typical: age.typical, group: `${SEX_NAMES[age.sex]} ${age.band}`, position: B.hyroxPosition(seconds, age), diff: seconds - age.typical };
    const median = B.HYROX_MEDIANS[division];
    if (!median) return null;
    return { scope: 'division', typical: median, group: B.DIVISION_NAMES[division], position: B.hyroxLevel(division, seconds), diff: seconds - median };
  }
  const vsTypical = ref => ref && { better: ref.diff < 0, worse: ref.diff > 0, text: ref.diff ? `${B.clock(Math.abs(ref.diff))} ${ref.diff < 0 ? 'under' : 'over'} typical` : 'At typical' };

  // Reference times for the athlete's own sex and age group (Open), plus the other divisions.
  function referenceCard(races) {
    const sex = profileSex(), band = B.hyroxAgeBand(profileAge());
    const settings = '<button type="button" class="sport-link" data-action="open-settings">Open Settings</button>';
    const head = `<div class="chart-hdr"><h3 id="sport-reference-title">Reference times</h3></div>`;
    const sources = 'Age groups: RoxHype, 277,545 Open finishes in the 2025/26 season. Other divisions: medians from about 700,000 results analysed by Boxlife Magazine. Typical times, not targets: courses vary by event.';
    if (!sex) {
      const refRows = B.DIVISIONS.filter(([key]) => B.HYROX_MEDIANS[key]).map(([key, name]) => `<tr><th scope="row">${esc(name)}</th><td class="sport-num">${B.clock(B.HYROX_MEDIANS[key])}</td></tr>`).join('');
      return `<section class="chart-card" aria-labelledby="sport-reference-title">${head}
        <p class="sport-note">Add your sex and age to see the times for your own age group. ${settings}</p>
        <div class="sport-table-wrap"><table class="sport-table"><thead><tr><th scope="col">Division</th><th scope="col">Median finish</th></tr></thead><tbody>${refRows}</tbody></table></div>
        <p class="sport-footnote">${sources}</p></section>`;
    }
    const rows = B.HYROX_AGE[sex];
    const mine = band && rows.find(row => row.band === band);
    const open = races.filter(r => r.division === `open_${sex}`);
    const best = open.reduce((b, r) => !b || r.score.seconds < b.score.seconds ? r : b, null);
    let hero = '';
    if (mine) {
      const lo = Math.min(mine.top10, best?.score.seconds ?? Infinity) * 0.97, hi = Math.max(mine.slowest10, best?.score.seconds ?? 0) * 1.02;
      const at = v => `${(((v - lo) / (hi - lo)) * 100).toFixed(1)}%`;
      const youPos = best && B.hyroxPosition(best.score.seconds, mine);
      hero = `<div class="sport-range">
        <div class="sport-range-figures">
          <div><span>Fastest 10%</span><strong class="sport-num">under ${B.clock(mine.top10)}</strong></div>
          <div><span>Typical</span><strong class="sport-num">${B.clock(mine.typical)}</strong></div>
          <div><span>Slowest 10%</span><strong class="sport-num">over ${B.clock(mine.slowest10)}</strong></div>
          ${best ? `<div class="sport-range-you"><span>Your best</span><strong class="sport-num">${B.clock(best.score.seconds)}</strong><em>${esc(youPos)}</em></div>` : ''}
        </div>
        <div class="sport-range-track" aria-hidden="true">
          <span class="sport-range-zone is-fast" style="left:0;width:${at(mine.top10)}"></span>
          <span class="sport-range-zone is-mid" style="left:${at(mine.top10)};width:calc(${at(mine.slowest10)} - ${at(mine.top10)})"></span>
          <span class="sport-range-mark" style="left:${at(mine.typical)}"></span>
          ${best ? `<span class="sport-range-dot" style="left:${at(best.score.seconds)}" title="Your best ${B.clock(best.score.seconds)}"></span>` : ''}
        </div>
        <div class="sport-range-ends"><span>Faster</span><span>Slower</span></div></div>`;
    }
    const table = `<div class="sport-table-wrap"><table class="sport-table"><thead><tr><th scope="col">Age</th><th scope="col">Fastest 10%</th><th scope="col">Typical</th><th scope="col">Slowest 10%</th><th scope="col">Finishers</th></tr></thead><tbody>${rows.map(row =>
      `<tr${row === mine ? ' class="is-mine"' : ''}><th scope="row">${esc(row.band)}${row === mine ? ' <span class="sport-standard">You</span>' : ''}</th><td class="sport-num">${row.top10 ? B.clock(row.top10) : '—'}</td><td class="sport-num"><strong>${B.clock(row.typical)}</strong></td><td class="sport-num">${row.slowest10 ? B.clock(row.slowest10) : '—'}</td><td class="sport-num sport-muted">${row.finishers.toLocaleString('en-US')}</td></tr>`).join('')}</tbody></table></div>`;
    const others = (sex === 'men' ? ['pro_men', 'doubles_men', 'doubles_mixed'] : ['pro_women', 'doubles_women', 'doubles_mixed'])
      .map(key => `${esc(B.DIVISION_NAMES[key].replace(` · ${SEX_NAMES[sex]}`, ''))} ${B.clock(B.HYROX_MEDIANS[key])}`).join(' · ');
    return `<section class="chart-card" aria-labelledby="sport-reference-title">${head}
      <p class="chart-subtitle">${mine ? `Open division, ${SEX_NAMES[sex].toLowerCase()} ${esc(mine.band)}: ${mine.finishers.toLocaleString('en-US')} finishers last season.` : `Open division, ${SEX_NAMES[sex].toLowerCase()}, by age group.`}</p>
      ${mine ? hero : `<p class="sport-note">Add your age to see your own age group. ${settings}</p>`}
      ${mine ? `<details class="sport-more"><summary>All age groups</summary>${table}</details>` : table}
      <p class="sport-muted">Other divisions, all ages (median): ${others}.</p>
      <p class="sport-footnote">${sources}</p></section>`;
  }

  function renderHyrox() {
    const races = results('hyrox').filter(r => B.validScore('time', r.score)).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
    const mine = division();
    const pbFor = list => list.reduce((best, r) => !best || r.score.seconds < best.score.seconds ? r : best, null);
    const inDivision = races.filter(r => r.division === (mine || races[0]?.division));
    const pb = pbFor(inDivision.length ? inDivision : races);
    const latest = races[0];
    const pbRef = pb && raceReference(pb.division, pb.score.seconds);
    const tiles = [
      pb ? tile('Personal best', B.clock(pb.score.seconds), `${B.DIVISION_NAMES[pb.division]}${pbRef ? ` · ${vsTypical(pbRef).text}` : ''}`) : tile('Personal best', '—', 'Record a race to start'),
      latest ? tile('Latest race', B.clock(latest.score.seconds), `${B.DIVISION_NAMES[latest.division]} · ${dayLabel(latest.date)}`) : tile('Latest race', '—', 'No race recorded'),
      tile('Races', String(races.length), races.length ? `Since ${dayLabel(races.at(-1).date)}` : 'All time'),
      pbRef?.scope === 'age' ? tile('Your age group', pbRef.position, `Open · ${pbRef.group}`)
        : pbRef?.position ? tile('Level', pbRef.position, `${B.DIVISION_NAMES[pb.division]} · add your age for your age group`)
        : tile('Your age group', '—', pb ? 'Age groups are published for Open races' : 'Record a race to compare'),
    ].join('');
    const rows = races.map((r, i) => {
      const previous = races.slice(i + 1).find(p => p.division === r.division);
      const change = previous ? B.formatChange('time', r.score, previous.score) : null;
      const ref = raceReference(r.division, r.score.seconds);
      return `<tr><th scope="row"><button type="button" class="sport-row-button" data-race="${esc(r.id)}">${esc(dayLabel(r.date))}</button>${r.splits ? '<span class="sport-standard">Splits saved</span>' : ''}${r.note ? `<span class="sport-standard">${esc(r.note)}</span>` : ''}</th>
        <td>${esc(B.DIVISION_NAMES[r.division])}</td><td><strong class="sport-score">${esc(B.clock(r.score.seconds))}</strong></td>
        <td>${changeHtml(change)}</td><td>${changeHtml(vsTypical(ref))}${ref ? `<span class="sport-standard">${esc(ref.group)}</span>` : ''}</td>
        <td>${ref?.position ? `<span class="sport-level">${esc(ref.position)}</span>` : '<span class="sport-muted">—</span>'}</td>
        <td>${r.session ? `<button type="button" class="sport-link" data-open-session="${esc(r.session)}">Open session</button>` : ''}</td></tr>`;
    }).join('');
    const cards = [stationCard(), runStrengthCard(), compromisedCard()];
    hyroxRoot.innerHTML = `<div class="sport-intro"><p>Your HYROX races, how your training covers the race, and how they compare with typical finish times.</p></div>
      ${suggestionCard('hyrox')}
      <div class="stats-grid sport-stats">${tiles}</div>
      <section class="chart-card" aria-labelledby="sport-races-title">
        <div class="chart-hdr"><h3 id="sport-races-title">Races <span class="sport-scope">All time</span></h3><div class="chart-hdr-actions">${recordButton('Record race', 'record-hyrox')}</div></div>
        ${races.length ? `<div class="sport-table-wrap"><table class="sport-table"><thead><tr><th scope="col">Date</th><th scope="col">Division</th><th scope="col">Time</th><th scope="col">Change</th><th scope="col">Vs typical</th><th scope="col">Standing</th><th scope="col"><span class="sr-only">Session</span></th></tr></thead><tbody>${rows}</tbody></table></div>`
          : `<p class="sport-empty">No races recorded yet.${_usingSampleData ? '' : ' Record your finish time, or save one found in your session titles.'}</p>`}
        <p class="sport-muted">Change compares races in the same division. Typical is your age group's time for Open races (from the age in your profile), the division median otherwise. Open a race to add or see its splits.</p>
      </section>
      ${cards.map(card => card.html).join('')}
      ${referenceCard(races)}`;
    for (const card of cards) card.draw?.();
  }

  // ── Hyrox: station coverage ───────────────────────────────────
  function stationCard() {
    const rows = A.stationCoverage(allWorkouts, { results: results('hyrox'), resolve: resolveExercise, today: today() });
    const color = cv('--green');
    const tiles = rows.map((r, i) => `<li class="sport-station${r.last56 ? ' is-recent' : ''}">
      <div class="sport-station-name"><span class="sport-station-num">${i + 1}</span>${esc(r.station.name)}</div>
      <div class="sport-station-last">${r.last ? esc(ago(r.daysAgo)) : 'Not logged'}</div>
      <div class="sport-station-strip">${strip(r.weeks, color, r.weekKeys, r.station.name)}<span>${r.last56 ? `${r.last56}× in 8 wk` : '—'}</span></div>
      <div class="sport-station-source">${r.last ? esc(r.lastSource) : ''}${r.related ? `${r.last ? '<br>' : ''}Related: ${esc(r.related.source)}, ${esc(shortAgo(r.related.daysAgo))}` : ''}</div></li>`).join('');
    return { html: `<section class="chart-card" aria-labelledby="sport-stations-title">${cardHead('sport-stations-title', 'Station coverage', 'Last 8 weeks')}
      <p class="chart-subtitle"><strong>${rows.filter(r => r.last56).length} of 8</strong> stations trained in the last 8 weeks, in race order.</p>
      <ul class="sport-station-grid">${tiles}</ul>
      <p class="sport-footnote">Each square is a week, oldest first; click one to open its sessions. From exercise names in your logged sets, rowing activities and saved races; related work (lunges, burpees, thrusters) shows when the exact station isn't logged. Link your own names under Settings → Exercises.</p></section>` };
  }

  // ── Hyrox: running vs strength ────────────────────────────────
  function runStrengthCard() {
    const data = A.runVsStrength(allWorkouts, { resolve: resolveExercise, today: today() });
    const r = data.recent;
    const band = { balanced: 'inside the usual 1:1 to 2:1 range', 'run-heavy': 'more running than the usual 1:1 to 2:1 range', 'strength-heavy': 'less running than the usual 1:1 to 2:1 range' }[r.status];
    const summary = r.status === 'none' ? 'No runs or strength sessions in the last 4 complete weeks.'
      : r.status === 'run-only' ? `Last 4 complete weeks: ${plural(r.runs, 'run')} (${r.km} km) and no strength or station sessions.`
        : `Last 4 complete weeks: ${plural(r.runs, 'run')} (${r.km} km) and ${plural(r.strength, 'strength or station session')}, ${r.ratio.toFixed(1)} : 1, ${band}.`;
    const hiit = data.weeks.reduce((n, w) => n + w.hiit, 0);
    return {
      html: `<section class="chart-card" aria-labelledby="sport-runstrength-title">${cardHead('sport-runstrength-title', 'Running and strength', 'Last 12 weeks')}
        <p class="chart-subtitle">${esc(summary)}</p>
        <div class="sport-chart"><canvas id="sport-runstrength-chart" aria-label="Runs, strength and station sessions per week, with running distance"></canvas></div>
        <p class="sport-muted">The 1:1 to 2:1 run-to-strength band is a common norm in HYROX training guides, not an official rule. ${hiit ? `${plural(hiit, 'HIIT session')} without station work ${hiit === 1 ? 'is' : 'are'} not counted on either side.` : ''} Click a bar to open its sessions.</p></section>`,
      draw: () => drawChart('sport-runstrength-chart', {
        type: 'bar',
        data: { labels: data.weeks.map(w => `${shortDay(w.week)}${w.partial ? ' (so far)' : ''}`), datasets: [
          { label: 'Runs', data: data.weeks.map(w => w.runs), backgroundColor: cv('--blue'), stack: 'runs', borderRadius: 3, maxBarThickness: 22 },
          { label: 'Strength', data: data.weeks.map(w => w.strength), backgroundColor: cv('--purple'), stack: 'work', borderRadius: 3, maxBarThickness: 22 },
          { label: 'Stations', data: data.weeks.map(w => w.stations), backgroundColor: cv('--green'), stack: 'work', borderRadius: 3, maxBarThickness: 22 },
          { type: 'line', label: 'Run km', data: data.weeks.map(w => w.runKm), yAxisID: 'km', borderColor: cv('--muted'), backgroundColor: cv('--muted'), pointRadius: 3, tension: 0, borderWidth: 2 }] },
        options: { responsive: true, maintainAspectRatio: false,
          scales: { ...baseScales(), y: { ...baseScales().y, title: { display: true, text: 'Sessions', color: cv('--muted') } },
            km: { position: 'right', beginAtZero: true, ticks: { color: cv('--muted') }, grid: { display: false }, title: { display: true, text: 'km', color: cv('--muted') } } },
          plugins: { legend: legend(), tooltip: { callbacks: { title: items => `Week of ${items[0].label}` } } } },
      }, (dataset, index) => { const keys = data.weeks[index]?.keys; return keys && [keys.runs, keys.strength, keys.stations, keys.runs][dataset]; }),
    };
  }

  // ── Hyrox: compromised runs ───────────────────────────────────
  function compromisedCard() {
    const data = A.compromisedRuns(allWorkouts, { today: today() });
    const diff = data.difference;
    const tiles = [
      tile('Last 8 weeks', String(data.last56), 'Runs right after work'),
      tile('Last 12 months', String(data.runs.length), data.runs.length ? `Latest ${dayLabel(A.dayOf(data.runs[0].run.date))}` : 'None found'),
      tile('Pace vs fresh runs', diff != null ? `${diff >= 0 ? '+' : '−'}${B.clock(Math.abs(diff))}/km` : '—',
        diff != null ? `${paceText(data.compromisedPace)} vs ${paceText(data.freshPace)} on similar fresh runs` : 'Needs 3 or more of each, with distance'),
    ].join('');
    const list = data.runs.slice(0, 5).map(x => {
      const key = B.recordKeys(x.run)[0];
      return `<li><span class="sport-suggestion-date">${esc(dayLabel(A.dayOf(x.run.date)))}</span>
        <span>${x.km ? `${x.km} km` : 'Run'}${x.pace ? ` at ${esc(paceText(x.pace))}` : ''}, ${x.gapMinutes} min after ${esc(B.titleOf(x.after) || 'a session')}</span>
        ${key ? `<button type="button" class="sport-link" data-open-session="${esc(key)}">Open run</button>` : ''}</li>`;
    }).join('');
    return { html: `<section class="chart-card" aria-labelledby="sport-compromised-title">${cardHead('sport-compromised-title', 'Compromised runs', 'Last 12 months')}
      <p class="chart-subtitle">Runs that start within 30 minutes of the end of a lifting or HIIT session, like the runs of a race.</p>
      <div class="stats-grid sport-stats sport-mini-stats">${tiles}</div>
      ${list ? `<ul class="sport-run-list">${list}</ul>` : '<p class="sport-empty">No runs right after a lifting or HIIT session in the last 12 months.</p>'}
      <p class="sport-muted">Coaches expect runs on tired legs to be 20–30 s/km slower than fresh ones. Fresh runs had no lifting or HIIT in the 3 hours before. Only sessions with recorded start times count.</p></section>` };
  }

  // ── Hyrox: one race, with its splits ──────────────────────────
  let runsChart = null;
  function openRace(id) {
    const race = results('hyrox').find(r => r.id === id);
    if (!race) return;
    const ref = raceReference(race.division, race.score.seconds);
    const analysis = A.splitAnalysis(race);
    const facts = [B.DIVISION_NAMES[race.division], ref ? `${vsTypical(ref).text} for ${ref.scope === 'age' ? ref.group.toLowerCase() : 'the division'}` : null, ref?.position].filter(Boolean).join(' · ');
    let splitsHtml = `<p class="sport-empty">No splits yet. Add the 8 runs, 8 stations and the Roxzone total from your results page to see where the time goes.</p>`;
    if (analysis) {
      const a = analysis, ref = a.reference;
      const shares = a.shares ? [['Running', 'runs', cv('--blue'), a.runs], ['Stations', 'stations', cv('--green'), a.stations], ['Roxzone', 'roxzone', cv('--purple'), a.roxzone || 0]]
        .map(([label, key, color, seconds]) => meter(label, color, a.shares[key], `${pct(a.shares[key])} · ${B.clock(seconds)}`, `Typical ${pct(a.typical[key])}`)).join('') : '';
      const diffCell = (you, refSeconds) => {
        if (!refSeconds) return '<td><span class="sport-muted">—</span></td>';
        const d = you - refSeconds;
        return `<td><span class="sport-change ${d > 0 ? 'is-worse' : d < 0 ? 'is-better' : ''}">${d > 0 ? '+' : d < 0 ? '−' : ''}${B.clock(Math.abs(d))}</span></td>`;
      };
      const ref90 = i => ref?.stations?.pro90[i], refElite = i => ref?.stations?.elite[i];
      const clockOrDash = v => v ? B.clock(v) : '<span class="sport-muted">—</span>';
      const laps = A.STATION_NAMES.map((name, i) => `<tr><th scope="row">${i + 1}</th><td class="sport-num">${B.clock(race.splits.runs[i])}</td>
        <td><span class="sport-lap-station">${esc(name)}</span><strong class="sport-num">${B.clock(race.splits.stations[i])}</strong></td>
        <td class="sport-num">${clockOrDash(refElite(i))}</td><td class="sport-num">${clockOrDash(ref90(i))}</td>${diffCell(race.splits.stations[i], ref90(i))}</tr>`).join('');
      const total = (label, you, elite, pro90) => `<tr class="is-total"><th scope="row" colspan="2">${esc(label)}</th><td><strong class="sport-num">${you != null ? B.clock(you) : '—'}</strong></td>
        <td class="sport-num">${clockOrDash(elite)}</td><td class="sport-num">${clockOrDash(pro90)}</td>${you != null ? diffCell(you, pro90) : '<td></td>'}</tr>`;
      const totals = total('All runs', a.runs, ref?.runs.elite, ref?.runs.pro90) + total('All stations', a.stations, ref?.stations ? ref.stations.elite.reduce((x, y) => x + y, 0) : null, ref?.stations ? ref.stations.pro90.reduce((x, y) => x + y, 0) : null)
        + total(`Roxzone${a.roxzoneEstimated ? ' (rest of the time)' : ''}`, a.roxzone, ref?.roxzone.elite, ref?.roxzone.pro90);
      const fade = a.fade > 0 ? `Runs 5–8 averaged ${B.clock(a.fade)} slower than runs 1–4.` : a.fade < 0 ? `Runs 5–8 averaged ${B.clock(-a.fade)} faster than runs 1–4.` : 'Runs 5–8 matched runs 1–4.';
      splitsHtml = `<div class="sport-meters">${shares}</div>
        <p class="sport-muted">Typical shares from HyroxDataLab (season 8, about 12,500 results).</p>
        <h3 class="sport-sheet-heading">Runs</h3>
        <p class="sport-feedback">Fastest run ${a.fastest.index + 1} (${B.clock(a.fastest.seconds)}), slowest run ${a.slowest.index + 1} (${B.clock(a.slowest.seconds)}): ${B.clock(a.spread)} apart. ${fade}</p>
        <p class="sport-muted">Coaches aim for under 10–15 s between the fastest and slowest run; elite runs stay even while most athletes fade after run 2.</p>
        <div class="sport-chart"><canvas id="sport-runs-chart" aria-label="Time for each 1 km run"></canvas></div>
        ${a.biggestGap && a.biggestGap.seconds > 0 ? `<p class="sport-note">Most time against the ~90-minute reference: ${esc(a.biggestGap.name)} (+${B.clock(a.biggestGap.seconds)}).</p>` : ''}
        ${a.gap > 60 ? `<p class="sport-note">Your splits add up to ${B.clock(a.counted)}, ${B.clock(a.gap)} less than your finish time.</p>` : ''}
        <h3 class="sport-sheet-heading">Lap by lap</h3>
        <div class="sport-table-wrap"><table class="sport-table sport-splits-table"><thead><tr><th scope="col">Lap</th><th scope="col">Run</th><th scope="col">Station</th><th scope="col">Elite</th><th scope="col">~90 min</th><th scope="col">vs ~90 min</th></tr></thead><tbody>${laps}${totals}</tbody></table></div>
        <p class="sport-footnote">${ref ? `References: ${esc(ref.label)}${ref.stations ? '' : ', totals only'}. Elite athletes vs athletes finishing around 90 minutes${ref.stations ? '; on lap rows they compare the station, and runs are compared in the totals' : ''}.` : 'Reference splits are published for men\'s and women\'s singles only.'}${/^doubles|relay/.test(race.division) ? ' Doubles and relay teams share the station work, so their stations run faster than singles.' : ''}</p>`;
    }
    const session = race.session && findSession(race.session);
    const sheet = showSheet(`HYROX race · ${esc(dayLabel(race.date))}`, `
      <div class="sport-race-head"><strong class="sport-score sport-race-time">${B.clock(race.score.seconds)}</strong><span class="sport-standard">${esc(facts)}</span></div>
      ${race.note ? `<p class="sport-muted">${esc(race.note)}</p>` : ''}
      <div class="sport-tools"><button type="button" class="btn btn-primary" data-race-action="splits">${analysis ? 'Edit splits' : 'Add splits'}</button>
        <button type="button" class="btn btn-outline" data-race-action="edit">Edit race</button>
        ${session ? '<button type="button" class="btn btn-outline" data-race-action="session">Open session</button>' : ''}</div>
      ${splitsHtml}`, { onClose: () => { runsChart?.destroy(); runsChart = null; } });
    sheet.querySelector('[data-race-action="splits"]').addEventListener('click', () => openSheet(race, { focusSplits: true }));
    sheet.querySelector('[data-race-action="edit"]').addEventListener('click', () => openSheet(race));
    sheet.querySelector('[data-race-action="session"]')?.addEventListener('click', () => { closeSheet(); openSession(race.session); });
    const canvas = sheet.querySelector('#sport-runs-chart');
    if (canvas && analysis) {
      const list = race.splits.runs;
      const color = (s, i) => i === analysis.slowest.index ? cv('--red') : i === analysis.fastest.index ? cv('--green') : cv('--blue');
      runsChart = new Chart(canvas, {
        type: 'bar',
        data: { labels: list.map((_, i) => `Run ${i + 1}`), datasets: [{ label: 'Run time', data: list.map(s => s / 60), backgroundColor: list.map(color), borderRadius: 3, maxBarThickness: 36 }] },
        options: { responsive: true, maintainAspectRatio: false,
          scales: { x: { ticks: { color: cv('--muted') }, grid: { display: false } },
            y: { suggestedMin: Math.max(0, Math.min(...list) / 60 - 0.5), ticks: { color: cv('--muted'), callback: v => B.clock(Math.round(v * 60)) }, grid: { color: cv('--border') } } },
          plugins: { legend: legend(false), tooltip: { callbacks: { label: ctx => ` ${B.clock(list[ctx.dataIndex])}` } } } },
      });
    }
  }

  // ── Sheets (the same overlay pattern as Log workout) ──────────
  let sheetClose = null;
  function showSheet(titleHtml, bodyHtml, { onClose } = {}) {
    closeSheet();
    const overlay = document.createElement('div');
    overlay.id = 'sport-overlay'; overlay.className = 'log-overlay sport-overlay';
    overlay.innerHTML = `<div class="log-sheet local-sheet sport-sheet" role="dialog" aria-modal="true" aria-labelledby="sport-sheet-title">
      <div class="log-sheet-head"><h2 id="sport-sheet-title">${titleHtml}</h2><button type="button" class="log-sheet-close" aria-label="Close">×</button></div>
      <div class="log-sheet-body">${bodyHtml}</div></div>`;
    document.body.append(overlay);
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // Hidden (visibility) until .open is set, so focus in the same frame: a timer can fire first and lose it.
    requestAnimationFrame(() => {
      overlay.classList.add('open');
      (overlay.querySelector('[autofocus]') || overlay.querySelector('.log-sheet-close')).focus();
    });
    sheetClose = () => {
      onClose?.();
      overlay.remove(); sheetClose = null;
      document.body.style.overflow = previousOverflow;
      if (previousFocus?.isConnected) previousFocus.focus();
    };
    overlay.addEventListener('keydown', event => {
      event.stopPropagation();
      if (event.key === 'Escape') { event.preventDefault(); closeSheet(); }
      if (event.key === 'Tab') {
        const fields = [...overlay.querySelectorAll('input, select, textarea, button')].filter(node => !node.disabled && node.getClientRects().length);
        if (event.shiftKey && document.activeElement === fields[0]) { event.preventDefault(); fields.at(-1).focus(); }
        else if (!event.shiftKey && document.activeElement === fields.at(-1)) { event.preventDefault(); fields[0].focus(); }
      }
    });
    overlay.addEventListener('click', event => { if (event.target === overlay) closeSheet(); });
    overlay.querySelector('.log-sheet-close').addEventListener('click', closeSheet);
    return overlay;
  }
  function closeSheet() { sheetClose?.(); }

  // Sessions near a date, for linking a result to the recording it came from.
  function nearbySessions(day, keep) {
    const target = new Date(`${day}T12:00:00`).valueOf();
    const list = allWorkouts.filter(w => Number.isFinite(+w.date))
      .map(w => ({ w, key: B.recordKeys(w)[0], distance: Math.abs(+w.date - target) }))
      .filter(x => x.key).sort((a, b) => a.distance - b.distance).slice(0, 6);
    if (keep && !list.some(x => B.recordKeys(x.w).includes(keep))) { const w = findSession(keep); if (w) list.unshift({ w, key: keep }); }
    return list;
  }
  function parseClock(text) {
    const value = String(text || '').trim().toLowerCase().replace(/\s+/g, '');
    let m = value.match(/^(\d{1,2}):(\d{1,2}):(\d{2})$/);
    if (m && +m[2] < 60 && +m[3] < 60) return +m[1] * 3600 + +m[2] * 60 + +m[3];
    m = value.match(/^(\d{1,3}):(\d{2})$/);
    if (m && +m[2] < 60) return +m[1] * 60 + +m[2];
    m = value.match(/^(?:(\d{1,2})h)?(?:(\d{1,3})(?:m|min|'))?(?:(\d{1,2})(?:s|sec|"|''))?$/);
    if (m && (m[1] || m[2] || m[3]) && !(m[3] && +m[3] >= 60)) return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0);
    return null;
  }

  // One sheet records or edits a CrossFit result or a HYROX race.
  function openSheet(draft = {}, { focusSplits = false } = {}) {
    if (_usingSampleData) { ui()?.status(`${SAMPLE_HINT}.`); return; }
    const editing = !!draft.id;
    const kind = draft.kind || 'crossfit';
    const max = draft.date && draft.date > today() ? draft.date : today();
    const workoutOptions = [['girl', 'The Girls'], ['hero', 'Hero WODs']].map(([group, label]) =>
      `<option disabled>${label}</option>${B.CATALOG.filter(b => b.group === group).map(b => `<option value="${b.id}">${esc(b.name)}</option>`).join('')}`).join('');
    const body = `<form id="sport-form" class="local-form sport-form" novalidate>
      ${kind === 'crossfit' ? `<label>Workout<select id="sport-workout" required>${workoutOptions}</select></label>
        <p id="sport-prescription" class="sport-prescription"></p>`
        : `<label>Division<select id="sport-division">${B.DIVISIONS.map(([key, name]) => `<option value="${key}">${esc(name)}</option>`).join('')}</select></label>`}
      <div class="local-fields"><label>Date<input id="sport-date" type="date" max="${max}" min="1990-01-01" required></label>
        <div id="sport-score-fields" class="sport-score-fields"></div></div>
      ${kind === 'hyrox' ? `<details id="sport-splits" class="sport-splits"${draft.splits || focusSplits ? ' open' : ''}><summary>Splits (optional)</summary>
        <p class="sport-muted">From your results page, as m:ss: the 8 runs, the 8 stations and the Roxzone total. Leave all empty to skip.</p>
        <div class="sport-splits-grid">${A.STATION_NAMES.map((name, i) => `<label>Run ${i + 1}<input id="sport-run-${i}" inputmode="numeric" autocomplete="off" placeholder="m:ss"></label>
          <label>${esc(name)}<input id="sport-station-${i}" inputmode="numeric" autocomplete="off" placeholder="m:ss"></label>`).join('')}
          <label>Roxzone total (optional)<input id="sport-roxzone" inputmode="numeric" autocomplete="off" placeholder="m:ss"></label></div></details>` : ''}
      ${kind === 'crossfit' ? `<div class="local-fields"><label>Standard<select id="sport-rx"><option value="rx">Rx (as prescribed)</option><option value="scaled">Scaled</option></select></label>
        <label class="desktop-check sport-vest" hidden><input id="sport-vest" type="checkbox"> Wore the weight vest</label></div>` : ''}
      <label>Linked session (optional)<select id="sport-session"><option value="">None</option></select></label>
      <label>Notes (optional)<textarea id="sport-note" rows="2" maxlength="500" placeholder="${kind === 'crossfit' ? 'e.g. partitioned 20 rounds of 5-10-15' : 'e.g. city, how the sleds felt'}"></textarea></label>
      <p id="sport-feedback" class="sport-feedback" role="status" aria-live="polite"></p>
      <div id="sport-error" class="local-error" role="alert"></div>
      <div class="local-tools sport-sheet-tools">${editing ? '<button type="button" class="btn btn-outline sport-delete" data-action="delete">Delete</button>' : ''}
        <button type="button" class="btn btn-outline" data-action="cancel">Cancel</button>
        <button type="submit" class="btn btn-primary">${editing ? 'Save changes' : 'Save'}</button></div></form>`;
    const overlay = showSheet(editing ? 'Edit result' : kind === 'crossfit' ? 'Record a benchmark result' : 'Record a HYROX race', body);
    const $ = id => overlay.querySelector(`#${id}`);
    const form = $('sport-form');
    const benchmarkOf = () => kind === 'crossfit' ? B.BY_ID.get($('sport-workout').value) : null;
    const scoreType = () => kind === 'crossfit' ? benchmarkOf()?.scoreType || 'time' : 'time';

    function scoreFields() {
      const type = scoreType();
      const box = $('sport-score-fields');
      const old = readScore(true);
      if (type === 'time') box.innerHTML = `<label>${kind === 'hyrox' ? 'Finish time' : 'Time'}<input id="sport-time" inputmode="numeric" autocomplete="off" placeholder="${kind === 'hyrox' ? 'h:mm:ss' : 'mm:ss'}" aria-describedby="sport-time-hint"></label><span id="sport-time-hint" class="sr-only">Type minutes and seconds like 61:40, or hours like 1:01:40.</span>`;
      else if (type === 'rounds') box.innerHTML = '<label>Rounds<input id="sport-rounds" type="number" inputmode="numeric" min="0" max="1000" step="1"></label><label>Extra reps<input id="sport-reps" type="number" inputmode="numeric" min="0" max="10000" step="1" value="0"></label>';
      else if (type === 'reps') box.innerHTML = '<label>Total reps<input id="sport-total" type="number" inputmode="numeric" min="1" max="100000" step="1"></label>';
      else box.innerHTML = `<label>Load<input id="sport-load" type="number" inputmode="decimal" min="0" step="0.5"></label><label>Unit<select id="sport-load-unit"><option value="kg">kg</option><option value="lb">lb</option></select></label>`;
      if (type === 'load') $('sport-load-unit').value = unit();
      if (old && old.type === type) fillScore(old.score);
    }
    function fillScore(score) {
      if (!score) return;
      const type = scoreType();
      if (type === 'time' && score.seconds) $('sport-time').value = B.clock(score.seconds);
      if (type === 'rounds' && score.rounds != null) { $('sport-rounds').value = score.rounds; $('sport-reps').value = score.reps ?? 0; }
      if (type === 'reps' && score.reps) $('sport-total').value = score.reps;
      if (type === 'load' && score.value) { $('sport-load').value = score.value; $('sport-load-unit').value = score.unit; }
    }
    // Returns { type, score } or throws a message tied to the field to fix.
    function readScore(quiet = false) {
      const type = scoreType();
      const fail = (message, field) => { if (quiet) return null; const error = new Error(message); error.field = field; throw error; };
      const whole = (id, label, min, max) => {
        const input = $(id); const raw = input?.value.trim();
        if (!input || raw === '' || input.validity.badInput) return fail(`Enter ${label}.`, id);
        const value = Number(raw);
        return Number.isInteger(value) && value >= min && value <= max ? value : fail(`${label[0].toUpperCase()}${label.slice(1)} must be a whole number from ${min} to ${max}.`, id);
      };
      if (type === 'time') {
        if (!$('sport-time')) return null;
        const seconds = parseClock($('sport-time').value);
        if (!seconds) return fail(kind === 'hyrox' ? 'Enter the finish time as h:mm:ss, for example 1:03:20.' : 'Enter the time as mm:ss, for example 61:40, or h:mm:ss.', 'sport-time');
        if (kind === 'hyrox' && (seconds < 1800 || seconds > 5 * 3600)) return fail('A HYROX finish time is between 30 minutes and 5 hours. Check hours and minutes, e.g. 1:03:20.', 'sport-time');
        if (seconds > 86400) return fail('Times are limited to 24 hours.', 'sport-time');
        return { type, score: { seconds } };
      }
      if (type === 'rounds') {
        if (!$('sport-rounds')) return null;
        const rounds = whole('sport-rounds', 'the rounds', 0, 1000); if (rounds === null) return null;
        const reps = whole('sport-reps', 'the extra reps', 0, 10000); if (reps === null) return null;
        return rounds + reps > 0 ? { type, score: { rounds, reps } } : fail('Enter at least one round or rep.', 'sport-rounds');
      }
      if (type === 'reps') { const reps = whole('sport-total', 'the total reps', 1, 100000); return reps === null ? null : { type, score: { reps } }; }
      const input = $('sport-load'); if (!input) return null;
      const value = Number(input.value);
      const loadUnit = $('sport-load-unit').value;
      if (input.value.trim() === '' || !Number.isFinite(value) || value <= 0) return fail('Enter the load.', 'sport-load');
      if ((loadUnit === 'kg' ? value : value / 2.20462) > 1000) return fail('That load is above 1,000 kg.', 'sport-load');
      return { type, score: { value: Math.round(value * 100) / 100, unit: loadUnit } };
    }
    // Splits are all or nothing for runs and stations; the Roxzone total is optional.
    function readSplits(total) {
      if (kind !== 'hyrox') return null;
      const ids = [...A.STATION_NAMES.flatMap((_, i) => [`sport-run-${i}`, `sport-station-${i}`]), 'sport-roxzone'];
      if (ids.every(id => !$(id).value.trim())) return null;
      const read = (id, label, optional = false) => {
        const raw = $(id).value.trim();
        if (!raw && optional) return null;
        const fail = message => { const error = new Error(message); error.field = id; throw error; };
        if (!raw) fail('Enter all 8 runs and 8 stations, or leave every split empty.');
        const seconds = parseClock(raw);
        if (!seconds || seconds > 3600) fail(`${label}: enter a time as m:ss, up to 60 minutes.`);
        return seconds;
      };
      const splits = { runs: A.STATION_NAMES.map((_, i) => read(`sport-run-${i}`, `Run ${i + 1}`)),
        stations: A.STATION_NAMES.map((name, i) => read(`sport-station-${i}`, name)) };
      const roxzone = read('sport-roxzone', 'Roxzone', true);
      if (roxzone) splits.roxzone = roxzone;
      const sum = [...splits.runs, ...splits.stations].reduce((a, b) => a + b, 0) + (roxzone || 0);
      if (sum > total + 60) { const error = new Error(`Your splits add up to ${B.clock(sum)}, more than the finish time ${B.clock(total)}. Check them, or the finish time.`); error.field = 'sport-run-0'; throw error; }
      return splits;
    }
    function fillSplits(splits) {
      if (kind !== 'hyrox' || !splits) return;
      splits.runs?.forEach((s, i) => { $(`sport-run-${i}`).value = B.clock(s); });
      splits.stations?.forEach((s, i) => { $(`sport-station-${i}`).value = B.clock(s); });
      if (splits.roxzone) $('sport-roxzone').value = B.clock(splits.roxzone);
    }
    function sessionOptions() {
      const select = $('sport-session');
      const current = select.value || draft.session || '';
      select.replaceChildren(new Option('None', ''));
      for (const { w, key } of nearbySessions($('sport-date').value || today(), current)) {
        const seconds = sessionSeconds(w);
        select.append(new Option(`${dayLabel(localDateStr(w.date))} · ${B.titleOf(w) || 'Workout'}${seconds ? ` · ${B.clock(seconds)}` : ''}`.slice(0, 120), key));
      }
      select.value = [...select.options].some(o => o.value === current) ? current : '';
    }
    function feedback() {
      const out = $('sport-feedback');
      const read = readScore(true);
      if (!read) { out.textContent = ''; out.className = 'sport-feedback'; return; }
      const label = kind === 'crossfit' ? B.formatScore(read.type, read.score, unit()) : B.clock(read.score.seconds);
      let comparison = '';
      if (kind === 'crossfit') {
        const benchmark = benchmarkOf();
        const candidate = { rx: $('sport-rx').value, vest: $('sport-vest').checked };
        const others = results('crossfit').filter(r => r.workout === benchmark.id && r.id !== draft.id && B.standardKey(benchmark, r) === B.standardKey(benchmark, candidate) && B.validScore(benchmark.scoreType, r.score));
        const best = others.reduce((b, r) => !b || B.compare(benchmark.scoreType, r.score, b.score) > 0 ? r : b, null);
        if (best) {
          const change = B.formatChange(benchmark.scoreType, read.score, best.score, unit());
          comparison = B.compare(benchmark.scoreType, read.score, best.score) > 0 ? ` · PR, ${change.text} than your best (${B.formatScore(benchmark.scoreType, best.score, unit())})`
            : ` · ${change.text === 'Same as before' ? 'ties your best' : `${change.text} than your best (${B.formatScore(benchmark.scoreType, best.score, unit())})`}`;
          out.className = `sport-feedback${B.compare(benchmark.scoreType, read.score, best.score) > 0 ? ' is-better' : ''}`;
        } else { comparison = ` · first ${B.standardLabel(benchmark, candidate)} result`; out.className = 'sport-feedback'; }
      } else {
        const div = $('sport-division').value;
        const ref = raceReference(div, read.score.seconds);
        if (ref) comparison = ` · ${vsTypical(ref).text} for ${ref.scope === 'age' ? ref.group.toLowerCase() : B.DIVISION_NAMES[div]}`;
        out.className = 'sport-feedback';
      }
      out.textContent = `Saves as ${label}${comparison}`;
    }
    function syncBenchmark() {
      const benchmark = benchmarkOf();
      $('sport-prescription').textContent = benchmark ? B.prescriptionIn(benchmark.prescription, unit()) : '';
      overlay.querySelector('.sport-vest').hidden = !benchmark?.vest;
      scoreFields();
      feedback();
    }

    if (kind === 'crossfit') {
      $('sport-workout').value = B.BY_ID.has(draft.workout) ? draft.workout : 'fran';
      $('sport-rx').value = draft.rx === 'scaled' ? 'scaled' : 'rx';
      $('sport-vest').checked = !!draft.vest;
      syncBenchmark();
      $('sport-workout').addEventListener('change', syncBenchmark);
      $('sport-rx').addEventListener('change', feedback);
      $('sport-vest').addEventListener('change', feedback);
    } else {
      $('sport-division').value = B.DIVISION_NAMES[draft.division] ? draft.division : division() || 'open_men';
      scoreFields();
      $('sport-division').addEventListener('change', feedback);
    }
    $('sport-date').value = draft.date || today();
    fillScore(draft.score);
    $('sport-note').value = draft.note || '';
    fillSplits(draft.splits);
    sessionOptions();
    $('sport-date').addEventListener('change', sessionOptions);
    form.addEventListener('input', event => { if (event.target.closest('#sport-score-fields')) { $('sport-error').textContent = ''; feedback(); } });
    form.addEventListener('change', event => { if (event.target.id === 'sport-load-unit') feedback(); });
    feedback();
    const firstEmpty = overlay.querySelector('#sport-score-fields input');
    const first = focusSplits ? $('sport-run-0') : draft.workout || kind === 'hyrox' ? firstEmpty : $('sport-workout');
    first?.setAttribute('autofocus', '');
    requestAnimationFrame(() => { first?.focus(); if (focusSplits) first?.scrollIntoView({ block: 'center' }); }); // Runs after the sheet's open frame.

    overlay.querySelector('[data-action="cancel"]').addEventListener('click', closeSheet);
    overlay.querySelector('[data-action="delete"]')?.addEventListener('click', async () => {
      if (!confirm('Delete this result? It is removed from your library; earlier backups keep it.')) return;
      try { await mutate(st => { st.results = st.results.filter(r => r.id !== draft.id); return st; }); closeSheet(); ui()?.status('Result deleted.'); }
      catch (error) { $('sport-error').textContent = `Not deleted: ${error.message}`; }
    });
    let busy = false;
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (busy) return;
      const errorBox = $('sport-error');
      errorBox.textContent = '';
      overlay.querySelectorAll('[aria-invalid]').forEach(node => node.removeAttribute('aria-invalid'));
      try {
        const date = $('sport-date').value;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || $('sport-date').validity.badInput) { const e = new Error('Choose a date.'); e.field = 'sport-date'; throw e; }
        if (date > max) { const e = new Error('The date cannot be in the future.'); e.field = 'sport-date'; throw e; }
        const { score } = readScore();
        const result = clean({ id: draft.id || crypto.randomUUID(), kind, date, score, note: $('sport-note').value.trim().slice(0, 500), session: $('sport-session').value || undefined });
        if (kind === 'crossfit') {
          const benchmark = benchmarkOf();
          if (!benchmark) { const e = new Error('Choose a workout.'); e.field = 'sport-workout'; throw e; }
          Object.assign(result, { workout: benchmark.id, rx: $('sport-rx').value });
          if (benchmark.vest) result.vest = $('sport-vest').checked;
        } else {
          result.division = $('sport-division').value;
          const splits = readSplits(score.seconds);
          if (splits) result.splits = splits;
        }
        busy = true;
        await mutate(st => { st.results = [...st.results.filter(r => r.id !== result.id), result]; return st; });
        closeSheet();
        ui()?.status(`${kind === 'crossfit' ? benchmarkOf()?.name || 'Result' : 'HYROX race'} saved.`);
      } catch (error) {
        errorBox.textContent = error.field ? error.message : `Not saved: ${error.message}`;
        if (error.field) { const field = $(error.field); field?.closest('details')?.setAttribute('open', ''); field?.setAttribute('aria-invalid', 'true'); field?.focus(); }
      } finally { busy = false; }
    });
  }

  // ── Events ─────────────────────────────────────────────────────
  async function onRootClick(event) {
    const target = event.target.closest('button');
    if (!target || target.disabled) return;
    try {
      const action = target.dataset.action;
      if (action === 'record-crossfit') openSheet({ kind: 'crossfit' });
      else if (action === 'record-hyrox') openSheet({ kind: 'hyrox' });
      else if (['save-suggestion', 'review-suggestion', 'dismiss-suggestion'].includes(action)) await handleSuggestion(action, target.closest('.sport-suggestion'));
      else if (action === 'undo-dismiss' && undo) {
        const key = undo.key; clearTimeout(undo.timer); undo = null;
        await mutate(st => { st.dismissed = st.dismissed.filter(k => k !== key); return st; });
      }
      else if (target.dataset.filter) { view.filter = target.dataset.filter; renderCrossfit(); boardRoot.querySelector(`[data-filter="${view.filter}"]`)?.focus(); }
      else if (action === 'open-settings') switchTab('settings');
      else if (action === 'add-splits') openSheet(results('hyrox').find(r => r.id === target.dataset.id), { focusSplits: true });
      else if (target.dataset.benchmark) openBenchmark(target.dataset.benchmark);
      else if (target.dataset.race) openRace(target.dataset.race);
      else if (target.dataset.openSession) openSession(target.dataset.openSession);
      else if (target.dataset.sessions) openSessions(target.dataset.sessions.split('|'));
    } catch (error) { ui()?.status(`Not saved: ${error.message}`, true); }
  }
  crossfitRoot.addEventListener('click', onRootClick);
  boardRoot.addEventListener('click', onRootClick);
  hyroxRoot.addEventListener('click', onRootClick);
  boardRoot.addEventListener('change', event => { if (event.target.id === 'sport-board-group') { view.group = event.target.value; renderBoardRows(); } });
  boardRoot.addEventListener('input', event => { if (event.target.id === 'sport-board-search') { view.search = event.target.value; renderBoardRows(); } });

  // ── Settings ───────────────────────────────────────────────────
  let settingsSection = null;
  function mountSettings() {
    const conditioning = document.getElementById('settings-hybrid-tab')?.closest('.settings-section');
    if (!conditioning || settingsSection) return;
    const description = conditioning.querySelector('p');
    if (description) description.innerHTML = 'Show or hide <strong>HIIT</strong> (with Hybrid balance) and <strong>Endurance</strong>. <em>Auto</em> shows them when conditioning sessions are loaded. CrossFit and Hyrox have their own settings below.';
    settingsSection = el(`<div class="settings-section sport-settings" id="settings-sports">
      <h3>CrossFit &amp; Hyrox tabs</h3>
      <p class="sport-muted">Auto shows CrossFit once you have 10 HIIT sessions, a CrossFit or WOD session title, or a saved benchmark; Hyrox once a session title mentions HYROX, you log a HYROX station, or you save a race.</p>
      <div class="sport-settings-grid">
        <label>CrossFit tab<select id="settings-crossfit-tab"><option value="auto">Auto</option><option value="on">Always show</option><option value="off">Always hide</option></select></label>
        <label>Hyrox tab<select id="settings-hyrox-tab"><option value="auto">Auto</option><option value="on">Always show</option><option value="off">Always hide</option></select></label>
        <label>Your HYROX division<select id="settings-hyrox-division"><option value="">Not set</option>${B.DIVISIONS.map(([key, name]) => `<option value="${key}">${esc(name)}</option>`).join('')}</select></label>
      </div><p id="settings-sports-state" class="sport-muted" role="status" aria-live="polite"></p></div>`);
    conditioning.after(settingsSection);
    for (const [id, key] of [['settings-crossfit-tab', 'crossfit_tab'], ['settings-hyrox-tab', 'hyrox_tab'], ['settings-hyrox-division', 'hyrox_division']]) {
      settingsSection.querySelector(`#${id}`).addEventListener('change', async event => {
        const state = settingsSection.querySelector('#settings-sports-state');
        const value = event.target.value || null;
        state.textContent = 'Saving…';
        const result = await savePreferencesToCloud({ [key]: value });
        if (!result?.ok) {
          fillSettings();
          state.textContent = "Couldn't save.";
          ui()?.status(`Setting was not saved: ${result?.error || 'Unknown error.'}`, true);
          return;
        }
        prefs[key] = value;
        state.textContent = 'Saved ✓';
        setTimeout(() => { if (state.textContent === 'Saved ✓') state.textContent = ''; }, 2500);
        refresh();
      });
    }
    fillSettings();
  }
  function fillSettings() {
    if (!settingsSection) return;
    settingsSection.querySelector('#settings-crossfit-tab').value = setting('crossfit');
    settingsSection.querySelector('#settings-hyrox-tab').value = setting('hyrox');
    settingsSection.querySelector('#settings-hyrox-division').value = division() || '';
  }
  const initSettings = _initSettingsUI;
  _initSettingsUI = function (...args) { const out = initSettings.apply(this, args); mountSettings(); return out; };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountSettings); else mountSettings();

  // ── Workout detail: what a session means for CrossFit and Hyrox ─────
  // A strip at the top of the detail, shown only when the session has a CrossFit or Hyrox
  // signal: saved results, a benchmark or race named in a title, HIIT, station work, or a run
  // on tired legs. Tabs set to "Always hide" leave their part out.
  function compromisedFor(w) {
    if (!A.isRun(w) || w.timePrecision === 'day') return null;
    const stamp = `${allWorkouts.length}|${today()}`;
    if (compromisedCache?.stamp !== stamp) compromisedCache = { stamp, data: A.compromisedRuns(allWorkouts, { today: today() }) };
    const keys = B.recordKeys(w);
    return compromisedCache.data.runs.find(x => x.run === w || B.recordKeys(x.run).some(k => keys.includes(k))) || null;
  }
  const wdButton = (label, attrs, primary = false, disabled = false) =>
    `<button type="button" class="btn btn-${primary ? 'primary' : 'secondary'} sport-wd-btn" ${attrs}${disabled ? ` disabled title="${SAMPLE_HINT}"` : ''}>${esc(label)}</button>`;
  function draftFrom(found, keys, date) {
    return found.kind === 'crossfit'
      ? { kind: 'crossfit', workout: found.benchmark.id, date, score: found.score, rx: found.rx || 'rx', vest: found.benchmark.vest ? !!found.vest : undefined, session: keys[0], note: '' }
      : { kind: 'hyrox', division: found.division || division() || 'open_men', date, score: found.score, session: keys[0], note: '' };
  }
  function sportStrip(w) {
    const showCF = setting('crossfit') !== 'off', showHX = setting('hyrox') !== 'off';
    if (!w || (!showCF && !showHX)) return '';
    const c = B.classify(w, activeStore(), { hyroxDivision: division() });
    const lines = [];
    const summaries = B.summarize(results('crossfit'));
    const scoreText = (b, score) => B.formatScore(b.scoreType, score, unit());
    // Saved CrossFit results for this session: score, PR status, change since the last equivalent attempt.
    if (showCF) for (const r of c.saved.filter(r => r.kind === 'crossfit')) {
      const b = B.BY_ID.get(r.workout), s = summaries.get(r.workout);
      if (!b || !s) continue;
      const key = B.standardKey(b, r);
      const same = s.attempts.filter(a => B.standardKey(b, a) === key);
      const before = same.filter(a => a.date < r.date || (a.date === r.date && String(a.id) < String(r.id)));
      const best = s.bestByStandard.get(key);
      const change = before[0] ? B.formatChange(b.scoreType, r.score, before[0].score, unit()) : null;
      const lvl = B.level(b.id, r.score);
      const status = same.length === 1 ? 'First attempt' : best?.id === r.id ? 'PR' : `Best ${scoreText(b, best.score)}`;
      lines.push({ tag: 'CrossFit benchmark', main: `${b.name} · ${scoreText(b, r.score)} · ${B.standardLabel(b, r)}`, pr: status === 'PR',
        facts: [status, change ? `${change.text} than ${dayLabel(before[0].date)}` : null, lvl ? B.LEVEL_NAMES[lvl] : null],
        actions: wdButton('View benchmark', `data-wd-sport="benchmark" data-id="${esc(b.id)}"`) });
    }
    if (showHX) for (const r of c.saved.filter(r => r.kind === 'hyrox')) {
      const ref = raceReference(r.division, r.score.seconds);
      lines.push({ tag: 'HYROX race', main: `${B.clock(r.score.seconds)} · ${B.DIVISION_NAMES[r.division]}`,
        facts: [ref ? `${vsTypical(ref).text} for ${ref.scope === 'age' ? ref.group.toLowerCase() : 'the division'}` : null, ref?.position, r.splits ? 'Splits saved' : 'No splits yet'],
        actions: wdButton('View race', `data-wd-sport="race" data-id="${esc(r.id)}"`) });
    }
    // Named in a title but not saved yet.
    const f = c.found;
    if (f?.kind === 'crossfit' && showCF) {
      const b = f.benchmark, best = summaries.get(b.id)?.best;
      const compare = f.score && best ? (B.compare(b.scoreType, f.score, best.score) > 0 ? `Would be a PR (best ${scoreText(b, best.score)})` : `Your best is ${scoreText(b, best.score)}`) : null;
      lines.push({ tag: 'CrossFit benchmark', found: true, main: `${b.name}${f.score ? ` · ${scoreText(b, f.score)}` : ''} in the title`,
        facts: ['Not saved yet', f.score ? null : 'No score in the title', compare],
        actions: wdButton(`Record as ${b.name}…`, 'data-wd-sport="record"', true, _usingSampleData) + wdButton('View benchmark', `data-wd-sport="benchmark" data-id="${esc(b.id)}"`) });
    }
    if (f?.kind === 'hyrox' && showHX) {
      lines.push({ tag: 'HYROX race', found: true, main: `HYROX race${f.score ? ` · ${B.clock(f.score.seconds)}` : ''} in the title`,
        facts: ['Not saved yet', f.division ? B.DIVISION_NAMES[f.division] : 'Division not in the title', f.score ? null : 'No time in the title'],
        actions: wdButton('Record race…', 'data-wd-sport="record"', true, _usingSampleData) });
    }

    // CrossFit modalities and movements.
    // A HYROX race is HIIT too, but its CrossFit modalities would only be noise.
    const isRace = c.saved.some(r => r.kind === 'hyrox') || f?.kind === 'hyrox';
    const cfRelevant = showCF && ((w.workoutType === 'hiit' && !isRace) || c.saved.some(r => r.kind === 'crossfit') || f?.kind === 'crossfit');
    let modalities = '';
    if (cfRelevant) {
      const bySession = new Map();
      for (const r of c.saved) if (r.kind === 'crossfit' && B.BY_ID.has(r.workout)) bySession.set(r.session, [...(bySession.get(r.session) || []), ...A.movementsIn(B.BY_ID.get(r.workout).prescription)]);
      const d = A.sessionDetail(w, { resolve: resolveExercise, resultsBySession: bySession });
      const colors = modalityColors();
      const names = [...d.movements].map(id => A.MOVEMENT_BY_ID.get(id)?.name).filter(Boolean);
      modalities = d.modalities.size
        ? `<span class="sport-wd-values" aria-label="Modalities">${['M', 'G', 'W'].filter(m => d.modalities.has(m))
          .map(m => `<span class="sport-chip"><span class="sport-dot" style="background:${colors[m]}"></span>&nbsp;${A.MODALITY_NAMES[m]}</span>`).join('')}${names.length
          ? `<span class="sport-wd-movements">${esc(names.slice(0, 8).join(' · '))}${names.length > 8 ? ` · +${names.length - 8}` : ''}</span>` : ''}</span>`
        : `<span class="sport-wd-values sport-muted" title="Log sets or save a benchmark to count this session in Training balance.">No movement detail</span>`;
    }

    // Hyrox stations.
    let stations = '', hxRelevant = showHX && (c.saved.some(r => r.kind === 'hyrox') || f?.kind === 'hyrox');
    if (showHX) {
      const rows = A.stationCoverage([w], { resolve: resolveExercise, results: c.saved.filter(r => r.kind === 'hyrox'), today: '9999-12-31' });
      const exact = rows.filter(r => r.last), related = rows.filter(r => !r.last && r.related);
      if (exact.length) hxRelevant = true;
      if (exact.length || (hxRelevant && related.length)) {
        stations = `<span class="sport-wd-values"><span class="sport-wd-label">Stations</span>${exact.length === 8 ? '<strong>All 8</strong>'
          : exact.length ? `<strong>${exact.length} of 8</strong>&nbsp;${esc(exact.map(r => r.station.name).join(' · '))}` : '<span class="sport-muted">None exactly</span>'}${related.length
          ? `<span class="sport-wd-movements">Related: ${esc(related.map(r => `${r.station.name} (${r.related.source})`).join(' · '))}</span>` : ''}</span>`;
      }
    }

    // A run straight after lifting or HIIT, like the runs of a race.
    let tired = '';
    const x = showHX ? compromisedFor(w) : null;
    if (x) {
      hxRelevant = true;
      const after = B.titleOf(x.after) || (x.after.workoutType === 'hiit' ? 'a HIIT session' : 'a lifting session');
      tired = `<span class="sport-wd-values"><span class="sport-wd-label">Tired legs</span>Started ${x.gapMinutes <= 0 ? 'right' : `${x.gapMinutes} min`} after ${esc(after)}${x.pace ? ` · ${esc(paceText(x.pace))}` : ''}</span>`;
    }

    if (!lines.length && !cfRelevant && !hxRelevant) return '';
    const cfShown = cfRelevant || lines.some(l => l.tag.startsWith('CrossFit'));
    const hxShown = hxRelevant || lines.some(l => l.tag.startsWith('HYROX'));
    const title = [cfShown && 'CrossFit', hxShown && 'Hyrox'].filter(Boolean).join(' · ') || 'CrossFit · Hyrox';
    const links = [cfShown && visible('crossfit') && `<button type="button" class="sport-link" data-wd-sport="tab" data-tab="crossfit">CrossFit tab ›</button>`,
      hxShown && visible('hyrox') && `<button type="button" class="sport-link" data-wd-sport="tab" data-tab="hyrox">Hyrox tab ›</button>`].filter(Boolean).join('');
    // One group of the detail's top bar: label, modalities or stations, tab links; saved or named results wrap below.
    return `<div class="sport-wd${lines.length ? ' has-lines' : ''}" id="sport-wd">
      <span class="wd-section-title">${esc(title)}</span>${modalities}${stations}${tired}
      ${links ? `<span class="sport-wd-links">${links}</span>` : ''}
      ${lines.length ? `<ul class="sport-wd-lines">${lines.map(l => `<li class="${l.found ? 'is-found' : ''}">
        <div class="sport-wd-main"><span class="sport-wd-tag${l.pr ? ' is-pr' : ''}">${esc(l.tag)}</span><strong>${esc(l.main)}</strong>
          <span class="sport-standard">${esc(l.facts.filter(Boolean).join(' · '))}</span></div>
        <div class="sport-wd-actions">${l.actions}</div></li>`).join('')}</ul>` : ''}</div>`;
  }
  function stripSafely(w) {
    try { return sportStrip(w); }
    catch (error) { console.error('CrossFit / Hyrox detail strip failed:', error); return ''; }
  }
  // The top of the workout detail is one bar: Category & sources, CrossFit / Hyrox, saved combine decisions.
  // Possible duplicates still get their own block above it, because they ask for a decision.
  const sources = window.BarbellisticsWorkoutSources;
  if (sources?.parts) {
    sources.detail = function (w, i) {
      let parts = { review: '', decisions: '', sources: '' };
      try { parts = sources.parts(w, i); }
      catch (error) { console.error('Workout sources bar failed:', error); }
      const items = [parts.sources, stripSafely(w), parts.decisions].filter(Boolean);
      const status = parts.review ? '' : '<p id="workout-review-status" class="source-status wd-meta-status" role="status" aria-live="polite"></p>';
      return parts.review + (items.length ? `<div class="wd-meta-bar" id="wd-meta-bar">${items.join('')}${status}</div>` : '');
    };
  } else {
    console.error('Workout sources module missing: the CrossFit / Hyrox strip goes above the workout instead.');
    const baseLifting = _buildWDLifting, baseStrava = _buildWDStrava;
    _buildWDLifting = function (w, i) { return stripSafely(w) + baseLifting(w, i); };
    _buildWDStrava = function (w, i) { return stripSafely(w) + baseStrava(w, i); };
  }
  // After a save from the detail, redraw it in place so the strip shows the new result.
  function redrawDetail() {
    const overlay = document.getElementById('wd-overlay');
    if (!overlay?.classList.contains('open') || _wdCurrentIdx == null || !_wlFiltered[_wdCurrentIdx]) return;
    const top = overlay.scrollTop;
    openWorkoutDetail(_wdCurrentIdx, { skipHashUpdate: true });
    requestAnimationFrame(() => { overlay.scrollTop = top; });
  }
  document.addEventListener('click', event => {
    const target = event.target.closest('[data-wd-sport]');
    if (!target || target.disabled || !target.closest('#wd-overlay')) return;
    const action = target.dataset.wdSport;
    try {
      if (action === 'benchmark') openBenchmark(target.dataset.id);
      else if (action === 'race') openRace(target.dataset.id);
      else if (action === 'tab') { closeWorkoutDetail(); switchTab(target.dataset.tab); }
      else if (action === 'record') {
        const w = _wlFiltered[_wdCurrentIdx];
        const c = w && B.classify(w, activeStore(), { hyroxDivision: division() });
        if (!c?.found || !c.date) { ui()?.status('Nothing left to record for this session.', true); return; }
        openSheet(draftFrom(c.found, c.keys, c.date));
      }
    } catch (error) { ui()?.status(`Could not open: ${error.message}`, true); }
  });

  window.BarbellisticsSports = Object.freeze({ load, refresh, openSheet, visible });
})();
