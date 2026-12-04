// Desktop-only enhancements over the shared exercise classifications and chart renderers.
(() => {
  if (!window.barbellisticsLocal) return;

  // Register a desktop-only view with the shared tab and period navigation.
  _validTabs.add('musclemap');
  const tabButton = document.createElement('button');
  tabButton.className = 'tab';
  tabButton.hidden = true;
  tabButton.setAttribute('onclick', "switchTab('musclemap')");
  document.querySelector('.tabs').append(tabButton);
  const tabPanel = document.createElement('section');
  tabPanel.id = 'tab-musclemap';
  tabPanel.className = 'tab-content';
  document.getElementById('tab-overview').after(tabPanel);

  const groups = ['Chest', 'Back', 'Shoulders', 'Arms', 'Core', 'Legs', 'Other'];
  // Stylized body illustrations are a visual preference, not a profile or a
  // change to the underlying exercise-to-muscle classifications.
  const bodyShapes = {
    man: 'M52 29 Q52 36 46 38 L34 42 Q23 46 20 60 L13 85 6 111 Q4 119 9 123 Q14 126 18 119 L29 91 37 72 Q38 85 39 99 Q40 108 37 120 Q34 132 35 149 L37 171 Q39 180 40 197 L38 211 Q38 216 43 216 L54 216 Q58 215 57 210 L56 198 Q58 183 59 171 L61 146 L63 171 Q64 183 66 198 L65 210 Q64 215 68 216 L79 216 Q84 216 84 211 L82 197 Q83 180 85 171 L87 149 Q88 132 85 120 Q82 108 83 99 Q84 85 85 72 L93 91 104 119 Q108 126 113 123 Q118 119 116 111 L109 85 102 60 Q99 46 88 42 L76 38 Q70 36 70 29 Z',
    woman: 'M53 29 Q53 36 48 38 L38 42 Q28 46 25 58 L18 82 10 108 Q7 116 12 120 Q17 124 21 116 L31 91 39 72 Q40 84 41 95 Q43 104 39 115 Q35 125 36 139 L38 158 Q39 175 41 190 L40 209 Q39 215 44 216 L54 216 Q58 215 57 210 L56 194 Q58 178 60 162 L61 145 L62 162 Q64 178 66 194 L65 210 Q64 215 68 216 L78 216 Q83 215 82 209 L81 190 Q83 175 84 158 L86 139 Q87 125 83 115 Q79 104 81 95 Q82 84 83 72 L91 91 101 116 Q105 124 110 120 Q115 116 112 108 L104 82 97 58 Q94 46 84 42 L74 38 Q69 36 69 29 Z',
  };
  const shoulders = 'M34 43 Q25 46 22 57 L20 67 Q25 71 33 72 Q35 61 41 52 L41 47 Z';
  const arms = 'M20 69 Q25 73 33 74 L28 89 20 108 Q16 110 11 106 L15 87 Z';
  const legs = 'M40 113 Q39 123 37 132 Q35 142 37 153 L39 169 Q41 177 42 191 L41 203 Q46 207 54 205 L54 191 Q56 177 58 165 L60 138 L60 127 Q49 124 40 113 Z';
  const front = {
    Shoulders: [shoulders],
    Arms: [arms],
    Chest: ['M41 52 Q49 49 59 54 L59 76 Q50 79 39 73 Q36 67 41 52 Z'],
    Core: ['M40 77 Q49 80 59 79 L59 123 Q52 121 41 111 Q43 99 40 77 Z'],
    Legs: [legs],
  };
  const back = {
    Shoulders: [shoulders],
    Arms: [arms],
    Back: ['M50 39 Q54 42 59 44 L59 110 Q52 112 43 107 L44 94 Q38 83 37 73 L41 53 Z'],
    Legs: ['M42 111 Q50 114 59 113 L59 128 Q55 140 37 145 L38 127 Z', 'M37 149 Q45 148 57 144 L56 167 Q55 183 53 204 Q47 207 42 203 L41 190 Q40 175 38 166 Z'],
  };

  function bodyView(regions, view, shape) {
    return `<figure class="training-map-view"><svg viewBox="0 0 122 223" aria-hidden="true">
      <path class="training-map-outline" d="M49 16 Q49 3 61 3 Q73 3 73 16 Q73 28 66 32 Q61 35 56 32 Q49 28 49 16 Z"/>
      <path class="training-map-outline" d="${bodyShapes[shape]}"/>
      ${Object.entries(regions).map(([group, paths]) => `<g data-map-group="${group}">
        ${paths.map(path => `<path d="${path}"/><path d="${path}" transform="translate(122 0) scale(-1 1)"/>`).join('')}
      </g>`).join('')}</svg><figcaption>${view}</figcaption></figure>`;
  }

  function summarize(workouts) {
    const result = new Map(groups.map(group => [group, { primary: 0, secondary: 0, exercises: new Map() }]));
    for (const workout of workouts) for (const exercise of workout.exercises || []) {
      const count = (exercise.sets || []).filter(set => set.isCompleted !== false && set.type !== 'warmup' && set.set_type !== 'warmup').length;
      if (!count) continue;
      const primary = result.has(exercise.muscleGroup) ? exercise.muscleGroup : 'Other';
      const secondary = new Set(exercise.secondaryMuscleGroups || []);
      secondary.delete(primary);
      const name = exercise.name || 'Unnamed exercise';
      const label = exercise.equipment ? `${name} · ${exercise.equipment}` : name;
      for (const [group, kind] of [[primary, 'primary'], ...[...secondary].map(group => [group, 'secondary'])]) {
        const region = result.get(group);
        if (!region) continue;
        if (!region.exercises.has(label)) region.exercises.set(label, { primary: 0, secondary: 0 });
        region.exercises.get(label)[kind] += count;
        region[kind] += count;
      }
    }
    return result;
  }

  const number = new Intl.NumberFormat();
  const format = count => number.format(count);
  const setCount = count => `${format(count)} ${count === 1 ? 'set' : 'sets'}`;
  let includeSecondary = false;
  const total = region => region.primary + (includeSecondary ? region.secondary : 0);
  let selection = null;
  let map;
  let summary;
  let mapWorkouts;
  let bodyShape = 'woman';
  try { bodyShape = localStorage.getItem('muscle-map-body') === 'man' ? 'man' : 'woman'; } catch (_) { /* Display works even if storage is unavailable. */ }

  function showGroup(group, announce = false) {
    selection = group;
    for (const node of map.querySelectorAll('[data-map-group]')) {
      const name = node.dataset.mapGroup;
      node.classList.toggle('selected', name === group);
      if (node instanceof HTMLButtonElement) node.setAttribute('aria-pressed', String(name === group));
    }
    const region = summary.get(group);
    const heading = map.querySelector('.training-map-selected');
    heading.textContent = `${group} · ${setCount(total(region))}`;
    map.querySelector('.training-map-selected-note').textContent = `${setCount(region.primary)} primary${includeSecondary ? ` · ${setCount(region.secondary)} secondary` : ''}`;
    const details = map.querySelector('.training-map-details');
    details.replaceChildren();
    if (!total(region)) {
      const blank = document.createElement('p'); blank.textContent = 'No logged sets for this group in the selected period.'; details.append(blank);
    } else {
      const table = document.createElement('table');
      table.innerHTML = '<thead><tr><th scope="col">Exercise</th><th scope="col">Primary sets</th><th scope="col">Secondary sets</th></tr></thead><tbody></tbody>';
      table.setAttribute('aria-labelledby', heading.id);
      const body = table.tBodies[0];
      for (const [name, counts] of [...region.exercises].filter(([, counts]) => total(counts)).sort((a, b) => total(b[1]) - total(a[1]) || a[0].localeCompare(b[0]))) {
        const row = body.insertRow();
        const exercise = document.createElement('th'); exercise.scope = 'row'; exercise.textContent = name; row.append(exercise);
        row.insertCell().textContent = format(counts.primary);
        row.insertCell().textContent = format(counts.secondary);
      }
      details.append(table);
    }
    if (announce) map.querySelector('[role="status"]').textContent = heading.textContent;
  }

  function renderMap(workouts) {
    if (!map) {
      map = document.createElement('section');
      map.className = 'chart-card training-map';
      map.setAttribute('aria-labelledby', 'training-map-title');
      map.innerHTML = `<header class="training-map-header"><div><p class="training-map-eyebrow">YOUR TRAINING · MUSCLE GROUPS</p><h2 id="training-map-title">Muscle map</h2><p class="training-map-note">Explore where your logged working sets are grouped. Select a muscle to see the exercises behind it.</p></div>
        <label class="training-map-filter">Count sets<select aria-label="Count sets"><option value="primary">Primary muscles</option><option value="both">Primary + secondary muscles</option></select></label></header>
        <div class="training-map-layout"><div class="training-map-visual"><div class="training-map-visual-header"><span>BODY VIEW</span><label>Illustration<select aria-label="Body illustration"><option value="woman">Woman</option><option value="man">Man</option></select></label></div><div class="training-map-figures">${bodyView(front, 'Front', bodyShape)}${bodyView(back, 'Back', bodyShape)}</div><p class="training-map-legend"><span>Fewer sets</span><i></i><span>More sets</span></p><p class="training-map-caption">Colors compare groups in the selected period, not effort or recovery.</p></div>
        <div class="training-map-breakdown"><h3>Muscle groups</h3><p class="training-map-subtitle">Select a group for its exercise breakdown</p><div class="training-map-groups" aria-label="Muscle groups" role="group">
        ${groups.map(group => `<button type="button" data-map-group="${group}" aria-pressed="false"><span class="training-map-group-name">${group}</span><span class="training-map-track"><i></i></span><span class="training-map-count"></span></button>`).join('')}
        </div></div></div><div class="training-map-exercises"><div class="training-map-detail-heading"><h4 class="training-map-selected" id="training-map-selection"></h4><p class="training-map-selected-note"></p></div><div class="training-map-details"></div><span class="training-map-status" role="status"></span></div><p class="training-map-footnote">Counts use completed sets and exclude marked warm-ups. Muscle classifications are approximate. Secondary sets can appear in multiple groups.</p>`;
      map.addEventListener('click', event => {
        const target = event.target.closest('[data-map-group]');
        if (target) showGroup(target.dataset.mapGroup, true);
      });
      map.querySelector('[aria-label="Count sets"]').addEventListener('change', event => {
        includeSecondary = event.target.value === 'both';
        renderMap(mapWorkouts);
      });
      const bodySelector = map.querySelector('[aria-label="Body illustration"]');
      bodySelector.value = bodyShape;
      bodySelector.addEventListener('change', event => {
        bodyShape = event.target.value === 'man' ? 'man' : 'woman';
        try { localStorage.setItem('muscle-map-body', bodyShape); } catch (_) { /* Keep the selection for this session. */ }
        map.querySelector('.training-map-figures').innerHTML = bodyView(front, 'Front', bodyShape) + bodyView(back, 'Back', bodyShape);
        renderMap(mapWorkouts);
      });
      tabPanel.append(map);
    }
    mapWorkouts = workouts;
    summary = summarize(workouts);
    const highest = Math.max(1, ...[...summary.values()].map(total));
    for (const node of map.querySelectorAll('[data-map-group]')) {
      const count = total(summary.get(node.dataset.mapGroup));
      node.style.setProperty('--map-intensity', `${count ? 24 + Math.round(66 * count / highest) : 0}%`);
      if (node instanceof HTMLButtonElement) {
        node.style.setProperty('--map-width', `${Math.round(100 * count / highest)}%`);
        node.querySelector('.training-map-count').textContent = format(count);
        node.setAttribute('aria-label', `${node.dataset.mapGroup}, ${setCount(count)}`);
      }
    }
    const leader = groups.reduce((best, group) => total(summary.get(group)) > total(summary.get(best)) ? group : best);
    showGroup(selection || leader);
  }

  const renderTab = _renderForTab;
  _renderForTab = function (name, workouts) {
    if (name === 'musclemap') renderMap(workouts);
    else renderTab(name, workouts);
  };
  const invalidate = invalidateRenderCache;
  invalidateRenderCache = function () {
    invalidate();
    _tabDirty.musclemap = true;
  };
  _tabDirty.musclemap = true;
  const refresh = refreshAllCharts;
  refreshAllCharts = function (...args) {
    refresh.apply(this, args);
    // The shared renderer returns early for an empty toolbar period.
    if (_getActiveTab() === 'musclemap' && !getFilteredWorkouts().length) renderMap([]);
  };

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const chartActions = {
    weeklyVolume: 'Click a bar to highlight workouts that week.',
    freq: 'Click a bar to highlight workouts that week.',
    monthlyMuscle: 'Click a bar to highlight workouts that month.',
    progress: 'Click a point to open workouts for that date.',
    sets: 'Click a bar to open workouts for that date.',
    rpe: 'Click a point to open workouts for that date.',
    sessionVol: 'Click a bar to open workouts for that date.',
    repRange: 'Click a segment to highlight workouts in that rep range.',
    weightFreq: 'Click a bar to highlight workouts with sets at that weight.',
    stravaType: 'Click a segment to open a recent workout of that type.',
    stravaDist: 'Click a bar to open a workout from that period.',
    stravaElev: 'Click a bar to open a workout from that period.',
    stravaPace: 'Click a point to open a workout from that date.',
  };

  const sharedUpsert = upsertChart;
  upsertChart = function (id, config) {
    const options = config.options ||= {};
    const originalAnimation = options.animation;
    const motion = originalAnimation === false || reducedMotion.matches
      ? false : { duration: 180, easing: 'easeOutQuad', ...originalAnimation };
    options.animation = motion;
    const plugins = options.plugins ||= {};
    if (id === 'progress') plugins.prPulse = false;

    const canvas = document.getElementById(id + 'Chart') || document.getElementById(id);
    const wrap = canvas?.closest('.chart-wrap');
    const action = typeof options.onClick === 'function' && (
      id !== 'monthlyMuscle' || document.getElementById('monthlyMuscleTitle')?.textContent.startsWith('Monthly')
    ) ? chartActions[id] : null;

    if (wrap && chartActions[id]) {
      let hint = wrap.parentElement.querySelector('.desktop-chart-hint');
      if (!hint) {
        hint = document.createElement('p');
        hint.className = 'desktop-chart-hint';
        wrap.after(hint);
      }
      hint.hidden = !action || !config.data.datasets.some(dataset => dataset.data.length);
      hint.textContent = action || '';
      if (!action && chartActions[id]) options.onHover = (event) => { event.native.target.style.cursor = ''; };
    }
    if (plugins.tooltip !== false) {
      const tooltip = plugins.tooltip ||= {};
      Object.assign(tooltip, {
        backgroundColor: cv('--surface'), titleColor: cv('--text'), bodyColor: cv('--text'),
        footerColor: cv('--muted'), borderColor: cv('--border'), borderWidth: 1,
        padding: 10, cornerRadius: 7, boxPadding: 4,
      });
      const callbacks = tooltip.callbacks ||= {};
      if (action && !callbacks.footer) callbacks.footer = entries => entries.some(entry => entry.raw != null && entry.raw !== 0) ? action : '';
    }

    // Shared upsert updates the dataset in place. Refresh callbacks that capture
    // this render's date buckets as well as options that depend on the OS/theme.
    const existing = charts[id]?.config.options;
    if (existing) {
      existing.animation = motion;
      if (typeof options.onClick === 'function') existing.onClick = options.onClick;
      else delete existing.onClick;
      if (typeof options.onHover === 'function') existing.onHover = options.onHover;
      else delete existing.onHover;
      (existing.plugins ||= {}).tooltip = plugins.tooltip;
    }
    return sharedUpsert(id, config);
  };

  reducedMotion.addEventListener('change', () => {
    for (const chart of new Set(Object.values(charts))) chart?.stop?.();
    refreshAllCharts();
  });
})();
