// GPS route maps drawn as SVG from your own recording. By default there are no map
// tiles, so no outside server sees where you trained and maps work offline. The
// desktop app can put an OpenStreetMap street map underneath (on by default; the user can turn it off):
// tiles come from barbellistics://app/map-tiles/…, which the desktop process fetches
// and caches. Pure helpers (decode, layout, tiles, colors, svg) are exercised by
// Node tests through vm; the hover wiring lives in workout-activity.js and local-races.js.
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
    return { project, metersPerPx, width, height, scale, minX, minY, offsetX, offsetY };
  }

  // Web Mercator tiles (256 px, OSM numbering) covering the whole view, as SVG
  // rectangles. Zoom is the first level whose pixels are at least as fine as the
  // view's, stepped down while more than `max` tiles would be needed.
  const TILE = 256, MAX_ZOOM = 19;
  function tiles(view, max = 40) {
    if (!view || !(view.scale > 0)) return null;
    const { width, height, scale, minX, minY, offsetX, offsetY } = view;
    const world = 2 * Math.PI;
    let zoom = Math.max(0, Math.min(MAX_ZOOM, Math.ceil(Math.log2(scale * world / TILE) - 1e-9)));
    for (; zoom >= 0; zoom--) {
      const n = 2 ** zoom;
      const tileX = vx => (minX + (vx - offsetX) / scale + Math.PI) / world * n;
      const tileY = vy => (Math.PI - (minY + (height - offsetY - vy) / scale)) / world * n;
      const x0 = Math.floor(tileX(0)), x1 = Math.ceil(tileX(width)) - 1;
      const y0 = Math.max(0, Math.floor(tileY(0))), y1 = Math.min(n - 1, Math.ceil(tileY(height)) - 1);
      if ((x1 - x0 + 1) * (y1 - y0 + 1) > max && zoom > 0) continue;
      const size = world / n * scale, list = [];
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
        list.push({ z: zoom, x: ((x % n) + n) % n, y, left: offsetX + (x / n * world - Math.PI - minX) * scale, top: height - offsetY - (Math.PI - y / n * world - minY) * scale, size });
      }
      return { zoom, tiles: list };
    }
    return null;
  }

  // The user's street map choice (desktop only). Loaded once; views re-render on change.
  const streetMap = { on: false, loaded: null, listeners: new Set() };
  const bridge = () => globalThis.window?.barbellisticsLocal;
  const streetMapAvailable = () => !!bridge()?.savePreferences;
  function streetMapOn() { return streetMapAvailable() && streetMap.on; }
  function notifyStreetMap() { for (const listener of [...streetMap.listeners]) listener(streetMap.on); }
  function loadStreetMap() {
    if (!streetMapAvailable()) return Promise.resolve(false);
    streetMap.loaded ||= Promise.resolve(bridge().getPreferences()).then(prefs => {
      const on = prefs?.map_tiles !== false;
      if (on !== streetMap.on) { streetMap.on = on; notifyStreetMap(); }
      return on;
    }).catch(error => { console.warn('Could not read the street map setting:', error.message); streetMap.loaded = null; return false; });
    return streetMap.loaded;
  }
  async function setStreetMap(on) {
    const before = streetMap.on;
    streetMap.on = on; notifyStreetMap();
    try { await bridge().savePreferences({ map_tiles: on }); }
    catch (error) { streetMap.on = before; notifyStreetMap(); throw error; }
  }
  // listener(on) runs after the choice changes; return value unsubscribes.
  function onStreetMap(listener) { streetMap.listeners.add(listener); loadStreetMap(); return () => streetMap.listeners.delete(listener); }
  loadStreetMap(); // Early, so the first map a user opens already knows the choice.
  if (globalThis.document) document.addEventListener('click', event => {
    const target = event.target instanceof Element ? event.target : null;
    const toggle = target?.closest('[data-street-map-toggle]');
    if (toggle) {
      setStreetMap(!streetMap.on).catch(error => {
        console.error('Could not save the street map setting:', error);
        globalThis.BarbellisticsLocalUI?.showError(new Error(`Could not change the street map setting: ${error.message}`));
      });
      return;
    }
    if (target?.closest('[data-osm-copyright]')) bridge()?.openMapPage?.('copyright')?.catch(error => console.error('Could not open the OpenStreetMap copyright page:', error));
  });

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
  // streetMap: draw OpenStreetMap tiles underneath (desktop, unless the user turned it off).
  function svg(tracks, { width = 640, height = 360, marks = [], label = 'Route map', streetMap: withTiles = streetMapOn() } = {}) {
    const view = layout(tracks, width, height);
    if (!view) return null;
    const cover = withTiles ? tiles(view) : null;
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
    // Tiles overlap by half a unit so no hairline seams show between them.
    const ground = cover
      ? `<g class="route-tiles" aria-hidden="true">${cover.tiles.map(t => `<image href="map-tiles/${t.z}/${t.x}/${t.y}.png" x="${(t.left - .25).toFixed(2)}" y="${(t.top - .25).toFixed(2)}" width="${(t.size + .5).toFixed(2)}" height="${(t.size + .5).toFixed(2)}" preserveAspectRatio="none"/>`).join('')}</g>`
      : `<defs><pattern id="route-grid" width="32" height="32" patternUnits="userSpaceOnUse"><path d="M32 0H0V32" class="route-grid-line"/></pattern></defs><rect width="${width}" height="${height}" fill="url(#route-grid)" class="route-bg"/>`;
    const controls = streetMapAvailable()
      ? `<button type="button" class="route-layer-toggle" data-street-map-toggle aria-pressed="${!!cover}" title="${cover ? 'Hide the street map' : 'Show a street map under the route. Map images load from OpenStreetMap, which sees the area you view.'}">Street map</button>${cover ? '<button type="button" class="route-credit" data-osm-copyright title="OpenStreetMap copyright and licence">© OpenStreetMap contributors</button>' : ''}`
      : '';
    return { html: `<div class="route-frame${cover ? ' has-tiles' : ''}"><svg class="route-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${label.replace(/[<>&"]/g, '')}">${ground}${body}<circle class="route-cursor" r="6" hidden/></svg>${controls}</div>`, kept, view, zoom: cover?.zoom ?? null };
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

  globalThis.BarbellisticsWorkoutRoute = { decode, layout, tiles, colorScale, simplify, svg, nearest, distanceMarks, trackColor, PALETTE, onStreetMap, streetMapOn, setStreetMap };
})();
