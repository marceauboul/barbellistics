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
  const distributionCard = document.getElementById('muscleChart').closest('.chart-card');
  distributionCard.classList.add('desktop-muscle-distribution');
  tabPanel.append(distributionCard);

  const groups = ['Chest', 'Back', 'Shoulders', 'Arms', 'Core', 'Legs', 'Other'];
  // Artwork is illustrative; its anatomical regions use the app's broad groups.
  const visualGroups = {
    CHEST: 'Chest', CORE: 'Core', OBLIQUES: 'Core',
    LATS: 'Back', RHOMBOIDS: 'Back', BACK_LOWER: 'Back', TRAPEZIUS: 'Back',
    SHOULDERS_FRONT: 'Shoulders', SHOULDERS_SIDE: 'Shoulders', SHOULDERS_REAR: 'Shoulders',
    BICEPS: 'Arms', TRICEPS: 'Arms', FOREARMS: 'Arms',
    QUADS: 'Legs', HAMSTRINGS: 'Legs', GLUTES: 'Legs', CALVES: 'Legs', ABDUCTORS: 'Legs', ADDUCTORS: 'Legs',
  };
  function bodyView(view, shape) {
    const diagram = window.BarbellisticsMuscleIllustrations[`${shape === 'man' ? 'male' : 'female'}-${view.toLowerCase()}`];
    return `<figure class="training-map-view"><svg viewBox="210 0 604 1536" aria-hidden="true">
      <path class="training-map-outline" d="${diagram.outline}"/>
      ${diagram.muscles.map(([muscle, path]) => `<g data-map-group="${visualGroups[muscle] || 'Other'}"><path d="${path}"/></g>`).join('')}
      </svg><figcaption>${view}</figcaption></figure>`;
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
  let bodyChoice = 'auto';
  let sampleBodyChoice = 'auto';
  let renderedShape;
  let bodySetting;
  const profile = () => _usingSampleData ? {sex:'male', age:30, bodyweight:81.65} : _prefs;
  function selectedShape() {
    const choice = _usingSampleData ? sampleBodyChoice : bodyChoice;
    return choice === 'auto' ? (profile().sex === 'female' ? 'woman' : 'man') : choice;
  }
  function profileSummary() {
    const info = profile();
    const sex = info.sex === 'male' ? 'Male' : info.sex === 'female' ? 'Female' : 'Sex not set';
    const age = info.age ? `${info.age} yrs` : 'Age not set';
    const kg = Number(info.bodyweight);
    const weight = kg > 0 ? (dispUnit() === 'kg' ? `${Math.round(kg)} kg` : `${Math.round(kg * 2.205)} lbs`) : 'BW not set';
    return `${sex} · ${age} · ${weight}`;
  }
  function setupBodySetting() {
    const field = document.createElement('div');
    field.className = 'settings-field';
    field.innerHTML = `<div class="settings-field-label">Muscle map illustration</div>
      <p class="local-note">Choose the body illustration shown in Muscle Map. Match profile uses your profile's sex, or the man illustration when sex is not set. This choice changes the picture only, not your profile or calculations.</p>
      <label>Body illustration <select id="settings-muscle-map-body" class="local-unit">
        <option value="auto">Match profile</option><option value="man">Man</option><option value="woman">Woman</option>
      </select></label><p class="local-note" role="status"></p>`;
    document.querySelector('#settings-sex').closest('.settings-field').after(field);
    bodySetting = field.querySelector('select');
    bodySetting.value = bodyChoice;
    bodySetting.addEventListener('change', async () => {
      const next = bodySetting.value;
      if (_usingSampleData) { sampleBodyChoice = next; _tabDirty.musclemap = true; return; }
      bodySetting.disabled = true;
      try {
        await window.barbellisticsLocal.savePreferences({muscle_map_body:next});
        bodyChoice = next;
        _tabDirty.musclemap = true;
        field.querySelector('[role="status"]').textContent = 'Illustration saved.';
      } catch (_) {
        bodySetting.value = bodyChoice;
        field.querySelector('[role="status"]').textContent = 'Could not save the illustration. Please try again.';
      } finally { bodySetting.disabled = false; }
    });
  }
  window.BarbellisticsMuscleMap = {
    load: value => { bodyChoice = ['auto','man','woman'].includes(value) ? value : 'auto'; if (bodySetting) bodySetting.value = bodyChoice; },
    setup: setupBodySetting,
  };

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
      // A page section like Training at a Glance: header on the canvas, panels as cards.
      map.className = 'training-map';
      map.setAttribute('aria-label', 'Muscle map');
      map.innerHTML = `<div class="training-map-header"><div><p class="training-map-note">Explore where your logged working sets are grouped. Select a muscle to see the exercises behind it.</p></div>
        <label class="training-map-filter">Count sets<select aria-label="Count sets"><option value="primary">Primary muscles</option><option value="both">Primary + secondary muscles</option></select></label></div>
        <div class="training-map-profile"><span></span><button type="button">Edit in Settings</button></div>
        <div class="training-map-layout"><div class="training-map-visual"><div class="training-map-visual-header"><span>BODY VIEW</span></div><div class="training-map-figures"></div><p class="training-map-legend"><span>Fewer sets</span><i></i><span>Most sets</span></p><p class="training-map-caption">Color shows sets relative to the most-logged group in this period. Gray means no sets. Not a measure of effort or recovery.</p></div>
        <div class="training-map-breakdown"><h3>Muscle groups</h3><p class="training-map-subtitle">Select a group for its exercise breakdown</p><div class="training-map-groups" aria-label="Muscle groups" role="group">
        ${groups.map(group => `<button type="button" data-map-group="${group}" aria-pressed="false"><span class="training-map-group-name">${group}</span><span class="training-map-track"><i></i></span><span class="training-map-count"></span></button>`).join('')}
        </div></div></div><div class="chart-card training-map-table"><div class="training-map-exercises"><div class="training-map-detail-heading"><h4 class="training-map-selected" id="training-map-selection"></h4><p class="training-map-selected-note"></p></div><div class="training-map-details"></div><span class="training-map-status" role="status"></span></div><p class="training-map-footnote">Counts use completed sets and exclude marked warm-ups. Muscle classifications are approximate. Secondary sets can appear in multiple groups.</p></div>`;
      map.addEventListener('click', event => {
        const target = event.target.closest('[data-map-group]');
        if (target) showGroup(target.dataset.mapGroup, true);
      });
      map.querySelector('[aria-label="Count sets"]').addEventListener('change', event => {
        includeSecondary = event.target.value === 'both';
        renderMap(mapWorkouts);
      });
      map.querySelector('.training-map-profile button').addEventListener('click', () => { switchTab('settings'); switchSettingsTab('preferences'); });
      tabPanel.prepend(map);
    }
    const shape = selectedShape();
    if (shape !== renderedShape) {
      map.querySelector('.training-map-figures').innerHTML = bodyView('Front', shape) + bodyView('Back', shape);
      renderedShape = shape;
    }
    map.querySelector('.training-map-profile span').textContent = profileSummary();
    mapWorkouts = workouts;
    summary = summarize(workouts);
    const highest = Math.max(1, ...[...summary.values()].map(total));
    for (const node of map.querySelectorAll('[data-map-group]')) {
      const count = total(summary.get(node.dataset.mapGroup));
      node.style.setProperty('--map-intensity', `${Math.round(100 * count / highest)}%`);
      node.classList.toggle('has-sets', count > 0);
      if (node instanceof HTMLButtonElement) {
        node.style.setProperty('--map-width', `${Math.round(100 * count / highest)}%`);
        node.querySelector('.training-map-count').textContent = format(count);
        node.setAttribute('aria-label', `${node.dataset.mapGroup}, ${setCount(count)}`);
      }
    }
    const leader = groups.reduce((best, group) => total(summary.get(group)) > total(summary.get(best)) ? group : best);
    showGroup(selection || leader);
  }

  // Workout detail: the same body figure as Muscle Map, coloured by this workout's sets.
  // Secondary muscles count half, as in the rest of the app's volume views.
  function workoutBody(workout) {
    const counts = summarize([workout]);
    const value = region => region.primary + region.secondary * SECONDARY_WEIGHT;
    const highest = Math.max(0, ...[...counts.values()].map(value));
    if (!highest) return '';
    const shape = selectedShape();
    const rows = groups.map(group => ({group, region:counts.get(group)})).filter(({region}) => value(region) > 0)
      .sort((a, b) => value(b.region) - value(a.region));
    const list = rows.map(({group, region}) => `<li data-map-group="${group}" style="--map-width:${Math.round(100 * value(region) / highest)}%"><span class="training-map-group-name">${group}</span><span class="training-map-track"><i></i></span><span class="wd-body-count">${region.primary ? setCount(region.primary) : ''}${region.secondary ? `${region.primary ? ' · ' : ''}+${format(region.secondary)} secondary` : ''}</span></li>`).join('');
    const figures = bodyView('Front', shape) + bodyView('Back', shape);
    const label = rows.map(({group, region}) => `${group} ${setCount(region.primary)}${region.secondary ? `, ${format(region.secondary)} secondary` : ''}`).join('; ');
    return `<div class="wd-section-title">Muscle Activation</div><div class="training-map wd-body-map" role="img" aria-label="Muscles worked: ${label}">
      <div class="training-map-figures">${figures}</div><ul class="wd-body-groups" aria-hidden="true">${list}</ul></div>
      <p class="wd-body-note">Working sets per muscle group · secondary muscles count half. Same colours as Muscle Map.</p>`;
  }
  function paintBody(root, workout) {
    const counts = summarize([workout]);
    const value = region => region.primary + region.secondary * SECONDARY_WEIGHT;
    const highest = Math.max(1, ...[...counts.values()].map(value));
    for (const node of root.querySelectorAll('.training-map-view [data-map-group]')) {
      const count = value(counts.get(node.dataset.mapGroup) || {primary:0, secondary:0});
      node.style.setProperty('--map-intensity', `${Math.round(100 * count / highest)}%`);
      node.classList.toggle('has-sets', count > 0);
    }
  }
  const sharedRadar = _renderWDRadar;
  _renderWDRadar = function (workout) {
    const content = document.getElementById('wd-content');
    const markup = content && workoutBody(workout);
    if (!markup) return sharedRadar(workout);
    let section = content.querySelector('#wd-radar-canvas')?.closest('.wd-section');
    if (!section) {
      // Fewer than three groups: the shared view drew no radar, so add the section beside the volume bars.
      const volume = [...content.querySelectorAll('.wd-section')].find(el => el.querySelector('.wd-section-title')?.textContent === 'Volume by Exercise');
      if (!volume) return;
      const row = document.createElement('div'); row.className = 'wd-charts-row';
      section = document.createElement('div'); section.className = 'wd-section';
      volume.replaceWith(row); row.append(section, volume);
    }
    section.classList.add('wd-body-section');
    section.innerHTML = markup;
    paintBody(section, workout);
  };

  const renderTab = _renderForTab;
  _renderForTab = function (name, workouts) {
    if (name === 'musclemap') {
      renderMap(workouts);
      distributionCard.hidden = !workouts.some(workout => workout.exercises?.length);
      if (!distributionCard.hidden) renderMuscleChart(workouts);
    }
    else renderTab(name, workouts);
  };
  const invalidate = invalidateRenderCache;
  invalidateRenderCache = function () {
    invalidate();
    _tabDirty.musclemap = true;
  };
  _tabDirty.musclemap = true;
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
    effortTrend: 'Click a bar to list that period\u2019s highest-load sessions. Click it again for the whole period.',
    cmpRace: 'Click a day to open the workouts recorded that day.',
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
      if (id === 'progress') existing.scales.y.title.text = options.scales.y.title.text;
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
