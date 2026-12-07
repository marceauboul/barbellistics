// Fixed, read-only provider operations in the desktop process. No generic URL
// or HTTP operation is exposed to the webpage; redirects are never followed.
const https = require('node:https');
const { randomUUID } = require('node:crypto');
const { authorizeStrava } = require('./strava-oauth.cjs');
const stravaDetails = require('./strava-details.cjs');
const garminRoute = require('./garmin-route.cjs');
const PROVIDERS = ['hevy', 'liftosaur', 'strava', 'garmin'];
const HELP = {
  hevy: 'https://developers.hevy.com/api-key', liftosaur: 'https://www.liftosaur.com/doc/api',
  strava: 'https://www.strava.com/settings/api', garmin: 'https://connect.garmin.com/app/settings/personalApiToken',
  strong: 'https://help.strongapp.io/article/235-export-workout-data',
};
// A workout's "View on Strava" / "Hevy ↗" link opens in the default browser. Only these exact
// pages qualify; any other URL the page tries to open is refused.
const SOURCE_PAGES = [
  { host: 'www.strava.com', path: /^\/activities\/\d{1,20}$/ },
  { host: 'hevy.com', path: /^\/workout\/[A-Za-z0-9_-]{1,64}$/ },
];
function sourcePage(value) {
  let url;
  try { url = new URL(value); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.search || url.hash) return null;
  return SOURCE_PAGES.some(page => url.hostname === page.host && page.path.test(url.pathname)) ? url.href : null;
}
const MAX_RECORDS = 10000;
const MINUTE = 60000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
// Automatic sync policy lives here, not in the page: a source is synced again
// once it is this old, and failures back off so provider limits are respected.
const AUTO_SYNC_AFTER = HOUR;
const FULL_SYNC_EVERY = 7 * DAY; // Strava quick syncs read recent activities only; a weekly full pass catches older edits.
const QUICK_OVERLAP = 30 * DAY;
const TICKET_LIFETIME = 5 * MINUTE;
const MODES = ['auto', 'manual', 'full'];
const canceled = () => Object.assign(new Error('Connection or sync canceled. No workouts were imported.'), { canceled: true });
function errorKind(error) {
  if (error.canceled) return 'canceled';
  if (error.busy) return 'busy';
  if (error.locked) return 'locked'; // The saved key could not be unlocked on this computer.
  if ([401, 403].includes(error.status) || error.auth) return 'auth';
  if (error.status === 429 || error.rateLimited) return 'rate';
  if (error.offline) return 'offline';
  return 'error';
}
function provider(value) { if (!PROVIDERS.includes(value)) throw new Error('Unknown workout provider.'); return value; }
function secret(value, label = 'API key') {
  if (typeof value !== 'string' || !/^[\x21-\x7e]{8,8192}$/.test(value.trim())) throw new Error(`Paste a valid ${label}.`);
  return value.trim();
}
function credentials(name, input) {
  provider(name);
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Enter your connection details.');
  const result = { lastSync: typeof input.lastSync === 'string' ? input.lastSync.slice(0,50) : null };
  if (name === 'strava') {
    if (!/^\d{1,15}$/.test(String(input.clientId))) throw new Error('Enter your numeric Strava Client ID.');
    result.clientId = String(input.clientId); result.clientSecret = secret(input.clientSecret, 'Strava Client Secret');
    if (input.refreshToken) result.refreshToken = secret(input.refreshToken, 'Strava refresh token');
    if (input.accessToken) result.accessToken = secret(input.accessToken, 'Strava access token');
    if (Number.isFinite(input.expiresAt)) result.expiresAt = input.expiresAt;
    if (input.athleteId != null) result.athleteId = String(input.athleteId).slice(0,100);
    if (input.readBudget && typeof input.readBudget === 'object') result.readBudget = input.readBudget;
  } else {
    result.key = secret(input.key);
    if (name === 'liftosaur' && !result.key.startsWith('lftsk_')) throw new Error('Paste a Liftosaur key starting with lftsk_.');
    if (name === 'garmin') result.region = input.region === 'china' ? 'china' : 'global';
  }
  return result;
}
function request(url, { headers = {}, method = 'GET', body, text = false, binary = false, maxBytes = 8 * 1024 * 1024, signal, onResponse } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(canceled()); return; }
    let done = false, timer, req;
    const finish = (error, value) => {
      if (done) return; done = true; clearTimeout(timer); signal?.removeEventListener('abort', abort);
      error ? reject(error) : resolve(value);
    };
    const abort = () => { finish(canceled()); req?.destroy(); };
    req = https.request(url, { method, headers: { Accept: binary ? 'application/zip, application/x-zip-compressed, application/octet-stream' : text ? '*/*' : 'application/json', 'User-Agent': 'Barbellistics-Local', ...headers,
      ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) } : {}) } }, response => {
      onResponse?.(response.statusCode, response.headers);
      response.on('error', () => finish(new Error('Provider response was interrupted. Try again.')));
      response.on('aborted', () => finish(new Error('Provider response was interrupted. Try again.')));
      if (response.statusCode < 200 || response.statusCode >= 300) {
        response.resume();
        const status = response.statusCode;
        const message = status === 429 ? 'Provider rate limit reached. Wait before syncing again; your saved history is unchanged.'
          : [401,403].includes(status) ? 'Provider denied access. Check your key, subscription or authorization, then reconnect.'
          : `Provider request failed (HTTP ${status}). Try again later.`;
        const error = new Error(message); error.status = status;
        if (status === 429) error.retryAfter = Number(response.headers?.['retry-after']) || null;
        finish(error); return;
      }
      let size = 0; const chunks = [];
      response.on('data', chunk => {
        size += chunk.length;
        if (size > maxBytes) { finish(new Error(binary ? 'This activity file is too large to read.' : 'Provider response was too large. No workouts were imported.')); response.destroy(); }
        else chunks.push(chunk);
      });
      response.on('end', () => {
        try { const bytes = Buffer.concat(chunks); if (binary) { finish(null, bytes); return; } const value = bytes.toString('utf8'); finish(null, text ? value.trim() : JSON.parse(value)); }
        catch { finish(new Error('Provider returned an unreadable response. No workouts were imported.')); }
      });
    });
    req.on('error', () => finish(Object.assign(new Error('Could not reach the provider. Check your internet connection and try again.'), { offline: true })));
    timer = setTimeout(() => { finish(Object.assign(new Error('Provider request timed out. Try again.'), { offline: true })); req.destroy(); }, 30000);
    signal?.addEventListener('abort', abort, { once: true });
    if (body) req.write(body); req.end();
  });
}
function activity(raw) {
  if (!raw || raw.id == null || !raw.start_date || !Number.isFinite(new Date(raw.start_date).getTime())) throw new Error('Provider returned an activity without a valid ID or date.');
  const result = { id: raw.id, _sourceId: String(raw.id), start_date: new Date(raw.start_date).toISOString(), name: String(raw.name || 'Activity').slice(0,500),
    type: String(raw.type || 'Workout').slice(0,100), sport_type: String(raw.sport_type || raw.type || 'Workout').slice(0,100) };
  // Deliberate allowlist: athlete details, comments, start coordinates and media are discarded.
  // The route overview (summary polyline) is kept locally for maps on the Races page.
  for (const key of ['elapsed_time','moving_time','distance','average_heartrate','max_heartrate','calories','average_speed','total_elevation_gain','average_watts']) {
    if (typeof raw[key] === 'number' && Number.isFinite(raw[key]) && raw[key] >= 0) result[key] = raw[key];
  }
  // Race flag only (Strava: 1 = run race, 11 = ride race), for the Races page suggestions.
  if (raw.workout_type === 1 || raw.workout_type === 11) result.workout_type = raw.workout_type;
  const route = raw.map?.summary_polyline;
  if (typeof route === 'string' && route && route.length <= 200000 && /^[\x3f-\x7e]+$/.test(route)) result.summary_polyline = route;
  return result;
}
function garminActivity(raw) {
  const key = raw?.activityType?.typeKey || '';
  const types = { running:'Run', trail_running:'TrailRun', treadmill_running:'VirtualRun', cycling:'Ride',
    mountain_biking:'MountainBikeRide', gravel_cycling:'GravelRide', indoor_cycling:'VirtualRide', walking:'Walk', hiking:'Hike',
    lap_swimming:'Swim', open_water_swimming:'Swim', strength_training:'WeightTraining', hiit:'HighIntensityIntervalTraining',
    cardio_training:'Cardio', fitness_equipment:'Cardio', yoga:'Yoga', pilates:'Pilates', rowing:'Rowing', indoor_rowing:'Rowing' };
  // GMT strings explicitly lack a suffix in Garmin's schema; never interpret as local time.
  const start = typeof raw?.startTimeGMT === 'string' ? raw.startTimeGMT.replace(' ', 'T').replace(/Z$/, '') + 'Z' : null;
  const mapped = activity({ id: raw?.activityId, start_date: start, name: raw?.activityName,
    type: types[key] || 'Other', elapsed_time: raw?.elapsedDuration ?? raw?.duration,
    moving_time: raw?.movingDuration ?? raw?.duration, distance: raw?.distance, average_heartrate: raw?.averageHR,
    max_heartrate: raw?.maxHR, calories: raw?.calories, average_speed: raw?.averageSpeed,
    total_elevation_gain: raw?.elevationGain, average_watts: raw?.avgPower,
    workout_type: raw?.eventType?.typeKey === 'race' ? 1 : undefined });
  mapped.garminType = key; return mapped;
}

class WorkoutProviders {
  constructor(vaults, store, openExternal, transport = request) {
    this.vaults = vaults; this.store = store; this.openExternal = openExternal; this.request = transport;
    this.active = new Map(); this.pending = new Map(); this.progress = new Map(); this.kinds = new Map(); this.seeded = new Set();
  }
  // Reads only non-secret bookkeeping from SQLite, so polling never touches the keychain.
  async status() {
    return Promise.all(PROVIDERS.map(async name => {
      const connected = this.vaults[name].configured();
      const state = this.store.syncState(name) || {};
      if (connected && !state.lastSuccess && !this.seeded.has(name)) {
        // Versions before 0.2.11 kept the last sync time inside the credential file. Read it in
        // the background: the Keychain may be waiting for the person to approve access.
        this.seeded.add(name);
        this.vaults[name].read().then(saved => {
          if (saved.lastSync && !this.store.syncState(name)?.lastSuccess) this.store.saveSyncState(name, { lastSuccess: saved.lastSync });
        }).catch(error => console.error(`Could not read the saved ${name} sync time:`, error.message));
      }
      return { provider: name, connected, busy: this.active.has(name), operation: this.kinds.get(name) || null,
        progress: this.progress.get(name) || '', lastSync: state.lastSuccess || null, lastAttempt: state.lastAttempt || null,
        lastResult: state.lastResult || null, lastFullSync: state.lastFullSync || null,
        error: connected ? state.error || null : null, errorKind: connected ? state.errorKind || null : null,
        nextAutoAt: state.nextAutoAt || null, savedCount: this.store.countWorkouts(name) };
    }));
  }
  // Decides whether an automatic sync is due. Manual syncs ignore staleness but never the
  // provider's own rate limit, which stravaRead enforces from the saved budget.
  autoDue(name, now = Date.now()) {
    if (!this.vaults[name].configured()) return false;
    const state = this.store.syncState(name) || {};
    if (['auth', 'locked'].includes(state.errorKind)) return false; // Wait for the person to reconnect.
    if (state.nextAutoAt && Date.parse(state.nextAutoAt) > now) return false;
    const last = Date.parse(state.lastSuccess || '') || 0;
    return now - last >= AUTO_SYNC_AFTER;
  }
  recordFailure(name, error) {
    const kind = errorKind(error);
    if (['canceled', 'busy'].includes(kind) || !this.vaults[name].configured()) return;
    const state = this.store.syncState(name) || {}, now = Date.now();
    const failCount = kind === 'offline' ? state.failCount || 0 : (state.failCount || 0) + 1;
    let wait = kind === 'offline' ? 15 * MINUTE : Math.min(DAY, 15 * MINUTE * 2 ** Math.max(0, failCount - 1));
    if (kind === 'rate') wait = Math.max(wait, (error.retryAfter || 0) * 1000, (error.until || 0) - now, 15 * MINUTE);
    try {
      this.store.saveSyncState(name, { lastAttempt: new Date(now).toISOString(), error: String(error.message).slice(0, 300), errorKind: kind,
        failCount, nextAutoAt: ['auth', 'locked'].includes(kind) ? null : new Date(now + wait).toISOString() });
    } catch (saveError) { console.error(`Could not record the ${name} sync failure:`, saveError); }
  }
  cancel(name) {
    provider(name); this.active.get(name)?.abort(); this.pending.delete(name);
  }
  cancelAll() { for (const name of PROVIDERS) this.cancel(name); }
  async remove(name) { this.cancel(name); this.vaults[name].remove(); this.store.saveSyncState(name, null); this.seeded.delete(name); return { disconnected: true }; }
  async operation(name, action, kind = 'details') {
    provider(name);
    if (this.active.has(name)) throw Object.assign(new Error('This provider is busy. Cancel its current operation first.'), { busy: true });
    this.pending.delete(name);
    const controller = new AbortController(); this.active.set(name, controller); this.kinds.set(name, kind);
    const deadline = setTimeout(() => controller.abort(), 10 * 60 * 1000);
    try { return await action(controller.signal); }
    finally { clearTimeout(deadline); this.active.delete(name); this.progress.delete(name); this.kinds.delete(name); }
  }
  async connect(name, input) {
    return this.operation(name, async signal => {
      const value = credentials(name, input);
      this.progress.set(name, name === 'strava' ? 'Complete authorization in your browser…' : 'Checking access…');
      if (name === 'strava') {
        const auth = await authorizeStrava(value.clientId, this.openExternal, signal);
        const result = await this.request('https://www.strava.com/oauth/token', { method: 'POST', signal,
          body: new URLSearchParams({ client_id: value.clientId, client_secret: value.clientSecret, code: auth.code, grant_type: 'authorization_code', redirect_uri: auth.redirect }).toString() });
        Object.assign(value, this.tokens(result), { athleteId: String(result.athlete?.id || '') });
        const previous = this.vaults[name].configured() ? await this.vaults[name].read() : null;
        if (previous?.athleteId && previous.athleteId !== value.athleteId) throw new Error('This is a different Strava account. Disconnect the previous account first.');
      }
      await this.fetch(name, value, signal, true);
      await this.vaults[name].save(value, signal);
      // A fresh key or authorization clears an earlier "reconnect" state.
      this.store.saveSyncState(name, { error: null, errorKind: null, failCount: 0, nextAutoAt: null });
      return { connected: true };
    }, 'connecting');
  }
  tokens(result) {
    if (!Number.isFinite(result.expires_at)) throw new Error('Strava did not return a valid token expiry.');
    return { accessToken: secret(result.access_token, 'Strava access token'), refreshToken: secret(result.refresh_token, 'Strava refresh token'), expiresAt: result.expires_at };
  }
  async stravaToken(saved, signal, test = false) {
    if (!saved.accessToken || saved.expiresAt < Date.now() / 1000 + 60) {
      const result = await this.request('https://www.strava.com/oauth/token', { method:'POST', signal,
        body:new URLSearchParams({ client_id:saved.clientId, client_secret:saved.clientSecret, refresh_token:saved.refreshToken, grant_type:'refresh_token' }).toString() });
      Object.assign(saved, this.tokens(result));
      // Strava may have retired the old refresh token: keep the new one even if the sync is
      // canceled right now. Only a disconnect (vault generation change) discards it.
      if (!test) await this.vaults.strava.save(saved);
    }
    return saved.accessToken;
  }
  async stravaRead(url, saved, signal, { detail = false, test = false } = {}) {
    const now = Date.now(), state = saved.readBudget || {};
    const until = Math.max(state.readUntil || 0, detail ? state.detailsUntil || 0 : 0);
    if (until > now) throw Object.assign(new Error(`Strava API budget paused until ${new Date(until).toLocaleString()}. Saved workout details remain available.`), { rateLimited: true, until });
    // A second, conservative ceiling protects sync even when headers are absent.
    const quarter = Math.floor(now / 900000), day = Math.floor(now / 86400000);
    if (detail && ((state.quarter === quarter && state.quarterCount >= 20) || (state.day === day && state.dayCount >= 100))) throw new Error('Strava detail request budget reached. Wait for the next limit window; saved details remain available.');
    const token = await this.stravaToken(saved, signal, test);
    saved.readBudget = { ...state, quarter, day,
      quarterCount:(state.quarter === quarter ? state.quarterCount || 0 : 0) + (detail ? 1 : 0),
      dayCount:(state.day === day ? state.dayCount || 0 : 0) + (detail ? 1 : 0) };
    try {
      return await this.request(url, { headers:{ Authorization:`Bearer ${token}` }, signal,
        onResponse:(status, headers) => { Object.assign(saved.readBudget, stravaDetails.budget(headers, status)); } });
    } finally {
      // Never let a bookkeeping failure hide the request's own result or error.
      if (!test) await this.vaults.strava.save(saved).catch(error => console.error('Could not save the Strava request budget:', error.message));
    }
  }
  async activityDetails(id, kind) {
    if (!/^\d{1,20}$/.test(String(id)) || !['streams','summary'].includes(kind)) throw new Error('Choose a saved Strava workout.');
    // No arbitrary IDs or URLs can be requested by the renderer.
    if (!this.store.loadWorkouts('strava').some(row => String(row._sourceId ?? row.id) === String(id))) throw new Error('This Strava workout is no longer saved.');
    if (this.pending.get('strava')?.expires > Date.now()) throw new Error('Strava sync is finishing. Try loading the recording again after sync completes.');
    return this.operation('strava', async signal => {
      const saved = await this.vaults.strava.read();
      const path = kind === 'streams' ? `/streams?keys=${stravaDetails.STREAM_KEYS.join(',')}&key_by_type=true` : '';
      try {
        const result = await this.stravaRead(`https://www.strava.com/api/v3/activities/${id}${path}`, saved, signal, { detail:true });
        return stravaDetails.sanitize(kind, result, id);
      } catch (error) {
        if (error.status === 404 && kind === 'streams') return {};
        throw error;
      }
    });
  }
  // A short-lived bearer token from the saved personal key; never stored.
  async garminSession(saved, signal) {
    const base = `https://personal.connectapi.garmin.${saved.region === 'china' ? 'cn' : 'com'}`;
    const token = await this.request(`${base}/personalapitoken-service/personal-api/personal-api-key/token`, { method:'POST', signal, text:true, headers:{ Authorization:`ApiKey ${saved.key}` } });
    return { base, headers: { Authorization:`Bearer ${secret(token, 'Garmin access token')}` } };
  }
  // GPS track of a saved Garmin activity, read from its original file (the Personal API has
  // no route endpoint). Only times and coordinates are returned; the file is not kept.
  async garminRoute(id) {
    if (!/^\d{1,20}$/.test(String(id))) throw new Error('Choose a saved Garmin workout.');
    if (!this.store.loadWorkouts('garmin').some(row => String(row._sourceId ?? row.id) === String(id))) throw new Error('This Garmin workout is no longer saved.');
    if (!this.vaults.garmin.configured()) throw new Error('Connect Garmin in Settings to load this route.');
    return this.operation('garmin', async signal => {
      const saved = await this.vaults.garmin.read();
      const { base, headers } = await this.garminSession(saved, signal);
      let file;
      try { file = await this.request(`${base}/download-service/files/activity/${id}`, { headers, signal, binary:true, maxBytes:25 * 1024 * 1024 }); }
      catch (error) { if (error.status === 404) return { latlng:{ data:[] }, time:{ data:[] }, route_requested:true }; throw error; }
      return garminRoute.routeFromDownload(file);
    }, 'route');
  }
  async fetch(name, saved, signal, test = false, { after = null } = {}) {
    let headers, base;
    if (name === 'strava') {
      await this.stravaToken(saved, signal, test);
      base = 'https://www.strava.com/api/v3/athlete/activities'; headers = { Authorization: `Bearer ${saved.accessToken}` };
    } else if (name === 'garmin') {
      ({ base, headers } = await this.garminSession(saved, signal));
      base += '/activitylist-service/activities/search/activities';
    } else if (name === 'hevy') { base = 'https://api.hevyapp.com/v1/workouts'; headers = { 'api-key': saved.key }; }
    else { base = 'https://www.liftosaur.com/api/v1/history'; headers = { Authorization:`Bearer ${saved.key}` }; }
    const records = [], seen = new Set(); let page = 1, cursor, bytes = 0;
    while (true) {
      if (signal.aborted) throw canceled();
      const query = name === 'hevy' ? { page, pageSize:10 } : name === 'strava' ? { ...(after ? { after } : {}), page, per_page:200 }
        : name === 'garmin' ? { start:records.length, limit:99 } : { limit:200, ...(cursor != null ? { cursor } : {}) };
      const url = `${base}?${new URLSearchParams(query)}`;
      const result = name === 'strava' ? await this.stravaRead(url, saved, signal, { test }) : await this.request(url, { headers, signal });
      const rows = name === 'hevy' ? result.workouts : name === 'liftosaur' ? result.data?.records : result;
      if (!Array.isArray(rows)) throw new Error('Provider returned an unexpected workout list. No workouts were imported.');
      if (test) return [];
      for (const raw of rows) {
        if (!raw || raw.id == null && raw.activityId == null) throw new Error('A provider workout is missing its ID. No workouts were imported.');
        const id = String(raw.id ?? raw.activityId);
        // A workout logged during the sync shifts page-numbered lists by one; keep the first copy.
        if (seen.has(id)) continue;
        seen.add(id);
        const row = name === 'garmin' ? garminActivity(raw) : name === 'strava' ? activity(raw) : raw;
        bytes += Buffer.byteLength(JSON.stringify(row));
        if (records.length >= MAX_RECORDS || bytes > 50 * 1024 * 1024) throw new Error('History exceeds the sync limit (10,000 workouts / 50 MB). Use a file import. No workouts were imported.');
        records.push(row);
      }
      this.progress.set(name, `Downloading… ${records.length.toLocaleString()} ${records.length === 1 ? 'workout' : 'workouts'} so far`);
      if (name === 'hevy') {
        if (!Number.isInteger(result.page_count) || result.page_count < 0 || result.page !== page) throw new Error('Hevy returned invalid pagination.');
        if (page >= result.page_count) break;
      } else if (name === 'liftosaur') {
        if (typeof result.data.hasMore !== 'boolean') throw new Error('Liftosaur returned invalid pagination.');
        if (!result.data.hasMore) break;
        if (!['number','string'].includes(typeof result.data.nextCursor) || String(result.data.nextCursor) === String(cursor)) throw new Error('Liftosaur returned invalid pagination.');
        cursor = result.data.nextCursor;
      } else if (rows.length < (name === 'garmin' ? 99 : 200)) break;
      if (!rows.length || page >= 1000) throw new Error('Provider pagination did not finish. No workouts were imported.');
      page++;
    }
    return records;
  }
  // mode: 'manual' (person asked), 'auto' (skipped unless due) or 'full' (whole history).
  async prepare(name, mode = 'manual') {
    provider(name);
    if (!MODES.includes(mode)) throw new Error('Unknown sync mode.');
    if (mode === 'auto' && (!this.autoDue(name) || this.active.has(name))) return { skipped: true };
    return this.operation(name, async signal => {
      // macOS may show a Keychain dialog here (for example right after an app update).
      this.progress.set(name, 'Unlocking your saved key…');
      let saved;
      try { saved = await this.vaults[name].read(); }
      catch (error) { throw Object.assign(error, { locked: true }); }
      this.progress.set(name, 'Contacting provider…');
      const generation = this.vaults[name].generation;
      const state = this.store.syncState(name) || {};
      const latest = this.store.latestWorkoutDate(name);
      // Strava's full history is the slow, budgeted read; other providers are quick enough to read whole.
      const quick = name === 'strava' && mode !== 'full' && latest
        && Date.now() - (Date.parse(state.lastFullSync || '') || 0) < FULL_SYNC_EVERY;
      const after = quick ? Math.max(0, Math.floor((Date.parse(latest) - QUICK_OVERLAP) / 1000)) : null;
      const records = await this.fetch(name, saved, signal, false, { after });
      if (signal.aborted || generation !== this.vaults[name].generation) throw canceled();
      const ticket = randomUUID();
      this.pending.set(name, { ticket, generation, count: records.length, full: !quick, mode, expires:Date.now() + TICKET_LIFETIME });
      return { ticket, records, scope: quick ? 'recent' : 'full' };
    }, 'syncing').catch(error => { this.recordFailure(name, error); throw error; });
  }
  async commit(name, ticket, workouts) {
    provider(name);
    const pending = this.pending.get(name);
    if (!pending || pending.ticket !== ticket || pending.generation !== this.vaults[name].generation) throw canceled();
    this.pending.delete(name);
    if (pending.expires < Date.now()) throw new Error('The downloaded workouts expired before they could be saved. Sync again.');
    if (!Array.isArray(workouts) || workouts.length !== pending.count) throw new Error('Some workouts could not be read. Nothing was imported.');
    // Validate the complete batch before the store's single atomic transaction.
    if (name === 'strava') {
      // Sync updates provider metrics without erasing exercises added by a user
      // to previously imported Strava records (including hosted AI captures).
      const previous = new Map(this.store.loadWorkouts(name).map(row => [String(row._sourceId ?? row.id), row]));
      workouts = workouts.map(row => {
        const old = previous.get(String(row._sourceId ?? row.id));
        if (!old) return row;
        const preserved = {};
        for (const key of ['exercises','_aiParsed','_aiComments','description']) {
          if (old[key] !== undefined) preserved[key] = old[key];
        }
        return { ...row, ...preserved };
      });
    }
    // Synchronous from here: no await, so no other operation can interleave with the write.
    const result = this.store.saveWorkouts(name, workouts);
    const lastSync = new Date().toISOString();
    const lastResult = { added: result.added, updated: result.updated, unchanged: result.unchanged, downloaded: workouts.length,
      scope: pending.full ? 'full' : 'recent', mode: pending.mode, newest: result.newest };
    let warning;
    try {
      this.store.saveSyncState(name, { lastSuccess: lastSync, lastAttempt: lastSync, lastResult, error: null, errorKind: null,
        failCount: 0, nextAutoAt: null, ...(pending.full ? { lastFullSync: lastSync } : {}) });
    } catch (error) { console.error('Could not record sync status:', error); warning = 'Workouts saved, but the sync time could not be recorded.'; }
    return { ...result, count: workouts.length, lastSync, lastResult, warning };
  }
}
module.exports = { WorkoutProviders, credentials, request, activity, garminActivity, sourcePage, PROVIDERS, HELP, AUTO_SYNC_AFTER };
