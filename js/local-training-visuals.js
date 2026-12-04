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
  const outline = 'M51 26v9L32 42Q22 47 19 66L7 117q-3 11 5 13l8-3 17-49 3 29-4 27-2 35 5 36-3 8q0 4 6 4h13l4-9-1-28 3-32 3 32-1 28 4 9h13q6 0 6-4l-3-8 5-36-2-35-4-27 3-29 17 49 8 3q8-2 5-13l-12-51q-3-19-13-24l-19-7v-9Z';
  const shoulders = 'M33 43q-10 4-13 20l-1 5 14 4 7-20Z';
  const arms = 'M19 69l-5 19-4 18 9 3 8-16 7-19Z';
  const legs = 'M40 111l-4 24-1 27 4 9 1 29 13 3 4-25 3-32v-16Z';
  const front = {
    Shoulders: [shoulders],
    Arms: [arms],
    Chest: ['M41 52l18 3v22q-11 2-21-3l-1-7Z'],
    Core: ['M39 77q11 5 20 3v46l-18-16 2-11Z'],
    Legs: [legs],
  };
  const back = {
    Shoulders: [shoulders],
    Arms: [arms],
    Back: ['M51 37l8 6v67l-14-3 1-13-9-21 4-22Z'],
    Legs: ['M43 111l17 2v15l-4 15-19 4 1-20Z', 'M38 149l18-3-1 32-3 25-12-3-1-29-4-9Z'],
  };

  function bodyView(regions, view) {
    return `<figure class="training-map-view"><svg viewBox="0 0 122 223" aria-hidden="true">
      <ellipse class="training-map-outline" cx="61" cy="18" rx="13" ry="16"/>
      <path class="training-map-outline" d="${outline}"/>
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
        <div class="training-map-layout"><div class="training-map-visual"><div class="training-map-figures">${bodyView(front, 'Front')}${bodyView(back, 'Back')}</div><p class="training-map-legend"><span>Fewer sets</span><i></i><span>More sets</span></p><p class="training-map-caption">Colors compare groups in the selected period, not effort or recovery.</p></div>
        <div class="training-map-breakdown"><h3>Muscle groups</h3><p class="training-map-subtitle">Select a group for its exercise breakdown</p><div class="training-map-groups" aria-label="Muscle groups" role="group">
        ${groups.map(group => `<button type="button" data-map-group="${group}" aria-pressed="false"><span class="training-map-group-name">${group}</span><span class="training-map-track"><i></i></span><span class="training-map-count"></span></button>`).join('')}
        </div><div class="training-map-detail-heading"><h4 class="training-map-selected" id="training-map-selection"></h4><p class="training-map-selected-note"></p></div><div class="training-map-details"></div><span class="training-map-status" role="status"></span></div></div><p class="training-map-footnote">Counts use completed sets and exclude marked warm-ups. Muscle classifications are approximate. Secondary sets can appear in multiple groups.</p>`;
      map.addEventListener('click', event => {
        const target = event.target.closest('[data-map-group]');
        if (target) showGroup(target.dataset.mapGroup, true);
      });
      map.querySelector('select').addEventListener('change', event => {
        includeSecondary = event.target.value === 'both';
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
