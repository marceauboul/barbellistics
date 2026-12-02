// On-demand workout recordings, separate from canonical totals/source priorities.
// Both editions share the view/cache; desktop HTTPS stays behind its narrow bridge.
(() => {
  const model = window.BarbellisticsActivityData;
  const memory = new Map(), pending = new Map(), failures = new Map();
  const seriesKeys = ['time', 'heartrate', 'velocity_smooth', 'altitude', 'watts', 'cadence', 'moving'];
  const summaryKeys = ['elapsed_time', 'moving_time', 'distance', 'average_heartrate', 'max_heartrate', 'calories', 'average_speed', 'max_speed', 'total_elevation_gain', 'average_watts', 'max_watts', 'weighted_average_watts', 'average_cadence', 'kilojoules'];
  let database, queue = Promise.resolve(), timer, current, chart;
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
      return result;
    }
    if (String(value.id) !== String(id)) throw new Error('Strava returned a different workout.');
    const result = { id, device_name:String(value.device_name || '').slice(0,150), sport_type:String(value.sport_type || value.type || '').slice(0,100) };
    for (const key of summaryKeys) if (typeof value[key] === 'number' && Number.isFinite(value[key]) && value[key] >= 0) result[key] = value[key];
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
    if (!/^\d{1,20}$/.test(String(w.stravaId || ''))) return w.garminId ? '<section class="wd-section wd-recording"><h3>Heart-rate recording</h3><p class="wd-recording-note">Garmin summary imported. A timeline needs the individual readings; connect and sync the same recording through Strava to display it here.</p></section>' : '';
    return `<section class="wd-section wd-recording" id="wd-recording"><div class="wd-recording-heading"><div><h3>Workout recording</h3><p class="wd-recording-note">Strava${w.garminId ? ' · linked Garmin activity' : ''} · readings over elapsed time</p></div><span class="wd-recording-source">STRAVA</span></div><p class="wd-recording-status" role="status" aria-live="polite">Loading saved recording…</p><div data-recording-chart></div><div data-recording-zones></div><div data-recording-summary></div></section>`;
  }
  function stop() {
    clearTimeout(timer); current = null;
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
    const root = document.getElementById('wd-recording'), owner = scope();
    if (!root) return;
    const marker = {}; current = marker;
    const active = () => current === marker && root.isConnected && scope() === owner;
    const status = root.querySelector('.wd-recording-status'), summary = root.querySelector('[data-recording-summary]');
    if (!owner) { status.textContent = 'Sample activity: connect your own Strava account to load recorded readings.'; return; }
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
    if (previous) { recordingView(root, previous, owner); return; }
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
  window.BarbellisticsWorkoutActivity = { section, mount, stop, observeResponse };
})();
