// GPS route maps drawn as SVG from your own recording: no map tiles, so no outside
// server sees where you trained and maps work offline. Pure helpers (decode, layout,
// colors, svg) are exercised by Node tests through vm; the hover wiring lives in
// workout-activity.js and local-races.js.
(() => {
  const EARTH = 6378137;
  const PALETTE = ['#2563eb', '#0ea5e9', '#10b981', '#84cc16', '#eab308', '#f97316', '#ef4444'];
  const TRACK_COLORS = { Swim: '#0ea5e9', Ride: '#f59e0b', Run: '#ef4444', other: '#8b5cf6' };

  // Google encoded polyline, precision 5 (Strava's format).
  function decode(text) {
    if (typeof text !== 'string' || !text) return [];
    const points = [];
    let index = 0, lat = 0, lng = 0;
    while (index < text.length) {
      const values = [];
      for (let k = 0; k < 2; k++) {
        let result = 0, shift = 0, byte;
        do {
          if (index >= text.length) return points;
          byte = text.charCodeAt(index++) - 63;
          result |= (byte & 0x1f) << shift;
          shift += 5;
        } while (byte >= 0x20 && shift < 35);
        values.push(result & 1 ? ~(result >> 1) : result >> 1);
      }
      lat += values[0]; lng += values[1];
      const pair = [lat / 1e5, lng / 1e5];
      if (Math.abs(pair[0]) <= 90 && Math.abs(pair[1]) <= 180) points.push(pair);
    }
    return points;
  }

  const mercator = ([lat, lng]) => [lng * Math.PI / 180, Math.log(Math.tan(Math.PI / 4 + Math.max(-85, Math.min(85, lat)) * Math.PI / 360))];

  // Fits every track into width × height (north up, true aspect ratio).
  function layout(tracks, width, height, pad = 18) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, latSum = 0, count = 0;
    for (const track of tracks) for (const point of track.points) {
      if (!point) continue;
      const [x, y] = mercator(point);
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      latSum += point[0]; count++;
    }
    if (count < 2) return null;
    const spanX = Math.max(maxX - minX, 1e-7), spanY = Math.max(maxY - minY, 1e-7);
    const scale = Math.min((width - pad * 2) / spanX, (height - pad * 2) / spanY);
    const offsetX = (width - spanX * scale) / 2, offsetY = (height - spanY * scale) / 2;
    const project = point => { const [x, y] = mercator(point); return [offsetX + (x - minX) * scale, height - offsetY - (y - minY) * scale]; };
    const metersPerPx = EARTH * Math.cos(latSum / count * Math.PI / 180) / scale;
    return { project, metersPerPx, width, height };
  }

  // Values → palette index, clipped to the 5th–95th percentile so one GPS spike
  // cannot flatten the whole scale. invert: low values are "hot" (unused today).
  function colorScale(values) {
    const finite = (values || []).filter(v => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
    if (finite.length < 2) return null;
    const low = finite[Math.floor(finite.length * 0.05)], high = finite[Math.min(finite.length - 1, Math.floor(finite.length * 0.95))];
    if (!(high > low)) return null;
    return { low, high, bucket: v => typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(PALETTE.length - 1, Math.round((v - low) / (high - low) * (PALETTE.length - 1)))) : null };
  }

  // Drop points closer than minPx to the last kept one; keep original indexes for hover.
  function simplify(points, project, minPx = 0.8) {
    const kept = [];
    let last = null;
    for (let i = 0; i < points.length; i++) {
      if (!points[i]) { if (last) kept.push(null); last = null; continue; }
      const [x, y] = project(points[i]);
      const end = i === points.length - 1;
      if (!last || end || Math.hypot(x - last[0], y - last[1]) >= minPx) { kept.push({ x, y, i }); last = [x, y]; }
    }
    return kept;
  }

  function niceDistance(meters) {
    const power = 10 ** Math.floor(Math.log10(meters));
    const step = [5, 2, 1].map(n => n * power).find(n => n <= meters) || power;
    return step;
  }

  // tracks: [{ points:[[lat,lng]|null], values?:number[], color?, label? }]
  // marks: [{ track, index, label }] (e.g. kilometres)
  function svg(tracks, { width = 640, height = 360, marks = [], label = 'Route map' } = {}) {
    const view = layout(tracks, width, height);
    if (!view) return null;
    const kept = [];
    let body = '';
    tracks.forEach((track, t) => {
      const points = simplify(track.points, view.project);
      kept.push(points);
      const scale = track.values ? colorScale(track.values) : null;
      const runs = [];
      let run = null;
      for (const point of points) {
        if (!point) { run = null; continue; }
        const bucket = scale ? scale.bucket(track.values[point.i]) : null;
        const color = bucket == null ? (track.color || PALETTE[0]) : PALETTE[bucket];
        if (!run || run.color !== color) {
          const previous = run?.points[run.points.length - 1];
          run = { color, points: previous ? [previous] : [] };
          runs.push(run);
        }
        run.points.push(point);
      }
      const coords = list => list.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
      body += `<polyline class="route-casing" points="${coords(points.filter(Boolean))}"/>`;
      body += runs.filter(r => r.points.length > 1).map(r => `<polyline class="route-line" stroke="${r.color}" points="${coords(r.points)}"/>`).join('');
      const first = points.find(Boolean), last = [...points].reverse().find(Boolean);
      if (t === 0 && first) body += `<circle class="route-start" cx="${first.x.toFixed(1)}" cy="${first.y.toFixed(1)}" r="6"><title>Start</title></circle>`;
      if (t === tracks.length - 1 && last) body += `<g class="route-finish" transform="translate(${last.x.toFixed(1)} ${last.y.toFixed(1)})"><circle r="7"/><path d="M-3-3h3v3h-3zM0 0h3v3h-3z"/><title>Finish</title></g>`;
    });
    for (const mark of marks) {
      const point = tracks[mark.track]?.points[mark.index];
      if (!point) continue;
      const [x, y] = view.project(point);
      body += `<g class="route-mark" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><circle r="8"/><text dy="3">${String(mark.label).replace(/[^0-9a-zA-Z.]/g, '')}</text></g>`;
    }
    const meters = niceDistance(view.metersPerPx * width / 5);
    const barPx = meters / view.metersPerPx;
    const barLabel = meters >= 1000 ? `${meters / 1000} km` : `${meters} m`;
    body += `<g class="route-scale" transform="translate(14 ${height - 14})"><path d="M0-5V0H${barPx.toFixed(1)}V-5"/><text x="${(barPx / 2).toFixed(1)}" y="-8">${barLabel}</text></g>`;
    body += `<g class="route-north" transform="translate(${width - 20} 22)"><path d="M0-10 5 4 0 1-5 4Z"/><text y="16">N</text></g>`;
    const grid = `<defs><pattern id="route-grid" width="32" height="32" patternUnits="userSpaceOnUse"><path d="M32 0H0V32" class="route-grid-line"/></pattern></defs><rect width="${width}" height="${height}" fill="url(#route-grid)" class="route-bg"/>`;
    return { html: `<svg class="route-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${label.replace(/[<>&"]/g, '')}">${grid}${body}<circle class="route-cursor" r="6" hidden/></svg>`, kept, view };
  }

  // Nearest kept point to (x, y) in SVG units, across all tracks.
  function nearest(kept, x, y) {
    let best = null, distance = Infinity;
    kept.forEach((points, track) => {
      for (const point of points) {
        if (!point) continue;
        const d = (point.x - x) ** 2 + (point.y - y) ** 2;
        if (d < distance) { distance = d; best = { track, ...point }; }
      }
    });
    return best ? { ...best, distance: Math.sqrt(distance) } : null;
  }

  // Indexes where cumulative distance passes each step (km marks).
  function distanceMarks(distance, step) {
    const marks = [];
    if (!Array.isArray(distance) || !(step > 0)) return marks;
    let next = step;
    for (let i = 0; i < distance.length; i++) {
      if (typeof distance[i] !== 'number') continue;
      while (distance[i] >= next) { marks.push({ index: i, value: next }); next += step; }
    }
    return marks;
  }

  const trackColor = type => /Swim/.test(type || '') ? TRACK_COLORS.Swim : /Ride|Bike|Cycl/.test(type || '') ? TRACK_COLORS.Ride : /Run|Walk|Hike/.test(type || '') ? TRACK_COLORS.Run : TRACK_COLORS.other;

  globalThis.BarbellisticsWorkoutRoute = { decode, layout, colorScale, simplify, svg, nearest, distanceMarks, trackColor, PALETTE };
})();
