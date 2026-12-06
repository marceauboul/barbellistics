// Only the fields needed by the workout panel cross the desktop bridge.
// The GPS route (latlng stream, full polyline) is kept: it stays on this computer and is
// drawn without map tiles. No athlete profiles, photographs or access tokens.
const STREAM_KEYS = ['time', 'heartrate', 'velocity_smooth', 'altitude', 'watts', 'cadence', 'moving', 'latlng', 'distance'];
// Encoded polylines use ASCII 63–126 only.
const polyline = value => typeof value === 'string' && value.length <= 2000000 && /^[\x3f-\x7e]*$/.test(value) ? value : null;
const coordinate = pair => Array.isArray(pair) && pair.length === 2 && pair.every(v => typeof v === 'number' && Number.isFinite(v))
  && Math.abs(pair[0]) <= 90 && Math.abs(pair[1]) <= 180 ? [pair[0], pair[1]] : null;
const SUMMARY_KEYS = ['elapsed_time', 'moving_time', 'distance', 'average_heartrate', 'max_heartrate', 'calories', 'average_speed', 'max_speed', 'total_elevation_gain', 'average_watts', 'max_watts', 'weighted_average_watts', 'average_cadence', 'kilojoules'];
function sanitize(kind, value, id) {
  if (!value || typeof value !== 'object') throw new Error('Strava returned unreadable workout details.');
  if (kind === 'streams') {
    const result = {};
    for (const key of STREAM_KEYS) {
      const stream = value[key];
      if (!stream) continue;
      if (!Array.isArray(stream.data) || stream.data.length > 200000) throw new Error('Strava returned an oversized or invalid recording.');
      result[key] = { data: key === 'latlng' ? stream.data.map(coordinate)
        : stream.data.map(v => typeof v === 'boolean' && key === 'moving' ? v : typeof v === 'number' && Number.isFinite(v) ? v : null) };
    }
    // Marks a recording requested with the route, so older cached recordings can be refreshed once.
    result.route_requested = true;
    return result;
  }
  if (String(value.id) !== String(id)) throw new Error('Strava returned a different workout.');
  const result = { id: value.id, device_name: String(value.device_name || '').slice(0, 150), sport_type: String(value.sport_type || value.type || '').slice(0, 100) };
  for (const key of SUMMARY_KEYS) if (typeof value[key] === 'number' && Number.isFinite(value[key]) && value[key] >= 0) result[key] = value[key];
  const route = polyline(value.map?.polyline) || polyline(value.map?.summary_polyline);
  if (route) result.polyline = route;
  for (const key of ['splits_metric', 'laps']) {
    result[key] = (Array.isArray(value[key]) ? value[key] : []).slice(0, 2000).map(row => {
      const item = {};
      for (const field of ['distance', 'elapsed_time', 'moving_time', 'average_speed', 'average_heartrate', 'max_heartrate', 'elevation_difference']) {
        if (typeof row[field] === 'number' && Number.isFinite(row[field])) item[field] = row[field];
      }
      return item;
    });
  }
  return result;
}
function budget(headers, status, now = Date.now()) {
  const get = key => headers?.get ? headers.get(key) : headers?.[key.toLowerCase()];
  const quarter = Math.floor(now / 900000) * 900000 + 900000;
  const day = Math.floor(now / 86400000) * 86400000 + 86400000;
  let readUntil = 0, detailsUntil = 0;
  for (const prefix of ['x-ratelimit', 'x-readratelimit']) {
    const limits = String(get(prefix + '-limit') || '').split(',').map(Number);
    const usage = String(get(prefix + '-usage') || '').split(',').map(Number);
    if (limits.length !== 2 || usage.length !== 2 || !limits.every(v => v > 0) || !usage.every(v => Number.isFinite(v) && v >= 0)) continue;
    for (let i = 0; i < 2; i++) {
      const until = i ? day : quarter;
      if (usage[i] >= limits[i]) readUntil = Math.max(readUntil, until);
      // Leave five short-window reads and twenty daily reads for normal sync.
      if (usage[i] >= Math.max(0, limits[i] - (i ? 20 : 5))) detailsUntil = Math.max(detailsUntil, until);
    }
  }
  if (status === 429) {
    const retry = Number(get('retry-after'));
    const date = Date.parse(get('retry-after'));
    readUntil = Math.max(readUntil, quarter, Number.isFinite(retry) && retry > 0 ? now + retry * 1000 : Number.isFinite(date) ? date : 0);
  }
  return { readUntil, detailsUntil: Math.max(readUntil, detailsUntil) };
}
module.exports = { STREAM_KEYS, sanitize, budget };
