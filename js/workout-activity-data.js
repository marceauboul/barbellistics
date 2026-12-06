// Pure recording helpers. Missing samples stay missing; durations use timestamps,
// never sample counts. This file is also exercised by Node tests through vm.
(() => {
  const keys = ['heartrate', 'velocity_smooth', 'altitude', 'watts', 'cadence'];
  function recording(raw = {}) {
    const time = raw.time?.data;
    if (!Array.isArray(time) || time.length > 200000 || time.some((t, i) => typeof t !== 'number' || !Number.isFinite(t) || t < 0 || (i && t <= time[i - 1]))) return { time:[], series:{}, latlng:null, distance:null };
    const series = {};
    for (const key of keys) {
      const values = raw[key]?.data;
      if (!Array.isArray(values) || values.length !== time.length) continue;
      series[key] = values.map(value => {
        if (typeof value !== 'number' || !Number.isFinite(value)) return null;
        if (key === 'heartrate') return value >= 20 && value <= 260 ? value : null;
        return key === 'altitude' || value >= 0 ? value : null;
      });
    }
    // GPS route and cumulative distance, aligned with time (desktop recordings only).
    const route = raw.latlng?.data;
    const latlng = Array.isArray(route) && route.length === time.length
      ? route.map(p => Array.isArray(p) && p.length === 2 && p.every(v => typeof v === 'number' && Number.isFinite(v)) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180 ? p : null) : null;
    const meters = raw.distance?.data;
    const distance = Array.isArray(meters) && meters.length === time.length ? meters.map(v => typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null) : null;
    return { time, series, latlng, distance };
  }
  function zones(data, maxHr) {
    if (!Number.isFinite(maxHr) || maxHr < 80 || maxHr > 240 || !data.series.heartrate) return null;
    const bounds = [.6, .7, .8, .9].map(fraction => maxHr * fraction);
    const seconds = [0, 0, 0, 0, 0];
    for (let i = 0; i < data.time.length - 1; i++) {
      const hr = data.series.heartrate[i], next = data.series.heartrate[i + 1];
      const duration = data.time[i + 1] - data.time[i];
      // Do not fill long gaps or assign time across a missing HR sample.
      if (hr == null || next == null || duration > 30) continue;
      const index = bounds.findIndex(bound => hr < bound);
      seconds[index < 0 ? 4 : index] += duration;
    }
    return { bounds, seconds, covered:seconds.reduce((a, b) => a + b, 0) };
  }
  function chartPoints(data, key) {
    const values = data.series[key] || [];
    const points = [];
    for (let i = 0; i < values.length; i++) {
      if (i && data.time[i] - data.time[i - 1] > 30) points.push({ x:(data.time[i - 1] + 1) / 60, y:null });
      points.push({ x:data.time[i] / 60, y:values[i] });
    }
    if (points.length <= 6000) return points;
    // Keep bucket extrema (including brief HR spikes), endpoints and every gap.
    // Zone durations above always use the complete, unsimplified recording.
    const selected = new Set(), width = Math.ceil(points.length / 1500);
    for (let start = 0; start < points.length; start += width) {
      const end = Math.min(points.length, start + width);
      let low = start, high = start;
      selected.add(start); selected.add(end - 1);
      for (let i = start; i < end; i++) {
        if (points[i].y == null) { selected.add(i); if (i) selected.add(i - 1); if (i + 1 < points.length) selected.add(i + 1); continue; }
        if (points[low].y == null || points[i].y < points[low].y) low = i;
        if (points[high].y == null || points[i].y > points[high].y) high = i;
      }
      selected.add(low); selected.add(high);
    }
    return [...selected].sort((a,b) => a-b).map(index => points[index]);
  }
  function rateBudget(headers, status, now = Date.now()) {
    const quarter = Math.floor(now / 900000) * 900000 + 900000;
    const day = Math.floor(now / 86400000) * 86400000 + 86400000;
    let readUntil = 0, detailsUntil = 0;
    for (const prefix of ['X-RateLimit', 'X-ReadRateLimit']) {
      const limit = String(headers.get(prefix + '-Limit') || '').split(',').map(Number);
      const usage = String(headers.get(prefix + '-Usage') || '').split(',').map(Number);
      if (limit.length !== 2 || usage.length !== 2 || !limit.every(v => v > 0) || !usage.every(v => Number.isFinite(v) && v >= 0)) continue;
      for (let i = 0; i < 2; i++) {
        if (usage[i] >= limit[i]) readUntil = Math.max(readUntil, i ? day : quarter);
        if (usage[i] >= Math.max(0, limit[i] - (i ? 20 : 5))) detailsUntil = Math.max(detailsUntil, i ? day : quarter);
      }
    }
    if (status === 429) {
      const retry = Number(headers.get('Retry-After')), date = Date.parse(headers.get('Retry-After'));
      readUntil = Math.max(readUntil, quarter, Number.isFinite(retry) && retry > 0 ? now + retry * 1000 : Number.isFinite(date) ? date : 0);
    }
    return { readUntil, detailsUntil:Math.max(readUntil, detailsUntil) };
  }
  globalThis.BarbellisticsActivityData = { recording, zones, chartPoints, rateBudget };
})();
