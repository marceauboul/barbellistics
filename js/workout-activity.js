// On-demand workout recordings, separate from canonical totals/source priorities.
// Both editions share the view/cache; desktop HTTPS stays behind its narrow bridge.
(() => {
  const model = window.BarbellisticsActivityData;
  const memory = new Map(), pending = new Map(), failures = new Map();
  const seriesKeys = ['time', 'heartrate', 'velocity_smooth', 'altitude', 'watts', 'cadence', 'moving'];
  const summaryKeys = ['elapsed_time', 'moving_time', 'distance', 'average_heartrate', 'max_heartrate', 'calories', 'average_speed', 'max_speed', 'total_elevation_gain', 'average_watts', 'max_watts', 'weighted_average_watts', 'average_cadence', 'kilojoules'];
  // Route streams are requested by the desktop app only (see desktop/strava-details.cjs).
  const routeKeys = ['latlng', 'distance'];
  let database, queue = Promise.resolve(), timer, current, chart, routeLink = null, currentWorkout = null;
  const zoneColors = ['#94a3b8','#3b82f6','#10b981','#f59e0b','#ef4444'];
  const esc = value => escapeHtml(String(value));
  const seconds = value => { const rounded = Math.round(value); return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, '0')}`; };
  function scope() {
    if (_usingSampleData) return null;
    return _local ? 'local' : _sbSession?.user?.id ? `user:${_sbSession.user.id}` : null;
  }
  function storageKey() { return `barbellistics-strava-budget:${_local ? 'local' : STRAVA_CLIENT_ID}`; }
  function budgetState() { try { return JSON.parse(localStorage.getItem(storageKey()) || '{}'); } catch { return {}; } }
  function saveBudget(value) { try { localStorage.setItem(storageKey(), JSON.stringify(value)); } catch {} }
  function observeResponse(response) {
    saveBudget({ ...budgetState(), ...model.rateBudget(response.headers, response.status) });
  }
  function reserveRead() {
    const now = Date.now(), state = budgetState();
    const until = Math.max(state.readUntil || 0, state.detailsUntil || 0);
    if (until > now) throw new Error(`Strava API budget paused until ${new Date(until).toLocaleString()}. Saved details remain available.`);
    const quarter = Math.floor(now / 900000), day = Math.floor(now / 86400000);
    const quarterCount = state.quarter === quarter ? state.quarterCount || 0 : 0;
    const dayCount = state.day === day ? state.dayCount || 0 : 0;
    if (quarterCount >= 20 || dayCount >= 100) throw new Error('Strava detail request budget reached. Wait for the next limit window; saved details remain available.');
    saveBudget({ ...state, quarter, day, quarterCount:quarterCount + 1, dayCount:dayCount + 1 });
  }
  function db() {
    if (!database) database = new Promise(resolve => {
      if (!window.indexedDB) { resolve(null); return; }
      const request = indexedDB.open('barbellistics-activity-details', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('details', { keyPath:'key' }).createIndex('savedAt', 'savedAt');
      request.onsuccess = () => resolve(request.result);
      request.onerror = request.onblocked = () => resolve(null);
    });
    return database;
  }
  async function cached(key) {
    if (memory.has(key)) return memory.get(key);
    const database = await db();
    if (!database) return null;
    return new Promise(resolve => {
      try {
        const request = database.transaction('details').objectStore('details').get(key);
        request.onsuccess = () => { const value = request.result?.version === 1 ? request.result : null; if (value) memory.set(key, value); resolve(value); };
        request.onerror = () => resolve(null);
      } catch { resolve(null); }
    });
  }
  async function remember(key, value) {
    const entry = { key, version:1, savedAt:Date.now(), value };
    memory.set(key, entry);
    if (memory.size > 200) memory.delete(memory.keys().next().value);
    const database = await db();
    if (!database) return entry;
    await new Promise(resolve => {
      try {
        const tx = database.transaction('details', 'readwrite'), store = tx.objectStore('details');
        store.put(entry);
        const count = store.count();
        count.onsuccess = () => {
          let remaining = count.result - 200;
          if (remaining <= 0) return;
          const cursor = store.index('savedAt').openCursor();
          cursor.onsuccess = () => { if (cursor.result && remaining-- > 0) { cursor.result.delete(); cursor.result.continue(); } };
        };
        tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
      } catch { resolve(); }
    });
    return entry;
  }
  function sanitize(kind, value, id) {
    if (!value || typeof value !== 'object') throw new Error('Strava returned unreadable workout details.');
    if (kind === 'streams') {
      const result = {};
      for (const key of seriesKeys) {
        if (!value[key]) continue;
        if (!Array.isArray(value[key].data) || value[key].data.length > 200000) throw new Error('This recording is too large or could not be read.');
        result[key] = { data:value[key].data.map(v => typeof v === 'boolean' && key === 'moving' ? v : typeof v === 'number' && Number.isFinite(v) ? v : null) };
      }
      for (const key of routeKeys) {
        if (!value[key]) continue;
        if (!Array.isArray(value[key].data) || value[key].data.length > 200000) throw new Error('This recording is too large or could not be read.');
        result[key] = { data:key === 'latlng'
          ? value[key].data.map(p => Array.isArray(p) && p.length === 2 && p.every(v => typeof v === 'number' && Number.isFinite(v)) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180 ? [p[0], p[1]] : null)
          : value[key].data.map(v => typeof v === 'number' && Number.isFinite(v) ? v : null) };
      }
      if (value.route_requested === true) result.route_requested = true;
      return result;
    }
    if (String(value.id) !== String(id)) throw new Error('Strava returned a different workout.');
    const result = { id, device_name:String(value.device_name || '').slice(0,150), sport_type:String(value.sport_type || value.type || '').slice(0,100) };
    for (const key of summaryKeys) if (typeof value[key] === 'number' && Number.isFinite(value[key]) && value[key] >= 0) result[key] = value[key];
    if (typeof value.polyline === 'string' && value.polyline.length <= 2000000 && /^[\x3f-\x7e]*$/.test(value.polyline)) result.polyline = value.polyline;
    for (const key of ['splits_metric', 'laps']) result[key] = (Array.isArray(value[key]) ? value[key] : []).slice(0,2000).map(row => {
      const item = {};
      for (const field of ['distance','elapsed_time','moving_time','average_speed','average_heartrate','max_heartrate','elevation_difference']) if (typeof row[field] === 'number' && Number.isFinite(row[field])) item[field] = row[field];
      return item;
    });
    return result;
  }
  async function fetchDetails(id, kind, owner) {
    if (scope() !== owner) throw new Error('Return to your connected account to load this recording.');
    if (_local) return _local.getActivityDetails(id, kind);
    if (!_creds.strava) throw new Error('Connect Strava in Settings to load this recording.');
    const token = await getValidStravaToken();
    if (!token) throw new Error('Reconnect Strava in Settings to load this recording.');
    reserveRead();
    const suffix = kind === 'streams' ? `/streams?keys=${seriesKeys.join(',')}&key_by_type=true` : '';
    const response = await fetch(`${STRAVA_API}/activities/${id}${suffix}`, {
      headers:{ Authorization:`Bearer ${token}` }, signal:AbortSignal.timeout(30000), cache:'no-store'
    });
    observeResponse(response);
    if (response.status === 404 && kind === 'streams') return {};
    if (response.status === 429) throw new Error('Strava rate limit reached. Requests are paused until the limit resets; saved details remain available.');
    if ([401,403].includes(response.status)) throw new Error('Strava denied access. Check activity and heart-rate sharing permissions, then reconnect if needed.');
    if (!response.ok) throw new Error(`Strava could not load this recording (HTTP ${response.status}). Try again later.`);
    const reader = response.body.getReader(), chunks = []; let length = 0;
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      length += chunk.value.byteLength;
      if (length > 8 * 1024 * 1024) { await reader.cancel(); throw new Error('This recording is too large to display.'); }
      chunks.push(chunk.value);
    }
    const bytes = new Uint8Array(length); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    try { return JSON.parse(new TextDecoder().decode(bytes)); }
    catch { throw new Error('Strava returned an unreadable recording.'); }
  }
  async function load(id, kind, owner, active, refresh = false) {
    const key = `${owner}:${id}:${kind}`;
    const saved = await cached(key);
    if (saved && !refresh) return saved;
    if (saved && Date.now() - saved.savedAt < 60000) throw new Error('This recording was just loaded. Wait a minute before refreshing.');
    if (pending.has(key)) return pending.get(key);
    if (failures.get(key)?.until > Date.now()) throw new Error(failures.get(key).message);
    const perform = async () => {
      if (!active()) throw new DOMException('Workout changed', 'AbortError');
      // Another tab may have fetched this while we waited for the shared lock.
      const shared = await cached(key);
      if (shared && !refresh) return shared;
      if (shared && Date.now() - shared.savedAt < 60000) throw new Error('This recording was just loaded. Wait a minute before refreshing.');
      const raw = await fetchDetails(id, kind, owner);
      if (scope() !== owner) throw new DOMException('Account changed', 'AbortError');
      return remember(key, sanitize(kind, raw, id));
    };
    const job = queue.catch(() => {}).then(() => navigator.locks
      ? navigator.locks.request('barbellistics-strava-details', perform) : perform());
    pending.set(key, job); queue = job;
    try { return await job; }
    catch (error) { if (error.name !== 'AbortError') failures.set(key, { until:Date.now() + 60000, message:error.message }); throw error; }
    finally { pending.delete(key); }
  }
  function section(w) {
    if (!/^\d{1,20}$/.test(String(w.stravaId || ''))) {
      if (!w.garminId) return '';
      const timeline = '<p class="wd-recording-note">Garmin summary imported. A heart-rate timeline needs the individual readings; connect and sync the same recording through Strava to display it here.</p>';
      if (!_local?.getGarminRoute || !/^\d{1,20}$/.test(String(w.garminId)) || !mayHaveGps(w)) return `<section class="wd-section wd-recording"><h3>Heart-rate recording</h3>${timeline}</section>`;
      return `<section class="wd-section wd-recording" id="wd-recording" data-garmin-only><div class="wd-recording-heading"><div><h3>Workout recording</h3><p class="wd-recording-note">Garmin · route read once from the original file</p></div><span class="wd-recording-source">GARMIN</span></div><p class="wd-recording-status" role="status" aria-live="polite">Loading saved route…</p><div data-recording-map></div>${timeline}</section>`;
    }
    return `<section class="wd-section wd-recording" id="wd-recording"><div class="wd-recording-heading"><div><h3>Workout recording</h3><p class="wd-recording-note">Strava${w.garminId ? ' · linked Garmin activity' : ''} · readings over elapsed time</p></div><span class="wd-recording-source">STRAVA</span></div><p class="wd-recording-status" role="status" aria-live="polite">Loading saved recording…</p><div data-recording-map></div><div data-recording-chart></div><div data-recording-zones></div><div data-recording-summary></div></section>`;
  }
  function stop() {
    clearTimeout(timer); current = null; routeLink = null;
    if (chart) { chart.destroy(); chart = null; }
  }
  function draw(root, data, key) {
    if (chart) { chart.destroy(); chart = null; }
    const labels = { heartrate:['Heart rate','bpm','#ef4444'], velocity_smooth:['Speed','km/h','#3b82f6'], altitude:['Elevation','m','#10b981'], watts:['Power','W','#eab308'], cadence:['Cadence','rpm','#a78bfa'] };
    const [label, unit, color] = labels[key];
    const points = model.chartPoints(data, key).map(point => ({ ...point, y:point.y == null ? null : key === 'velocity_smooth' ? point.y * 3.6 : point.y }));
    const styles = getComputedStyle(document.documentElement);
    const maxHr = Number(root.querySelector('[data-recording-zones] input')?.value);
    const useZones = !!_local && key === 'heartrate' && Number.isFinite(maxHr) && maxHr >= 80 && maxHr <= 240;
    // Color is tied to the y-axis, so a line crossing a boundary changes color
    // at the actual boundary instead of assigning an entire interval to one zone.
    const zoneGradient = context => {
      const { chart: instance } = context;
      if (!instance.chartArea || !instance.scales.y) return color;
      const { top, bottom } = instance.chartArea;
      const gradient = instance.ctx.createLinearGradient(0, top, 0, bottom);
      gradient.addColorStop(0, zoneColors[4]);
      [.9, .8, .7, .6].forEach((fraction, index) => {
        const position = Math.max(0, Math.min(1, (instance.scales.y.getPixelForValue(maxHr * fraction) - top) / (bottom - top)));
        gradient.addColorStop(position, zoneColors[4 - index]);
        gradient.addColorStop(position, zoneColors[3 - index]);
      });
      gradient.addColorStop(1, zoneColors[0]);
      return gradient;
    };
    chart = new Chart(root.querySelector('canvas'), {
      type:'line', data:{ datasets:[{ label:`${label} (${unit})`, data:points, borderColor:useZones ? zoneGradient : color, backgroundColor:color + '18', fill:!useZones, borderWidth:useZones ? 2.5 : 2, pointRadius:0, pointHitRadius:16, tension:0, spanGaps:false }] },
      options:{ responsive:true, maintainAspectRatio:false, animation:false, parsing:false, normalized:true,
        interaction:{ mode:'nearest', axis:'x', intersect:false },
        onHover:(event, elements) => { if (!routeLink) return; if (elements.length) routeLink.show(points[elements[0].index].x * 60); else routeLink.hide(); },
        plugins:{ legend:{ display:false }, tooltip:{ callbacks:{ title:items => `${seconds(items[0].parsed.x * 60)} elapsed`, label:item => `${Math.round(item.parsed.y * 10) / 10} ${unit}` } } },
        scales:{ x:{ type:'linear', title:{ display:true, text:'Elapsed minutes' }, ticks:{ maxTicksLimit:7, color:styles.getPropertyValue('--muted') }, grid:{ display:false } },
          y:{ title:{ display:true, text:unit }, ticks:{ color:styles.getPropertyValue('--muted') }, grid:{ color:styles.getPropertyValue('--border') } } }
      }
    });
  }
  function zoneView(root, data, owner) {
    const container = root.querySelector('[data-recording-zones]');
    if (!data.series.heartrate?.some(value => value != null)) return;
    let savedMax = '';
    try { savedMax = localStorage.getItem(`barbellistics-max-hr:${owner}`) || ''; } catch {}
    container.innerHTML = `<div class="wd-zone-heading"><h4>Time in heart-rate zones</h4><label>Max HR <input type="number" min="80" max="240" step="1" inputmode="numeric" placeholder="bpm" aria-label="Your maximum heart rate" value="${/^\d{2,3}$/.test(savedMax) ? savedMax : ''}"></label></div><p class="wd-recording-note">Estimates from your entered maximum HR. ${_local ? 'The graph uses these zone colors. ' : ''}Garmin may use different thresholds. We never use this workout’s peak as your maximum.</p><div data-zone-bars></div>`;
    const input = container.querySelector('input');
    const render = () => {
      const maxHr = Number(input.value), result = model.zones(data, maxHr);
      const bars = container.querySelector('[data-zone-bars]');
      if (!result) { bars.innerHTML = '<p class="wd-recording-note">Enter your known maximum HR (80–240 bpm) to calculate zones.</p>'; return; }
      try { localStorage.setItem(`barbellistics-max-hr:${owner}`, String(maxHr)); } catch {}
      bars.innerHTML = result.seconds.map((duration, i) => {
        const percent = result.covered ? duration / result.covered * 100 : 0;
        const range = i === 0 ? `<${Math.ceil(result.bounds[0])}` : i === 4 ? `≥${Math.ceil(result.bounds[3])}` : `${Math.ceil(result.bounds[i-1])}–${Math.ceil(result.bounds[i])-1}`;
        return `<div class="wd-zone-row"><span>Z${i+1} <small>${esc(range)} bpm</small></span><div class="wd-zone-track"><div style="width:${percent}%;background:${zoneColors[i]}"></div></div><span>${seconds(duration)} <small>${Math.round(percent)}%</small></span></div>`;
      }).join('') + `<p class="wd-recording-note">${seconds(result.covered)} of valid HR intervals. Missing readings and gaps over 30 seconds are excluded.</p>`;
    };
    input.addEventListener('input', () => {
      render();
      if (_local && root.querySelector('[data-series="heartrate"]')?.classList.contains('selected')) draw(root, data, 'heartrate');
    });
    render();
  }
  const nearestIndex = (values, target, of = v => v) => {
    let low = 0, high = values.length - 1;
    while (low < high) { const mid = (low + high) >> 1; if (of(values[mid]) < target) low = mid + 1; else high = mid; }
    return low > 0 && Math.abs(of(values[low - 1]) - target) < Math.abs(of(values[low]) - target) ? low - 1 : low;
  };
  const clock = s => { const t = Math.round(s), h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), r = t % 60; return h ? `${h}:${String(m).padStart(2,'0')}:${String(r).padStart(2,'0')}` : `${m}:${String(r).padStart(2,'0')}`; };
  function chartFocus(seconds) {
    if (!chart) return;
    const points = chart.data.datasets[0].data;
    if (!points.length) return;
    const index = nearestIndex(points, seconds / 60, p => p.x);
    if (points[index]?.y == null) return;
    const active = [{ datasetIndex:0, index }];
    chart.setActiveElements(active);
    chart.tooltip.setActiveElements(active, { x:0, y:0 });
    chart.update('none');
  }
  function chartBlur() { if (!chart) return; chart.setActiveElements([]); chart.tooltip.setActiveElements([], { x:0, y:0 }); chart.update('none'); }
  // The route, coloured by pace, heart rate or elevation; hovering it moves the chart and back.
  function routeView(root, data, { source = '', fallback = true } = {}) {
    const container = root.querySelector('[data-recording-map]'), route = window.BarbellisticsWorkoutRoute;
    routeLink = null;
    if (!container || !route) return;
    const fromStream = !!data.latlng?.some(Boolean);
    const points = fromStream ? data.latlng : route.decode(currentWorkout?.stravaData?.summary_polyline);
    if (points.filter(Boolean).length < 2) {
      container.replaceChildren();
      // Strava has no GPS for it: a Garmin recording of the same workout (or one around it) may.
      const owner = scope(), marker = current, w = currentWorkout;
      if (fallback && w) garminRouteView(root, w, () => current === marker && root.isConnected && scope() === owner && currentWorkout === w);
      return;
    }
    const type = currentWorkout?.stravaType || currentWorkout?.stravaData?.sport_type || '';
    const pace = /Run|Walk|Hike/.test(type);
    const has = key => fromStream && data.series[key]?.some(v => v != null);
    const modes = [has('velocity_smooth') && ['velocity_smooth', pace ? 'Pace' : 'Speed'], has('heartrate') && ['heartrate', 'Heart rate'], has('altitude') && ['altitude', 'Elevation'], ['none', 'Route only']].filter(Boolean);
    const format = (key, v) => key === 'velocity_smooth' ? (pace ? `${clock(1000 / v)} /km` : `${(v * 3.6).toFixed(1)} km/h`) : key === 'heartrate' ? `${Math.round(v)} bpm` : `${Math.round(v)} m`;
    const total = data.distance ? Math.max(0, ...data.distance.filter(v => v != null)) : 0;
    const step = total <= 25000 ? 1000 : total <= 100000 ? 5000 : 10000;
    const marks = route.distanceMarks(data.distance, step).map(m => ({ track:0, index:m.index, label:m.value / 1000 }));
    container.innerHTML = `<div class="wd-route"><div class="wd-route-head"><span class="wd-route-title">Route${fromStream ? '' : ' overview'}${source ? ` · ${esc(source)}` : ''}</span>${modes.length > 1 ? `<div class="wd-recording-tabs" role="group" aria-label="Colour the route by">${modes.map(([key, label], i) => `<button type="button" class="btn-outline${i === 0 ? ' selected' : ''}" data-route-mode="${key}" aria-pressed="${i === 0}">${label}</button>`).join('')}</div>` : ''}</div><div class="wd-route-canvas"></div><div class="wd-route-legend"></div><p class="wd-route-tip" aria-live="polite"></p></div>`;
    const canvas = container.querySelector('.wd-route-canvas'), legend = container.querySelector('.wd-route-legend'), tip = container.querySelector('.wd-route-tip');
    let map = null;
    const describe = i => [data.time[i] != null ? `${clock(data.time[i])} elapsed` : '', data.distance?.[i] != null ? `${(data.distance[i] / 1000).toFixed(2)} km` : '',
      ...['heartrate', 'velocity_smooth', 'altitude'].filter(k => data.series[k]?.[i] != null).map(k => format(k, data.series[k][i]))].filter(Boolean).join(' · ');
    const place = i => {
      const cursor = canvas.querySelector('.route-cursor'), point = points[i];
      if (!cursor || !point) return;
      const [x, y] = map.view.project(point);
      cursor.setAttribute('cx', x.toFixed(1)); cursor.setAttribute('cy', y.toFixed(1)); cursor.hidden = false;
      tip.textContent = fromStream ? describe(i) : '';
    };
    const hide = () => { const cursor = canvas.querySelector('.route-cursor'); if (cursor) cursor.hidden = true; tip.textContent = ''; };
    const render = mode => {
      const values = mode === 'none' ? null : data.series[mode];
      map = route.svg([{ points, values, color:getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#2563eb' }], { width:720, height:380, marks, label:`Route map of ${currentWorkout?.dayName || currentWorkout?.name || 'this workout'}` });
      if (!map) { container.replaceChildren(); return; }
      canvas.innerHTML = map.html;
      const scale = values && route.colorScale(values);
      legend.innerHTML = scale ? `<span>${mode === 'velocity_smooth' ? (pace ? 'Slower' : 'Slower') : 'Lower'} · ${esc(format(mode, scale.low))}</span><span class="wd-route-gradient" style="background:linear-gradient(90deg,${route.PALETTE.join(',')})"></span><span>${esc(format(mode, scale.high))} · ${mode === 'velocity_smooth' ? 'Faster' : 'Higher'}</span>` : '';
      const svg = canvas.querySelector('svg');
      svg.addEventListener('pointermove', event => {
        const matrix = svg.getScreenCTM();
        if (!matrix) return;
        const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
        const near = route.nearest(map.kept, point.x, point.y);
        if (!near || near.distance > 28) { hide(); chartBlur(); return; }
        place(near.i);
        if (fromStream && data.time[near.i] != null) chartFocus(data.time[near.i]);
      });
      svg.addEventListener('pointerleave', () => { hide(); chartBlur(); });
    };
    container.querySelectorAll('[data-route-mode]').forEach(button => button.addEventListener('click', () => {
      container.querySelectorAll('[data-route-mode]').forEach(item => { item.classList.toggle('selected', item === button); item.setAttribute('aria-pressed', String(item === button)); });
      render(button.dataset.routeMode);
    }));
    let mode = modes[0][0];
    render(mode);
    container.querySelectorAll('[data-route-mode]').forEach(button => button.addEventListener('click', () => { mode = button.dataset.routeMode; }));
    const stopListening = route.onStreetMap(() => { if (!container.isConnected || !canvas.isConnected) { stopListening(); return; } render(mode); });
    if (fromStream) routeLink = { show:seconds => place(nearestIndex(data.time, seconds)), hide };
  }
  function recordingView(root, entry, owner) {
    const data = model.recording(entry.value), container = root.querySelector('[data-recording-chart]');
    if (chart) { chart.destroy(); chart = null; }
    root.querySelector('[data-recording-zones]').replaceChildren();
    const available = Object.keys(data.series).filter(key => data.series[key].some(value => value != null));
    const labels = { heartrate:'Heart rate', velocity_smooth:'Speed', altitude:'Elevation', watts:'Power', cadence:'Cadence' };
    if (!available.length) {
      container.innerHTML = '<p class="wd-recording-empty">No sample recording was supplied by Strava. Summary stats remain available. Check that the original workout recorded HR and that sharing is enabled.</p>';
    } else {
      container.innerHTML = `<div class="wd-recording-tabs" role="group" aria-label="Recording chart">${available.map((key,i) => `<button type="button" class="btn-outline${i === 0 ? ' selected' : ''}" data-series="${key}" aria-pressed="${i === 0}">${labels[key]}</button>`).join('')}</div><div class="wd-recording-canvas"><canvas role="img" aria-label="Workout readings over elapsed time"></canvas></div>`;
      container.querySelectorAll('[data-series]').forEach(button => button.addEventListener('click', () => {
        container.querySelectorAll('[data-series]').forEach(item => { item.classList.toggle('selected', item === button); item.setAttribute('aria-pressed', String(item === button)); });
        draw(root, data, button.dataset.series);
      }));
      zoneView(root, data, owner); draw(root, data, available[0]);
    }
    routeView(root, data);
    root.querySelector('.wd-recording-status').textContent = `Saved recording · ${new Date(entry.savedAt).toLocaleString()} · reopening uses no API requests`;
    const refresh = document.createElement('button'); refresh.type = 'button'; refresh.className = 'btn-outline wd-recording-refresh'; refresh.textContent = 'Refresh recording';
    refresh.addEventListener('click', async () => {
      const marker = current, active = () => current === marker && root.isConnected && scope() === owner;
      refresh.disabled = true;
      try {
        const updated = await load(root.dataset.activityId, 'streams', owner, active, true);
        if (active()) recordingView(root, updated, owner);
      } catch (error) { if (active()) root.querySelector('.wd-recording-status').textContent = `${error.message} Your saved recording is still displayed.`; }
      finally { if (active()) refresh.disabled = false; }
    });
    container.append(refresh);
  }
  function summaryView(container, value) {
    const stats = [
      ['average_heartrate','Avg HR','bpm'], ['max_heartrate','Peak HR','bpm'], ['moving_time','Moving time','time'],
      ['elapsed_time','Elapsed time','time'], ['calories','Calories','kcal'], ['average_watts','Avg power','W'],
      ['weighted_average_watts','Weighted power','W'], ['kilojoules','Work','kJ']
    ].filter(([key]) => typeof value[key] === 'number');
    container.innerHTML = `<h4>Strava activity details${value.device_name ? ` · ${esc(value.device_name)}` : ''}</h4><div class="wd-recording-stats">${stats.map(([key,label,unit]) => `<div><span>${label}</span><strong>${unit === 'time' ? seconds(value[key]) : Math.round(value[key]).toLocaleString()}${unit === 'time' ? '' : ` <small>${unit}</small>`}</strong></div>`).join('')}</div>`;
    for (const [key,label] of [['splits_metric','Kilometre splits'],['laps','Recorded laps']]) {
      if (!value[key]?.length) continue;
      container.insertAdjacentHTML('beforeend', `<details class="wd-recording-splits"><summary>${label} (${value[key].length})</summary><div class="ex-table-wrap"><table class="ex-table"><thead><tr><th>#</th><th>Distance</th><th>Moving time</th><th>Pace</th><th>Avg HR</th></tr></thead><tbody>${value[key].map((row,i) => `<tr><td>${i+1}</td><td>${row.distance == null ? '—' : fmtDistance(row.distance)}</td><td>${row.moving_time == null ? '—' : seconds(row.moving_time)}</td><td>${row.average_speed > 0 ? fmtPace(row.average_speed) : '—'}</td><td>${row.average_heartrate > 0 ? Math.round(row.average_heartrate) + ' bpm' : '—'}</td></tr>`).join('')}</tbody></table></div></details>`);
    }
    if (!value.splits_metric?.length && !value.laps?.length) container.insertAdjacentHTML('beforeend','<p class="wd-recording-note">No splits or laps were supplied for this activity.</p>');
  }
  async function mount(w) {
    stop();
    currentWorkout = w;
    const root = document.getElementById('wd-recording'), owner = scope();
    if (!root) return;
    const marker = {}; current = marker;
    const active = () => current === marker && root.isConnected && scope() === owner;
    const status = root.querySelector('.wd-recording-status'), summary = root.querySelector('[data-recording-summary]');
    if (!owner) { status.textContent = 'Sample activity: connect your own Strava account to load recorded readings.'; return; }
    if (root.hasAttribute('data-garmin-only')) {
      garminRouteView(root, w, active).then(shown => {
        if (active()) status.textContent = shown ? 'Route from your Garmin recording · saved on this computer, reopening uses no requests' : '';
      });
      return;
    }
    const id = String(w.stravaId);
    root.dataset.activityId = id;
    const extra = document.createElement('button'); extra.type = 'button'; extra.className = 'btn-outline wd-recording-load'; extra.textContent = 'Load splits & extra stats'; summary.append(extra);
    const loadSummary = async () => {
      extra.disabled = true; extra.textContent = 'Loading activity details…';
      try { const entry = await load(id, 'summary', owner, active); if (active()) summaryView(summary, entry.value); }
      catch (error) { if (active()) { extra.disabled = false; extra.textContent = 'Try loading extra stats again'; let note = summary.querySelector('[role="status"]'); if (!note) { note = document.createElement('p'); note.className = 'wd-recording-note'; note.setAttribute('role','status'); summary.append(note); } note.textContent = error.message; } }
    };
    extra.addEventListener('click', loadSummary);
    const previousSummary = await cached(`${owner}:${id}:summary`);
    if (!active()) return;
    if (previousSummary) summaryView(summary, previousSummary.value);
    const previous = await cached(`${owner}:${id}:streams`);
    if (!active()) return;
    if (previous) {
      recordingView(root, previous, owner);
      // Recordings saved before routes were kept are refreshed once to add the GPS route.
      if (_local && !previous.value.route_requested && Date.now() - previous.savedAt > 60000) timer = setTimeout(async () => {
        try { const entry = await load(id, 'streams', owner, active, true); if (active()) recordingView(root, entry, owner); }
        catch (error) { if (active() && error.name !== 'AbortError') console.warn('Could not add the route to this saved recording:', error.message); }
      }, 500);
      return;
    }
    status.textContent = 'Loading recording from Strava…';
    // Fast prev/next browsing does not spend requests on fleeting workouts.
    timer = setTimeout(async () => {
      try { const entry = await load(id, 'streams', owner, active); if (active()) recordingView(root, entry, owner); }
      catch (error) {
        if (!active() || error.name === 'AbortError') return;
        status.textContent = error.message;
        const retry = document.createElement('button'); retry.type = 'button'; retry.className = 'btn-outline'; retry.textContent = 'Try again';
        retry.addEventListener('click', () => mount(w)); root.querySelector('[data-recording-chart]').replaceChildren(retry);
      }
    }, 500);
  }
  // A workout's GPS route without any network request: the saved recording first,
  // then a saved full polyline, then the overview polyline kept at sync.
  async function savedRoute(w) {
    const owner = scope(), id = String(w?.stravaId ?? '');
    const route = window.BarbellisticsWorkoutRoute;
    if (owner && /^\d{1,20}$/.test(id)) {
      const streams = await cached(`${owner}:${id}:streams`);
      const points = streams?.value?.latlng?.data;
      if (Array.isArray(points) && points.filter(Boolean).length > 1) return points;
      const summary = await cached(`${owner}:${id}:summary`);
      if (summary?.value?.polyline && route) return route.decode(summary.value.polyline);
    }
    const overview = w?.stravaData?.summary_polyline || w?.summary_polyline;
    return overview && route ? route.decode(overview) : null;
  }
  // A Garmin activity's GPS track with times (Unix seconds), read once from its original file
  // by the desktop app and kept with the other saved recordings. { fetch:false } never asks Garmin.
  function sanitizeTimedRoute(value) {
    const time = value?.time?.data, points = value?.latlng?.data;
    if (!Array.isArray(time) || !Array.isArray(points) || time.length !== points.length || points.length > 200000) throw new Error('Garmin returned an unreadable route.');
    const valid = (t, p) => typeof t === 'number' && Number.isFinite(t) && Array.isArray(p) && p.length === 2
      && p.every(v => typeof v === 'number' && Number.isFinite(v)) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;
    const result = { time:{ data:[] }, latlng:{ data:[] }, route_requested:true };
    time.forEach((t, i) => { if (valid(t, points[i])) { result.time.data.push(t); result.latlng.data.push([points[i][0], points[i][1]]); } });
    return result;
  }
  // Garmin recordings that can supply this workout's GPS: its own Garmin copy first, then
  // any Garmin activity whose time span covers it (a multisport activity around a leg),
  // shortest first.
  const startSeconds = w => new Date(w?.date ?? w?.start_date).getTime() / 1000;
  const elapsedOf = w => [w?.stravaData?.elapsed_time, w?.elapsedTime, w?.duration, w?.movingTime].find(v => typeof v === 'number' && Number.isFinite(v) && v > 0) || 0;
  // Indoor and gym sessions never have GPS: no point asking Garmin for their file.
  const INDOOR = /virtual|indoor|treadmill|trainer|lap_swimming|strength|weight ?training|yoga|pilates|hiit|high ?intensity|crossfit|breathwork|fitness_equipment|elliptical|stair/i;
  const mayHaveGps = w => !w?.stravaData?.trainer && !INDOOR.test([w?.stravaData?.sport_type, w?.stravaData?.type, w?.stravaType, w?.garminType, w?.stravaData?.garminType].filter(Boolean).join(' '));
  function garminCandidates(w) {
    if (!_local?.getGarminRoute || typeof allWorkouts === 'undefined' || !mayHaveGps(w)) return [];
    const own = /^\d{1,20}$/.test(String(w?.garminId ?? '')) ? [w] : [];
    const from = startSeconds(w), to = from + elapsedOf(w);
    if (!Number.isFinite(from)) return own;
    const covering = allWorkouts.filter(other => other !== w && /^\d{1,20}$/.test(String(other?.garminId ?? '')) && String(other.garminId) !== String(w?.garminId)
      && startSeconds(other) <= from + 120 && startSeconds(other) + elapsedOf(other) >= to - 120)
      .sort((a, b) => elapsedOf(a) - elapsedOf(b));
    return [...own, ...covering];
  }
  const haversine = (a, b) => {
    const rad = Math.PI / 180, dLat = (b[0] - a[0]) * rad, dLon = (b[1] - a[1]) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLon / 2) ** 2;
    return 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
  };
  // The part of a timed Garmin route inside this workout, as route-view data (elapsed seconds
  // from the workout's start, distance along the track). A workout's own copy is used whole.
  function garminRouteData(timed, w, own) {
    const start = startSeconds(w), end = start + elapsedOf(w);
    const latlng = [], time = [], distance = [];
    let total = 0;
    timed.time.data.forEach((t, i) => {
      if (!own && (t < start - 1 || t > end + 1)) return;
      const point = timed.latlng.data[i];
      if (latlng.length) total += haversine(latlng[latlng.length - 1], point);
      latlng.push(point); time.push(Math.max(0, t - (own ? timed.time.data[0] : start))); distance.push(total);
    });
    return latlng.length > 1 ? { latlng, time, distance, series:{} } : null;
  }
  // Draws the Garmin route under the workout recording; downloads it once if needed.
  async function garminRouteView(root, w, active) {
    const container = root.querySelector('[data-recording-map]'), candidates = garminCandidates(w);
    if (!container || !candidates.length) return false;
    const note = text => { container.innerHTML = `<p class="wd-recording-note" role="status">${esc(text)}</p>`; };
    let failure = null;
    for (const fetch of [false, true]) {
      for (const candidate of candidates) {
        if (!active()) return false;
        if (fetch) note('Loading the route from your Garmin recording…');
        try {
          const timed = await garminRoute(candidate, { fetch });
          if (!active()) return false;
          const data = timed && garminRouteData(timed, w, candidate === w);
          if (data) { routeView(root, data, { source:candidate === w ? 'Garmin' : `Garmin · ${candidate.dayName || candidate.name || 'recording'}`, fallback:false }); return true; }
        } catch (error) {
          if (error.name === 'AbortError') return false;
          console.warn('Could not load the Garmin route:', error.message);
          failure = error;
        }
      }
    }
    if (!active()) return false;
    if (failure) note(`Garmin route not loaded: ${failure.message}`);
    else note(root.hasAttribute('data-garmin-only') ? 'This Garmin recording has no GPS route.' : 'No GPS route in the Strava or Garmin recording.');
    return false;
  }
  async function garminRoute(w, { fetch = true } = {}) {
    const owner = scope(), id = String(w?.garminId ?? '');
    if (!owner || !/^\d{1,20}$/.test(id)) return null;
    const key = `${owner}:garmin:${id}:route`;
    const saved = await cached(key);
    if (saved || !fetch || !_local?.getGarminRoute) return saved?.value || null;
    if (pending.has(key)) return (await pending.get(key)).value;
    if (failures.get(key)?.until > Date.now()) throw new Error(failures.get(key).message);
    const job = (async () => {
      const raw = await _local.getGarminRoute(id).catch(error => {
        throw new Error(String(error?.message || error).replace(/^Error invoking remote method '[^']+': (?:Error: )?/, ''));
      });
      if (scope() !== owner) throw new DOMException('Account changed', 'AbortError');
      return remember(key, sanitizeTimedRoute(raw));
    })();
    pending.set(key, job);
    try { return (await job).value; }
    catch (error) { if (error.name !== 'AbortError') failures.set(key, { until:Date.now() + 60000, message:error.message }); throw error; }
    finally { pending.delete(key); }
  }
  window.BarbellisticsWorkoutActivity = { section, mount, stop, observeResponse, savedRoute, garminRoute };
})();
