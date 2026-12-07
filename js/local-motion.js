// Desktop motion and chart finish.
// - KPI tiles: digits roll into place like an odometer, the first time a tile shows
//   and whenever its value changes. Re-renders with the same value stay still.
//   Units are set smaller than the number, "+2 vs previous period" becomes a coloured
//   chip, and each label gets a small icon (tile chrome: js/local-design-system.css).
// - The Active Days number on the Overview hero reads like an LED gym clock.
// - Every Chart.js chart gets the same finish: rounded bars, quiet dashed gridlines,
//   faded area fills, a crosshair on line charts, bars that grow in one after another,
//   and the latest week or month highlighted on the training-over-time charts.
// Display only: each value stays in the DOM as plain text (screen readers, tests and
// the AI notes read it), and nothing moves when the system asks to reduce motion.
(function () {
  'use strict';
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const still = () => reducedMotion.matches;

  // ── KPI tiles ──────────────────────────────────────────────────────────
  const TILE_VALUE = '.stat-card > .value, .athlete-overview-metrics article > strong, .cmp-summary-value';
  const HERO_VALUE = '.glance-orbit-inner > strong';
  // Parts of a value that are context, not the number itself: they never roll.
  const NOT_VALUE = 'em, small, svg, .cmp-change, .kpi-sr, .kpi-unit';
  const TILE_LABEL = '.stat-card > .label, .athlete-overview-metrics article > span, .cmp-summary-label';
  const TILE_DELTA = '.stat-card > .sub, .athlete-overview-metrics article > small';
  const ROLL_MS = 1100;
  const DIGIT_STAGGER_MS = 70;
  const TILE_STAGGER_MS = 60;
  const seen = new Map();
  const SVG_NS = 'http://www.w3.org/2000/svg';

  function keyFor(el) {
    const card = el.closest('.stat-card, .athlete-overview-metrics article, .cmp-summary-card, .glance-orbit');
    const label = card?.querySelector(':scope > .label, :scope > span, .cmp-summary-label, .glance-orbit-inner > span');
    const tab = el.closest('[id^="tab-"]')?.id || '';
    return `${tab}|${(label?.textContent || '').trim()}`;
  }

  function valueTextNodes(el) {
    const nodes = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      let parent = node.parentElement, inContext = false;
      while (parent && parent !== el) {
        if (parent.matches(NOT_VALUE)) { inContext = true; break; }
        parent = parent.parentElement;
      }
      if (!inContext) nodes.push(node);
    }
    return nodes;
  }

  // ── Tile dressing: units, deltas and icons. Text content never changes. ──
  // "~23 hr" → "hr" small; "7.3 / 10" → "/ 10" small; "242.2K", "100%", "+5" stay whole.
  function valueParts(text) {
    if (!/\d/.test(text)) return [{ text }];
    const ratio = text.match(/^(.*\d)(\s*\/\s*\d[\d.,]*)\s*$/s);
    if (ratio) return [...valueParts(ratio[1]), { text: ratio[2], unit: true }];
    return text.split(/(\d[\d.,]*(?:[KMB](?![a-z]))?)/).filter(Boolean)
      .map(part => ({ text: part, unit: !/^\d/.test(part) && !/^[\s+\-−–%×.,~≈]*$/.test(part) }));
  }

  function markUnits(el) {
    if (el.querySelector('.kpi-unit, .kpi-roll')) return;
    for (const node of valueTextNodes(el)) {
      const parts = valueParts(node.data);
      if (!parts.some(part => part.unit)) continue;
      const fragment = document.createDocumentFragment();
      for (const part of parts) {
        if (!part.unit) { fragment.append(part.text); continue; }
        const unit = document.createElement('span');
        unit.className = 'kpi-unit';
        unit.textContent = part.text;
        fragment.append(unit);
      }
      node.replaceWith(fragment);
    }
  }

  // Every compared KPI here counts training done, so more is up (green) and less is down (red).
  function markDelta(el) {
    if (el.children.length) return;
    const match = el.textContent.match(/^([+\-−]?)(\d[\d.,]*(?:\s?[%a-zA-Z]+)?)(\s+vs\b.*)$/s);
    if (!match) return;
    const [, sign, amount, rest] = match;
    const chip = document.createElement('span');
    chip.className = `kpi-delta ${sign === '+' ? 'is-up' : sign ? 'is-down' : 'is-flat'}`;
    if (sign) {
      const hidden = document.createElement('span');
      hidden.className = 'kpi-sr';
      hidden.textContent = sign;
      chip.append(hidden);
    }
    chip.append(amount);
    el.replaceChildren(chip, rest);
  }

  const ICON_PATHS = {
    dumbbell: '<path d="M6.5 6.5v11M17.5 6.5v11M3.5 9.5v5M20.5 9.5v5M6.5 12h11"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4M17 3v4M3 11h18"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    volume: '<path d="M5 20V11M12 20V4M19 20V8"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
    star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9Z"/>',
    bolt: '<path d="m13 2-3 8H5l6 12 3-8h5Z"/>',
    heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>',
    flame: '<path d="M12 3c1 4 5 5.5 5 10a5 5 0 0 1-10 0c0-2.5 1.5-4 2.5-5 .3 1.7 1 2.6 2 3 0-3 .5-5.5.5-8Z"/>',
    route: '<path d="M3 17 8 7l5 10 4-7 4 7M3 21h18"/>',
    trend: '<path d="M3 17 9 11l4 4 8-10M15 5h6v6"/>',
    body: '<circle cx="12" cy="4" r="2"/><path d="M8 9l4-2 4 2 2 5M8 9l-2 5m2-5 1 6-1 6m8-12-1 6 1 6m-7-6h6"/>',
    gauge: '<path d="M4 18a8 8 0 1 1 16 0"/><path d="m12 14 4-4"/>',
  };
  // First match wins, so the specific words come before the general ones.
  const ICON_RULES = [
    [/heart/, 'heart'], [/calor/, 'flame'], [/effort|intensity|rpe/, 'bolt'],
    [/distance|pace|elevation|\bkm\b|mile/, 'route'], [/change|improv|trend/, 'trend'], [/muscle/, 'body'],
    [/density/, 'gauge'], [/best|highest|personal record|\bprs?\b|e1rm|\bmax/, 'star'], [/volume|lifted|load|weight/, 'volume'],
    [/\bsets?\b|\breps?\b/, 'list'], [/time|duration|hour/, 'clock'], [/day|consisten|week|frequen/, 'calendar'],
    [/session|activit|workout|exercise|lift/, 'dumbbell'],
  ];

  function markIcon(label) {
    if (label.querySelector('.kpi-icon')) return;
    const text = label.textContent.toLowerCase();
    const rule = ICON_RULES.find(([pattern]) => pattern.test(text));
    if (!rule) return;
    const svg = document.createElementNS(SVG_NS, 'svg');
    Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: 'kpi-icon' })
      .forEach(([name, value]) => svg.setAttribute(name, value));
    svg.innerHTML = ICON_PATHS[rule[1]]; // constant markup above, never user data
    label.prepend(svg);
  }

  function tileDelay(el) {
    const card = el.closest('.stat-card, .athlete-overview-metrics article, .cmp-summary-card');
    if (!card?.parentElement) return 0;
    return Math.min([...card.parentElement.children].indexOf(card), 6) * TILE_STAGGER_MS;
  }

  function rollTile(el) {
    if (el.querySelector('.kpi-roll')) return;
    const nodes = valueTextNodes(el);
    const text = nodes.map(node => node.data).join('');
    const key = keyFor(el);
    const before = seen.get(key);
    seen.set(key, text);
    if (before === text || still() || !/\d/.test(text)) return;
    const oldDigits = before == null ? '' : before.replace(/\D/g, '');
    const newDigits = text.replace(/\D/g, '');
    // Same number of digits: each digit rolls forward from its old value, and digits
    // that did not change stay put. Otherwise every digit spins in from zero.
    const fromOld = before != null && oldDigits.length === newDigits.length;
    const delay = tileDelay(el);
    let index = 0, rolled = 0;
    for (const node of nodes) {
      if (!/\d/.test(node.data)) continue;
      const fragment = document.createDocumentFragment();
      for (const ch of node.data) {
        if (ch < '0' || ch > '9') { fragment.append(ch); continue; }
        const to = Number(ch);
        const from = fromOld ? Number(oldDigits[index]) : 0;
        const steps = fromOld ? (to - from + 10) % 10 : 10 + to;
        index++;
        if (!steps) { fragment.append(ch); continue; }
        const roll = document.createElement('span');
        roll.className = 'kpi-roll';
        roll.style.setProperty('--kpi-from', String(from));
        roll.style.setProperty('--kpi-to', String(from + steps));
        roll.style.setProperty('--kpi-delay', `${delay + (index - 1) * DIGIT_STAGGER_MS}ms`);
        const glyph = document.createElement('span');
        glyph.className = 'kpi-roll-glyph';
        glyph.textContent = ch;
        roll.append(glyph);
        fragment.append(roll);
        rolled++;
      }
      node.replaceWith(fragment);
    }
    if (!rolled) return;
    el.classList.add('kpi-rolling');
    setTimeout(() => settleTile(el), delay + ROLL_MS + index * DIGIT_STAGGER_MS + 80);
  }

  // Back to one plain text node once the roll is over.
  function settleTile(el) {
    el.querySelectorAll('.kpi-roll').forEach(roll => roll.replaceWith(roll.textContent));
    el.classList.remove('kpi-rolling');
    el.normalize();
  }

  // ── Active Days hero: seven-segment digits ─────────────────────────────
  const SEGMENTS = { 0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
  // [x, y, width, height] in a 26 × 44 cell; a top, b/c right, d bottom, e/f left, g middle.
  const SEGMENT_BOXES = { a: [5, 1, 16, 4], b: [21, 5, 4, 15], c: [21, 24, 4, 15], d: [5, 39, 16, 4], e: [1, 24, 4, 15], f: [1, 5, 4, 15], g: [5, 20, 16, 4] };

  function segmentDigit() {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 26 44');
    svg.setAttribute('class', 'kpi-segment-digit');
    for (const [segment, [x, y, width, height]] of Object.entries(SEGMENT_BOXES)) {
      const rect = document.createElementNS(SVG_NS, 'rect');
      Object.entries({ x, y, width, height, rx: 2 }).forEach(([name, value]) => rect.setAttribute(name, String(value)));
      rect.dataset.segment = segment;
      svg.append(rect);
    }
    return svg;
  }

  function light(svg, digit) {
    const on = digit == null ? '' : SEGMENTS[digit];
    svg.querySelectorAll('rect').forEach(rect => rect.classList.toggle('on', on.includes(rect.dataset.segment)));
  }

  function renderHero(el) {
    if (el.querySelector('.kpi-sr')) return;
    const text = el.textContent.trim();
    if (!/^\d{1,3}$/.test(text)) return;
    const key = `hero|${keyFor(el)}`;
    const before = seen.get(key);
    seen.set(key, text);
    const label = document.createElement('span');
    label.className = 'kpi-sr';
    label.textContent = text;
    const digits = document.createElement('span');
    digits.className = 'kpi-segment-digits';
    digits.setAttribute('aria-hidden', 'true');
    const cells = [...text].map(() => digits.appendChild(segmentDigit()));
    el.replaceChildren(label, digits);
    el.classList.add('kpi-segment');
    const settle = () => { cells.forEach((cell, i) => light(cell, Number(text[i]))); el.classList.add('is-lit'); };
    if (before === text || still()) { settle(); return; }
    el.closest('.glance-orbit')?.classList.add('kpi-orbit-enter');
    // Flicker through random digits, then lock in left to right.
    const lockAt = i => 9 + i * 3;
    let tick = 0;
    const timer = setInterval(() => {
      if (!el.isConnected) { clearInterval(timer); return; }
      tick++;
      cells.forEach((cell, i) => light(cell, tick >= lockAt(i) ? Number(text[i]) : Math.floor(Math.random() * 10)));
      if (tick >= lockAt(cells.length - 1)) { clearInterval(timer); settle(); }
    }, 55);
  }

  function scan(root) {
    if (!(root instanceof Element)) return;
    const within = selector => {
      const found = new Set(root.querySelectorAll(selector));
      const own = root.closest(selector);
      if (own) found.add(own);
      return found;
    };
    within(TILE_LABEL).forEach(markIcon);
    within(TILE_DELTA).forEach(markDelta);
    within(TILE_VALUE).forEach(el => { markUnits(el); rollTile(el); });
    const heroes = new Set(root.querySelectorAll(HERO_VALUE));
    if (root.matches(HERO_VALUE)) heroes.add(root);
    heroes.forEach(renderHero);
  }

  const observer = new MutationObserver(records => {
    const roots = new Set();
    for (const record of records) {
      const target = record.type === 'characterData' ? record.target.parentElement : record.target;
      if (target) roots.add(target);
    }
    // Skip roots inside another root: the outer scan already covers them.
    roots.forEach(root => { if (![...roots].some(other => other !== root && other.contains(root))) scan(root); });
    observer.takeRecords();
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  scan(document.body);

  // ── Charts ─────────────────────────────────────────────────────────────
  if (typeof Chart === 'undefined') return;
  const color = Chart.helpers.color;
  const cssVar = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  // Charts that plot training over time: the latest bucket gets a highlight column and its total.
  const LATEST_SPOTLIGHT = new Set(['weeklyVolume', 'freq', 'hybridWeekly', 'crossfitFreq', 'effortTrend']);
  const CARTESIAN = new Set(['bar', 'line', 'scatter', 'bubble']);
  const compact = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });

  const chartName = chart => (chart.canvas?.id || '').replace(/Chart$/, '');
  const spotlight = chart => LATEST_SPOTLIGHT.has(chartName(chart)) && chart.config.options?.indexAxis !== 'y';

  // ── Palette ──
  // The shared app uses bright Material colors for muscle groups and series. Desktop swaps
  // them for muted, warm tones that sit with the scoreboard tiles: same hues, so a muscle
  // keeps its colour, but less saturation. Getters follow light/dark at render time, and
  // because MUSCLE_COLORS also colours pills and legends, those change with the charts.
  const PALETTE = {
    light: { chest: '#cf7a4c', back: '#5a8ec4', legs: '#62a083', shoulders: '#9481bf', arms: '#d2a04e', core: '#4d9ea2', rose: '#c46d77', sand: '#b48f6b', red: '#cf5f5a', other: '#a39b95' },
    dark: { chest: '#e39a6e', back: '#80abdc', legs: '#84bd9f', shoulders: '#b19fd8', arms: '#e2ba6f', core: '#70bbbe', rose: '#dd8f98', sand: '#cdab87', red: '#e8857f', other: '#b8b0aa' },
  };
  const MUSCLE_TONES = { Chest: 'chest', Back: 'back', Legs: 'legs', Shoulders: 'shoulders', Arms: 'arms', Core: 'core', Other: 'other' };
  const SERIES_TONES = ['chest', 'back', 'legs', 'shoulders', 'arms', 'core', 'rose', 'sand'];
  const tone = name => PALETTE[document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'][name];
  const toneGetter = name => ({ get: () => tone(name), enumerable: true, configurable: true });
  /* global MUSCLE_COLORS, CHART_COLORS -- top-level consts of app.js, shared across classic scripts */
  if (typeof MUSCLE_COLORS === 'object' && MUSCLE_COLORS) {
    Object.entries(MUSCLE_TONES).forEach(([group, name]) => Object.defineProperty(MUSCLE_COLORS, group, toneGetter(name)));
  }
  if (typeof CHART_COLORS === 'object' && Array.isArray(CHART_COLORS)) {
    SERIES_TONES.forEach((name, index) => Object.defineProperty(CHART_COLORS, index, toneGetter(name)));
  }
  // Charts also hard-code bright Material/Tailwind hexes (effort levels, heart rate, streams).
  // Each maps to the muted tone of the same hue, keeping any alpha suffix ('#2196f3cc').
  // Strava orange is not here: Strava-labelled elements keep the brand colour.
  const SOFTER = {};
  [[['#2196f3', '#3b82f6', '#2563eb', '#1d4ed8', '#60a5fa'], 'back'], [['#4caf50', '#16a34a', '#10b981'], 'legs'],
    [['#9c27b0', '#7c3aed', '#8b5cf6', '#a78bfa'], 'shoulders'], [['#f59e0b', '#eab308', '#ff9800'], 'arms'],
    [['#00bcd4', '#0ea5e9'], 'core'], [['#ef4444', '#dc2626', '#f44336', '#e53e3e'], 'red'],
    [['#9ca3af', '#94a3b8', '#8892b0', '#6b7280'], 'other'], [['#dd6b20', '#e85d04'], 'chest']]
    .forEach(([hexes, name]) => hexes.forEach(hex => { SOFTER[hex] = name; }));
  function soften(value) {
    if (Array.isArray(value)) return value.some(item => soften(item) !== item) ? value.map(soften) : value;
    if (typeof value !== 'string') return value;
    const match = value.match(/^(#[0-9a-f]{6})([0-9a-f]{2})?$/i);
    const name = match && SOFTER[match[1].toLowerCase()];
    return name ? tone(name) + (match[2] || '') : value;
  }
  const COLOR_KEYS = ['backgroundColor', 'borderColor', 'pointBackgroundColor', 'pointBorderColor', 'hoverBackgroundColor'];
  // A ranked list reads better in one hue that fades with rank than as a rainbow.
  const RANKED = new Set(['topEx']);
  const rankedFill = context => color(tone('chest')).alpha(Math.max(0.42, 1 - context.dataIndex * 0.065)).rgbString();

  function setMotion() { Chart.defaults.animation.duration = still() ? 0 : 750; }
  setMotion();
  reducedMotion.addEventListener('change', setMotion);
  Chart.defaults.animation.easing = 'easeOutQuart';
  // Bars and points grow in one after another, only on a chart's first draw.
  Chart.defaults.animation.delay = context => (context.type === 'data' && context.chart.$kpiIntro ? Math.min(context.dataIndex * 22, 420) : 0);

  Object.assign(Chart.defaults.plugins.tooltip, {
    backgroundColor: 'rgba(20, 22, 28, .94)',
    borderColor: 'rgba(255, 255, 255, .12)',
    borderWidth: 1,
    padding: { x: 12, y: 10 },
    cornerRadius: 10,
    caretSize: 5,
    boxPadding: 4,
    usePointStyle: true,
    titleMarginBottom: 6,
    titleFont: { size: 12, weight: '600' },
    bodyFont: { size: 12 },
  });

  // Scales are built before beforeUpdate runs, so they are styled once at init.
  // By then Chart.js has merged its defaults into each scale, so these are set
  // outright; upsertChart only changes min/max afterwards, so the finish persists.
  function polishScales(chart) {
    const options = chart.config.options;
    if (!options || !CARTESIAN.has(chart.config.type)) return;
    const scales = options.scales || (options.scales = {});
    scales.x ||= {};
    scales.y ||= {};
    const indexAxis = options.indexAxis === 'y' ? 'y' : 'x';
    for (const [id, scale] of Object.entries(scales)) {
      if (!scale || typeof scale !== 'object' || scale.type === 'radialLinear') continue;
      const axis = scale.axis || id[0];
      const categorical = axis === indexAxis && (!scale.type || scale.type === 'category');
      scale.grid ||= {};
      scale.border ||= {};
      scale.ticks ||= {};
      // Gridlines run along the value axis only, dashed; no axis lines or tick marks.
      if (categorical) scale.grid.display = false;
      scale.grid.drawTicks = false;
      scale.border.display = false;
      scale.border.dash = [3, 4];
      scale.ticks.padding = 8;
    }
    if (chart.config.type === 'line' && !options.interaction) options.interaction = { mode: 'index', intersect: false };
    if (spotlight(chart)) {
      const padding = options.layout?.padding;
      if (padding === undefined) options.layout = { ...options.layout, padding: { top: 18 } };
    }
  }

  // An area fill that fades to nothing at the baseline, in the series' own color.
  function fadedFill(base) {
    const parsed = color(base);
    if (!parsed.valid) return null;
    const top = parsed.clone().alpha(0.3).rgbString();
    const bottom = parsed.clone().alpha(0).rgbString();
    return context => {
      if (context.type !== 'dataset') return base;
      const area = context.chart.chartArea;
      if (!area) return base;
      const gradient = context.chart.ctx.createLinearGradient(0, area.top, 0, area.bottom);
      gradient.addColorStop(0, top);
      gradient.addColorStop(1, bottom);
      return gradient;
    };
  }

  // Datasets are replaced or mutated by every render, so they are styled before each update.
  function polishDatasets(chart) {
    const scales = chart.config.options?.scales || {};
    const stacked = Object.values(scales).some(scale => scale?.stacked);
    const ranked = RANKED.has(chartName(chart));
    const surface = cssVar('--surface') || '#fff';
    for (const dataset of chart.data.datasets) {
      const type = dataset.type || chart.config.type;
      COLOR_KEYS.forEach(key => { if (key in dataset) dataset[key] = soften(dataset[key]); });
      if (ranked && type === 'bar') dataset.backgroundColor = rankedFill;
      // Stacked segments and doughnut slices are parted by a hairline in the card's colour
      // (Chart.js draws white rings by default, which glare in dark mode).
      if (type === 'bar' && stacked && (dataset.$kpiHairline || !dataset.borderWidth) && chart.config.options?.indexAxis !== 'y') {
        dataset.$kpiHairline = true;
        dataset.borderColor = surface;
        dataset.borderWidth = { top: 1.5, right: 0, bottom: 0, left: 0 };
      }
      if (type === 'doughnut' || type === 'pie') {
        dataset.borderColor = surface;
        dataset.borderWidth ??= 2;
      }
      if (type === 'bar') {
        if (dataset.borderRadius == null || typeof dataset.borderRadius === 'number') {
          dataset.borderRadius = Math.max(dataset.borderRadius || 0, stacked ? 4 : 6);
        }
        dataset.maxBarThickness ??= 44;
      } else if (type === 'line') {
        dataset.pointHoverRadius ??= 5;
        dataset.pointHoverBorderWidth ??= 2;
        if (dataset.fill && typeof dataset.backgroundColor === 'string' && dataset.backgroundColor !== dataset.$kpiFadeBase) {
          const fill = fadedFill(dataset.backgroundColor);
          if (fill) { dataset.$kpiFadeBase = dataset.backgroundColor; dataset.backgroundColor = fill; }
        }
      }
    }
  }

  function latestBar(chart) {
    const count = chart.data.labels?.length || 0;
    if (count < 4) return null;
    const index = count - 1;
    let x = null, width = 0, top = Infinity, total = 0;
    chart.data.datasets.forEach((dataset, datasetIndex) => {
      if ((dataset.type || chart.config.type) !== 'bar' || !chart.isDatasetVisible(datasetIndex)) return;
      const bar = chart.getDatasetMeta(datasetIndex).data[index];
      if (!bar) return;
      const props = bar.getProps(['x', 'y', 'width']);
      x = props.x; width = props.width;
      const value = Number(dataset.data[index]);
      if (Number.isFinite(value) && value > 0) { total += value; top = Math.min(top, props.y); }
    });
    return x == null ? null : { x, width, top, total };
  }

  function drawLatestColumn(chart) {
    if (!spotlight(chart)) return;
    const latest = latestBar(chart);
    if (!latest) return;
    const { ctx, chartArea: area } = chart;
    const pad = Math.max(4, latest.width * 0.3);
    ctx.save();
    ctx.fillStyle = color(cssVar('--accent') || '#dd6b20').alpha(0.09).rgbString();
    ctx.beginPath();
    ctx.roundRect(latest.x - latest.width / 2 - pad, area.top - 14, latest.width + pad * 2, area.bottom - area.top + 14, 8);
    ctx.fill();
    ctx.restore();
  }

  function drawLatestTotal(chart) {
    if (!spotlight(chart)) return;
    const latest = latestBar(chart);
    if (!latest || !latest.total || !Number.isFinite(latest.top)) return;
    const { ctx } = chart;
    ctx.save();
    ctx.font = `600 11px ${Chart.defaults.font.family}`;
    ctx.fillStyle = cssVar('--text') || '#111';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(compact.format(latest.total), latest.x, latest.top - 4);
    ctx.restore();
  }

  function drawCrosshair(chart) {
    // Period vs Period draws its own crosshair (bbCrosshair in app.js).
    if (chart.config.type !== 'line' || chart.options.plugins?.bbCrosshair?.enabled) return;
    const active = chart.tooltip?.getActiveElements?.() || [];
    if (!active.length) return;
    const { ctx, chartArea: area } = chart;
    const x = active[0].element.x;
    ctx.save();
    ctx.strokeStyle = color(cssVar('--muted') || '#888').alpha(0.55).rgbString();
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(x, area.top);
    ctx.lineTo(x, area.bottom);
    ctx.stroke();
    ctx.restore();
  }

  Chart.register({
    id: 'barbellisticsFinish',
    beforeInit(chart) { chart.$kpiIntro = true; polishScales(chart); },
    beforeUpdate(chart) { polishDatasets(chart); },
    afterUpdate(chart) { chart.$kpiIntro = false; },
    beforeDatasetsDraw(chart) { drawLatestColumn(chart); },
    afterDatasetsDraw(chart) { drawLatestTotal(chart); drawCrosshair(chart); },
  });
})();
