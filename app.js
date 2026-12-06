// ─────────────────────────────────────────────────────────────
// SUPABASE
// ─────────────────────────────────────────────────────────────
const SUPABASE_URL = 'https://lazpjqivgjjafmyjmvjd.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxhenBqcWl2Z2pqYWZteWptdmpkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQ2NDkyOTksImV4cCI6MjA5MDIyNTI5OX0.RgRhecquZ5ziBrCQUCNfB6TfpLvoqrLRQp07qrcbhYA';
// Desktop supplies a narrow local storage bridge. Hosted builds keep Supabase.
const _local = window.barbellisticsLocal || null;
let _localPreferencesLoaded = false;
const _sbClient = _local ? null : window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
let _sbSession = null;

// ── Stripe price IDs (safe to expose — just identifiers) ──
const STRIPE_PRICE_MONTHLY = 'price_1TGSkUDN3pZmqVutVx8A0ITp';
const STRIPE_PRICE_YEARLY = 'price_1TGSkUDN3pZmqVutZ3WFvmrY';

// ─────────────────────────────────────────────────────────────
// BRAND PALETTE — change BRAND to swap accent color everywhere
// ─────────────────────────────────────────────────────────────
// const BRAND = { accent: '#e85d04', accent2: '#c44b00', light: '#ff9f5a', bg12: 'rgba(232,93,4,.12)', bg04: 'rgba(232,93,4,.04)', bg40: 'rgba(232,93,4,.4)' };  // Orange (original — close to Strava)
// const BRAND = { accent: '#2563eb', accent2: '#1d4ed8', light: '#93c5fd', bg12: 'rgba(37,99,235,.12)', bg04: 'rgba(37,99,235,.04)', bg40: 'rgba(37,99,235,.4)' };  // Deep blue
// const BRAND = { accent: '#e63946', accent2: '#c1121f', light: '#f4a4ab', bg12: 'rgba(230,57,70,.12)', bg04: 'rgba(230,57,70,.04)', bg40: 'rgba(230,57,70,.4)' };  // Coral
const BRAND = { accent: '#dd6b20', accent2: '#c05621', light: '#f6ad55', bg12: 'rgba(221,107,32,.12)', bg04: 'rgba(221,107,32,.04)', bg40: 'rgba(221,107,32,.4)' };  // Warm orange (distinct from Strava #FC5200)

// ── Subscription state ──
let _userSubscription = null;

async function loadSubscriptionStatus() {
  if (_local) return;
  if (!_sbSession) return;
  const { data } = await _sbClient
    .from('subscriptions')
    .select('status, plan_type, current_period_end, cancel_at_period_end')
    .eq('user_id', _sbSession.user.id)
    .maybeSingle();
  _userSubscription = data || null;
  updatePremiumUI();
}

function isPremium() {
  if (_local) return true; // Every analytics feature is available offline.
  if (!_userSubscription) return false;
  const { status, current_period_end } = _userSubscription;
  if (status === 'active' || status === 'trialing') return true;
  if (status === 'past_due' && current_period_end) {
    return new Date(current_period_end) > new Date();
  }
  return false;
}

let _checkoutInFlight = false;
async function startCheckout(planType) {
  if (_local) return;
  if (_checkoutInFlight) return;
  _checkoutInFlight = true;
  const priceId = planType === 'yearly' ? STRIPE_PRICE_YEARLY : STRIPE_PRICE_MONTHLY;
  const btns = document.querySelectorAll('[onclick^="startCheckout("]');
  const origLabels = [...btns].map(b => b.innerHTML);
  btns.forEach(b => { b.disabled = true; b.style.opacity = '0.6'; b.style.pointerEvents = 'none'; });
  const restoreBtns = () => {
    btns.forEach((b, i) => { b.disabled = false; b.style.opacity = ''; b.style.pointerEvents = ''; b.innerHTML = origLabels[i]; });
    _checkoutInFlight = false;
  };
  try {
    const session = await _sbClient.auth.getSession();
    const token = session?.data?.session?.access_token;
    if (!token) { alert('Not logged in'); restoreBtns(); return; }
    const resp = await fetch(SUPABASE_URL + '/functions/v1/stripe-checkout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + token,
        'apikey': SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({ action: 'create_checkout', price_id: priceId }),
    });
    const text = await resp.text();
    console.log('Checkout response:', resp.status, text);
    if (!resp.ok) {
      alert('Checkout error (' + resp.status + '): ' + text);
      restoreBtns();
      return;
    }
    const data = JSON.parse(text);
    if (!data.url) {
      alert('Checkout error: no URL in response: ' + text);
      restoreBtns();
      return;
    }
    window.location.href = data.url;
  } catch (e) {
    console.error('Checkout exception:', e);
    alert('Checkout error: ' + e.message);
    restoreBtns();
  }
}

async function openBillingPortal() {
  if (_local) return;
  const btns = document.querySelectorAll('[onclick="openBillingPortal()"]');
  const origLabels = [...btns].map(b => b.textContent);
  btns.forEach(b => { b.disabled = true; b.textContent = 'Loading…'; });
  try {
    const session = await _sbClient.auth.getSession();
    const token = session?.data?.session?.access_token;
    if (!token) { alert('Not logged in'); return; }
    const resp = await fetch(SUPABASE_URL + '/functions/v1/stripe-checkout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + token,
        'apikey': SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({ action: 'create_portal' }),
    });
    const text = await resp.text();
    if (!resp.ok) {
      alert('Billing portal error (' + resp.status + '): ' + text);
      btns.forEach((b, i) => { b.disabled = false; b.textContent = origLabels[i]; });
      return;
    }
    const data = JSON.parse(text);
    if (!data.url) {
      alert('Billing portal error: no URL in response');
      btns.forEach((b, i) => { b.disabled = false; b.textContent = origLabels[i]; });
      return;
    }
    window.location.href = data.url;
  } catch (e) {
    console.error('Billing portal exception:', e);
    alert('Failed to open billing portal. Please try again.');
    btns.forEach((b, i) => { b.disabled = false; b.textContent = origLabels[i]; });
  }
}

function updatePremiumUI() {
  if (_local) return;
  const freeEl = document.getElementById('subscription-free');
  const activeEl = document.getElementById('subscription-active');
  const pastDueEl = document.getElementById('subscription-past-due');
  if (!freeEl) return;

  freeEl.style.display = 'none';
  activeEl.style.display = 'none';
  pastDueEl.style.display = 'none';
  if (!_userSubscription || _userSubscription.status === 'inactive' || _userSubscription.status === 'canceled') {
    freeEl.style.display = 'flex';
  } else if (_userSubscription.status === 'past_due') {
    pastDueEl.style.display = 'flex';
  } else {
    activeEl.style.display = 'flex';
    const statusLabel = _userSubscription.status === 'trialing' ? 'Trial' : 'Active';
    document.getElementById('sub-status-label').textContent = statusLabel;
    document.getElementById('sub-plan-type').textContent =
      (_userSubscription.plan_type === 'yearly' ? 'Yearly' : 'Monthly') + ' plan';
    const endDate = new Date(_userSubscription.current_period_end).toLocaleDateString();
    document.getElementById('sub-period-info').textContent =
      _userSubscription.cancel_at_period_end
        ? `Ends on ${endDate}`
        : `Renews ${endDate}`;
  }

  // Update tab lock indicators
  document.querySelectorAll('.tab[data-premium]').forEach(el => {
    if (isPremium()) {
      el.classList.remove('premium-locked');
    } else {
      el.classList.add('premium-locked');
    }
  });

  // Show demo notice on subscription page when using sample data
  const demoNotice = document.getElementById('sub-demo-notice');
  if (demoNotice) demoNotice.style.display = _usingSampleData ? 'flex' : 'none';

  // Dismiss teaser overlay if user is actually premium (handles race with async subscription load)
  if (isPremium()) {
    if (_proTeaserTimer) { clearTimeout(_proTeaserTimer); _proTeaserTimer = null; }
    const overlay = document.getElementById('pro-teaser-overlay');
    if (overlay && overlay.classList.contains('active')) {
      overlay.classList.remove('active');
      document.body.style.overflow = '';
    }
  }
}

function showUpgradePrompt() {
  switchTab('settings');
  switchSettingsTab('subscription');
}

// HTML escaping to prevent XSS when inserting external data into innerHTML
function escapeHtml(str) {
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

// ── In-memory preferences (loaded from Supabase on init) ────
let _prefs = {
  theme: 'light',
  unit_pref: 'lb',
  hiit_label: 'Crossfit',
  bodyweight: null,
  bw_volume_enabled: false,
  auto_reload: { liftosaur: true, hevy: false, strava: false },
  strava_fetch_period: null,
  strava_autopush: false,
  strava_pushed_ids: [],
  orm_formula: 'epley',
  show_hybrid_tab: null,
  sex: null,
  age: null,
  mev: 10,
  mrv: 20,
  workout_goal_monthly: 20,
  workout_goal_weekly: 4,
  workout_source_preferences: {},
};

// ── In-memory credentials (loaded from Supabase on init) ────
let _creds = {
  liftosaur: null,  // { api_key }
  hevy: null,       // { api_key }
  strava: null,     // { access_token, expires_at, athlete }
};

let _initAppPromise = null;
let _initAppUserId = null;

// ── Strava rate-limit (persisted to localStorage) ───────────
let _stravaRateLimitUntil = parseInt(localStorage.getItem('strava_rate_limit_until') || '0');

function resetInitAppState() {
  _initAppPromise = null;
  _initAppUserId = null;
}

function initAppForCurrentSession() {
  const userId = _sbSession?.user?.id || null;
  if (!userId) return Promise.resolve();

  if (_initAppPromise && _initAppUserId === userId) {
    return _initAppPromise;
  }

  _initAppUserId = userId;
  _initAppPromise = initApp().catch((err) => {
    if (_initAppUserId === userId) resetInitAppState();
    throw err;
  });
  return _initAppPromise;
}

// ── Auth helpers ──────────────────────────────────────────────
async function handleLogout() {
  await _sbClient.auth.signOut();
  _sbSession = null;
  resetInitAppState();
  workouts = []; hevyWorkouts = []; stravaActivities = []; allWorkouts = [];
  if ('caches' in window) caches.delete('barbellistics-v20');
  window.location.href = '/';
}

function showAuthSection() {
  hideAppLoading();
  window.location.href = '/';
}

function hideAppLoading() {
  const el = document.getElementById('app-loading');
  if (!el || el.classList.contains('fade-out')) return;
  el.classList.add('fade-out');
  setTimeout(() => el.remove(), 150);
}

function showAppSection() {
  document.getElementById('app-header').style.display = '';
  const emailEl = document.getElementById('settings-user-email');
  if (emailEl && _sbSession?.user) emailEl.textContent = _sbSession.user.email;
}

// ── Cloud sync helpers ───────────────────────────────────────
async function loadPreferencesFromCloud() {
  if (!_local && !_sbSession) return;
  const { data } = _local ? { data: await _local.getPreferences() } : await _sbClient.from('user_preferences')
    .select('*').eq('user_id', _sbSession.user.id).single();
  if (data) {
    if (data.theme) _prefs.theme = data.theme;
    if (data.unit_pref) _prefs.unit_pref = data.unit_pref;
    if (data.hiit_label) _prefs.hiit_label = data.hiit_label;
    if (data.bodyweight != null) _prefs.bodyweight = Number(data.bodyweight);
    if (data.bw_volume_enabled != null) _prefs.bw_volume_enabled = !!data.bw_volume_enabled;
    if (data.auto_reload) _prefs.auto_reload = data.auto_reload;
    if (data.strava_fetch_period != null) _prefs.strava_fetch_period = data.strava_fetch_period;
    if (data.strava_autopush != null) _prefs.strava_autopush = !!data.strava_autopush;
    if (data.strava_pushed_ids) _prefs.strava_pushed_ids = data.strava_pushed_ids;
    if (data.orm_formula) _prefs.orm_formula = data.orm_formula;
    if (data.show_hybrid_tab != null) _prefs.show_hybrid_tab = data.show_hybrid_tab;
    if (data.sex) _prefs.sex = data.sex;
    if (data.age != null) _prefs.age = data.age;
    if (data.mev != null) _prefs.mev = data.mev;
    if (data.mrv != null) _prefs.mrv = data.mrv;
    if (data.workout_goal_monthly != null) _prefs.workout_goal_monthly = data.workout_goal_monthly;
    if (data.workout_goal_weekly != null) _prefs.workout_goal_weekly = data.workout_goal_weekly;
    if (data.workout_source_preferences) _prefs.workout_source_preferences = window.BarbellisticsWorkoutModel.preferences(data.workout_source_preferences);
  }
  if (_local) {
    window.BarbellisticsExerciseAliases?.load(data?.exercise_aliases);
    window.BarbellisticsMuscleMap?.load(data?.muscle_map_body);
    window.BarbellisticsSports?.load(data);
    _localPreferencesLoaded = true;
  }
}

// Cross-device last-sync timestamps (ms). Populated from connected_services
// on boot; kept in sync with DB + localStorage on every setLastSync() call.
const _dbLastSync = {};

async function loadCredentialsFromCloud() {
  if (_local) return; // Milestone one imports files; no cloud credentials.
  if (!_sbSession) return;
  const { data } = await _sbClient.from('connected_services')
    .select('service, credentials, last_sync_at').eq('user_id', _sbSession.user.id);
  if (data) {
    for (const row of data) {
      // connected_services now contains only non-sensitive metadata.
      // Secrets (API keys, tokens) are encrypted in service_secrets (server-only).
      _creds[row.service] = { ...(_creds[row.service] || {}), ...(row.credentials || {}) };
      if (row.last_sync_at) _dbLastSync[row.service] = Date.parse(row.last_sync_at);
    }
  }
}

async function savePreferencesToCloud(updates) {
  if (_local) {
    try { return await _local.savePreferences(updates); }
    catch (error) { return { ok: false, error: error.message }; }
  }
  if (!_sbSession) return { ok: false, error: 'Not logged in' };
  const { error } = await _sbClient.from('user_preferences').upsert({
    user_id: _sbSession.user.id,
    ...updates,
    updated_at: new Date().toISOString()
  }, { onConflict: 'user_id' });
  if (error) { console.error('savePreferencesToCloud failed:', error.message); return { ok: false, error: error.message }; }
  return { ok: true };
}

async function saveCredentialToCloud(service, credentials) {
  if (!_sbSession) return;
  await _sbClient.from('connected_services').upsert({
    user_id: _sbSession.user.id,
    service,
    credentials,
    updated_at: new Date().toISOString()
  }, { onConflict: 'user_id,service' });
}

async function deleteCredentialFromCloud(service) {
  if (!_sbSession) return;
  // Delete from connected_services; a Postgres trigger (trg_delete_service_secrets)
  // automatically cleans up the corresponding encrypted row in service_secrets.
  await _sbClient.from('connected_services')
    .delete().eq('user_id', _sbSession.user.id).eq('service', service);
  // Drop the cross-device cooldown timestamp so reconnect lets them sync
  // immediately without waiting on a stale cooldown.
  delete _dbLastSync[service];
  localStorage.removeItem('barbellistics_last_sync_' + service);
  delete _sourceSyncState[service];
}

async function syncWorkoutsToCloud(source, workoutList) {
  if (_local && _usingSampleData) return; // Demo stays in memory, separate from real data.
  if (_local) return _local.saveWorkouts(source, workoutList);
  if (!_sbSession || !workoutList.length) return;
  // ARCH RISK: This is the central cloud-write path for every workout source.
  // Keep row shape, conflict keys, chunking, and timeout behavior aligned with
  // loadWorkoutsFromCloud() and the workouts table migration constraints.
  const rows = workoutList.map(w => {
    const dt = w.date || w.start_date;
    const isoDate = dt instanceof Date ? dt.toISOString() : (dt || new Date().toISOString());
    return {
      user_id: _sbSession.user.id,
      source,
      source_id: w._sourceId || w.id?.toString() || isoDate,
      workout_date: isoDate,
      data: { ...w, date: isoDate }
    };
  });
  // Use raw fetch against PostgREST — the Supabase JS SDK has been observed to silently
  // wedge on its internal auth lock, leaving .upsert() hanging forever. Raw fetch gives
  // us real HTTP semantics and a working AbortController timeout.
  // Chunk to stay under PostgREST's payload size tolerance.
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 20000);
    let resp;
    try {
      resp = await fetch(`${SUPABASE_URL}/rest/v1/workouts?on_conflict=user_id,source,source_id`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${_sbSession.access_token}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify(chunk),
        signal: ctrl.signal,
      });
    } catch (err) {
      clearTimeout(t);
      const aborted = err?.name === 'AbortError';
      console.error(`syncWorkoutsToCloud(${source}) fetch failed:`, err);
      throw new Error(aborted ? `[${source}] upsert timed out after 20s` : `[${source}] ${err?.message || 'network error'}`);
    }
    clearTimeout(t);
    if (!resp.ok) {
      const body = await resp.text().catch(() => '');
      console.error(`syncWorkoutsToCloud(${source}) ${resp.status}:`, body);
      throw new Error(`[${source}] ${resp.status} ${body.slice(0, 200) || resp.statusText}`);
    }
  }
}

async function loadWorkoutsFromCloud(source, { since = null, until = null } = {}) {
  if (_local) return hydrateSavedWorkouts(await _local.loadWorkouts(source, { since, until }));
  if (!_sbSession) return [];
  // Supabase default limit is 1000 rows — paginate to get all
  const all = [];
  const PAGE = 1000;
  const MAX_PAGES = 100;
  let from = 0, pageNum = 0;
  while (pageNum < MAX_PAGES) {
    let q = _sbClient.from('workouts')
      .select('data').eq('user_id', _sbSession.user.id).eq('source', source)
      .order('workout_date', { ascending: true })
      .range(from, from + PAGE - 1);
    if (since) q = q.gte('workout_date', since);
    if (until) q = q.lt('workout_date', until);
    const { data, error } = await q;
    if (error) {
      console.error(`loadWorkoutsFromCloud(${source}) error:`, error);
      throw error;
    }
    if (!data || !data.length) break;
    all.push(...data);
    if (data.length < PAGE) break;
    from += PAGE;
    pageNum++;
  }
  return hydrateSavedWorkouts(all.map(r => r.data));
}

// Both storage implementations restore the same in-memory workout shape.
function hydrateSavedWorkouts(rows) {
  return rows.map(w => {
    if (w.date && !(w.date instanceof Date)) w.date = new Date(w.date);
    // Enrich exercises with current muscle group classifications (handles reclassifications + secondaries)
    for (const ex of (w.exercises || [])) {
      const mg = getMuscleGroup(ex.name, ex.equipment);
      ex.muscleGroup = mg.primary;
      ex.secondaryMuscleGroups = mg.secondaryGroups;
    }
    return w;
  });
}

async function deleteWorkoutsFromCloud(source) {
  if (_local) return _local.deleteWorkouts(source);
  if (!_sbSession) return;
  await _sbClient.from('workouts')
    .delete().eq('user_id', _sbSession.user.id).eq('source', source);
}

// Delete a single workout row by its (source, source_id) key. Surfaces errors
// so callers can keep the local arrays and the cloud in sync (never silent).
async function deleteWorkoutRowFromCloud(source, sourceId) {
  if (_local && _usingSampleData) throw new Error('Return to your data before deleting a workout.');
  if (_local) return _local.deleteWorkouts(source, sourceId);
  if (!_sbSession) throw new Error('Not signed in');
  const { error } = await _sbClient.from('workouts')
    .delete()
    .eq('user_id', _sbSession.user.id)
    .eq('source', source)
    .eq('source_id', String(sourceId));
  if (error) throw error;
}

// Dedup a workout list by stable per-source key; later entries win, preserving input order.
function dedupWorkoutsBySourceId(list) {
  const seen = new Map();
  for (const w of list) {
    const key = w._sourceId || w.id?.toString() ||
      (w.date instanceof Date ? w.date.toISOString() : (w.date || ''));
    if (!key) { seen.set(Symbol(), w); continue; }
    seen.set(key, w);
  }
  return [...seen.values()];
}

function showHistoryLoadingPill() {
  const pill = document.getElementById('history-loading-pill');
  if (pill) pill.style.display = '';
}

function hideHistoryLoadingPill() {
  const pill = document.getElementById('history-loading-pill');
  if (pill) pill.style.display = 'none';
}

// Re-fetch the recent (last 12 months) slice from Supabase when the tab regains
// focus, so changes made on another device show up without a full reload.
// Debounced to avoid hammering Supabase on rapid tab switching.
let _lastRecentRefresh = 0;
const RECENT_REFRESH_DEBOUNCE_MS = 2 * 60 * 1000;
let _recentRefreshInFlight = false;

async function refreshRecentFromCloud() {
  if (!_sbSession) return;
  if (_recentRefreshInFlight) return;
  if (Date.now() - _lastRecentRefresh < RECENT_REFRESH_DEBOUNCE_MS) return;
  _recentRefreshInFlight = true;
  _lastRecentRefresh = Date.now();
  try {
    const sinceISO = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString();
    const sinceMs = Date.parse(sinceISO);
    const [rLift, rHevy, rStrong, rStrava, rManual] = await Promise.all([
      loadWorkoutsFromCloud('liftosaur', { since: sinceISO }),
      loadWorkoutsFromCloud('hevy',      { since: sinceISO }),
      loadWorkoutsFromCloud('strong',    { since: sinceISO }),
      loadWorkoutsFromCloud('strava',    { since: sinceISO }),
      loadWorkoutsFromCloud('manual',    { since: sinceISO })
    ]);

    const olderThan = arr => arr.filter(w => {
      const raw = w.date || w.start_date;
      const d = raw instanceof Date ? raw.getTime() : Date.parse(raw);
      return Number.isFinite(d) && d < sinceMs;
    });
    const fp = a => a.map(w => (w._sourceId || w.id || '') + '|' +
      (w.date instanceof Date ? w.date.toISOString() : (w.date || w.start_date || ''))).sort().join('\n');

    const before = [workouts, hevyWorkouts, strongWorkouts, stravaActivities, manualWorkouts].map(fp);
    workouts         = [...olderThan(workouts),         ...rLift];
    hevyWorkouts     = [...olderThan(hevyWorkouts),     ...rHevy];
    strongWorkouts   = [...olderThan(strongWorkouts),   ...rStrong];
    stravaActivities = [...olderThan(stravaActivities), ...rStrava];
    manualWorkouts   = [...olderThan(manualWorkouts),   ...rManual];
    const after  = [workouts, hevyWorkouts, strongWorkouts, stravaActivities, manualWorkouts].map(fp);

    if (before.some((f, i) => f !== after[i])) { showDashboard(); updateDataSection(); }
  } catch (err) {
    console.warn('refreshRecentFromCloud failed:', err);
  } finally {
    _recentRefreshInFlight = false;
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') refreshRecentFromCloud();
});

// ─────────────────────────────────────────────────────────────
// STATE
// ─────────────────────────────────────────────────────────────
let workouts = [];          // all parsed Liftosaur workouts
let hevyWorkouts = [];      // all parsed Hevy workouts
let strongWorkouts = [];    // all parsed Strong CSV workouts
let stravaActivities = [];  // all synced Strava activities
let manualWorkouts = [];    // AI-parsed workouts logged directly by the user
let allWorkouts = [];       // merged Liftosaur + Hevy + Strong + Strava + Manual workouts
let _historyFullyLoaded = false; // true after Phase 5 (background history load) completes
let _localWorkoutHistoryReady = false; // PR celebrations require a successful read of older workouts.
let charts   = {};
// ARCH RISK: These globals are the app's informal state container. A future
// refactor should move them gradually into an explicit AppState object instead
// of changing state shape and render behavior in the same PR.

// Custom Chart.js plugin: draws a dashed horizontal goal line
const goalLinePlugin = {
  id: 'goalLine',
  afterDraw(chart) {
    const goal = chart.options?.plugins?.goalLine?.value;
    if (goal == null) return;
    const yScale = chart.scales.y;
    const yPixel = yScale.getPixelForValue(goal);
    if (yPixel < yScale.top || yPixel > yScale.bottom) return;
    const ctx = chart.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = chart.options.plugins.goalLine.color || cv('--accent');
    ctx.lineWidth = 2;
    ctx.moveTo(chart.chartArea.left, yPixel);
    ctx.lineTo(chart.chartArea.right, yPixel);
    ctx.stroke();
    // Label
    const label = chart.options.plugins.goalLine.label || '';
    if (label) {
      ctx.setLineDash([]);
      ctx.font = '600 10px system-ui, sans-serif';
      // Chart.js leaves its own text alignment on the context; set ours so the text
      // sits centred in the pill instead of riding up and being clipped.
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const pad = 6, h = 16, w = ctx.measureText(label).width + pad * 2;
      const lx = chart.chartArea.left + 4;
      const ly = Math.max(chart.chartArea.top - h / 2, yPixel - h - 2);
      ctx.fillStyle = chart.options.plugins.goalLine.color || cv('--accent');
      ctx.beginPath();
      ctx.roundRect(lx, ly, w, h, 4);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillText(label, lx + pad, ly + h / 2 + 0.5);
    }
    ctx.restore();
  }
};
Chart.register(goalLinePlugin);

// Draw glow overlay on goal-met bars (called once after animation completes)
function _animateGoalBars(chart, counts, goal) {
  if (!chart || !chart.canvas) return;
  const meta = chart.getDatasetMeta(0);
  if (!meta || !meta.data) return;
  const ctx = chart.ctx;
  ctx.save();
  for (let i = 0; i < counts.length; i++) {
    if (counts[i] < goal) continue;
    const bar = meta.data[i];
    if (!bar) continue;
    const { x, y, width, base } = bar.getProps(['x', 'y', 'width', 'base']);
    const barW = width || 20;
    const barH = base - y;
    // Outer glow
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = cv('--green');
    ctx.shadowColor = cv('--green');
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.roundRect(x - barW / 2 - 2, y - 2, barW + 4, barH + 2, 4);
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  ctx.restore();
}

// Workouts-per-week/month bars: green = goal met, neutral grey = below goal.
// Grey (not blue) so the bars never read as the "cardio" category colour.
function _goalBarColors(counts, goal) {
  const met = cv('--green'), below = cv('--muted') + '80';
  return counts.map(c => c >= goal ? met : below);
}
function _goalBarLegend() {
  const muted = cv('--muted');
  return {
    display: true, position: 'bottom', onClick: null,
    labels: {
      color: muted, font: { size: 11 }, padding: 10, usePointStyle: true, pointStyle: 'circle',
      generateLabels: () => [
        { text: 'Goal met', fillStyle: cv('--green'), strokeStyle: cv('--green'), fontColor: muted, pointStyle: 'circle', lineWidth: 0, hidden: false, datasetIndex: 0 },
        { text: 'Below goal', fillStyle: muted + '80', strokeStyle: muted + '80', fontColor: muted, pointStyle: 'circle', lineWidth: 0, hidden: false, datasetIndex: 0 },
      ],
    },
  };
}
function _goalBarTooltip(count, goal) {
  const n = ` ${count} workout${count !== 1 ? 's' : ''}`;
  return count >= goal ? `${n} · goal met (${goal})` : `${n} · ${goal - count} below goal (${goal})`;
}

function upsertChart(id, config) {
  // ARCH RISK: Many render functions rely on Chart.js instances being mutated
  // in place here. If this helper is extracted, verify every chart mode switch,
  // theme change, and plugin option still updates without stale config.
  const existing = charts[id];
  if (existing) {
    const newDs = config.data.datasets;
    const oldDs = existing.data.datasets;
    // Mutate labels in-place (splice avoids replacing the proxy-tracked array reference)
    existing.data.labels.splice(0, existing.data.labels.length, ...(config.data.labels ?? []));
    if (newDs.length === oldDs.length) {
      // Same dataset count: update dataset properties in-place.
      // Avoid replacing the whole array to prevent Chart.js _scriptable proxy recursion errors.
      newDs.forEach((ds, i) => {
        oldDs[i].data = ds.data;
        if (ds.backgroundColor !== undefined) oldDs[i].backgroundColor = ds.backgroundColor;
        if (ds.borderColor     !== undefined) oldDs[i].borderColor     = ds.borderColor;
        if (ds.borderRadius    !== undefined) oldDs[i].borderRadius    = ds.borderRadius;
        if (ds.pointRadius !== undefined) oldDs[i].pointRadius = ds.pointRadius;
        if (ds.pointBackgroundColor !== undefined) oldDs[i].pointBackgroundColor = ds.pointBackgroundColor;
        if (ds.pointBorderColor !== undefined) oldDs[i].pointBorderColor = ds.pointBorderColor;
        if (ds.pointBorderWidth !== undefined) oldDs[i].pointBorderWidth = ds.pointBorderWidth;
        if (ds.pointHoverRadius !== undefined) oldDs[i].pointHoverRadius = ds.pointHoverRadius;
      });
    } else {
      // Dataset count changed (e.g. muscle groups) — replace the whole array.
      existing.data.datasets = newDs;
    }
    // Propagate any scalar scale options (e.g. min/max) that must update with data
    const newScales = config.options?.scales || {};
    for (const axis of Object.keys(newScales)) {
      for (const prop of ['min', 'max']) {
        if (newScales[axis][prop] !== undefined) existing.options.scales[axis][prop] = newScales[axis][prop];
      }
    }
    // Propagate top-level and plugin options that can change between renders
    if (config.options?.cutout !== undefined) existing.options.cutout = config.options.cutout;
    if (config.options?.plugins?.legend) Object.assign(existing.options.plugins.legend, config.options.plugins.legend);
    if (config.options?.plugins?.goalLine) existing.options.plugins.goalLine = config.options.plugins.goalLine;
    // Tooltip callbacks close over per-render data (metric, goal, sessions);
    // write them to the raw config so update() re-resolves the fresh closures.
    const rawTooltip = existing.config.options?.plugins?.tooltip;
    if (config.options?.plugins?.tooltip?.callbacks && rawTooltip) rawTooltip.callbacks = config.options.plugins.tooltip.callbacks;
    if (config.options?.animation) existing.options.animation = config.options.animation;
    existing.update();
    return existing;
  }
  destroyChart(id);
  const canvasId = id + 'Chart';
  const el = document.getElementById(canvasId) || document.getElementById(id);
  if (!el) return null;
  charts[id] = new Chart(el, config);
  return charts[id];
}

// Toggle chart 3-dot menu tooltip on tap; share button inside tooltip
document.addEventListener('click', function(e) {
  const shareBtn = e.target.closest('.chart-tip-share');
  if (shareBtn) { e.stopPropagation(); shareChart(shareBtn); return; }
  const btn = e.target.closest('.chart-info-btn');
  if (btn) {
    const tip = btn.nextElementSibling;
    if (tip) { tip.classList.toggle('show'); e.stopPropagation(); }
    return;
  }
  // Close any open tooltip when clicking elsewhere (but not inside a tooltip)
  if (!e.target.closest('.chart-info-tooltip')) {
    document.querySelectorAll('.chart-info-tooltip.show').forEach(t => t.classList.remove('show'));
  }
});

// ── Chart share / download ─────────────────────────
const _shareSvg = '<svg viewBox="0 0 24 24"><path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>';
const _dotsSvg = '<svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="12" cy="19" r="1.5"/></svg>';
let _shareLogoImg = null;

(function preloadShareLogo() {
  const img = new Image();
  img.onload = () => { _shareLogoImg = img; };
  img.src = 'icon.svg';
})();

function injectChartMenus() {
  document.querySelectorAll('.chart-card').forEach(card => {
    const canvas = card.querySelector('canvas');
    if (!canvas) return;
    const h3 = card.querySelector('h3');
    if (!h3) return;

    // Add share button inside existing tooltips
    const existingTip = card.querySelector('.chart-info-tooltip');
    if (existingTip && !existingTip.querySelector('.chart-tip-share')) {
      const shareBtn = document.createElement('button');
      shareBtn.className = 'chart-tip-share';
      shareBtn.setAttribute('data-canvas', canvas.id);
      shareBtn.innerHTML = _shareSvg + ' Save image';
      existingTip.appendChild(shareBtn);
      return;
    }

    // Charts without a menu: add 3-dot button + tooltip with share
    if (card.querySelector('.chart-info-wrap')) return;
    const wrap = document.createElement('span');
    wrap.className = 'chart-info-wrap';
    wrap.innerHTML = '<span class="chart-info-btn" tabindex="0">' + _dotsSvg + '</span>' +
      '<span class="chart-info-tooltip"><button class="chart-tip-share" data-canvas="' + canvas.id + '">' + _shareSvg + ' Save image</button></span>';
    h3.appendChild(wrap);
  });
}
document.addEventListener('DOMContentLoaded', injectChartMenus);

async function shareChart(btn) {
  const canvasId = btn.getAttribute('data-canvas');
  const card = btn.closest('.chart-card');
  const chartCanvas = document.getElementById(canvasId);
  if (!chartCanvas) return;

  // Close the tooltip
  const tip = btn.closest('.chart-info-tooltip');
  if (tip) tip.classList.remove('show');

  // Get title from h3 — only direct text nodes (skip tooltip/button text)
  const h3 = card.querySelector('h3');
  let title = 'Chart';
  if (h3) {
    title = '';
    h3.childNodes.forEach(n => { if (n.nodeType === 3) title += n.textContent; });
    title = title.trim();
  }

  // Theme-aware background
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const bg = isDark ? '#1e1e1e' : '#ffffff';
  const textColor = isDark ? '#e0e0e0' : '#1a1a1a';

  const titleBarH = 72;
  const brandBarH = 56;
  const pad = 24;
  const cw = chartCanvas.width;
  const ch = chartCanvas.height;
  const totalW = cw + pad * 2;
  const totalH = titleBarH + ch + brandBarH + pad * 2;

  const tmp = document.createElement('canvas');
  tmp.width = totalW;
  tmp.height = totalH;
  const ctx = tmp.getContext('2d');

  // Background
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, totalW, totalH);

  // Title bar
  ctx.fillStyle = textColor;
  ctx.font = 'bold 28px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, pad, titleBarH / 2 + 2);

  // Chart image
  ctx.drawImage(chartCanvas, pad, titleBarH + pad, cw, ch);

  // Branding bar
  const brandY = titleBarH + pad + ch + pad;
  ctx.fillStyle = BRAND.accent;
  ctx.beginPath();
  ctx.roundRect(pad, brandY, cw, brandBarH, [0, 0, 8, 8]);
  ctx.fill();

  // Logo icon in brand bar
  const logoSize = 34;
  const logoX = pad + 14;
  const logoY = brandY + (brandBarH - logoSize) / 2;
  if (_shareLogoImg) {
    ctx.drawImage(_shareLogoImg, logoX, logoY, logoSize, logoSize);
  }

  // Brand text + URL
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.textBaseline = 'middle';
  const brandTextX = logoX + logoSize + 10;
  const brandCenterY = brandY + brandBarH / 2 + 1;
  ctx.fillText('Barbellistics', brandTextX, brandCenterY);
  // URL right-aligned
  ctx.font = '16px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillText('barbellistics.com', pad + cw - 14, brandCenterY);
  ctx.textAlign = 'left';

  // Export
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  try {
    const blob = await new Promise(r => tmp.toBlob(r, 'image/png'));
    const file = new File([blob], `${slug}.png`, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title });
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }
  } catch (err) {
    if (err.name !== 'AbortError') console.error('Share failed:', err);
  }
}

// ── Workout detail: save full-workout summary image ──
async function saveWorkoutDetailImage() {
  if (_wdCurrentIdx == null) return;
  const w = _wlFiltered[_wdCurrentIdx];
  if (!w) return;

  const btn = document.getElementById('wd-save-btn');
  if (btn) btn.classList.add('saving');

  try {
    const u = dispUnit();
    const title = w.dayName || w.name || w.program || 'Workout';
    const date = w.date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    const score = w.effortScore;
    const exercises = w.exercises || [];
    const vol = workoutVolume(w);
    const totalSets = exercises.reduce((a, ex) => a + ex.sets.length, 0);
    const rpeArr = exercises.flatMap(ex => ex.sets).filter(s => s.rpe != null).map(s => s.rpe);
    const avgRpe = rpeArr.length ? (rpeArr.reduce((a, b) => a + b, 0) / rpeArr.length).toFixed(1) : null;

    const stats = [];
    if (vol > 0) stats.push({ val: fmtNum(vol), lbl: `VOLUME (${u})` });
    stats.push({ val: String(totalSets), lbl: 'TOTAL SETS' });
    if (w.duration) stats.push({ val: fmtDuration(w.duration), lbl: 'DURATION' });
    if (avgRpe) stats.push({ val: avgRpe, lbl: 'AVG RPE' });
    if (w.avgHeartRate) stats.push({ val: String(Math.round(w.avgHeartRate)), lbl: 'AVG HR' });

    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const bg = isDark ? '#1e1e1e' : '#ffffff';
    const surface = isDark ? '#2a2a2a' : '#f5f5f7';
    const textColor = isDark ? '#e5e7eb' : '#1a1a1a';
    const muted = isDark ? '#9ca3af' : '#6b7280';
    const borderCol = isDark ? '#3a3a3a' : '#e5e7eb';

    const W = 1080;
    const H = 1080;
    const pad = 48;
    const tmp = document.createElement('canvas');
    tmp.width = W; tmp.height = H;
    const ctx = tmp.getContext('2d');

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Title + date
    ctx.fillStyle = textColor;
    ctx.font = 'bold 44px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.textBaseline = 'top';
    const titleMaxW = W - pad * 2 - 120;
    let titleText = title;
    if (ctx.measureText(titleText).width > titleMaxW) {
      while (titleText.length > 4 && ctx.measureText(titleText + '…').width > titleMaxW) titleText = titleText.slice(0, -1);
      titleText += '…';
    }
    ctx.fillText(titleText, pad, pad);
    ctx.fillStyle = muted;
    ctx.font = '24px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText(date, pad, pad + 58);

    // Effort badge (top-right circle)
    if (score != null) {
      const r = 46;
      const cx = W - pad - r;
      const cy = pad + r;
      const color = score > 75 ? '#ef4444' : score > 50 ? '#f59e0b' : score > 25 ? '#10b981' : '#6b7280';
      ctx.strokeStyle = color;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.font = 'bold 36px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(score), cx, cy + 2);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
    }

    // Stat tiles row
    const tileY = pad + 116;
    const tileH = 104;
    const cols = Math.min(stats.length, 4);
    const gap = 14;
    const tileW = (W - pad * 2 - gap * (cols - 1)) / cols;
    for (let i = 0; i < cols; i++) {
      const x = pad + i * (tileW + gap);
      ctx.fillStyle = surface;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, tileY, tileW, tileH, 14); else ctx.rect(x, tileY, tileW, tileH);
      ctx.fill();
      ctx.fillStyle = textColor;
      ctx.font = 'bold 38px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(stats[i].val, x + tileW / 2, tileY + tileH / 2 - 11);
      ctx.fillStyle = muted;
      ctx.font = '18px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(stats[i].lbl, x + tileW / 2, tileY + tileH / 2 + 28);
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    // Muscle Activation radar (single graph). Fallback: top exercises volume list.
    const brandH = 72;
    const brandY = H - brandH - pad;
    const sectY = tileY + tileH + 28;
    const sectH = brandY - sectY - 20;
    ctx.fillStyle = surface;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(pad, sectY, W - pad * 2, sectH, 16); else ctx.rect(pad, sectY, W - pad * 2, sectH);
    ctx.fill();
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = muted;
    ctx.font = 'bold 20px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('MUSCLE ACTIVATION', pad + 24, sectY + 22);

    const radarCanvas = document.getElementById('wd-radar-canvas');
    if (_wdRadarChart && radarCanvas) {
      const maxImg = Math.min(W - pad * 2 - 40, sectH - 80);
      const imgSize = Math.max(200, Math.min(maxImg, 560));
      const imgX = pad + ((W - pad * 2) - imgSize) / 2;
      const imgY = sectY + 60 + Math.max(0, (sectH - 60 - imgSize) / 2);
      ctx.drawImage(radarCanvas, imgX, imgY, imgSize, imgSize);
    } else {
      // Fallback — top exercises by volume
      const exVols = exercises.map(ex => ({
        name: ex.equipment ? `${ex.name}, ${ex.equipment}` : ex.name,
        vol: ex.sets.reduce((a, s) => a + effectiveSetWeight(ex.name, s.weight, s.unit) * s.reps, 0),
        color: MUSCLE_COLORS[ex.muscleGroup || 'Other'] || '#8892b0',
      })).filter(e => e.vol > 0).sort((a, b) => b.vol - a.vol).slice(0, 6);
      const maxVol = Math.max(...exVols.map(e => e.vol), 1);
      const listY = sectY + 60;
      const rowH = 44;
      const labelW = 300;
      for (let i = 0; i < exVols.length; i++) {
        const e = exVols[i];
        const y = listY + i * rowH;
        ctx.fillStyle = textColor;
        ctx.font = '22px -apple-system, BlinkMacSystemFont, sans-serif';
        ctx.textBaseline = 'middle';
        let n = e.name;
        while (ctx.measureText(n).width > labelW - 16 && n.length > 4) n = n.slice(0, -1);
        if (n !== e.name) n += '…';
        ctx.fillText(n, pad + 24, y + rowH / 2);
        const barX = pad + 24 + labelW;
        const barW = W - pad * 2 - labelW - 160;
        const fillW = (e.vol / maxVol) * barW;
        ctx.fillStyle = borderCol;
        ctx.fillRect(barX, y + rowH / 2 - 8, barW, 16);
        ctx.fillStyle = e.color;
        ctx.fillRect(barX, y + rowH / 2 - 8, fillW, 16);
        ctx.fillStyle = muted;
        ctx.font = '20px -apple-system, BlinkMacSystemFont, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(`${fmtNum(e.vol)} ${u}`, W - pad - 24, y + rowH / 2);
        ctx.textAlign = 'left';
      }
      ctx.textBaseline = 'top';
    }

    // Brand bar
    ctx.fillStyle = BRAND.accent;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(pad, brandY, W - pad * 2, brandH, 12); else ctx.rect(pad, brandY, W - pad * 2, brandH);
    ctx.fill();
    const logoSize = 40;
    if (_shareLogoImg) ctx.drawImage(_shareLogoImg, pad + 18, brandY + (brandH - logoSize) / 2, logoSize, logoSize);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('Barbellistics', pad + 18 + logoSize + 12, brandY + brandH / 2 + 1);
    ctx.font = '20px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.textAlign = 'right';
    ctx.fillText('barbellistics.com', W - pad - 18, brandY + brandH / 2 + 1);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    const slug = (title || 'workout').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'workout';
    const datePart = w.date.toISOString().slice(0, 10);
    const blob = await new Promise(r => tmp.toBlob(r, 'image/png'));
    const file = new File([blob], `${slug}-${datePart}.png`, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title });
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }
  } catch (err) {
    if (err.name !== 'AbortError') {
      console.error('Save workout image failed:', err);
      alert('Could not save the image. Please try again.');
    }
  } finally {
    if (btn) btn.classList.remove('saving');
  }
}

const DEFAULT_PERIOD = _local ? 28 : 365;
let activePeriod = DEFAULT_PERIOD; // null = all, number = days, or named string
let _customStart = null, _customEnd = null;  // for 'custom' period

// ── Sample data mode ─────────────────────────────────────────
let _usingSampleData = localStorage.getItem('barbellistics_sample_data') === 'true';

// ── Workout list pagination (Fix 5) ─────────────────────────
let _wlFiltered  = [];   // full filtered+sorted list (newest first)
let _wlPage      = 0;    // next page index to render
let _wlObserver  = null; // IntersectionObserver for sentinel
const WL_PAGE_SIZE = 30;
// ─────────────────────────────────────────────────────────────

// ── Render cache (Fix 1, 2, 3) ───────────────────────────────
let _fwCache     = null;   // cached getFilteredWorkouts() result
let _fwCacheKey  = null;   // cache key; null = dirty
let _statsCache  = {};     // key → { weeklyStats, muscleVol, allPRs }
let _tabDirty    = {};     // tab name → bool; true = needs re-render

function invalidateRenderCache() {
  _fwCache = null; _fwCacheKey = null;
  _statsCache = {};
  const tabs = ['overview','progress','prs','volume','cardio','crossfit','endurance','comparison','standards','workouts'];
  for (const t of tabs) _tabDirty[t] = true;
  if (_local) _tabDirty.trainingload = true;
}

function _fwKey(fw) {
  if (!fw.length) return 'empty';
  return fw.length + '|' + fw[0].date.getTime() + '|' + fw[fw.length - 1].date.getTime();
}
// ─────────────────────────────────────────────────────────────
let activeWorkoutTypeFilter = 'all'; // 'all' | 'weightlifting' | 'hiit' | 'cardio'
let activeWorkoutSourceFilter = 'all'; // 'all' | 'liftosaur' | 'hevy'

// Global secondary-muscle toggle for Volume tab (default: include)
let _includeSecondary = true;
function setSecondaryMuscles(include, btn) {
  _includeSecondary = include;
  const toggle = document.getElementById('secondary-toggle');
  if (toggle) toggle.querySelectorAll('.mtog').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  const fw = getFilteredWorkouts();
  renderMonthlyMuscleChart(fw);
  renderMevMrvChart(fw);
  renderFreqMuscleChart(fw);
  renderMuscleVolumeChart(fw);
  renderPPLChart(fw);
}
let calTypeFilter = 'all'; // 'all' | 'rest' | 'lifting' | 'cardio' | 'hiit' | 'mixed'

function setCalFilter(type) {
  calTypeFilter = type;
  document.querySelectorAll('.cal-legend-item').forEach(el => {
    el.classList.toggle('active', el.dataset.filter === type);
  });
  renderCalendar(getFilteredWorkouts());
}

// ─────────────────────────────────────────────────────────────
// THEME & PREFERENCES (backed by in-memory _prefs + Supabase)
// ─────────────────────────────────────────────────────────────

// Fraction of bodyweight used as load for volume calculation.
// Exercises NOT listed here do NOT include bodyweight in volume.
const BW_MULTIPLIER = {
  'Pull Up':1,'Wide Pull Up':1,'Chin Up':1,'Muscle Up':1,
  'Chest Dip':1,'Triceps Dip':1,'Dip':1,'Dips':1,
  'Push Up':0.64,'Push Ups':0.64,
  'Handstand Push Up':1,
  'Inverted Row':0.65,
  'Pistol Squat':0.85,
  'Bench Dip':0.7,
  'Glute Bridge':0.5,'Single Leg Bridge':0.5,'Glute Bridge March':0.5,
  'Single Leg Glute Bridge On Bench':0.5,'Single Leg Glute Bridge Straight Leg':0.5,
  'Single Leg Glute Bridge Bent Knee':0.5,'Single Leg Hip Thrust':0.5,
  'Pull Ups':1,'Chin Ups':1,'Tricep Dips':1,
  'Nordic Curl':0.8,'Nordic Hamstring Curl':0.8,
  'Sissy Squat':0.7,
  'Back Extension':0.5,'Hyperextension':0.5,'Reverse Hyperextension':0.5,
};

// ─────────────────────────────────────────────────────────────
// NORMATIVE STRENGTH STANDARDS (P25/P50/P75/P100 in kg)
// ── Strength Standards & Age Multipliers ───────────────────────
// Primary source: Supabase tables (strength_standards, age_multipliers)
// Fallback: inline defaults below (used if DB fetch fails)
const _FALLBACK_AGE_MULTIPLIERS = {
  male:   {'20-29':1,'30-39':1,'40-49':0.95,'50-59':0.85,'60-69':0.72,'70+':0.58},
  female: {'20-29':1,'30-39':1,'40-49':0.95,'50-59':0.86,'60-69':0.74,'70+':0.60}
};
// Populated from DB via loadStrengthStandards(); falls back to inline data
let _strengthStandards = null; // { exercise: { sex: { weightClass: [p25,p50,p75,p100] } } }
let _ageMultipliers = null;    // { sex: { ageBand: multiplier } }

async function loadStrengthStandards() {
  try {
    const localStandards = _local ? await _local.getStandards() : null;
    // Load strength standards
    const { data: stdRows, error: stdErr } = _local ? { data: localStandards.strength_standards } : await _sbClient
      .from('strength_standards')
      .select('exercise, sex, weight_class, p25, p50, p75, p100');
    if (!stdErr && stdRows && stdRows.length > 0) {
      _strengthStandards = {};
      for (const r of stdRows) {
        if (!_strengthStandards[r.exercise]) _strengthStandards[r.exercise] = {};
        if (!_strengthStandards[r.exercise][r.sex]) _strengthStandards[r.exercise][r.sex] = {};
        _strengthStandards[r.exercise][r.sex][r.weight_class] = [
          Number(r.p25), Number(r.p50), Number(r.p75), r.p100 != null ? Number(r.p100) : null
        ];
      }
    }
    // Load age multipliers
    const { data: ageRows, error: ageErr } = _local ? { data: localStandards.age_multipliers } : await _sbClient
      .from('age_multipliers')
      .select('sex, age_band, multiplier');
    if (!ageErr && ageRows && ageRows.length > 0) {
      _ageMultipliers = {};
      for (const r of ageRows) {
        if (!_ageMultipliers[r.sex]) _ageMultipliers[r.sex] = {};
        _ageMultipliers[r.sex][r.age_band] = Number(r.multiplier);
      }
    }
  } catch (e) {
    console.warn('Failed to load strength standards from DB, using fallback:', e);
  }
  // Apply fallbacks if DB fetch returned nothing
  if (!_ageMultipliers) _ageMultipliers = _FALLBACK_AGE_MULTIPLIERS;
}
function _getStrengthStandards() { return _strengthStandards; }
function _getAgeMultipliers() { return _ageMultipliers || _FALLBACK_AGE_MULTIPLIERS; }

// Map user exercise names → normative lift names (case-insensitive lookup)
const _EXERCISE_TO_STANDARD_RAW = {
  'Squat':'Back Squat','Back Squat':'Back Squat','Barbell Squat':'Back Squat','Low Bar Squat':'Back Squat','High Bar Squat':'Back Squat','Barbell Back Squat':'Back Squat',
  'Bench Press':'Bench Press','Flat Bench Press':'Bench Press','Barbell Bench Press':'Bench Press','Flat Barbell Bench Press':'Bench Press',
  'Deadlift':'Deadlift','Conventional Deadlift':'Deadlift','Barbell Deadlift':'Deadlift',
  'Overhead Press':'Overhead Press','OHP':'Overhead Press','Military Press':'Overhead Press','Standing Press':'Overhead Press','Barbell Overhead Press':'Overhead Press','Shoulder Press':'Overhead Press','Standing Barbell Overhead Press':'Overhead Press',
  'Front Squat':'Front Squat','Barbell Front Squat':'Front Squat',
  'Sumo Deadlift':'Sumo Deadlift','Barbell Sumo Deadlift':'Sumo Deadlift',
  'Romanian Deadlift':'Romanian Deadlift','RDL':'Romanian Deadlift','Barbell Romanian Deadlift':'Romanian Deadlift',
  'Barbell Row':'Barbell Row','Bent Over Row':'Barbell Row','Bent Over Barbell Row':'Barbell Row','Barbell Bent Over Row':'Barbell Row',
  'Incline Bench Press':'Incline Bench Press','Incline Barbell Bench Press':'Incline Bench Press',
  'Hip Thrust':'Hip Thrust','Barbell Hip Thrust':'Hip Thrust',
  'Barbell Curl':'Barbell Curl','Curl':'Barbell Curl','EZ Bar Curl':'Barbell Curl',
  'Close Grip Bench Press':'Close-Grip Bench Press','Close-Grip Bench Press':'Close-Grip Bench Press','Close Grip Barbell Bench Press':'Close-Grip Bench Press',
  'Pendlay Row':'Pendlay Row','Barbell Pendlay Row':'Pendlay Row',
  'Leg Press':'Leg Press','Machine Leg Press':'Leg Press',
  'Lat Pulldown':'Lat Pulldown','Cable Lat Pulldown':'Lat Pulldown','Machine Lat Pulldown':'Lat Pulldown',
  'Dumbbell Bench Press':'Dumbbell Bench Press','DB Bench Press':'Dumbbell Bench Press','Dumbbell Flat Bench Press':'Dumbbell Bench Press',
  'Dumbbell Shoulder Press':'Dumbbell Shoulder Press','DB Shoulder Press':'Dumbbell Shoulder Press','Dumbbell Overhead Press':'Dumbbell Shoulder Press','Seated Dumbbell Shoulder Press':'Dumbbell Shoulder Press',
  'Pull Up':'Weighted Pull-Up','Weighted Pull Up':'Weighted Pull-Up','Weighted Pull-Up':'Weighted Pull-Up','Pull Ups':'Weighted Pull-Up','Chin Up':'Weighted Pull-Up','Chin Ups':'Weighted Pull-Up','Weighted Chin Up':'Weighted Pull-Up',
  'Dip':'Weighted Dip','Weighted Dip':'Weighted Dip','Weighted Dips':'Weighted Dip','Dips':'Weighted Dip','Tricep Dip':'Weighted Dip','Tricep Dips':'Weighted Dip',
};
// Build case-insensitive lookup
const EXERCISE_TO_STANDARD = {};
for (const [k, v] of Object.entries(_EXERCISE_TO_STANDARD_RAW)) EXERCISE_TO_STANDARD[k.toLowerCase()] = v;

// Ordered: Big 3 → Total → then grouped by muscle
// Legs → Chest/Push → Back/Pull → Shoulders → Arms
const ALL_STANDARD_LIFTS = [
  'Back Squat', 'Bench Press', 'Deadlift',        // Big 3
  '__BIG3_TOTAL__',                                 // Big 3 Total (sentinel)
  'Front Squat', 'Leg Press', 'Hip Thrust',        // Legs
  'Sumo Deadlift', 'Romanian Deadlift',            // Posterior chain
  'Incline Bench Press', 'Close-Grip Bench Press', 'Dumbbell Bench Press', // Chest/push
  'Barbell Row', 'Pendlay Row', 'Lat Pulldown', 'Weighted Pull-Up',       // Back/pull
  'Overhead Press', 'Dumbbell Shoulder Press',      // Shoulders
  'Barbell Curl', 'Weighted Dip',                   // Arms
];
const BIG3_LIFTS = ['Back Squat', 'Bench Press', 'Deadlift'];
// Milestone clubs (in lbs) for Big 3 Total
const TOTAL_CLUBS = [
  { lbs: 500, label: '500 lb Club', color: '#94a3b8' },
  { lbs: 750, label: '750 lb Club', color: '#60a5fa' },
  { lbs: 1000, label: '1000 lb Club', color: '#f59e0b' },
  { lbs: 1200, label: '1200 lb Club', color: '#ef4444' },
  { lbs: 1500, label: '1500 lb Club', color: '#8b5cf6' },
];

const HIIT_LABEL_DEFAULT = 'Crossfit';
function getHiitLabel() { return _prefs.hiit_label || HIIT_LABEL_DEFAULT; }
// A provider activity type for display: the user's HIIT label instead of
// "HighIntensityIntervalTraining", spaced words for the rest ("VirtualRide" → "Virtual ride").
function activityTypeLabel(type) {
  if (!type) return '';
  if (type === 'HighIntensityIntervalTraining' || type === 'HIIT') return getHiitLabel();
  return String(type).replace(/([a-z])([A-Z])/g, (_, a, b) => `${a} ${b.toLowerCase()}`);
}
function applyHiitLabel() {
  const label = getHiitLabel();
  document.querySelectorAll('.hiit-label').forEach(el => el.textContent = label);
  const inp = document.getElementById('settings-hiit-label');
  if (inp) inp.value = label;
  const sectionTitle = document.getElementById('crossfit-section-title');
  if (sectionTitle) sectionTitle.textContent = label;
}
function saveHiitLabel() {
  const val = (document.getElementById('settings-hiit-label').value || '').trim();
  if (!val) return;
  _prefs.hiit_label = val;
  savePreferencesToCloud({ hiit_label: val });
  applyHiitLabel();
  // Re-render anything that uses the label in JS-built HTML
  const fw = getFilteredWorkouts();
  renderCalendar(fw);
  updatePeriodInfo();
  renderStats(fw);
  renderWorkoutsTab();
}

// ─────────────────────────────────────────────────────────────
// 1RM FORMULA PREFERENCE
// ─────────────────────────────────────────────────────────────
function save1RMFormula(val) {
  _prefs.orm_formula = val;
  savePreferencesToCloud({ orm_formula: val });
  invalidateRenderCache();
  refreshAllCharts();
}

function apply1RMFormulaSetting() {
  const sel = document.getElementById('settings-1rm-formula');
  if (sel) sel.value = _prefs.orm_formula || 'epley';
}

// ─────────────────────────────────────────────────────────────
// HYBRID TRAINING TAB PREFERENCE
// ─────────────────────────────────────────────────────────────
function shouldShowHybridTab() {
  if (_local) return _prefs.show_hybrid_tab !== false;
  if (_prefs.show_hybrid_tab !== null) return _prefs.show_hybrid_tab;
  const c = _creds.strava;
  return _usingSampleData || allWorkouts.some(w => w.workoutType === 'hiit' || w.workoutType === 'cardio') ||
    !!(c && (c.connected || c.access_token || c.expires_at || c.athlete));
}

// The desktop adds tabs to this list and replaces the visibility rule (js/local-sports.js).
let CONDITIONING_TABS = ['cardio', 'crossfit', 'endurance'];
function isConditioningTabVisible(name) { return shouldShowHybridTab(); }

function updateHybridTabVisibility() {
  for (const name of CONDITIONING_TABS) {
    const show = isConditioningTabVisible(name);
    const tabBtn = document.querySelector(`.tab[onclick="switchTab('${name}')"]`);
    if (tabBtn) tabBtn.style.display = show ? '' : 'none';
    const mobBtn = document.querySelector(`.mob-more-item[data-tab="${name}"]`);
    if (mobBtn) mobBtn.style.display = show ? '' : 'none';
  }
  const anyShown = CONDITIONING_TABS.some(isConditioningTabVisible);
  document.querySelectorAll('[data-conditioning-nav]').forEach(group => { group.hidden = !anyShown; });
  // Don't leave a tab while older history is still loading: Auto may show it once everything is in.
  const active = _getActiveTab();
  if (CONDITIONING_TABS.includes(active) && !isConditioningTabVisible(active) && (!_local || _historyFullyLoaded)) switchTab('overview');
  if (_local) window.BarbellisticsLocalUI?.syncNavigation(_getActiveTab());
}

function saveHybridTabPref(val) {
  _prefs.show_hybrid_tab = val === 'auto' ? null : val === 'true';
  savePreferencesToCloud({ show_hybrid_tab: _prefs.show_hybrid_tab });
  updateHybridTabVisibility();
}

function applyHybridTabSetting() {
  const sel = document.getElementById('settings-hybrid-tab');
  if (sel) sel.value = _prefs.show_hybrid_tab === null ? 'auto' : String(_prefs.show_hybrid_tab);
}

// ─────────────────────────────────────────────────────────────
// WEIGHT UNIT PREFERENCE
// ─────────────────────────────────────────────────────────────
function dispUnit() { return _prefs.unit_pref || 'lb'; }
function normUnit(u)   { return (u || 'lb').toLowerCase().replace(/lbs?/, 'lb').replace(/kgs?/, 'kg'); }

// Convert a stored weight value to the preferred display unit (with rounding)
function toDisplayWeight(weight, srcUnit) {
  if (!weight) return 0;
  const pref = dispUnit();
  const src  = normUnit(srcUnit);
  if (src === pref) return pref === 'lb' ? Math.round(weight) : Math.round(weight * 10) / 10;
  if (src === 'kg' && pref === 'lb') return Math.round(weight * 2.20462);
  if (src === 'lb' && pref === 'kg') return Math.round(weight / 2.20462 * 10) / 10;
  return weight;
}

function saveUnitPref(unit) {
  _prefs.unit_pref = unit;
  savePreferencesToCloud({ unit_pref: unit });
  // Update toggle UI
  document.querySelectorAll('.unit-btn').forEach(b => b.classList.toggle('active', b.dataset.unit === unit));
  applyBodyweightDisplay(); // reflect new unit on the BW input
  if (document.getElementById('dashboard').style.display !== 'none') refreshAllCharts();
}

// ─────────────────────────────────────────────────────────────
// BODYWEIGHT VOLUME TRACKING
// ─────────────────────────────────────────────────────────────

/** Get stored bodyweight in kg (canonical). Returns 0 if not set. */
function getBodyweightKg() {
  const v = _prefs.bodyweight;
  return (v != null && isFinite(v) && v > 0) ? v : 0;
}

/** Get stored bodyweight in the user's preferred display unit. */
function getBodyweightDisplay() {
  const kg = getBodyweightKg();
  if (!kg) return 0;
  return toDisplayWeight(kg, 'kg');
}

/** Is bodyweight volume tracking enabled? On by default once a bodyweight is set. */
function isBwVolumeEnabled() {
  return getBodyweightKg() > 0 && _prefs.bw_volume_enabled !== false;
}

/** Save bodyweight from the settings input (value is in user's display unit). */
function saveBodyweight() {
  const inp = document.getElementById('settings-bodyweight');
  if (!inp) return;
  const val = parseFloat(inp.value);
  if (!isFinite(val) || val <= 0) {
    _prefs.bodyweight = null;
  } else {
    // Convert to kg for storage
    const kg = dispUnit() === 'lb' ? val / 2.20462 : val;
    _prefs.bodyweight = Math.round(kg * 100) / 100;
  }
  savePreferencesToCloud({ bodyweight: _prefs.bodyweight });
  _statsCache = {}; // clear cached stats
  if (document.getElementById('dashboard').style.display !== 'none') refreshAllCharts();
}

/** Toggle BW volume tracking on/off. */
function toggleBwVolume() {
  const cb = document.getElementById('settings-bw-toggle');
  if (cb) {
    _prefs.bw_volume_enabled = cb.checked;
    savePreferencesToCloud({ bw_volume_enabled: cb.checked });
  }
  _statsCache = {};
  if (document.getElementById('dashboard').style.display !== 'none') refreshAllCharts();
}

/** Sync the bodyweight input display to the current unit. */
function applyBodyweightDisplay() {
  const inp = document.getElementById('settings-bodyweight');
  if (!inp) return;
  const kg = getBodyweightKg();
  const unitLabel = document.getElementById('bw-unit-label');
  if (unitLabel) unitLabel.textContent = dispUnit();
  if (kg > 0) {
    inp.value = getBodyweightDisplay();
  } else {
    inp.value = '';
  }
  const cb = document.getElementById('settings-bw-toggle');
  if (cb) cb.checked = isBwVolumeEnabled();
}

/**
 * Returns the effective weight for a single set in the user's display unit,
 * factoring in bodyweight for exercises in BW_MULTIPLIER.
 * @param {string} exerciseName - base exercise name (without equipment)
 * @param {number} weight - stored weight value
 * @param {string} unit - stored unit
 * @returns {number} effective weight in display unit
 */
function effectiveSetWeight(exerciseName, weight, unit) {
  const dw = toDisplayWeight(weight, unit);
  if (!isBwVolumeEnabled()) return dw;
  const mult = BW_MULTIPLIER[exerciseName];
  if (mult == null) return dw;
  return getBodyweightDisplay() * mult + dw;
}

function applyTheme(theme, persist = true) {
  document.documentElement.setAttribute('data-theme', theme);
  document.getElementById('theme-btn').innerHTML = theme === 'dark'
    ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>'
    : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>';
  _prefs.theme = theme;
  if (persist && ((_local && _localPreferencesLoaded) || _sbSession)) savePreferencesToCloud({ theme });
  // Update Chart.js global defaults for new theme colors
  updateChartDefaults();
  // Re-render charts with new colors if dashboard visible
  if (document.getElementById('dashboard').style.display !== 'none') {
    refreshAllCharts();
  }
}

function updateChartDefaults() {
  if (typeof Chart === 'undefined') return;
  const g = cv('--chart-grid');
  Chart.defaults.borderColor = g;
  Chart.defaults.scale.grid.color = g;
  Chart.defaults.scale.border.color = g;
}

function toggleTheme() {
  const cur = document.documentElement.getAttribute('data-theme');
  applyTheme(cur === 'dark' ? 'light' : 'dark');
}

// CSS var reader for chart colors
function cv(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

// One colour per workout category, defined once as CSS tokens (--cat-*) so the
// calendar, Training Split and per-category charts always agree, in both themes.
const CATEGORY_COLOR_VARS = { weightlifting: '--cat-lifting', lifting: '--cat-lifting', hiit: '--cat-hiit', cardio: '--cat-cardio' };
const CATEGORY_FALLBACK = { '--cat-lifting': '#dd6b20', '--cat-hiit': '#7c3aed', '--cat-cardio': '#2563eb' };
function categoryColor(type) {
  const name = CATEGORY_COLOR_VARS[type] || '--cat-cardio';
  return cv(name) || CATEGORY_FALLBACK[name];
}

function chartOpts(extra = {}) {
  return {
    responsive: true, maintainAspectRatio: false,
    plugins: { legend: { display: false } },
    scales: {
      x: { border: { color: cv('--chart-grid') }, grid: { color: cv('--chart-grid') }, ticks: { color: cv('--muted'), maxTicksLimit: 12, font: { size: 10 } } },
      y: { border: { color: cv('--chart-grid') }, grid: { color: cv('--chart-grid') }, ticks: { color: cv('--muted') } }
    },
    ...extra
  };
}

// ─────────────────────────────────────────────────────────────
// STRAVA CONSTANTS & CLASSIFICATION
// ─────────────────────────────────────────────────────────────
const STRAVA_API = 'https://www.strava.com/api/v3';

// The shared model owns activity categories; charts use the same HIIT types.
const STRAVA_HIIT_TYPES = new Set(window.BarbellisticsWorkoutModel.HIIT_TYPES);

function classifyStravaActivity(type) {
  return window.BarbellisticsWorkoutModel.activityType(type);
}

// Icon for activity type
function activityIcon(type) {
  return '';
}

// ─────────────────────────────────────────────────────────────
// BUILD UNIFIED WORKOUT LIST
// Build one derived entry per confidently matched session. A shared day alone
// never merges records. Exercise and activity-metric priorities are independent.
// ─────────────────────────────────────────────────────────────
function buildAllWorkouts() {
  // ARCH RISK: This function defines the canonical workout shape used by every
  // tab. Changes here can alter PRs, volume, cardio, comparison, search, and
  // Strava push behavior even when those screens are not touched directly.
  invalidateRenderCache();

  allWorkouts = window.BarbellisticsWorkoutModel.build({
    liftosaur:workouts, hevy:hevyWorkouts, strong:strongWorkouts,
    strava:stravaActivities, manual:manualWorkouts,
    garmin:_local ? window.BarbellisticsLocalIntegrations.rows() : [],
  }, _prefs.workout_source_preferences);
  computeEffortScores(allWorkouts);
}

// ─────────────────────────────────────────────────────────────
// PERIOD FILTER
// ─────────────────────────────────────────────────────────────
const _morePeriods = [730, 1825, 3650, null, 'custom'];

function setPeriod(period, btn) {
  activePeriod = period;
  invalidateRenderCache();
  document.querySelectorAll('.period-pill').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  // Close the "More" dropdown and clear its active states
  closePeriodMore();
  // Update "More" button highlight if period lives inside it
  syncMoreBtnHighlight();
  // Show/hide custom range inputs (mobile)
  const cr = document.getElementById('custom-range');
  if (cr) cr.style.display = period === 'custom' ? 'flex' : 'none';
  syncPeriodSelect();
  if (period !== 'custom') { updatePeriodInfo(); refreshAllCharts(); }
}

function togglePeriodMore(btn) {
  const dd = document.getElementById('period-more-dropdown');
  const isOpen = dd.classList.contains('open');
  if (isOpen) { closePeriodMore(); return; }
  dd.classList.add('open');
  btn.classList.add('active');
  // Close on outside click
  setTimeout(() => document.addEventListener('click', _closePeriodMoreOutside, { once: true }), 0);
}

function _closePeriodMoreOutside(e) {
  const wrap = document.querySelector('.period-more-wrap');
  if (wrap && !wrap.contains(e.target)) closePeriodMore();
  else setTimeout(() => document.addEventListener('click', _closePeriodMoreOutside, { once: true }), 0);
}

function closePeriodMore() {
  const dd = document.getElementById('period-more-dropdown');
  if (dd) dd.classList.remove('open');
  const ci = document.getElementById('period-custom-inline');
  if (ci) ci.style.display = 'none';
  syncMoreBtnHighlight();
}

function syncMoreBtnHighlight() {
  const btn = document.getElementById('period-more-btn');
  if (!btn) return;
  const inMore = _morePeriods.includes(activePeriod);
  btn.classList.toggle('active', inMore);
  // Also highlight the correct item in the dropdown
  document.querySelectorAll('.period-more-item').forEach(item => {
    const onclick = item.getAttribute('onclick') || '';
    const m = onclick.match(/setPeriodFromMore\(([^)]+)\)/);
    if (!m) return;
    const raw = m[1].trim();
    const val = raw === 'null' ? null : raw === "'custom'" ? 'custom' : isNaN(raw) ? raw.replace(/'/g, '') : Number(raw);
    item.classList.toggle('active', val === activePeriod || (val == activePeriod && val !== null));
  });
}

function setPeriodFromMore(period) {
  if (period === 'custom') {
    // Show custom date inputs inside the dropdown
    const ci = document.getElementById('period-custom-inline');
    if (ci) ci.style.display = 'flex';
    activePeriod = 'custom';
    // Highlight pills
    document.querySelectorAll('.period-pill').forEach(b => b.classList.remove('active'));
    syncMoreBtnHighlight();
    syncPeriodSelect();
    return;
  }
  activePeriod = period;
  invalidateRenderCache();
  // Clear main pills
  document.querySelectorAll('.period-pill').forEach(b => b.classList.remove('active'));
  closePeriodMore();
  syncMoreBtnHighlight();
  syncPeriodSelect();
  // Hide mobile custom range
  const cr = document.getElementById('custom-range');
  if (cr) cr.style.display = 'none';
  updatePeriodInfo();
  refreshAllCharts();
}

function syncPeriodSelect() {
  const val = activePeriod === null ? '' : String(activePeriod);
  document.querySelectorAll('.period-select').forEach(sel => sel.value = val);
}

function setPeriodFromSelect(val) {
  const period = val === '' ? null : val === 'custom' ? 'custom' : isNaN(val) ? val : Number(val);
  if (_local && period === 'custom') {
    const { start, end } = getPeriodRange();
    document.getElementById('custom-range').style.display = 'flex';
    const startInput = document.getElementById('custom-start-mobile');
    const endInput = document.getElementById('custom-end-mobile');
    startInput.max = endInput.max = localDateStr(new Date());
    startInput.value = localDateStr(_customStart || start || end);
    endInput.value = localDateStr(_customEnd || end);
    applyCustomRange();
    return;
  }
  activePeriod = period;
  invalidateRenderCache();
  document.querySelectorAll('.period-pill').forEach(b => {
    const onclick = b.getAttribute('onclick') || '';
    const m = onclick.match(/setPeriod\(([^,]+)/);
    const raw = m ? m[1].trim() : 'null';
    const bVal = raw === 'null' ? null : isNaN(raw) ? raw.replace(/'/g, '') : Number(raw);
    b.classList.toggle('active', bVal == period);
  });
  syncMoreBtnHighlight();
  // Show/hide custom range inputs (mobile)
  const cr = document.getElementById('custom-range');
  if (cr) cr.style.display = period === 'custom' ? 'flex' : 'none';
  syncPeriodSelect();
  if (period !== 'custom') { updatePeriodInfo(); refreshAllCharts(); }
}

function applyCustomRange() {
  // Desktop inputs
  const sd = document.getElementById('custom-start');
  const ed = document.getElementById('custom-end');
  // Mobile inputs
  const sm = document.getElementById('custom-start-mobile');
  const em = document.getElementById('custom-end-mobile');
  const s = _local ? sm.value : (sd && sd.value) || (sm && sm.value);
  const e = _local ? em.value : (ed && ed.value) || (em && em.value);
  if (_local) {
    sm.setCustomValidity(s ? '' : 'Choose a start date.');
    em.setCustomValidity(e && e < s ? 'Choose an end date on or after the start date.' : '');
    if (!sm.reportValidity() || !em.reportValidity()) return;
  }
  if (!s) return;
  _customStart = new Date(s + 'T00:00:00');
  _customEnd = e ? new Date(e + 'T23:59:59.999') : null;
  // Sync both sets of inputs
  if (sd) sd.value = s;
  if (sm) sm.value = s;
  if (ed && e) ed.value = e;
  if (em && e) em.value = e;
  activePeriod = 'custom';
  invalidateRenderCache();
  syncPeriodSelect();
  updatePeriodInfo();
  refreshAllCharts();
}

function getPeriodRange() {
  const now = new Date();
  now.setHours(23, 59, 59, 999);

  if (!activePeriod) return { start: null, end: _local ? now : null };

  if (typeof activePeriod === 'number') {
    const start = new Date();
    start.setDate(start.getDate() - activePeriod + (_local ? 1 : 0));
    start.setHours(0, 0, 0, 0);
    return { start, end: _local ? now : null };
  }

  // Week helpers — Monday-based
  function startOfWeek(d) {
    const day = d.getDay(); // 0=Sun
    const diff = (day === 0 ? -6 : 1 - day);
    const r = new Date(d);
    r.setDate(d.getDate() + diff);
    r.setHours(0, 0, 0, 0);
    return r;
  }
  function endOfWeek(d) {
    const r = new Date(startOfWeek(d));
    r.setDate(r.getDate() + 6);
    r.setHours(23, 59, 59, 999);
    return r;
  }

  if (activePeriod === 'this-week') {
    return { start: startOfWeek(now), end: _local ? now : null };
  }
  if (activePeriod === 'last-week') {
    const prevMonday = startOfWeek(now);
    prevMonday.setDate(prevMonday.getDate() - 7);
    return { start: prevMonday, end: endOfWeek(prevMonday) };
  }
  if (activePeriod === 'custom') {
    return { start: _customStart || null, end: _customEnd || (_local ? now : null) };
  }
  return { start: null, end: null };
}

function getPeriodStart() {
  return getPeriodRange().start;
}

function workoutCalendarDay(workout) {
  return workout._calendarDay || localDateStr(workout.date);
}

function workoutDisplayDate(workout) {
  return _local && workout._calendarDay ? new Date(`${workout._calendarDay}T12:00:00`) : workout.date;
}

function calendarDaySpan(start, end) {
  return (Date.parse(end) - Date.parse(start)) / 86400000;
}

function workoutsInPeriod(workouts, start, end) {
  if (!_local) return start ? workouts.filter(w => w.date >= start && (!end || w.date <= end)) : workouts;
  const firstDay = start && localDateStr(start), lastDay = end && localDateStr(end);
  return workouts.filter(workout => {
    const day = workoutCalendarDay(workout);
    return (!firstDay || day >= firstDay) && (!lastDay || day <= lastDay);
  });
}

function getFilteredWorkouts() {
  const key = String(activePeriod) + '|' + activeWorkoutTypeFilter + '|' + activeWorkoutSourceFilter;
  if (_fwCache && _fwCacheKey === key) return _fwCache;
  const { start, end } = getPeriodRange();
  const src = allWorkouts.length ? allWorkouts : workouts;
  _fwCache    = workoutsInPeriod(src, start, end);
  _fwCacheKey = key;
  return _fwCache;
}

// The canonical projection contains only resistance exercises in this field.
function getFilteredLiftWorkouts() {
  return getFilteredWorkouts().filter(w => w.exercises && w.exercises.length > 0);
}

// Returns cardio + HIIT workouts
function getFilteredCardioWorkouts() {
  return getFilteredWorkouts().filter(w => ['cardio','hiit'].includes(w.workoutType));
}

function updatePeriodInfo() {
  const fw = getFilteredWorkouts();
  const el = document.getElementById('period-info');
  if (!fw.length) { el.textContent = ''; return; }
  const liftCount = fw.filter(w => w.workoutType === 'weightlifting').length;
  const cardioCount = fw.filter(w => w.workoutType !== 'weightlifting').length;
  let summary = `${fw.length} activit${fw.length !== 1 ? 'ies' : 'y'}`;
  if (liftCount && cardioCount) summary += ` (${liftCount} lifting · ${cardioCount} cardio/${getHiitLabel()})`;
  el.textContent = `${summary} · ${fmtDate(fw[0].date)} – ${fmtDate(fw[fw.length-1].date)}`;
}

function _getActiveTab() {
  return document.querySelector('.tab.active')?.getAttribute('onclick')?.match(/'(\w+)'/)?.[1] || 'overview';
}

function _renderForTab(name, fw) {
  if (_local && name === 'volume') {
    const tab = document.getElementById(`tab-${name}`);
    tab.classList.toggle('desktop-empty-period', !fw.length);
    if (!fw.length) return;
  }
  const lfw = fw.filter(w => w.exercises && w.exercises.length > 0);
  if (name === 'overview' && !_local) {
    renderWeeklyCharts(fw); renderMuscleChart(fw); renderTopExercises(fw); renderCalendar(fw); renderEffortTrend(fw);
  }
  if (name === 'progress')  renderProgressChart();
  if (name === 'volume')    renderVolumeTab(lfw);
  if (name === 'prs')       renderPRTable(lfw);
  if (name === 'workouts')  renderWorkoutsList(fw);
  if (name === 'cardio')    renderHybridSection();
  if (_local && name === 'trainingload') renderEffortTrend(fw);
  if (name === 'crossfit')  renderCrossfitSection();
  if (name === 'endurance') renderCardioTab();
  if (name === 'comparison') renderComparisonTab(fw);
  if (name === 'standards') renderStrengthStandards(fw);
}

function refreshAllCharts() {
  invalidateRenderCache();
  updateHybridTabVisibility();
  const fw = getFilteredWorkouts();
  updatePeriodInfo();
  if (!fw.length && !_local && !['cardio','crossfit','endurance','comparison','standards','prs','progress'].includes(_getActiveTab())) return;
  if (fw.length && !_local) renderStats(fw);
  const activeTab = _getActiveTab();
  _tabDirty[activeTab] = false;
  _renderForTab(activeTab, fw);
}

// ─────────────────────────────────────────────────────────────
// EXERCISE DATABASE (muscle group mapping)
// ─────────────────────────────────────────────────────────────

// Maps Liftosaur's specific muscle names to display categories (used when parsing API responses)
const MUSCLE_TO_GROUP = {
  'Pectoralis Major Clavicular Head':'Chest','Pectoralis Major Sternal Head':'Chest','Serratus Anterior':'Chest',
  'Latissimus Dorsi':'Back','Trapezius Upper Fibers':'Back','Trapezius Middle Fibers':'Back',
  'Trapezius Lower Fibers':'Back','Erector Spinae':'Back','Teres Major':'Back','Teres Minor':'Back','Infraspinatus':'Back',
  'Quadriceps':'Legs','Hamstrings':'Legs','Gluteus Maximus':'Legs','Gluteus Medius':'Legs',
  'Gastrocnemius':'Legs','Soleus':'Legs','Adductor Magnus':'Legs','Adductor Longus':'Legs',
  'Adductor Brevis':'Legs','Tensor Fasciae Latae':'Legs','Iliopsoas':'Legs','Sartorius':'Legs',
  'Tibialis Anterior':'Legs','Pectineous':'Legs',
  'Deltoid Anterior':'Shoulders','Deltoid Lateral':'Shoulders','Deltoid Posterior':'Shoulders','Levator Scapulae':'Shoulders',
  'Biceps Brachii':'Arms','Brachialis':'Arms','Brachioradialis':'Arms','Triceps Brachii':'Arms',
  'Wrist Flexors':'Arms','Wrist Extensors':'Arms',
  'Rectus Abdominis':'Core','Obliques':'Core','Sternocleidomastoid':'Shoulders','Splenius':'Back',
};

// Hevy's API reports muscles as lowercase snake_case identifiers (e.g. 'lats',
// 'upper_back', 'triceps') rather than the full anatomical names Liftosaur uses.
// Map them onto our 7 app groups so getMuscleGroup() resolves Hevy exercises
// to the same groups (Chest/Back/Legs/Shoulders/Arms/Core/Other) as everything else.
const HEVY_MUSCLE_TO_GROUP = {
  abdominals:'Core',
  abductors:'Legs', adductors:'Legs', calves:'Legs', glutes:'Legs',
  hamstrings:'Legs', quadriceps:'Legs',
  biceps:'Arms', triceps:'Arms', forearms:'Arms',
  chest:'Chest',
  lats:'Back', lower_back:'Back', upper_back:'Back', traps:'Back', neck:'Back',
  shoulders:'Shoulders',
  cardio:'Other', full_body:'Other', other:'Other',
};

// Comprehensive built-in DB covering all Liftosaur exercises.
// Keys are base exercise names (without equipment); getMuscleGroup tries the full
// "Name, Equipment" key first and falls back to the base name automatically.
// Values: string = primary group only (isolation), { p, s } = primary + secondary groups (compound)
const SECONDARY_WEIGHT = 0.5; // secondary muscles count at 50% in charts
const BUILTIN_EXERCISE_DB = {
  // --- Core isolation ---
  'Ab Wheel':'Core','Ball Slams':'Core','Bicycle Crunch':'Core','Cable Crunch':'Core',
  'Cable Twist':'Core','Cross Body Crunch':'Core','Crunch':'Core',
  'Flat Knee Raise':'Core','Flat Leg Raise':'Core','Hanging Leg Raise':'Core',
  'Jackknife Sit Up':'Core','Knees to Elbows':'Core','Oblique Crunch':'Core',
  'Plank':'Core','Reverse Crunch':'Core','Russian Twist':'Core',
  'Side Bend':'Core','Side Crunch':'Core','Side Plank':'Core',
  'Sit Up':'Core','Toes To Bar':'Core','V Up':'Core',
  // --- Arms isolation ---
  'Bench Dip':'Arms','Bicep Curl':'Arms',
  'Cable Kickback':'Arms','Concentration Curl':'Arms','Hammer Curl':'Arms',
  'Incline Curl':'Arms','Lying Bicep Curl':'Arms','Preacher Curl':'Arms',
  'Reverse Curl':'Arms','Reverse Wrist Curl':'Arms',
  'Seated Palms Up Wrist Curl':'Arms','Skullcrusher':'Arms',
  'Triceps Extension':'Arms','Triceps Pushdown':'Arms',
  'Wrist Curl':'Arms','Wrist Roller':'Arms',
  // --- Shoulders isolation ---
  'Battle Ropes':{p:'Shoulders',s:['Core','Arms']},
  'Behind The Neck Press':'Shoulders','Face Pull':'Shoulders',
  'Front Raise':'Shoulders','Lateral Raise':'Shoulders',
  'Reverse Fly':'Shoulders','Seated Front Raise':'Shoulders',
  'Shoulder Press Parallel Grip':'Shoulders',
  'Standing Row Rear Delt With Rope':'Shoulders',
  'Standing Row Rear Delt, Horizontal, With Rope':'Shoulders',
  'Upright Row':'Shoulders',
  // --- Legs isolation ---
  'Calf Press on Leg Press':'Legs','Calf Press on Seated Leg Press':'Legs',
  'Cable Pull Through':'Legs','Elliptical Machine':'Legs',
  'Glute Bridge':'Legs','Glute Bridge March':'Legs','Glute Kickback':'Legs',
  'Hip Abductor':'Legs','Hip Adductor':'Legs',
  'Leg Extension':'Legs','Lying Leg Curl':'Legs',
  'Pistol Squat':'Legs','Reverse Lunge':'Legs',
  'Seated Calf Raise':'Legs','Seated Leg Curl':'Legs',
  'Side Hip Abductor':'Legs','Side Lying Clam':'Legs',
  'Single Leg Bridge':'Legs',
  'Single Leg Glute Bridge On Bench':'Legs','Single Leg Glute Bridge Straight Leg':'Legs',
  'Single Leg Glute Bridge Bent Knee':'Legs','Single Leg Hip Thrust':'Legs',
  'Nordic Curl':'Legs','Nordic Hamstring Curl':'Legs',
  'Sissy Squat':'Legs','Standing Calf Raise':'Legs','Step up':'Legs',
  // --- Chest isolation ---
  'Around The World':'Chest','Cable Crossover':'Chest',
  'Chest Fly':'Chest','Incline Chest Fly':'Chest','Pec Deck':'Chest',
  // --- Back isolation ---
  'Back Extension':'Back','Kneeling Pulldown':'Back',
  'Reverse Hyperextension':{p:'Legs',s:['Back']},'Shrug':'Back','Superman':'Back',

  // ═══ COMPOUND MOVEMENTS (primary + secondary) ═══

  // --- Deadlift variations → all Legs primary, Back secondary ---
  'Deadlift':              {p:'Legs',s:['Back']},
  'Deficit Deadlift':      {p:'Legs',s:['Back']},
  'Trap Bar Deadlift':     {p:'Legs',s:['Back']},
  'Sumo Deadlift':         {p:'Legs',s:['Back']},
  'Romanian Deadlift':     {p:'Legs',s:['Back']},
  'Stiff Leg Deadlift':    {p:'Legs',s:['Back']},
  'Straight Leg Deadlift': {p:'Legs',s:['Back']},
  'Single Leg Deadlift':   {p:'Legs',s:['Back']},
  'Good Morning':          {p:'Legs',s:['Back']},
  'Deadlift High Pull':    {p:'Legs',s:['Back','Shoulders']},
  'Sumo Deadlift High Pull':{p:'Legs',s:['Back','Shoulders']},
  'Kettlebell Swing':      {p:'Legs',s:['Back']},

  // --- Olympic lifts → Legs primary, multi-secondary ---
  'Clean':                 {p:'Legs',s:['Back','Shoulders']},
  'Clean and Jerk':        {p:'Legs',s:['Back','Shoulders']},
  'Snatch':                {p:'Legs',s:['Back','Shoulders']},
  'Hang Clean':            {p:'Legs',s:['Back','Shoulders']},
  'Thruster':              {p:'Legs',s:['Shoulders']},

  // --- Squat variations → Legs primary, Core secondary ---
  'Squat':                 {p:'Legs',s:['Core']},
  'Box Squat':             {p:'Legs',s:['Core']},
  'Front Squat':           {p:'Legs',s:['Core']},
  'Goblet Squat':          {p:'Legs',s:['Core']},
  'Hack Squat':            'Legs',
  'Jump Squat':            {p:'Legs',s:['Core']},
  'Overhead Squat':        {p:'Legs',s:['Shoulders','Core']},
  'Safety Squat Bar Squat':{p:'Legs',s:['Core']},
  'Zercher Squat':         {p:'Legs',s:['Core']},
  'Split Squat':           {p:'Legs',s:['Core']},
  'Bulgarian Split Squat': {p:'Legs',s:['Core']},
  'Lunge':                 {p:'Legs',s:['Core']},
  'Hip Thrust':            {p:'Legs',s:['Core']},
  'Leg Press':             'Legs',
  'Seated Leg Press':      'Legs',

  // --- Bench press variations → Chest primary ---
  'Bench Press':           {p:'Chest',s:['Arms','Shoulders']},
  'Bench Press Wide Grip': {p:'Chest',s:['Shoulders']},
  'Decline Bench Press':   {p:'Chest',s:['Arms']},
  'Incline Bench Press':   {p:'Chest',s:['Arms','Shoulders']},
  'Incline Bench Press Wide Grip':{p:'Chest',s:['Shoulders']},
  'Legs Up Bench Press':   {p:'Chest',s:['Arms']},
  'Incline Chest Press':   {p:'Chest',s:['Arms','Shoulders']},
  'Chest Press':           {p:'Chest',s:['Arms','Shoulders']},
  'Chest Dip':             {p:'Chest',s:['Arms']},
  'Push Up':               {p:'Chest',s:['Arms','Shoulders']},

  // --- Back compounds → Back primary, Arms secondary ---
  'Pull Up':               {p:'Back',s:['Arms']},
  'Wide Pull Up':          {p:'Back',s:['Arms']},
  'Chin Up':               {p:'Back',s:['Arms']},
  'Muscle Up':             {p:'Back',s:['Arms','Chest']},
  'Bent Over Row':         {p:'Back',s:['Arms']},
  'Bent Over One Arm Row': {p:'Back',s:['Arms']},
  'Pendlay Row':           {p:'Back',s:['Arms']},
  'T Bar Row':             {p:'Back',s:['Arms']},
  'Seated Row':            {p:'Back',s:['Arms']},
  'Seated Wide Grip Row':  {p:'Back',s:['Arms']},
  'Standing Row':          {p:'Back',s:['Arms']},
  'Standing Row Close Grip':{p:'Back',s:['Arms']},
  'Standing Row V-Bar':    {p:'Back',s:['Arms']},
  'High Row':              {p:'Back',s:['Arms']},
  'Incline Row':           {p:'Back',s:['Arms']},
  'Inverted Row':          {p:'Back',s:['Arms']},
  'Lat Pulldown':          {p:'Back',s:['Arms']},
  'Pullover':              {p:'Back',s:['Chest']},
  'Squat Row':             {p:'Back',s:['Legs']},

  // --- Shoulder compounds → Shoulders primary ---
  'Overhead Press':        {p:'Shoulders',s:['Arms']},
  'Seated Overhead Press': {p:'Shoulders',s:['Arms']},
  'Shoulder Press':        {p:'Shoulders',s:['Arms']},
  'Push Press':            {p:'Shoulders',s:['Arms','Legs']},
  'Arnold Press':          {p:'Shoulders',s:['Arms']},
  'Handstand Push Up':     {p:'Shoulders',s:['Arms']},

  // --- Arms compounds ---
  'Bench Press Close Grip':{p:'Arms',s:['Chest']},
  'Triceps Dip':           {p:'Arms',s:['Chest','Shoulders']},
};

// Legacy aliases and alternate spellings not in the official exercise list
// Values: string (isolation) or { p, s } (compound with secondaries)
const MUSCLE_MAP = {
  'Bench Press, Barbell':{p:'Chest',s:['Arms','Shoulders']},
  'Bench Press, Dumbbell':{p:'Chest',s:['Arms','Shoulders']},
  'Incline Bench Press, Barbell':{p:'Chest',s:['Arms','Shoulders']},
  'Incline Bench Press, Dumbbell':{p:'Chest',s:['Arms','Shoulders']},
  'Decline Bench Press, Barbell':{p:'Chest',s:['Arms']},
  'Chest Fly, Dumbbell':'Chest','Cable Fly':'Chest',
  'Push Ups':{p:'Chest',s:['Arms','Shoulders']},
  'Dips':{p:'Chest',s:['Arms','Shoulders']},
  'Deadlift, Barbell':{p:'Legs',s:['Back']},
  'Barbell Row':{p:'Back',s:['Arms']},
  'Bent Over Row, Barbell':{p:'Back',s:['Arms']},
  'Pull Ups':{p:'Back',s:['Arms']},
  'Chin Ups':{p:'Back',s:['Arms']},
  'Cable Row':{p:'Back',s:['Arms']},
  'T-Bar Row':{p:'Back',s:['Arms']},
  'One Arm Row':{p:'Back',s:['Arms']},
  'One Arm Row, Dumbbell':{p:'Back',s:['Arms']},
  'Chest Supported Row':{p:'Back',s:['Arms']},
  'Chest Supported Row, Dumbbell':{p:'Back',s:['Arms']},
  'Chest Supported Row, Barbell':{p:'Back',s:['Arms']},
  'Chest Supported T-Bar Row':{p:'Back',s:['Arms']},
  'Chest Supported Dumbbell Row':{p:'Back',s:['Arms']},
  'Hyperextension':'Back','Back Squat':{p:'Legs',s:['Core']},
  'OHP':{p:'Shoulders',s:['Arms']},
  'Military Press':{p:'Shoulders',s:['Arms']},
  'Lateral Raise, Dumbbell':'Shoulders','Rear Delt Fly':'Shoulders','Rear Delt Row':'Shoulders',
  'Seated Dumbbell Press':{p:'Shoulders',s:['Arms']},
  'Hip Thrust, Barbell':{p:'Legs',s:['Core']},
  'Calf Raise':'Legs','Leg Curl':'Legs','Lunges':{p:'Legs',s:['Core']},'Step Up':'Legs',
  'Bicep Curl, Barbell':'Arms','Bicep Curl, Dumbbell':'Arms',
  'Barbell Curl':'Arms','Dumbbell Curl':'Arms','Cable Curl':'Arms',
  'Skull Crusher':'Arms','Tricep Extension':'Arms','Tricep Pushdown':'Arms',
  'Tricep Dips':{p:'Arms',s:['Chest','Shoulders']},
  'Close Grip Bench Press':{p:'Arms',s:['Chest']},
  'Overhead Tricep Extension':'Arms',
  'Ab Rollout':'Core','Leg Raise':'Core','Cable Crunch':'Core',
};

let _exerciseDB = null;

// Runs in the background after page load — attempts to fetch live exercise definitions
// from the Liftosaur API via the proxy edge function. On success, updates the in-memory DB.
function friendlySyncError(service, status) {
  if (status === 401 || status === 403) return `${service} rejected your API key. Please check it's correct or re-enter it in Settings.`;
  if (status === 404) return `${service} endpoint not found. The service may have changed — try again later.`;
  if (status === 429) return `${service} rate limit reached. Please wait a few minutes and try again.`;
  if (status >= 500) return `${service} is experiencing issues. Please try again later.`;
  return `Could not connect to ${service} (error ${status}). Please try again later.`;
}

async function refreshExerciseDBFromAPI() {
  try {
    if (!_sbSession) return;
    const resp = await fetch(SUPABASE_URL + '/functions/v1/proxy-api', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + _sbSession.access_token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ service: 'liftosaur', endpoint: '/exercises', public: true })
    });
    if (!resp.ok) return; // fall back to built-in exercise DB
    const parsed = await resp.json();
    const exercises = parsed?.data || parsed?.exercises || (Array.isArray(parsed) ? parsed : null);
    if (!Array.isArray(exercises) || exercises.length === 0) return;
    const db = {};
    for (const ex of exercises) {
      const name = ex.name || ex.id;
      if (!name) continue;
      const primary = ex.targetMuscles?.[0];
      const pGroup = MUSCLE_TO_GROUP[primary] || guessGroup(name);
      const synergists = (ex.synergistMuscles || [])
        .map(m => MUSCLE_TO_GROUP[m]).filter(Boolean);
      const uniqueSyn = [...new Set(synergists)].filter(g => g !== pGroup);
      db[name] = { p: pGroup, s: uniqueSyn };
    }
    _exerciseDB = db;
  } catch (_) {} // silently keep BUILTIN_EXERCISE_DB already loaded in _exerciseDB
}

// Fetches Hevy exercise templates to enrich muscle group data for Hevy users.
// Hevy caps pageSize at 100 for this endpoint, so iterate through all pages.
async function refreshHevyExerciseDB() {
  try {
    if (!_sbSession) return;
    const MAX_PAGES = 20;
    let page = 1, pageCount = null;
    const all = [];
    while (page <= MAX_PAGES) {
      const resp = await fetch(SUPABASE_URL + '/functions/v1/proxy-api', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + _sbSession.access_token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ service: 'hevy', endpoint: `/exercise_templates?page=${page}&pageSize=100` })
      });
      if (!resp.ok) return;
      const parsed = await resp.json();
      const batch = parsed?.exercise_templates || (Array.isArray(parsed) ? parsed : []);
      if (!Array.isArray(batch) || batch.length === 0) break;
      all.push(...batch);
      if (pageCount === null) pageCount = parsed?.page_count || 1;
      if (page >= pageCount) break;
      page++;
    }
    if (!all.length) return;
    if (!_exerciseDB) _exerciseDB = {};
    for (const ex of all) {
      const title = ex.title || ex.name;
      if (!title) continue;
      const name = parseHevyExerciseName(title);
      const pRaw = ex.primary_muscle_group || ex.muscle_group;
      if (!pRaw) continue;
      // Hevy reports lowercase identifiers ('lats', 'upper_back'); map onto app groups.
      const pGroup = HEVY_MUSCLE_TO_GROUP[pRaw] || MUSCLE_TO_GROUP[pRaw] || guessGroup(name);
      const sRaw = ex.secondary_muscle_groups || [];
      const sGroups = [...new Set(sRaw.map(m => HEVY_MUSCLE_TO_GROUP[m] || MUSCLE_TO_GROUP[m]).filter(Boolean))].filter(g => g !== pGroup);
      _exerciseDB[name] = { p: pGroup, s: sGroups };
    }
    // Recent workouts were classified against the fallback DB before these templates
    // arrived. Re-resolve every loaded workout against the now-enriched _exerciseDB and
    // re-render the active tab so muscle pills, the activation radar, and volume-by-muscle
    // charts reflect the correct groups.
    reresolveLoadedMuscleGroups();
    if (allWorkouts && allWorkouts.length) { buildAllWorkouts(); refreshAllCharts(); }
  } catch (e) {
    console.error('refreshHevyExerciseDB failed:', e);
  }
}

// Re-derive primary + secondary muscle groups for every loaded workout's exercises
// using the current _exerciseDB. Mutates the exercise objects in place. Used after the
// exercise DB is enriched (e.g. Hevy templates load) so already-resolved data updates.
function reresolveLoadedMuscleGroups() {
  const lists = [workouts, hevyWorkouts, strongWorkouts, stravaActivities, manualWorkouts];
  for (const list of lists) {
    for (const w of (list || [])) {
      for (const ex of (w.exercises || [])) {
        const mg = getMuscleGroup(ex.name, ex.equipment);
        ex.muscleGroup = mg.primary;
        ex.secondaryMuscleGroups = mg.secondaryGroups;
      }
    }
  }
}

// Returns { primary: string, secondaryGroups: string[] }
// Accepts both string entries ('Arms') and object entries ({ p:'Arms', s:['Chest'] })
function getMuscleGroup(name, equipment) {
  const full = equipment ? `${name}, ${equipment}` : name;
  const sources = _exerciseDB
    ? [_exerciseDB[full], _exerciseDB[name], BUILTIN_EXERCISE_DB[full], BUILTIN_EXERCISE_DB[name], MUSCLE_MAP[full], MUSCLE_MAP[name]]
    : [BUILTIN_EXERCISE_DB[full], BUILTIN_EXERCISE_DB[name], MUSCLE_MAP[full], MUSCLE_MAP[name]];
  for (const entry of sources) {
    if (!entry) continue;
    if (typeof entry === 'string') return { primary: entry, secondaryGroups: [] };
    if (entry.p) return { primary: entry.p, secondaryGroups: entry.s || [] };
  }
  return { primary: guessGroup(name), secondaryGroups: [] };
}

function guessGroup(name) {
  const n = name.toLowerCase();
  // Legs — squats, lunges, hip hinge accessories, machines, plyometrics
  if (/squat|lunge|leg |calf|hip thrust|glute|step.?up|pistol|split squat|leg press|hack squat|bulgarian|nordic|hip abduct|hip adduct|sled|box jump|wall sit|thigh|hamstring|quad|goblet|zercher|sissy|leg extension|leg curl|knee extension|donkey kick|fire hydrant|clam|frog pump|wall ball|burpee/.test(n)) return 'Legs';
  if (/deadlift|rdl|\bgood morning\b|kettlebell swing|clean|snatch|thruster|power clean|hang clean|\bjerk\b|split jerk/.test(n)) return 'Legs';
  // Shoulders — presses, raises, delt work; "lat raise" shorthand before Back's "lat " pattern
  if (/overhead|delt|shoulder|military|ohp|lateral raise|lat raise|face pull|upright row|front raise|rear fly|arnold|landmine press|pike push|handstand|y raise|scarecrow|band pull.?apart|cuban/.test(n)) return 'Shoulders';
  // Back — rows, pulls, pulldowns, extensions; runs before Chest so "Chest Supported Row" → Back
  if (/row(?!ing)|pull.?up|chin.?up|pulldown|lat |back ext|pullover|shrug|muscle.?up|inverted|hyperextension|reverse hyper|superman|rack pull|seal row|meadow|cobra|i\.?y\.?t/.test(n)) return 'Back';
  // Chest — bench, flies, push-ups, dips (chest-specific), incline/decline press
  if (/bench press|chest|fly|pec|push.?up|svend|floor press|chest dip|crossover|incline press|decline press/.test(n)) return 'Chest';
  // Generic press (after chest/shoulders checked) → Shoulders
  if (/press/.test(n)) return 'Shoulders';
  // Dip without chest/tricep prefix → Arms
  if (/\bdips?\b/.test(n)) return 'Arms';
  // Arms — curls (not nordic/leg), triceps, biceps
  if (/tricep|bicep|skull|pushdown|kickback|hammer curl|cable curl|preacher|concentration|ez.?bar curl|barbell curl|dumbbell curl|wrist curl|reverse curl|tricep dip|close.?grip|french press|bayesian/.test(n)) return 'Arms';
  if (/\bcurl\b/.test(n)) return 'Arms';
  // Core — abs, planks, rotational, carries, crawls
  if (/\babs?\b|core|plank|crunch|twist|sit.?up|leg raise|v.?up|wood.?chop|pallof|dead.?bug|hollow|bird.?dog|dragon.?flag|ab.?wheel|toes.?to.?bar|windshield|l.?sit|hanging knee|farmer.?walk|farmer.?carry|turkish|mountain.?climber|bear.?crawl|battle.?rope/.test(n)) return 'Core';
  return 'Other';
}

// ─────────────────────────────────────────────────────────────
// PARSER
// ─────────────────────────────────────────────────────────────
function parseLiftoHistory(text) {
  const result = [];
  const blocks = text.split(/\n\s*\n/);
  for (const block of blocks) {
    const lines = block.trim().split('\n');
    if (!lines.length) continue;
    let headerLine = null, workoutNote = null, inExercises = false;
    const exercises = [];
    let currentNote = null;
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      if (line === '}') { inExercises = false; continue; }
      if (line.startsWith('//')) {
        if (!headerLine) workoutNote = line.slice(2).trim();
        else currentNote = line.slice(2).trim();
        continue;
      }
      if (inExercises) {
        const ex = parseExerciseLine(line);
        if (ex) { ex.note = currentNote; currentNote = null; exercises.push(ex); }
        continue;
      }
      if (line.match(/^\d{4}-\d{2}-\d{2}/)) {
        headerLine = line;
        inExercises = line.includes('exercises: {');
      }
    }
    if (!headerLine) continue;
    const header = parseHeader(headerLine);
    if (!header) continue;
    header.note = workoutNote;
    header.exercises = exercises;
    // Stable composite ID: date + session name + program (survives re-syncs, unique per day)
    const dateKey = header.date instanceof Date ? header.date.toISOString().slice(0, 19) : '';
    header._sourceId = dateKey + '|' + (header.dayName || '') + '|' + (header.program || '');
    for (const ex of header.exercises) { const mg = getMuscleGroup(ex.name, ex.equipment); ex.muscleGroup = mg.primary; ex.secondaryMuscleGroups = mg.secondaryGroups; }
    result.push(header);
  }
  return result.sort((a, b) => a.date - b.date);
}

function parseHeader(line) {
  const dateMatch = line.match(/^(\d{4}-\d{2}-\d{2}[T ][\d:. ]+(?:Z|[+-]\d{2}:\d{2})?)/);
  if (!dateMatch) return null;
  // Real API format: "YYYY-MM-DD HH:mm:ss +00:00" — normalize to strict ISO 8601 for all browsers:
  //   1. trim() — strip any trailing whitespace captured by the greedy [\d:. ]+
  //   2. first replace(' ', 'T') — date/time separator space → T
  //   3. second replace(' ', '') — remove the space between time and timezone (e.g. "11:43:25 +00:00")
  const dateStr = dateMatch[1].trim().replace(' ', 'T').replace(' ', '');
  const date = new Date(dateStr);
  const programMatch = line.match(/program:\s*"([^"]+)"/);
  const dayNameMatch = line.match(/dayName:\s*"([^"]+)"/);
  const weekMatch = line.match(/week:\s*(\d+)/);
  const dayInWeekMatch = line.match(/dayInWeek:\s*(\d+)/);
  const durationMatch = line.match(/duration:\s*(\d+)s/);
  return {
    date,
    program: programMatch?.[1] || null,
    dayName: dayNameMatch?.[1] || null,
    week: weekMatch ? +weekMatch[1] : null,
    dayInWeek: dayInWeekMatch ? +dayInWeekMatch[1] : null,
    duration: durationMatch ? +durationMatch[1] : null,
    exercises: [],
  };
}

function parseExerciseLine(line) {
  if (line.startsWith('//')) return null;
  const parts = line.split(' / ');
  if (parts.length < 2) return null;
  const namePart = parts[0].trim();
  const commaIdx = namePart.indexOf(',');
  const name = commaIdx >= 0 ? namePart.slice(0, commaIdx).trim() : namePart;
  const equipment = commaIdx >= 0 ? namePart.slice(commaIdx + 1).trim() : null;
  const result = { name, equipment, sets: [], warmupSets: [], targetSets: [] };
  for (let i = 1; i < parts.length; i++) {
    const part = parts[i].trim();
    if (part.startsWith('warmup:')) result.warmupSets = parseSets(part.slice(7).trim());
    else if (part.startsWith('target:')) result.targetSets = parseSets(part.slice(7).trim());
    else result.sets = parseSets(part);
  }
  return result;
}

function parseSets(text) {
  if (!text) return [];
  const sets = [];
  const parts = text.split(/,\s*(?=\d)/);
  for (const part of parts) {
    const m = part.trim().match(/^(\d+)x(\d+)(?:\|(\d+))?(\+)?\s+([\d.]+)(lb|kg)(?:\s+@([\d.]+)(\+)?)?/);
    if (m) {
      const count = +m[1], repsLeft = +m[2], repsRight = m[3] ? +m[3] : 0;
      // For unilateral exercises (a|b notation), sum both sides as total reps
      const reps = repsRight > 0 ? repsLeft + repsRight : repsLeft;
      for (let i = 0; i < count; i++) {
        sets.push({ reps, amrap: !!m[4], weight: +m[5], unit: m[6], rpe: m[7] ? +m[7] : null });
      }
    }
  }
  return sets;
}

// ─────────────────────────────────────────────────────────────
// LIFTOSAUR JSON EXPORT PARSING
// ─────────────────────────────────────────────────────────────
// Liftosaur → Settings → Export data downloads a JSON file (the full storage
// object, "liftosaur-YYYYMMDD.json"), NOT the Liftoscript text history format.
// parseLiftoHistory() only understands the text format, so JSON exports must be
// converted separately. Both paths emit the same unified workout shape.

// Full Liftosaur builtin exercise id → display name map (snapshot of their
// allExercisesList). Custom exercise names live in the export's settings.exercises
// instead; this map only covers the shared builtins so their ids never surface
// verbatim. Source: github.com/astashov/liftosaur src/models/exercise.ts
const LIFTO_BUILTIN_NAMES = {
  abWheel:"Ab Wheel", arnoldPress:"Arnold Press", aroundTheWorld:"Around The World",
  backExtension:"Back Extension", ballSlams:"Ball Slams", battleRopes:"Battle Ropes",
  behindTheNeckPress:"Behind The Neck Press", benchDip:"Bench Dip", benchPress:"Bench Press",
  benchPressCloseGrip:"Bench Press Close Grip", benchPressWideGrip:"Bench Press Wide Grip",
  bentOverOneArmRow:"Bent Over One Arm Row", bentOverRow:"Bent Over Row", bicepCurl:"Bicep Curl",
  bicycleCrunch:"Bicycle Crunch", boxJump:"Box Jump", boxSquat:"Box Squat",
  bulgarianSplitSquat:"Bulgarian Split Squat", burpee:"Burpee", cableCrossover:"Cable Crossover",
  cableCrunch:"Cable Crunch", cableKickback:"Cable Kickback", cablePullThrough:"Cable Pull Through",
  cableTwist:"Cable Twist", calfPressOnLegPress:"Calf Press on Leg Press",
  calfPressOnSeatedLegPress:"Calf Press on Seated Leg Press", chestDip:"Chest Dip", chestFly:"Chest Fly",
  chestPress:"Chest Press", chestSupportedRow:"Chest-Supported Row", chinUp:"Chin Up", clean:"Clean",
  cleanandJerk:"Clean and Jerk", concentrationCurl:"Concentration Curl", crossBodyCrunch:"Cross Body Crunch",
  crunch:"Crunch", cycling:"Cycling", deadlift:"Deadlift", deadliftHighPull:"Deadlift High Pull",
  declineBenchPress:"Decline Bench Press", declineCrunch:"Decline Crunch", deficitDeadlift:"Deficit Deadlift",
  ellipticalMachine:"Elliptical Machine", facePull:"Face Pull", flatKneeRaise:"Flat Knee Raise",
  flatLegRaise:"Flat Leg Raise", frontRaise:"Front Raise", frontSquat:"Front Squat",
  gluteBridge:"Glute Bridge", gluteBridgeMarch:"Glute Bridge March", gluteKickback:"Glute Kickback",
  gobletSquat:"Goblet Squat", goodMorning:"Good Morning", hackSquat:"Hack Squat", hammerCurl:"Hammer Curl",
  handstandPushUp:"Handstand Push Up", hangClean:"Hang Clean", hangSnatch:"Hang Snatch",
  hangingLegRaise:"Hanging Leg Raise", highKneeSkips:"High Knee Skips", highRow:"High Row",
  hipAbductor:"Hip Abductor", hipAdductor:"Hip Adductor", hipThrust:"Hip Thrust",
  inclineBenchPress:"Incline Bench Press", inclineBenchPressWideGrip:"Incline Bench Press Wide Grip",
  inclineChestFly:"Incline Chest Fly", inclineChestPress:"Incline Chest Press", inclineCurl:"Incline Curl",
  inclineRow:"Incline Row", invertedRow:"Inverted Row", isoLateralChestPress:"Iso-Lateral Chest Press",
  isoLateralRow:"Iso-Lateral Row", jackknifeSitUp:"Jackknife Sit Up", jumpRope:"Jump Rope",
  jumpSquat:"Jump Squat", jumpingJack:"Jumping Jack", kettlebellSwing:"Kettlebell Swing",
  kettlebellTurkishGetUp:"Kettlebell Turkish Get Up", kippingPullUp:"Kipping Pull Up", kneeRaise:"Knee Raise",
  kneelingPulldown:"Kneeling Pulldown", kneestoElbows:"Knees to Elbows", latPulldown:"Lat Pulldown",
  lateralBoxJump:"Lateral Box Jump", lateralRaise:"Lateral Raise", legCurl:"Leg Curl",
  legExtension:"Leg Extension", legPress:"Leg Press", legsUpBenchPress:"Legs Up Bench Press", lunge:"Lunge",
  lyingBicepCurl:"Lying Bicep Curl", lyingLegCurl:"Lying Leg Curl", mountainClimber:"Mountain Climber",
  muscleUp:"Muscle Up", obliqueCrunch:"Oblique Crunch", overheadPress:"Overhead Press",
  overheadSquat:"Overhead Squat", pecDeck:"Pec Deck", pendlayRow:"Pendlay Row", pistolSquat:"Pistol Squat",
  plank:"Plank", powerClean:"Power Clean", powerSnatch:"Power Snatch", preacherCurl:"Preacher Curl",
  pressUnder:"Press Under", pullUp:"Pull Up", pullover:"Pullover", pushPress:"Push Press", pushUp:"Push Up",
  reverseCrunch:"Reverse Crunch", reverseCurl:"Reverse Curl", reverseFly:"Reverse Fly",
  reverseGripConcentrationCurl:"Reverse Grip Concentration Curl",
  reverseHyperextension:"Reverse Hyperextension", reverseLatPulldown:"Reverse Lat Pulldown",
  reverseLunge:"Reverse Lunge", reversePlank:"Reverse Plank", reverseWristCurl:"Reverse Wrist Curl",
  romanianDeadlift:"Romanian Deadlift", rowing:"Rowing", russianTwist:"Russian Twist",
  safetySquatBarSquat:"Safety Squat Bar Squat", seatedCalfRaise:"Seated Calf Raise",
  seatedFrontRaise:"Seated Front Raise", seatedLegCurl:"Seated Leg Curl", seatedLegPress:"Seated Leg Press",
  seatedOverheadPress:"Seated Overhead Press", seatedPalmsUpWristCurl:"Seated Palms Up Wrist Curl",
  seatedRow:"Seated Row", seatedWideGripRow:"Seated Wide Grip Row", shoulderPress:"Shoulder Press",
  shoulderPressParallelGrip:"Shoulder Press Parallel Grip", shrug:"Shrug", sideBend:"Side Bend",
  sideCrunch:"Side Crunch", sideHipAbductor:"Side Hip Abductor", sideLyingClam:"Side Lying Clam",
  sidePlank:"Side Plank", singleLegBridge:"Single Leg Bridge", singleLegCalfRaise:"Single Leg Calf Raise",
  singleLegDeadlift:"Single Leg Deadlift", singleLegGluteBridgeBench:"Single Leg Glute Bridge On Bench",
  singleLegGluteBridgeBentKnee:"Single Leg Glute Bridge Bent Knee",
  singleLegGluteBridgeStraight:"Single Leg Glute Bridge Straight Leg",
  singleLegHipThrust:"Single Leg Hip Thrust", sissySquat:"Sissy Squat", sitUp:"Sit Up",
  skullcrusher:"Skullcrusher", slingShotBenchPress:"Sling Shot Bench Press", snatch:"Snatch",
  snatchPull:"Snatch Pull", splitJerk:"Split Jerk", splitSquat:"Split Squat", squat:"Squat",
  squatRow:"Squat Row", standingCalfRaise:"Standing Calf Raise", standingRow:"Standing Row",
  standingRowCloseGrip:"Standing Row Close Grip",
  standingRowRearDeltWithRope:"Standing Row Rear Delt With Rope",
  standingRowRearHorizontalDeltWithRope:"Standing Row Rear Delt, Horizontal, With Rope",
  standingRowVBar:"Standing Row V-Bar", stepUp:"Step up", stiffLegDeadlift:"Stiff Leg Deadlift",
  straightLegDeadlift:"Straight Leg Deadlift", sumoDeadlift:"Sumo Deadlift",
  sumoDeadliftHighPull:"Sumo Deadlift High Pull", superman:"Superman", tBarRow:"T Bar Row",
  thruster:"Thruster", toesToBar:"Toes To Bar", torsoRotation:"Torso Rotation",
  trapBarDeadlift:"Trap Bar Deadlift", tricepsDip:"Triceps Dip", tricepsExtension:"Triceps Extension",
  tricepsPushdown:"Triceps Pushdown", uprightRow:"Upright Row", vUp:"V Up", widePullUp:"Wide Pull Up",
  wristCurl:"Wrist Curl", wristRoller:"Wrist Roller", zercherSquat:"Zercher Squat",
};

function liftoTitleCase(s) {
  if (!s) return '';
  return String(s)
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .trim()
    .split(/\s+/)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

// Resolve a Liftosaur exercise id to a display name. Builtins use the map above.
// Unknown ids fall into two buckets: a camelCase id is most likely a builtin added
// after our snapshot (titlecases cleanly, e.g. "cableFly"→"Cable Fly"); an opaque
// all-lowercase token is a deleted custom exercise whose name is gone from the
// export — label it honestly rather than mangling the id into "Avfzuzzd".
function liftoExerciseName(id) {
  if (!id) return 'Unknown';
  if (LIFTO_BUILTIN_NAMES[id]) return LIFTO_BUILTIN_NAMES[id];
  if (/[a-z][A-Z]/.test(id)) return liftoTitleCase(id);
  return 'Custom exercise';
}

// Liftosaur custom exercises carry their own anatomical muscles in
// meta.targetMuscles / meta.synergistMuscles (e.g. "Latissimus Dorsi"), which
// map directly to our groups via MUSCLE_TO_GROUP. This is far more reliable than
// guessGroup() on a user-typed name, so prefer it for custom exercises.
function liftoMuscleFromMeta(meta) {
  if (!meta) return null;
  const targets = Array.isArray(meta.targetMuscles) ? meta.targetMuscles : [];
  const synergists = Array.isArray(meta.synergistMuscles) ? meta.synergistMuscles : [];
  const tally = {};
  for (const m of targets) { const g = MUSCLE_TO_GROUP[m]; if (g) tally[g] = (tally[g] || 0) + 1; }
  let primary = null, best = 0;
  for (const g in tally) { if (tally[g] > best) { best = tally[g]; primary = g; } }
  if (!primary) return null; // no recognizable target muscles → let caller fall back
  const secondary = new Set();
  for (const g in tally) { if (g !== primary) secondary.add(g); }
  for (const m of synergists) { const g = MUSCLE_TO_GROUP[m]; if (g && g !== primary) secondary.add(g); }
  return { primary, secondaryGroups: [...secondary] };
}

// Convert Liftosaur ISet[] (JSON) into the app's flat set shape. Mirrors the
// text parser: one entry per set, "what was actually completed" takes priority
// over the planned values, and unilateral reps are summed across both sides.
function liftoSetsFromJSON(rawSets, defaultUnit) {
  const out = [];
  for (const s of (rawSets || [])) {
    if (!s || s.isCompleted === false) continue; // skip explicitly-uncompleted sets
    let reps = s.completedReps != null ? s.completedReps : s.reps;
    if (reps == null) continue;
    if (s.isUnilateral && s.completedRepsLeft != null) reps = (+s.completedReps || 0) + (+s.completedRepsLeft || 0);
    const w = (s.completedWeight && s.completedWeight.value != null) ? s.completedWeight
            : (s.weight && s.weight.value != null) ? s.weight : null;
    out.push({
      reps: +reps || 0,
      amrap: !!s.isAmrap,
      weight: w ? (+w.value || 0) : 0,
      unit: (w && w.unit) || defaultUnit || 'lb',
      rpe: s.completedRpe != null ? s.completedRpe : (s.rpe != null ? s.rpe : null),
    });
  }
  return out;
}

function parseLiftosaurJSON(storage) {
  if (!storage || typeof storage !== 'object') return [];
  // Accept the full storage object, a bare history array, or { history: [...] }
  const history = Array.isArray(storage) ? storage
    : Array.isArray(storage.history) ? storage.history
    : Array.isArray(storage.storage && storage.storage.history) ? storage.storage.history
    : [];
  const settings = storage?.settings || storage?.storage?.settings || {};
  const defaultUnit = settings.units || 'lb';
  // Custom exercises have random ids (e.g. "xwjkbkwg") whose real name + target
  // muscles live in settings.exercises[id]. Without this map the id would be
  // shown verbatim (mangled to "Xwjkbkwg") and the exercise would land in "Other".
  const customMap = (settings.exercises && typeof settings.exercises === 'object') ? settings.exercises : {};
  const result = [];
  for (const r of history) {
    if (!r) continue;
    const dt = r.date ? new Date(r.date) : (r.startTime ? new Date(r.startTime) : null);
    if (!dt || isNaN(+dt)) continue;
    const exercises = [];
    for (const entry of (r.entries || [])) {
      if (!entry || !entry.exercise) continue;
      const exId = entry.exercise.id;
      const custom = customMap[exId];
      const isCustom = !!custom || entry.exercise.vtype === 'custom_exercise';
      // Name priority: canonical custom def → inlined name on the entry → builtin map.
      const name = (custom && custom.name) || entry.exercise.name || liftoExerciseName(exId);
      const equipment = entry.exercise.equipment ? liftoTitleCase(entry.exercise.equipment) : null;
      const sets = liftoSetsFromJSON(entry.sets, defaultUnit);
      const warmupSets = liftoSetsFromJSON(entry.warmupSets, defaultUnit);
      if (!sets.length && !warmupSets.length) continue;
      const ex = { name, equipment, sets, warmupSets, targetSets: [], note: entry.notes || null };
      // For custom exercises, their own target muscles are authoritative; fall
      // back to the name-based resolver (DB → MUSCLE_MAP → guessGroup) otherwise.
      let mg = isCustom ? liftoMuscleFromMeta((custom && custom.meta) || entry.exercise.meta) : null;
      if (!mg) mg = getMuscleGroup(ex.name, ex.equipment);
      ex.muscleGroup = mg.primary;
      ex.secondaryMuscleGroups = mg.secondaryGroups;
      exercises.push(ex);
    }
    if (!exercises.length) continue;
    const duration = (r.endTime && r.startTime && r.endTime > r.startTime)
      ? Math.round((r.endTime - r.startTime) / 1000) : null;
    const program = r.programName || null;
    const dayName = r.dayName || null;
    const dateKey = dt.toISOString().slice(0, 19);
    result.push({
      date: dt,
      program,
      dayName,
      week: r.week != null ? r.week : null,
      dayInWeek: r.dayInWeek != null ? r.dayInWeek : null,
      duration,
      note: null,
      exercises,
      // Same composite key shape as the text path so re-imports of the same
      // session dedupe regardless of which format was used.
      _sourceId: dateKey + '|' + (dayName || '') + '|' + (program || ''),
    });
  }
  return result.sort((a, b) => a.date - b.date);
}

// Single entry point for any Liftosaur paste/file import: auto-detects the JSON
// export vs. the Liftoscript text history format.
function parseLiftosaurExport(text) {
  const trimmed = (text || '').trim();
  if (!trimmed) return [];
  if (trimmed[0] === '{' || trimmed[0] === '[') {
    try {
      return parseLiftosaurJSON(JSON.parse(trimmed));
    } catch (e) {
      console.error('Liftosaur JSON parse failed:', e);
      return [];
    }
  }
  return parseLiftoHistory(trimmed);
}

// ─────────────────────────────────────────────────────────────
// HEVY PARSING
// ─────────────────────────────────────────────────────────────
// Hevy exercise titles look like "Bench Press (Barbell)" or "Dumbbell Curl"
function parseHevyExerciseName(title) {
  if (!title) return 'Unknown';
  return title.replace(/\s*\([^)]*\)\s*$/, '').trim() || title.trim();
}
function parseHevyEquipment(title) {
  if (!title) return null;
  const m = title.match(/\(([^)]+)\)\s*$/);
  return m ? m[1].trim() : null;
}

function parseHevyWorkouts(rawWorkouts) {
  return rawWorkouts.map(hw => {
    const startMs = hw.start_time ? new Date(hw.start_time).getTime() : null;
    const endMs   = hw.end_time   ? new Date(hw.end_time).getTime()   : null;
    const exercises = (hw.exercises || []).map(ex => {
      const name  = parseHevyExerciseName(ex.title);
      const equip = parseHevyEquipment(ex.title);
      const allSets = (ex.sets || []).map(set => ({ ...set, set_type:set.set_type ?? set.type }));
      const workSets = allSets.filter(s => s.set_type !== 'warmup').map(s => ({
        reps:   s.reps   || 0,
        amrap:  s.set_type === 'failure',
        weight: s.weight_kg != null ? s.weight_kg : 0,
        unit:   'kg',
        distance: Number.isFinite(s.distance_meters) ? s.distance_meters : null,
        duration: Number.isFinite(s.duration_seconds) ? s.duration_seconds : null,
        customMetric: Number.isFinite(s.custom_metric) ? s.custom_metric : null,
        rpe:    s.rpe    != null ? s.rpe : null,
      }));
      const warmupSets = allSets.filter(s => s.set_type === 'warmup').map(s => ({
        reps:   s.reps   || 0,
        amrap:  false,
        weight: s.weight_kg != null ? s.weight_kg : 0,
        unit:   'kg',
        distance: Number.isFinite(s.distance_meters) ? s.distance_meters : null,
        duration: Number.isFinite(s.duration_seconds) ? s.duration_seconds : null,
        customMetric: Number.isFinite(s.custom_metric) ? s.custom_metric : null,
        rpe:    null,
      }));
      const mg = getMuscleGroup(name, equip);
      return {
        name, equipment: equip,
        exerciseTemplateId:ex.exercise_template_id || null,
        exerciseType:ex.exerciseType || ex.exercise_type || null,
        muscleGroup: mg.primary,
        secondaryMuscleGroups: mg.secondaryGroups,
        note:        ex.notes || null,
        sets:        workSets,
        warmupSets,
        targetSets:  [],
      };
    });
    return {
      date:      startMs ? new Date(startMs) : new Date(hw.created_at || hw.updated_at),
      dayName:   hw.title || null,
      program:   null, week: null, dayInWeek: null,
      duration:  (startMs && endMs) ? Math.round((endMs - startMs) / 1000) : null,
      note:      hw.description || null,
      source:    'hevy',
      timePrecision:startMs ? 'instant' : 'day',
      hevyId:    hw.id || null,
      _sourceId: hw.id?.toString() || null,
      exercises,
    };
  });
}

// ─────────────────────────────────────────────────────────────
// STRONG CSV PARSING
// ─────────────────────────────────────────────────────────────
function parseCSVRows(text) {
  const rows = [];
  let row = [], field = '', inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else { field += ch; }
    } else if (ch === '"') { inQuotes = true; }
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || (ch === '\r' && text[i + 1] === '\n')) {
      if (ch === '\r') i++;
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else { field += ch; }
  }
  row.push(field);
  if (row.length > 1 || row[0] !== '') rows.push(row);
  return rows;
}

function parseStrongDate(dateStr) {
  if (!dateStr) return null;
  const s = dateStr.trim();
  // ISO-like: "2025-01-15 10:30:00" or "2025-01-15T10:30:00"
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return new Date(s.replace(' ', 'T'));
  // US: "1/15/2025 10:30:00 AM" or "01/15/2025"
  const slashMatch = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})\s*(.*)?$/);
  if (slashMatch) {
    const [, a, b, year, time] = slashMatch;
    // If first part > 12, it must be day (DD/MM/YYYY)
    const month = +a > 12 ? b : a;
    const day   = +a > 12 ? a : b;
    const iso = `${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
    if (time) {
      // Handle "10:30:00 AM" style
      const t = time.trim();
      const ampm = t.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?/i);
      if (ampm) {
        let h = +ampm[1];
        if (ampm[4] && ampm[4].toUpperCase() === 'PM' && h < 12) h += 12;
        if (ampm[4] && ampm[4].toUpperCase() === 'AM' && h === 12) h = 0;
        return new Date(`${iso}T${String(h).padStart(2,'0')}:${ampm[2]}:${ampm[3] || '00'}`);
      }
      return new Date(`${iso}T${t}`);
    }
    return new Date(iso + 'T00:00:00');
  }
  return new Date(s);
}

function parseStrongDuration(durStr) {
  if (!durStr) return null;
  const s = durStr.trim();
  // "1h 23m 45s" or "45m 30s" or "1h 0m"
  const hm = s.match(/(?:(\d+)h)?\s*(?:(\d+)m)?\s*(?:(\d+)s)?/);
  if (hm && (hm[1] || hm[2] || hm[3])) {
    return (+hm[1] || 0) * 3600 + (+hm[2] || 0) * 60 + (+hm[3] || 0);
  }
  // Pure numeric = seconds
  const num = parseFloat(s);
  return isNaN(num) ? null : Math.round(num);
}

let _strongUnit = null;
function setStrongUnit(unit) {
  _strongUnit = unit;
  document.querySelectorAll('#strong-unit-toggle .unit-btn').forEach(b =>
    b.classList.toggle('active', b.dataset.unit === unit));
}

function parseStrongCSV(csvText, unit) {
  const rows = parseCSVRows(csvText);
  if (rows.length < 2) return [];
  const headers = rows[0].map(h => h.trim());
  const col = {};
  ['Date', 'Workout Name', 'Duration', 'Exercise Name', 'Set Order',
   'Weight', 'Reps', 'Distance', 'Seconds', 'Notes', 'Workout No.'].forEach(h => {
    col[h] = headers.indexOf(h);
  });
  if (col['Date'] < 0 || col['Exercise Name'] < 0) return [];

  // Group rows by workout (Workout No. or Date+Workout Name)
  const workoutGroups = {};
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (r.length <= 1 && !r[0]) continue;
    const wn = (col['Workout No.'] >= 0 ? r[col['Workout No.']] : '') || '';
    const key = wn || (r[col['Date']] + '||' + (r[col['Workout Name']] || ''));
    (workoutGroups[key] = workoutGroups[key] || []).push(r);
  }

  return Object.values(workoutGroups).map(group => {
    const first = group[0];
    const date = parseStrongDate(first[col['Date']]);
    if (!date || isNaN(date.getTime())) return null;
    const duration = parseStrongDuration(col['Duration'] >= 0 ? first[col['Duration']] : null);

    // Group sets by exercise
    const exerciseMap = {};
    const exerciseOrder = [];
    for (const r of group) {
      const exRaw = (col['Exercise Name'] >= 0 ? r[col['Exercise Name']] : '') || 'Unknown';
      if (!exerciseMap[exRaw]) { exerciseMap[exRaw] = { sets: [], notes: [] }; exerciseOrder.push(exRaw); }
      const w = parseFloat(col['Weight'] >= 0 ? r[col['Weight']] : 0) || 0;
      const reps = parseInt(col['Reps'] >= 0 ? r[col['Reps']] : 0) || 0;
      exerciseMap[exRaw].sets.push({ reps, weight: w, unit, rpe: null, amrap: false,
        duration:col['Seconds'] >= 0 ? parseFloat(r[col['Seconds']]) || null : null,
        distanceValue:col['Distance'] >= 0 ? parseFloat(r[col['Distance']]) || null : null,
        distanceUnit:'unknown' });
      const note = col['Notes'] >= 0 ? (r[col['Notes']] || '').trim() : '';
      if (note) exerciseMap[exRaw].notes.push(note);
    }

    const exercises = exerciseOrder.map(exRaw => {
      const name = parseHevyExerciseName(exRaw);
      const equipment = parseHevyEquipment(exRaw);
      const info = exerciseMap[exRaw];
      const uniqueNotes = [...new Set(info.notes)];
      const mg = getMuscleGroup(name, equipment);
      return {
        name, equipment,
        muscleGroup: mg.primary,
        secondaryMuscleGroups: mg.secondaryGroups,
        note: uniqueNotes.length ? uniqueNotes.join('; ') : null,
        sets: info.sets,
        warmupSets: [],
        targetSets: [],
      };
    });

    const wno = col['Workout No.'] >= 0 ? first[col['Workout No.']] : '';
    return {
      date,
      dayName: (col['Workout Name'] >= 0 ? first[col['Workout Name']] : null) || null,
      program: null, week: null, dayInWeek: null,
      duration,
      note: null,
      source: 'strong',
      timePrecision:/\d{1,2}:\d{2}/.test(first[col['Date']]) ? 'instant' : 'day',
      _sourceId: 'strong-' + (wno || date.toISOString()),
      exercises,
    };
  }).filter(Boolean).sort((a, b) => a.date - b.date);
}

// ─────────────────────────────────────────────────────────────
// CALCULATIONS
// ─────────────────────────────────────────────────────────────
function calc1RM(weight, reps) {
  if (reps === 1) return weight;
  switch (_prefs.orm_formula) {
    case 'brzycki':   return weight * 36 / (37 - reps);
    case 'lombardi':  return weight * Math.pow(reps, 0.10);
    case 'oconner':   return weight * (1 + reps / 40);
    case 'mayhew':    return 100 * weight / (52.2 + 41.9 * Math.exp(-0.055 * reps));
    default:          return weight * (1 + reps / 30); // epley
  }
}

function analyticsExerciseKey(exercise) {
  return window.BarbellisticsExerciseAliases?.keyFor(exercise)
    ?? (exercise.equipment ? `${exercise.name}, ${exercise.equipment}` : exercise.name);
}

function getExerciseList(fw) {
  const map = Object.create(null);
  for (const w of (fw || (_local ? allWorkouts : workouts))) {
    for (const ex of w.exercises) {
      const key = analyticsExerciseKey(ex);
      const identity = window.BarbellisticsExerciseAliases?.resolve(ex) ?? ex;
      if (!map[key]) map[key] = { name: identity.name, equipment: identity.equipment, key, muscleGroup: identity.muscleGroup };
    }
  }
  return Object.values(map).sort((a, b) => a.key.localeCompare(b.key));
}

function getExerciseHistory(exKey) {
  const sessions = [];
  // Use all lifting workouts (Liftosaur + Hevy) for progression history
  const liftWs = allWorkouts.length
    ? allWorkouts.filter(w => w.exercises && w.exercises.length)
    : workouts;
  for (const w of liftWs) {
    const exercises = w.exercises.filter(ex => analyticsExerciseKey(ex) === exKey);
    const aliases = window.BarbellisticsExerciseAliases;
    const combine = exercises.length > 1 && aliases && exercises.some(ex => aliases.resolve(ex) !== ex);
    const groups = combine ? [exercises] : exercises.map(ex => [ex]);
    for (const group of groups) {
      const allSets = group.flatMap(ex => ex.sets.filter(s => s.weight > 0 || s.reps > 0));
      if (!allSets.length) continue;
      let maxE1RM = -Infinity, maxE1RMReps = null;
      for (const s of allSets) {
        const e = calc1RM(toDisplayWeight(s.weight, s.unit), s.reps);
        if (e > maxE1RM) { maxE1RM = e; maxE1RMReps = s.reps; }
      }
      const maxWeight  = Math.max(...allSets.map(s => toDisplayWeight(s.weight, s.unit)));
      const totalVolume = group.reduce((sum, ex) => sum + ex.sets.reduce((a, s) =>
        (s.weight > 0 || s.reps > 0) ? a + effectiveSetWeight(ex.name, s.weight, s.unit) * s.reps : a, 0), 0);
      const totalReps  = allSets.reduce((a, s) => a + s.reps, 0);
      const maxRepsInSet = Math.max(...allSets.map(s => s.reps));
      const withRpe    = allSets.filter(s => s.rpe);
      const avgRpe     = withRpe.length ? withRpe.reduce((a, s) => a + s.rpe, 0) / withRpe.length : null;
      const hasExternalLoad = _local && group.some(ex =>
        !/^(?:reps_only|bodyweight(?:_weighted|_assisted)?)$/i.test(ex.exerciseType || ex.type || '') &&
        !/^(?:body ?weight|assisted body ?weight)$/i.test(ex.equipment || '') &&
        ex.sets.some(s => s.weight > 0 && s.reps > 0 && s.isCompleted !== false));
      sessions.push({ date: w.date, maxE1RM, maxE1RMReps, maxWeight, totalVolume, totalReps, maxRepsInSet, avgRpe, sets: allSets.length, hasExternalLoad });
    }
  }
  return sessions;
}

// e1RM formulas extrapolate; above this many reps the estimate is much less
// reliable, so we prefix it with a muted "~" (stored data is unchanged).
const E1RM_RELIABLE_MAX_REPS = 10;
function e1rmApproxMark(reps) {
  if (!(reps > E1RM_RELIABLE_MAX_REPS)) return '';
  return `<span class="e1rm-approx" title="Estimated from a ${Number(reps)}-rep set. 1RM formulas are less reliable above ${E1RM_RELIABLE_MAX_REPS} reps.">~</span>`;
}

// Headline "highest e1RM / max" stats only compare free-weight compound lifts.
// Machine and isolation loads (leg press, calf raise, leg curl, lateral raise…)
// are not comparable, so they would dominate the headline misleadingly.
// Compound = the muscle metadata lists secondary muscle groups.
const HEADLINE_EXCLUDED_EQUIPMENT = /machine|cable|smith|leverage|lever|band|sled/i;
const HEADLINE_EXCLUDED_NAME = /leg press|hack squat|calf|leg curl|leg extension|pulldown|pec deck|machine|smith|cable|lateral raise|front raise|\bfly\b|\bflye|crossover|pushdown|kickback|\bcurl\b|shrug/i;
function isHeadlineLift(record) {
  if (!record || !(record.secondaryMuscleGroups || []).length) return false;
  if (record.equipment && HEADLINE_EXCLUDED_EQUIPMENT.test(record.equipment)) return false;
  return !HEADLINE_EXCLUDED_NAME.test(record.name || '');
}

// Robust period trend for a per-session value (e.g. best e1RM per session).
// Comparing only the first and last session lets one outlier at either end flip
// the sign (e.g. a peak set from another program on day 1 of the period), so we
// compare the median of the last 4 weeks with the median of the first 4 weeks.
// Short periods fall back to halves, and very few sessions to first vs last.
const TREND_WINDOW_DAYS = 28;
function periodTrend(hist, valueOf, windowLabel = 'the selected period') {
  const pts = (hist || []).map(h => ({ t: +h.date, v: valueOf(h) }))
    .filter(p => Number.isFinite(p.t) && Number.isFinite(p.v) && p.v > 0)
    .sort((a, b) => a.t - b.t);
  if (pts.length < 2) return null;
  const median = arr => {
    const s = arr.map(p => p.v).sort((a, b) => a - b);
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  const win = TREND_WINDOW_DAYS * 86400000;
  const first = pts[0].t, last = pts[pts.length - 1].t;
  let early, late, basis, basisLong;
  if (last - first >= 2 * win) {
    early = pts.filter(p => p.t < first + win);
    late = pts.filter(p => p.t > last - win);
    basis = 'last 4 wks vs first 4 wks';
    basisLong = `Median of sessions in the last 4 weeks vs the first 4 weeks of ${windowLabel}`;
  } else if (pts.length >= 4) {
    const half = Math.floor(pts.length / 2);
    early = pts.slice(0, half);
    late = pts.slice(pts.length - half);
    basis = '2nd half vs 1st half';
    basisLong = `Median of the later half of sessions vs the earlier half in ${windowLabel} (window shorter than 8 weeks)`;
  } else {
    early = [pts[0]];
    late = [pts[pts.length - 1]];
    basis = 'last vs first session';
    basisLong = `Last session vs first session in ${windowLabel} (too few sessions for a windowed comparison)`;
  }
  const from = median(early), to = median(late);
  return { pct: ((to - from) / from) * 100, from, to, basis, basisLong };
}

function getAllPRs(fw) {
  const ck = _fwKey(fw || []);
  if (_statsCache[ck]?.allPRs) return _statsCache[ck].allPRs;
  const prs = Object.create(null);
  const src = fw || (allWorkouts.length ? allWorkouts.filter(w => w.exercises?.length) : workouts);
  for (const w of src) {
    for (const ex of w.exercises) {
      const key = analyticsExerciseKey(ex);
      for (const s of ex.sets) {
        if (!s.weight) continue;
        const dw    = toDisplayWeight(s.weight, s.unit);
        const e1rm  = calc1RM(dw, s.reps);
        if (!prs[key] || e1rm > prs[key].e1rm) {
          const identity = window.BarbellisticsExerciseAliases?.resolve(ex) ?? ex;
          prs[key] = { key, name: identity.name, equipment: identity.equipment, muscleGroup: identity.muscleGroup,
            secondaryMuscleGroups: identity.secondaryMuscleGroups || [],
            e1rm, weight: dw, reps: s.reps, unit: dispUnit(), date: w.date,
            workoutDate: localDateStr(w.date) };
        }
      }
    }
  }
  const result = Object.values(prs).sort((a, b) => b.e1rm - a.e1rm);
  if (!_statsCache[ck]) _statsCache[ck] = {};
  _statsCache[ck].allPRs = result;
  return result;
}

function getAllTrueMaxes(fw) {
  const maxes = Object.create(null);
  const src = fw || (allWorkouts.length ? allWorkouts.filter(w => w.exercises?.length) : workouts);
  for (const w of src) {
    for (const ex of w.exercises) {
      const key = analyticsExerciseKey(ex);
      for (const s of ex.sets) {
        if (!s.weight) continue;
        const dw = toDisplayWeight(s.weight, s.unit);
        if (!maxes[key] || dw > maxes[key].e1rm) {
          const identity = window.BarbellisticsExerciseAliases?.resolve(ex) ?? ex;
          maxes[key] = { key, name: identity.name, equipment: identity.equipment, muscleGroup: identity.muscleGroup,
            secondaryMuscleGroups: identity.secondaryMuscleGroups || [],
            e1rm: dw, weight: dw, reps: s.reps, unit: dispUnit(), date: w.date };
        }
      }
    }
  }
  return Object.values(maxes).sort((a, b) => b.e1rm - a.e1rm);
}

function getWeeklyStats(fw) {
  const ck = _fwKey(fw || []);
  if (_statsCache[ck]?.weeklyStats) return _statsCache[ck].weeklyStats;
  const weeks = {};
  for (const w of (fw || workouts)) {
    const key = getWeekKey(w.date);
    if (!weeks[key]) weeks[key] = { key, date: w.date, workouts: 0, volume: 0 };
    weeks[key].workouts++;
    for (const ex of w.exercises) for (const s of ex.sets) weeks[key].volume += effectiveSetWeight(ex.name, s.weight, s.unit) * s.reps;
  }
  const result = Object.values(weeks).sort((a, b) => a.key.localeCompare(b.key));
  if (!_statsCache[ck]) _statsCache[ck] = {};
  _statsCache[ck].weeklyStats = result;
  return result;
}

function getWeekKey(date) {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  return localDateStr(d);
}

function getMuscleGroupVolume(fw) {
  const ck = _fwKey(fw || []);
  if (_statsCache[ck]?.muscleVol) return _statsCache[ck].muscleVol;
  const mg = {};
  for (const w of (fw || workouts)) {
    for (const ex of w.exercises) {
      const g = ex.muscleGroup;
      if (!mg[g]) mg[g] = 0;
      for (const s of ex.sets) mg[g] += effectiveSetWeight(ex.name, s.weight, s.unit) * s.reps;
    }
  }
  if (!_statsCache[ck]) _statsCache[ck] = {};
  _statsCache[ck].muscleVol = mg;
  return mg;
}

function workoutVolume(w) {
  let v = 0;
  for (const ex of w.exercises) for (const s of ex.sets) v += effectiveSetWeight(ex.name, s.weight, s.unit) * s.reps;
  return v;
}

// ─────────────────────────────────────────────────────────────
// EFFORT SCORING
// ─────────────────────────────────────────────────────────────

function _rawEffort(w) {
  const type = w.workoutType || (w.exercises && w.exercises.length ? 'weightlifting' : 'cardio');

  if (type === 'weightlifting') {
    const vol = workoutVolume(w);
    if (vol <= 0) {
      // Strava WeightTraining with no exercise data — use duration/HR/calories fallback
      const durMin = ((w.movingTime || w.duration || 0)) / 60;
      if (durMin <= 0 && !w.calories) return 0;
      let hrI = 1.0;
      if (w.avgHeartRate) hrI = Math.min(1.3, Math.max(0.5, w.avgHeartRate / 180));
      else if (w.calories && durMin > 0) hrI = Math.min(1.3, Math.max(0.5, w.calories / durMin / 10));
      if (durMin > 0) return durMin * hrI;
      return (w.calories || 0) * 0.15;
    }
    // RPE multiplier: avg RPE / 10, default 0.7
    let rpeSum = 0, rpeCount = 0;
    for (const ex of w.exercises) for (const s of ex.sets) { if (s.rpe) { rpeSum += s.rpe; rpeCount++; } }
    const rpeMult = rpeCount > 0 ? (rpeSum / rpeCount) / 10 : 0.7;
    // Density factor: sets per minute, slight bonus for dense sessions
    const totalSets = w.exercises.reduce((a, ex) => a + ex.sets.length, 0);
    const durMin = w.duration ? Math.max(w.duration / 60, 30) : 0;
    const densityFactor = durMin > 0 ? 1 + (totalSets / durMin) * 0.1 : 1.0;
    return vol * rpeMult * densityFactor;
  }

  if (type === 'hiit') {
    // HIIT with AI-parsed exercises: hybrid scoring (volume-based + HIIT 1.2× multiplier)
    const vol = workoutVolume(w);
    if (vol > 0) {
      let rpeSum = 0, rpeCount = 0;
      for (const ex of w.exercises) for (const s of ex.sets) { if (s.rpe) { rpeSum += s.rpe; rpeCount++; } }
      const rpeMult = rpeCount > 0 ? (rpeSum / rpeCount) / 10 : 0.7;
      const totalSets = w.exercises.reduce((a, ex) => a + ex.sets.length, 0);
      const durMin = w.duration ? Math.max(w.duration / 60, 30) : 0;
      const densityFactor = durMin > 0 ? 1 + (totalSets / durMin) * 0.1 : 1.0;
      return vol * rpeMult * densityFactor * 1.2;
    }
    // Fallback: HIIT without exercises — use duration × HR × 1.2
    const durMin = ((w.movingTime || w.duration || 0)) / 60;
    if (durMin <= 0 && !w.calories) return 0;
    // HR intensity
    let hrI = 1.0;
    if (w.avgHeartRate) {
      hrI = Math.min(1.3, Math.max(0.5, w.avgHeartRate / 180));
    } else if (w.calories && durMin > 0) {
      hrI = Math.min(1.3, Math.max(0.5, w.calories / durMin / 10));
    }
    if (durMin > 0) return durMin * hrI * 1.2;
    return (w.calories || 0) * 0.15;
  }

  // cardio (default)
  const durMin = ((w.movingTime || w.duration || 0)) / 60;
  if (durMin <= 0) return 0;
  let hrI = 1.0;
  if (w.avgHeartRate) {
    hrI = Math.min(1.3, Math.max(0.5, w.avgHeartRate / 180));
  } else if (w.calories && durMin > 0) {
    hrI = Math.min(1.3, Math.max(0.5, w.calories / durMin / 10));
  }
  const terrainFactor = Math.min(1.4, 1 + ((w.elevationGain || 0) / 500) * 0.15);
  return durMin * hrI * terrainFactor;
}

function computeEffortScores(ws) {
  if (!ws || !ws.length) return;
  // Partition by type
  const byType = { weightlifting: [], cardio: [], hiit: [] };
  for (const w of ws) {
    const t = w.workoutType || (w.exercises && w.exercises.length ? 'weightlifting' : 'cardio');
    w._rawEffort = _rawEffort(w);
    if (!byType[t]) byType[t] = [];
    byType[t].push(w);
  }
  // Percentile rank within each type
  for (const type of Object.keys(byType)) {
    const group = byType[type];
    if (!group.length) continue;
    if (group.length === 1) { group[0].effortScore = 50; continue; }
    // Sort by raw effort ascending
    const sorted = group.slice().sort((a, b) => a._rawEffort - b._rawEffort);
    if (group.length < 3) {
      // Linear scale for very small groups
      const min = sorted[0]._rawEffort;
      const max = sorted[sorted.length - 1]._rawEffort;
      const range = max - min;
      for (const w of group) {
        w.effortScore = range > 0 ? Math.round(((w._rawEffort - min) / range) * 100) : 50;
      }
      continue;
    }
    // Build rank map (handle ties with average rank)
    const rankMap = new Map();
    for (let i = 0; i < sorted.length; i++) {
      const raw = sorted[i]._rawEffort;
      if (!rankMap.has(raw)) {
        // Find all with same value
        let j = i;
        while (j < sorted.length && sorted[j]._rawEffort === raw) j++;
        const avgRank = (i + j - 1) / 2;
        rankMap.set(raw, avgRank);
      }
    }
    const n = sorted.length;
    for (const w of group) {
      const rank = rankMap.get(w._rawEffort);
      w.effortScore = Math.round((rank / (n - 1)) * 100);
    }
  }
}

function _effortTooltip(w) {
  if (!w || w.effortScore == null) return '';
  const type = w.workoutType || 'cardio';
  const raw = (w._rawEffort ?? 0).toFixed(1);
  let parts = [];
  if (type === 'weightlifting') {
    const vol = workoutVolume(w);
    if (vol > 0) {
      let rSum=0,rN=0;
      for (const ex of w.exercises) for (const s of ex.sets) if(s.rpe){rSum+=s.rpe;rN++;}
      const rpe = rN > 0 ? (rSum/rN).toFixed(1) : '7.0 (default)';
      const rpeMult = rN > 0 ? (rSum/rN/10).toFixed(2) : '0.70';
      const tSets = w.exercises.reduce((a,e)=>a+e.sets.length,0);
      const dur = w.duration ? Math.max(w.duration/60,30).toFixed(0) : '-';
      const density = w.duration ? (1+(tSets/Math.max(w.duration/60,30))*0.1).toFixed(2) : '1.00';
      parts = [`Vol: ${fmtNum(vol)} ${dispUnit()}`, `RPE: ${rpe} (×${rpeMult})`, `Density: ${tSets} sets/${dur}min (×${density})`];
    } else {
      const dur = ((w.movingTime||w.duration||0)/60).toFixed(0);
      parts = [`Duration: ${dur} min`, w.avgHeartRate ? `HR: ${Math.round(w.avgHeartRate)} bpm` : 'No HR'];
    }
  } else if (type === 'hiit') {
    const dur = ((w.movingTime||w.duration||0)/60).toFixed(0);
    parts = [`Duration: ${dur} min`, w.avgHeartRate ? `HR: ${Math.round(w.avgHeartRate)} bpm` : '', '×1.2 HIIT'].filter(Boolean);
  } else {
    const dur = ((w.movingTime||w.duration||0)/60).toFixed(0);
    parts = [`Duration: ${dur} min`, w.avgHeartRate ? `HR: ${Math.round(w.avgHeartRate)} bpm` : '', w.elevationGain ? `Elev: ${Math.round(w.elevationGain)}m` : ''].filter(Boolean);
  }
  return `Effort: ${w.effortScore}/100 (${type})\nRaw: ${raw}\n${parts.join('\n')}\nPercentile rank among your ${type} workouts`;
}

// ─────────────────────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────────────────────
function fmtDate(d) { return new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); }
function localDateStr(d) { const dt = d instanceof Date ? d : new Date(d); return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0'); }
function localMonthStr(d) { const dt = d instanceof Date ? d : new Date(d); return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0'); }
function _buildFeedbackHref() {
  const email = _sbSession?.user?.email || 'unknown';
  const plan = isPremium() ? 'Pro' : 'Free';
  const date = new Date().toLocaleDateString('en-CA');
  const ua = navigator.userAgent;
  const body = `Hi,\n\n[Your feedback here]\n\n---\nAccount: ${email}\nPlan: ${plan}\nDate: ${date}\nBrowser: ${ua}`;
  return `mailto:hello@barbellistics.com?subject=Feedback&body=${encodeURIComponent(body)}`;
}

function fmtNum(n) {
  if (n >= 1e6) return (n/1e6).toFixed(1)+'M';
  if (n >= 1e3) return (n/1e3).toFixed(1)+'K';
  return Math.round(n).toLocaleString();
}
function fmtDuration(s) {
  if (!s) return '—';
  const m = Math.ceil(s / 60);
  return m >= 60 ? `${Math.floor(m/60)}h ${m%60}m` : `${m}m`;
}

// ── Plugin: pulsing ring around PR point on progress chart ──
Chart.register({
  id: 'prPulse',
  _frame: 0,
  afterDraw(chart) {
    if (chart.canvas.id !== 'progressChart') return;
    const meta = chart.getDatasetMeta(0);
    if (!meta || !meta.data.length) return;
    const ds = chart.data.datasets[0];
    if (!ds || !ds.data || ds.data.length < 2) return;
    const maxVal = Math.max(...ds.data);
    const maxIdx = ds.data.indexOf(maxVal);
    if (maxIdx < 0) return;
    const pt = meta.data[maxIdx];
    if (!pt) return;
    const ctx = chart.ctx;
    const t = (Date.now() % 1500) / 1500;
    const radius = 7 + t * 14;
    const alpha = 1 - t;
    ctx.save();
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(232, 93, 4, ' + (alpha * 0.5) + ')';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
    cancelAnimationFrame(this._frame);
    this._frame = requestAnimationFrame(() => { if (!chart.ctx) return; chart.draw(); });
  }
});

// ── Plugin: dashed crosshair at the hovered index, plus the gap between the
// first two line datasets drawn as a vertical bar (Period vs Period). ──
Chart.register({
  id: 'bbCrosshair',
  defaults: { enabled: false },
  afterDatasetsDraw(chart, _args, options) {
    if (!options?.enabled) return;
    const active = chart.tooltip?.getActiveElements?.() || [];
    if (!active.length || !chart.chartArea) return;
    const { ctx, chartArea: { top, bottom } } = chart;
    const x = active[0].element.x;
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1;
    ctx.strokeStyle = cv('--muted');
    ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke();
    const a = active.find(e => e.datasetIndex === 0)?.element, b = active.find(e => e.datasetIndex === 1)?.element;
    if (a && b && Math.abs(a.y - b.y) > 2) {
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.strokeStyle = a.y < b.y ? cv('--green') : cv('--red');
      ctx.beginPath(); ctx.moveTo(x, a.y); ctx.lineTo(x, b.y); ctx.stroke();
    }
    ctx.restore();
  }
});

const CHART_COLORS = [BRAND.accent,'#2196f3','#4caf50','#9c27b0','#f59e0b','#00bcd4','#f44336','#ff9800'];
const MUSCLE_COLORS = { Chest:BRAND.accent, Back:'#2196f3', Legs:'#4caf50', Shoulders:'#9c27b0', Arms:'#f59e0b', Core:'#00bcd4', Other:'#8892b0' };

// Draws percentage labels directly on doughnut segments
Chart.register({
  id: 'doughnutOuterLabels',
  afterDraw(chart) {
    if (!chart.config.options?.plugins?.doughnutOuterLabels?.enabled) return;
    const { ctx } = chart;
    const meta = chart.getDatasetMeta(0);
    const ds = chart.data.datasets[0].data;
    const labels = chart.data.labels;
    const total = ds.reduce((a, b) => a + b, 0);
    if (!total) return;
    ctx.save();
    meta.data.forEach((arc, i) => {
      const pct = (ds[i] / total) * 100;
      if (pct < 4) return;
      const mid = (arc.startAngle + arc.endAngle) / 2;
      const r = arc.outerRadius * 1.22;
      const x = arc.x + Math.cos(mid) * r;
      const y = arc.y + Math.sin(mid) * r;
      ctx.font = 'bold 10px system-ui,sans-serif';
      ctx.fillStyle = cv('--text');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${labels[i]} ${pct.toFixed(0)}%`, x, y);
    });
    ctx.restore();
  }
});

// ── Plugin: percentage labels inside doughnut slices ──
Chart.register({
  id: 'doughnutInnerPct',
  afterDraw(chart) {
    if (chart.config.type !== 'doughnut' && chart.config.type !== 'pie') return;
    if (chart.config.options?.plugins?.doughnutInnerPct?.enabled === false) return;
    const { ctx } = chart;
    const meta = chart.getDatasetMeta(0);
    const ds = chart.data.datasets[0].data;
    const total = ds.reduce((a, b) => a + b, 0);
    if (!total) return;
    ctx.save();
    meta.data.forEach((arc, i) => {
      if (!chart.getDataVisibility(i)) return;
      const pct = (ds[i] / total) * 100;
      if (pct < 5) return;
      const mid = (arc.startAngle + arc.endAngle) / 2;
      const r = (arc.innerRadius + arc.outerRadius) / 2;
      const x = arc.x + Math.cos(mid) * r;
      const y = arc.y + Math.sin(mid) * r;
      ctx.font = 'bold 11px system-ui,sans-serif';
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${pct.toFixed(0)}%`, x, y);
    });
    ctx.restore();
  }
});

// ── Legend click-to-isolate: click = show only this series, click again = restore all ──
// Global chart styling — subtle grid lines in dark mode
updateChartDefaults();

Chart.defaults.plugins.legend.onClick = function(e, legendItem, legend) {
  const chart = legend.chart;
  const ci = legendItem.datasetIndex ?? legendItem.index;
  const isDoughnut = chart.config.type === 'doughnut' || chart.config.type === 'pie';

  if (isDoughnut) {
    const n = chart.data.labels.length;
    const othersAllHidden = chart.data.labels.every((_, i) => i === ci || !chart.getDataVisibility(i));
    if (othersAllHidden) {
      for (let i = 0; i < n; i++) if (!chart.getDataVisibility(i)) chart.toggleDataVisibility(i);
    } else {
      for (let i = 0; i < n; i++) {
        const vis = chart.getDataVisibility(i);
        if (i === ci && !vis) chart.toggleDataVisibility(i);
        else if (i !== ci && vis) chart.toggleDataVisibility(i);
      }
    }
  } else {
    const n = chart.data.datasets.length;
    const othersAllHidden = chart.data.datasets.every((_, i) => i === ci || chart.getDatasetMeta(i).hidden);
    if (othersAllHidden) {
      for (let i = 0; i < n; i++) chart.getDatasetMeta(i).hidden = false;
    } else {
      for (let i = 0; i < n; i++) chart.getDatasetMeta(i).hidden = (i !== ci);
    }
  }
  chart.update();
};

function destroyChart(id) { if (charts[id]) { charts[id].destroy(); delete charts[id]; } }

// ─────────────────────────────────────────────────────────────
// TIME-RANGE HELPERS  (linear x-axis + monthly mode)
// ─────────────────────────────────────────────────────────────

// {start, end} covering the full filtered period; falls back to first/last workout.
function getPeriodBounds(fw) {
  const { start, end } = getPeriodRange();
  const now = new Date(); now.setHours(23, 59, 59, 999);
  return { start: start || (fw.length ? new Date(workoutDisplayDate(fw[0])) : now), end: end || now };
}

// Every Monday-based week-start key (YYYY-MM-DD) from start → end, inclusive.
function generateWeekKeys(start, end) {
  const keys = [], d = new Date(start);
  const day = d.getDay();
  d.setDate(d.getDate() + (day === 0 ? -6 : 1 - day));
  d.setHours(0, 0, 0, 0);
  while (d <= end) { keys.push(localDateStr(d)); d.setDate(d.getDate() + 7); }
  return keys;
}

// Every month key (YYYY-MM) from start → end, inclusive.
function generateMonthKeys(start, end) {
  const keys = [], d = new Date(start.getFullYear(), start.getMonth(), 1);
  const lim = new Date(end.getFullYear(), end.getMonth(), 1);
  while (d <= lim) { keys.push(localMonthStr(d)); d.setMonth(d.getMonth() + 1); }
  return keys;
}

// True when the current period spans ≥ 365 days → collapse weekly bars into monthly.
function isMonthlyMode(fw) {
  if (!fw.length) return false;
  const { start, end } = getPeriodBounds(fw);
  if (_local) return calendarDaySpan(localDateStr(start), localDateStr(end)) + 1 >= 365;
  return (end - start) / 86400000 >= 365;
}

// "Jan '24" label for a YYYY-MM string.
function fmtMonthLabel(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en', { month: 'short' }) + " '" + String(y).slice(2);
}

// ─────────────────────────────────────────────────────────────
// RENDER — STATS
// ─────────────────────────────────────────────────────────────
function renderStats(fw, lfw) {
  lfw = lfw || fw.filter(w => w.exercises && w.exercises.length > 0);
  const total = fw.length;
  if (!total) return;
  const totalVol = lfw.reduce((a, w) => a + workoutVolume(w), 0);
  const withDur = fw.filter(w => w.duration);
  const avgDur = withDur.reduce((a, w) => a + w.duration, 0) / (withDur.length || 1);
  const totalSets = lfw.reduce((a, w) => w.exercises.reduce((b, ex) => b + ex.sets.length, a), 0);
  const programs = [...new Set(lfw.map(w => w.program).filter(Boolean))];

  const liftCount      = fw.filter(w => w.workoutType === 'weightlifting').length;
  const hiitCount      = fw.filter(w => w.workoutType === 'hiit').length;
  const cardioOnlyCount = fw.filter(w => w.workoutType === 'cardio').length;
  const cardioCount    = hiitCount + cardioOnlyCount; // legacy: non-lifting total

  // Ratio percentages
  const liftPct  = total ? Math.round((liftCount  / total) * 100) : 0;
  const hiitPct  = total ? Math.round((hiitCount  / total) * 100) : 0;
  const cardioPct = total ? (100 - liftPct - hiitPct) : 0;

  // Avg per week = (workouts / days) * 7, giving a true rate regardless of period alignment
  const { start: pStart, end: pEnd } = getPeriodBounds(fw);
  const totalDays = Math.max(1, Math.round((pEnd - pStart) / (1000 * 60 * 60 * 24)));
  const avgSessionsPerWeek = ((total / totalDays) * 7).toFixed(1);

  const dateRange = total > 1
    ? `${fmtDate(fw[0].date)} – ${fmtDate(fw[total-1].date)}`
    : fmtDate(fw[0].date);

  // Effort score average
  const scoredWs = fw.filter(w => w.effortScore != null);
  const avgEffort = scoredWs.length ? Math.round(scoredWs.reduce((a, w) => a + w.effortScore, 0) / scoredWs.length) : null;
  const effortColor = avgEffort == null ? 'var(--muted)' : avgEffort > 75 ? 'var(--red)' : avgEffort > 50 ? 'var(--accent)' : avgEffort > 25 ? '#2196f3' : 'var(--muted)';

  document.getElementById('stats-grid').innerHTML = `
    <div class="stat-card accent" onclick="switchTab('workouts')" style="cursor:pointer" title="View all workouts"><div class="label">Total Activities</div><div class="value">${total}</div><div class="sub">${liftCount} lifting · ${hiitCount} ${getHiitLabel()} · ${cardioOnlyCount} cardio</div></div>
    <div class="stat-card green"><div class="label">Total Volume</div><div class="value">${fmtNum(totalVol)}</div><div class="sub">${dispUnit()} lifted</div></div>
    <div class="stat-card blue"><div class="label">Total Sets</div><div class="value">${fmtNum(totalSets)}</div><div class="sub">${lfw.length > 0 ? (totalSets/lfw.length).toFixed(1) + ' avg per session' : '—'}</div></div>
    <div class="stat-card purple"><div class="label">Avg Duration</div><div class="value">${fmtDuration(avgDur)}</div><div class="sub">per session</div></div>
    <div class="stat-card"><div class="label">Avg / Week</div><div class="value">${avgSessionsPerWeek}</div><div class="sub">activities per week</div></div>
    <div class="stat-card"><div class="label">Avg Effort <span class="effort-info-btn" onclick="event.stopPropagation();openEffortInfo()" title="How is this calculated?"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg></span></div><div class="value" style="color:${effortColor}">${avgEffort != null ? avgEffort : '—'}</div><div class="sub">${scoredWs.length} scored activities</div></div>
    <div class="stat-card">
      <div class="label">Training Split</div>
      <div class="value" style="font-size:var(--fs-xl);display:flex;gap:5px;align-items:baseline;margin-top:2px">
        <span style="color:var(--cat-lifting)">${liftPct}%</span>
        <span style="color:var(--muted);font-size:var(--fs-base);font-weight:400">/</span>
        <span style="color:var(--cat-hiit)">${hiitPct}%</span>
        <span style="color:var(--muted);font-size:var(--fs-base);font-weight:400">/</span>
        <span style="color:var(--cat-cardio)">${cardioPct}%</span>
      </div>
      <div style="display:flex;gap:1px;border-radius:4px;overflow:hidden;height:5px;margin-top:8px">
        <div style="width:${liftPct}%;background:var(--cat-lifting);transition:width .3s"></div>
        <div style="width:${hiitPct}%;background:var(--cat-hiit);transition:width .3s"></div>
        <div style="width:${cardioPct}%;background:var(--cat-cardio);transition:width .3s"></div>
      </div>
      <div class="sub" style="margin-top:5px"><span style="color:var(--cat-lifting)">Lift</span> · <span style="color:var(--cat-hiit)">${escapeHtml(getHiitLabel())}</span> · <span style="color:var(--cat-cardio)">Cardio</span></div>
    </div>
  `;
}

// ─────────────────────────────────────────────────────────────
// RENDER — EFFORT TREND CHART
// ─────────────────────────────────────────────────────────────
function renderEffortTrend(fw) {
  const scored = fw.filter(w => w.effortScore != null).sort((a, b) => a.date - b.date);
  if (!scored.length) return;

  const monthly = isMonthlyMode(fw);

  if (monthly) {
    // ── Monthly average mode (1 yr+) ──
    const buckets = {}; // { 'YYYY-MM': { lift: [], hiit: [], cardio: [] } }
    for (const w of scored) {
      const ym = localMonthStr(w.date);
      if (!buckets[ym]) buckets[ym] = { lift: [], hiit: [], cardio: [] };
      const t = w.workoutType || 'weightlifting';
      if (t === 'weightlifting') buckets[ym].lift.push(w.effortScore);
      else if (t === 'hiit') buckets[ym].hiit.push(w.effortScore);
      else buckets[ym].cardio.push(w.effortScore);
    }
    const months = Object.keys(buckets).sort();
    const avg = arr => arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : null;
    const liftData = [], hiitData = [], cardioData = [], allData = [];
    for (const ym of months) {
      const b = buckets[ym];
      const label = fmtMonthLabel(ym);
      if (avg(b.lift) !== null) liftData.push({ x: label, y: avg(b.lift) });
      if (avg(b.hiit) !== null) hiitData.push({ x: label, y: avg(b.hiit) });
      if (avg(b.cardio) !== null) cardioData.push({ x: label, y: avg(b.cardio) });
      const all = [...b.lift, ...b.hiit, ...b.cardio];
      allData.push({ x: label, y: avg(all) });
    }
    const labels = months.map(fmtMonthLabel);

    const config = {
      type: 'bar',
      data: {
        labels,
        datasets: [
          { label: 'Lifting', data: liftData, backgroundColor: categoryColor('weightlifting'), borderRadius: 4, barPercentage: 0.7, categoryPercentage: 0.8 },
          { label: getHiitLabel(), data: hiitData, backgroundColor: categoryColor('hiit'), borderRadius: 4, barPercentage: 0.7, categoryPercentage: 0.8 },
          { label: 'Cardio', data: cardioData, backgroundColor: categoryColor('cardio'), borderRadius: 4, barPercentage: 0.7, categoryPercentage: 0.8 },
          { label: 'Overall avg', data: allData, type: 'line', backgroundColor: 'transparent', borderColor: cv('--muted'), borderWidth: 2, borderDash: [6, 3], pointRadius: 0, cubicInterpolationMode: 'monotone', order: -1 }
        ]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: {
          legend: { display: true, position: 'top', labels: { color: cv('--muted'), font: { size: 11 }, padding: 10, usePointStyle: true, pointStyle: 'circle' } },
          tooltip: {
            callbacks: {
              label: (item) => `${item.dataset.label}: ${item.raw.y}`
            }
          }
        },
        scales: {
          x: { grid: { color: cv('--chart-grid') }, ticks: { color: cv('--muted'), maxTicksLimit: 14, font: { size: 10 } } },
          y: { min: 0, max: 100, grid: { color: cv('--chart-grid') }, ticks: { color: cv('--muted'), stepSize: 25 } }
        }
      }
    };
    upsertChart('effortTrend', config);
  } else {
    // ── Per-workout scatter mode (<1 yr) ──
    const liftData = [], hiitData = [], cardioData = [];
    for (const w of scored) {
      const pt = { x: localDateStr(w.date), y: w.effortScore };
      const t = w.workoutType || 'weightlifting';
      if (t === 'weightlifting') liftData.push(pt);
      else if (t === 'hiit') hiitData.push(pt);
      else cardioData.push(pt);
    }

    // 4-week (28-day) rolling average
    const rollingData = [];
    for (let i = 0; i < scored.length; i++) {
      const cutoff = new Date(scored[i].date);
      cutoff.setDate(cutoff.getDate() - 28);
      let sum = 0, cnt = 0;
      for (let j = i; j >= 0 && scored[j].date >= cutoff; j--) {
        sum += scored[j].effortScore; cnt++;
      }
      rollingData.push({ x: localDateStr(scored[i].date), y: Math.round(sum / cnt) });
    }

    const config = {
      type: 'scatter',
      data: {
        datasets: [
          { label: 'Lifting', data: liftData, backgroundColor: categoryColor('weightlifting'), borderColor: categoryColor('weightlifting'), pointRadius: 4, pointHoverRadius: 6, showLine: false },
          { label: getHiitLabel(), data: hiitData, backgroundColor: categoryColor('hiit'), borderColor: categoryColor('hiit'), pointRadius: 4, pointHoverRadius: 6, showLine: false },
          { label: 'Cardio', data: cardioData, backgroundColor: categoryColor('cardio'), borderColor: categoryColor('cardio'), pointRadius: 4, pointHoverRadius: 6, showLine: false },
          { label: '4-wk avg', data: rollingData, backgroundColor: 'transparent', borderColor: cv('--muted'), borderWidth: 2, borderDash: [6, 3], pointRadius: 0, showLine: true, cubicInterpolationMode: 'monotone', order: 1 }
        ]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        onClick: (e, elements) => { if (elements.length) { const pt = elements[0]; const dateStr = config.data.datasets[pt.datasetIndex].data[pt.index].x; gotoWorkout(dateStr); } },
        onHover: (e, elements) => { e.native.target.style.cursor = elements.length ? 'pointer' : 'default'; },
        plugins: {
          legend: { display: true, position: 'top', labels: { color: cv('--muted'), font: { size: 11 }, padding: 10, usePointStyle: true, pointStyle: 'circle' } },
          tooltip: {
            callbacks: {
              title: (items) => items[0]?.raw?.x || '',
              label: (item) => `${item.dataset.label}: ${item.raw.y}`
            }
          }
        },
        scales: {
          x: { type: 'category', grid: { color: cv('--chart-grid') }, ticks: { color: cv('--muted'), maxTicksLimit: 12, font: { size: 10 } } },
          y: { min: 0, max: 100, grid: { color: cv('--chart-grid') }, ticks: { color: cv('--muted'), stepSize: 25 } }
        }
      }
    };

    const allDates = [...new Set(scored.map(w => localDateStr(w.date)))].sort();
    config.data.labels = allDates;
    upsertChart('effortTrend', config);
  }
}

// ─────────────────────────────────────────────────────────────
// EFFORT INFO OVERLAY
// ─────────────────────────────────────────────────────────────
function openEffortInfo() {
  document.getElementById('effort-info-panel').classList.add('open');
}
function closeEffortInfo() {
  document.getElementById('effort-info-panel').classList.remove('open');
}

// ─────────────────────────────────────────────────────────────
// RENDER — WEEKLY CHARTS
// ─────────────────────────────────────────────────────────────
function renderWeeklyCharts(fw) {
  _lastWeeklyfw = fw;
  const monthly = isMonthlyMode(fw);
  const { start, end } = getPeriodBounds(fw);
  const _mgOrder = Object.keys(MUSCLE_COLORS);
  const muscleGroups = [...new Set(fw.flatMap(w => w.exercises.map(e => e.muscleGroup)))]
    .sort((a, b) => {
      const ia = _mgOrder.indexOf(a), ib = _mgOrder.indexOf(b);
      if (ia === -1 && ib === -1) return a.localeCompare(b);
      return (ia === -1 ? _mgOrder.length : ia) - (ib === -1 ? _mgOrder.length : ib);
    });
  const isVol = weeklyVolMetric === 'volume';
  const onHover = (e, els) => { e.native.target.style.cursor = els.length ? 'pointer' : 'default'; };

  // Update titles to reflect weekly vs monthly mode
  const titleEl = document.getElementById('weeklyvol-title');
  if (titleEl) titleEl.textContent = monthly
    ? (isVol ? `Monthly Volume (${dispUnit()} lifted)` : 'Monthly Sets per Muscle Group')
    : (isVol ? `Weekly Volume (${dispUnit()} lifted)` : 'Weekly Sets per Muscle Group');
  const freqEl = document.getElementById('freq-title');
  if (freqEl) {
    const freqGoal = monthly ? (_prefs.workout_goal_monthly || 20) : (_prefs.workout_goal_weekly || 4);
    freqEl.textContent = monthly ? `Workouts per Month (goal: ${freqGoal})` : `Workouts per Week (goal: ${freqGoal})`;
  }

  if (monthly) {
    const monthKeys = generateMonthKeys(start, end);
    const mVol = {}, mSets = {}, mCount = {};
    for (const w of fw) {
      const mk = localMonthStr(w.date);
      if (!mVol[mk]) { mVol[mk] = {}; mSets[mk] = {}; mCount[mk] = 0; }
      mCount[mk]++;
      for (const ex of w.exercises) {
        const g = ex.muscleGroup;
        if (!mVol[mk][g]) mVol[mk][g] = 0;
        if (!mSets[mk][g]) mSets[mk][g] = 0;
        mSets[mk][g] += ex.sets.length;
        for (const s of ex.sets) mVol[mk][g] += effectiveSetWeight(ex.name, s.weight, s.unit) * s.reps;
      }
    }
    const mData = isVol ? mVol : mSets;
    const labels = monthKeys.map(fmtMonthLabel);

    upsertChart('weeklyVolume', {
      type: 'bar',
      data: {
        labels,
        datasets: muscleGroups.map(g => ({
          label: g,
          data: monthKeys.map(mk => isVol ? Math.round(mData[mk]?.[g] || 0) : (mData[mk]?.[g] || 0)),
          backgroundColor: MUSCLE_COLORS[g] || '#8892b0', borderRadius: 2,
        }))
      },
      options: {
        responsive: true, maintainAspectRatio: false, onHover,
        plugins: {
          legend: { display: true, position: 'bottom', labels: { color: cv('--muted'), font: { size: 11 }, padding: 10, usePointStyle: true, pointStyle: 'circle' } },
          tooltip: { callbacks: { label: ctx => isVol ? ` ${ctx.dataset.label}: ${fmtNum(ctx.raw)} ${dispUnit()}` : ` ${ctx.dataset.label}: ${ctx.raw} set${ctx.raw !== 1 ? 's' : ''}` } }
        },
        scales: {
          x: { stacked: true, grid: { color: cv('--chart-grid') }, ticks: { color: cv('--muted'), maxTicksLimit: 16, font: { size: 10 } } },
          y: { stacked: true, grid: { color: cv('--chart-grid') }, ticks: { color: cv('--muted'), callback: v => isVol ? fmtNum(v) : v } }
        }
      }
    });

    const counts = monthKeys.map(mk => mCount[mk] || 0);
    const mGoal = _prefs.workout_goal_monthly || 20;
    const mColors = _goalBarColors(counts, mGoal);
    upsertChart('freq', {
      type: 'bar',
      data: { labels, datasets: [
        { data: counts, backgroundColor: mColors, borderRadius: 3 },
      ] },
      options: {
        responsive: true, maintainAspectRatio: false, onHover,
        animation: {
          onComplete: function(anim) {
            _animateGoalBars(anim.chart, counts, mGoal);
          }
        },
        plugins: {
          legend: _goalBarLegend(),
          tooltip: { callbacks: { label: ctx => _goalBarTooltip(ctx.raw, mGoal) } },
          goalLine: { value: mGoal, color: cv('--accent'), label: `Goal: ${mGoal}` }
        },
        scales: {
          x: { grid: { color: cv('--chart-grid') }, ticks: { color: cv('--muted'), maxTicksLimit: 16, font: { size: 10 } } },
          y: { min: 0, max: Math.max(mGoal, ...counts) + 2, grid: { color: cv('--chart-grid') }, ticks: { color: cv('--muted'), stepSize: 1, precision: 0 } }
        }
      }
    });

  } else {
    // Weekly mode — full linear range of weeks, fill 0s for empty ones
    const weekKeys = generateWeekKeys(start, end);
    const labels = weekKeys.map(k => k.slice(5));
    const weekMuscleVol = {}, weekMuscleSets = {}, weekCounts = {};
    for (const w of fw) {
      const wk = getWeekKey(w.date);
      if (!weekMuscleVol[wk]) { weekMuscleVol[wk] = {}; weekMuscleSets[wk] = {}; }
      weekCounts[wk] = (weekCounts[wk] || 0) + 1;
      for (const ex of w.exercises) {
        const g = ex.muscleGroup;
        if (!weekMuscleVol[wk][g]) weekMuscleVol[wk][g] = 0;
        if (!weekMuscleSets[wk][g]) weekMuscleSets[wk][g] = 0;
        weekMuscleSets[wk][g] += ex.sets.length;
        for (const s of ex.sets) weekMuscleVol[wk][g] += effectiveSetWeight(ex.name, s.weight, s.unit) * s.reps;
      }
    }
    const weekMuscleData = isVol ? weekMuscleVol : weekMuscleSets;
    const weeklyOnClick = (e, elements) => { if (elements.length) gotoWeek(weekKeys[elements[0].index]); };

    upsertChart('weeklyVolume', {
      type: 'bar',
      data: {
        labels,
        datasets: muscleGroups.map(g => ({
          label: g,
          data: weekKeys.map(wk => isVol ? Math.round(weekMuscleData[wk]?.[g] || 0) : (weekMuscleData[wk]?.[g] || 0)),
          backgroundColor: MUSCLE_COLORS[g] || '#8892b0', borderRadius: 2,
        }))
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        onClick: weeklyOnClick, onHover,
        plugins: {
          legend: { display: true, position: 'bottom', labels: { color: cv('--muted'), font: { size: 11 }, padding: 10, usePointStyle: true, pointStyle: 'circle' } },
          tooltip: { callbacks: { label: ctx => isVol ? ` ${ctx.dataset.label}: ${fmtNum(ctx.raw)} ${dispUnit()}` : ` ${ctx.dataset.label}: ${ctx.raw} set${ctx.raw !== 1 ? 's' : ''}` } }
        },
        scales: {
          x: { stacked: true, grid: { color: cv('--chart-grid') }, ticks: { color: cv('--muted'), maxTicksLimit: 12, font: { size: 10 } } },
          y: { stacked: true, grid: { color: cv('--chart-grid') }, ticks: { color: cv('--muted'), callback: v => isVol ? fmtNum(v) : v } }
        }
      }
    });

    const counts = weekKeys.map(wk => weekCounts[wk] || 0);
    const wGoal = _prefs.workout_goal_weekly || 4;
    const wColors = _goalBarColors(counts, wGoal);
    upsertChart('freq', {
      type: 'bar',
      data: { labels, datasets: [
        { data: counts, backgroundColor: wColors, borderRadius: 3 },
      ] },
      options: {
        responsive: true, maintainAspectRatio: false,
        onClick: weeklyOnClick, onHover,
        animation: {
          onComplete: function(anim) {
            _animateGoalBars(anim.chart, counts, wGoal);
          }
        },
        plugins: {
          legend: _goalBarLegend(),
          tooltip: { callbacks: { label: ctx => _goalBarTooltip(ctx.raw, wGoal) } },
          goalLine: { value: wGoal, color: cv('--accent'), label: `Goal: ${wGoal}` }
        },
        scales: {
          x: { grid: { color: cv('--chart-grid') }, ticks: { color: cv('--muted'), maxTicksLimit: 12, font: { size: 10 } } },
          y: { min: 0, max: Math.max(wGoal, ...counts) + 2, grid: { color: cv('--chart-grid') }, ticks: { color: cv('--muted'), stepSize: 1, precision: 0 } }
        }
      }
    });
  }
}

// ─────────────────────────────────────────────────────────────
// RENDER — CALENDAR (monthly grid)
// ─────────────────────────────────────────────────────────────
// "Wednesday, November 25, 2026" for a YYYY-MM-DD calendar day, read in local time.
function _calDayLabel(ds) {
  const [y, m, d] = ds.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
}

function renderCalendar(fw) {
  // Use all workouts for context (out-of-period days still shown, just dimmed)
  const allSrc = allWorkouts.length ? allWorkouts : fw;
  const dayMap = {};
  for (const w of allSrc) {
    const key = localDateStr(workoutDisplayDate(w));
    if (!dayMap[key]) dayMap[key] = [];
    dayMap[key].push(w);
  }

  // Max effort per day for heatmap intensity coloring
  const dayEffort = Object.fromEntries(
    Object.entries(dayMap).map(([k, ws]) => [k, Math.max(...ws.map(w => w.effortScore ?? 0))])
  );

  // Compute period bounds as date strings for dimming
  const today = new Date();
  const todayStr = localDateStr(today);
  let periodStartStr = null, periodEndStr = todayStr;
  if (activePeriod) {
    const range = getPeriodRange();
    periodStartStr = range.start ? localDateStr(range.start) : null;
    periodEndStr = range.end ? localDateStr(range.end) : todayStr;
  }
  const isInPeriod = (ds) =>
    !activePeriod ||
    ((!periodStartStr || ds >= periodStartStr) && ds <= periodEndStr);

  const DAY_NAMES = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

  // Helper: render a single day cell (shared between monthly and weekly views)
  // weeklyMode: false | 'multi' | 'single'  (adds richer content for weekly layouts)
  function renderDayCell(ds, displayLabel, extraCls, isInP, weeklyMode) {
    const ws = dayMap[ds];
    const isFuture = ds > todayStr;
    const isToday = ds === todayStr;
    const inPeriod = isInP(ds);
    const singleCls = weeklyMode === 'single' ? ' single-week' : '';
    if (ws && ws.length) {
      const hasLift = ws.some(w => w.workoutType === 'weightlifting');
      const hasCardio = ws.some(w => w.workoutType === 'cardio');
      const hasHiit = ws.some(w => w.workoutType === 'hiit');
      const effort = dayEffort[ds] || 0;
      const level = effort > 75 ? 'hi' : effort > 50 ? 'mid' : 'low';
      let cls;
      if (hasLift && (hasCardio || hasHiit)) {
        cls = 'mixed';
      } else if (hasLift) {
        cls = 'workout-' + level;
      } else if (hasHiit) {
        cls = 'hiit-' + level;
      } else {
        cls = 'cardio-' + level;
      }
      const tipLines = ws.map(w => {
        const eff = w.effortScore != null ? `\n   Effort: ${w.effortScore}/100` : '';
        if (w.workoutType === 'weightlifting') {
          const exList = w.exercises.slice(0,4).map(e=>e.name).join(', ');
          const wVol = workoutVolume(w);
          return `${w.dayName||w.program||'Workout'}${exList ? '\n   '+exList : ''}${wVol>0?'\n   '+fmtNum(wVol)+' '+dispUnit():''}${eff}`;
        }
        const hr = w.avgHeartRate ? ` · ${Math.round(w.avgHeartRate)} bpm avg` : '';
        const dist = w.distance ? ` · ${(w.distance/1000).toFixed(1)} km` : '';
        return `${w.name||activityTypeLabel(w.stravaType)||'Activity'}${dist}${hr}${eff}`;
      }).join('\n');
      const dayType = hasLift && (hasCardio || hasHiit) ? 'mixed' : hasLift ? 'lifting' : hasHiit ? 'hiit' : 'cardio';
      const dimDay = calTypeFilter !== 'all' && calTypeFilter !== 'rest' && calTypeFilter !== dayType;
      const oopClass = !inPeriod ? ' cal-oop' : '';
      const tip = `${ds}\n${tipLines}`;
      const clickable = inPeriod && !dimDay;

      let innerHtml;
      if (weeklyMode) {
        // Rich weekly cell: number + icon + name + stat
        const icon = '';
        const primaryW = ws.find(w => w.workoutType === 'weightlifting') || ws[0];
        const name = primaryW.workoutType === 'weightlifting'
          ? (primaryW.dayName || primaryW.program || 'Workout')
          : (primaryW.name || activityTypeLabel(primaryW.stravaType) || 'Activity');
        const pVol = hasLift ? ws.reduce((a, w) => a + workoutVolume(w), 0) : 0;
        const pDur = ws.reduce((a, w) => a + (w.duration || 0), 0);
        const stat = hasLift && pVol > 0
          ? fmtNum(pVol) + ' ' + dispUnit()
          : pDur > 0 ? fmtDuration(pDur) : '';
        // If mixed day, show both icons
        const icons = '';
        innerHtml = `<span class="cwk-num">${displayLabel}</span><span class="cwk-ico">${icons}</span><span class="cwk-txt">${escapeHtml(name)}</span>${stat ? `<span class="cwk-stat">${stat}</span>` : ''}`;
      } else {
        innerHtml = displayLabel;
      }

      return `<div class="cal-day ${extraCls}${singleCls} ${cls}${dimDay ? ' cal-dim' : ''}${oopClass}" data-tip="${escapeHtml(tip)}"${clickable ? ` data-goto-date="${ds}" role="button" tabindex="0" aria-label="Open workouts from ${escapeHtml(_calDayLabel(ds))}" style="cursor:pointer"` : ''}>${innerHtml}</div>`;
    } else {
      const dimRest = calTypeFilter !== 'all' && calTypeFilter !== 'rest';
      const oopClass = !inPeriod ? ' cal-oop' : '';
      const inner = weeklyMode ? `<span class="cwk-num">${displayLabel}</span>` : displayLabel;
      return `<div class="cal-day ${extraCls}${singleCls}${isToday ? ' today' : isFuture ? ' future' : ''}${dimRest ? ' cal-dim' : ''}${oopClass}">${inner}</div>`;
    }
  }

  // Use weekly view for short periods
  const useWeekly = activePeriod === 'this-week' || activePeriod === 'last-week' || activePeriod === 7 || activePeriod === 28;

  let html;

  if (useWeekly) {
    const range = getPeriodRange();
    const periodEnd = range.end || today;
    const periodStart = range.start || today;

    // Snap to Monday of week containing periodStart
    const startDow = (periodStart.getDay() + 6) % 7;
    const weekStart = new Date(periodStart);
    weekStart.setDate(weekStart.getDate() - startDow);
    weekStart.setHours(0, 0, 0, 0);

    // Snap to Sunday of week containing periodEnd
    const endDow = (periodEnd.getDay() + 6) % 7;
    const weekEnd = new Date(periodEnd);
    weekEnd.setDate(weekEnd.getDate() + (6 - endDow));
    weekEnd.setHours(23, 59, 59, 999);

    const isSingleWeek = activePeriod === 'this-week' || activePeriod === 'last-week';
    const weeklyMode = isSingleWeek ? 'single' : 'multi';
    const noLabel = isSingleWeek;

    html = '<div class="cal-weekly">';
    // Header row — always includes day names
    html += `<div class="cal-week-row cal-week-header${noLabel ? ' no-label' : ''}">`;
    if (!noLabel) html += '<div class="cal-wk-label"></div>';
    for (const d of DAY_NAMES) html += `<div class="cal-dh">${d}</div>`;
    html += '</div>';

    const cur = new Date(weekStart);
    while (cur <= weekEnd) {
      const wkLabelStart = cur.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const wkEndDate = new Date(cur); wkEndDate.setDate(wkEndDate.getDate() + 6);
      // "Nov 23–29" within a month, "Nov 30–Dec 6" across two, so the label fits its column.
      const wkLabelEnd = wkEndDate.getMonth() === cur.getMonth()
        ? String(wkEndDate.getDate())
        : wkEndDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

      html += `<div class="cal-week-row${noLabel ? ' no-label' : ''}">`;
      if (!noLabel) html += `<div class="cal-wk-label">${wkLabelStart}–${wkLabelEnd}</div>`;
      for (let i = 0; i < 7; i++) {
        const d = new Date(cur); d.setDate(d.getDate() + i);
        const ds = localDateStr(d);
        html += renderDayCell(ds, String(d.getDate()), 'cal-wk-cell', isInPeriod, weeklyMode);
      }
      html += '</div>';
      cur.setDate(cur.getDate() + 7);
    }
    html += '</div>';
  } else {
    // Monthly grid view
    let calStart;
    if (!activePeriod) {
      const first = allSrc.length ? allSrc[0].date : today;
      calStart = new Date(first.getFullYear(), first.getMonth(), 1);
    } else {
      const range = getPeriodRange();
      const periodEnd = range.end || today;
      const sixMonthsBefore = new Date(periodEnd);
      sixMonthsBefore.setMonth(sixMonthsBefore.getMonth() - 6);
      const rawStart = range.start && range.start < sixMonthsBefore ? range.start : sixMonthsBefore;
      calStart = new Date(rawStart.getFullYear(), rawStart.getMonth(), 1);
    }
    const calEnd = activePeriod ? (getPeriodRange().end || today) : today;

    html = '<div class="cal-months">';
    const cur = new Date(calStart);
    while (cur <= calEnd) {
      const year = cur.getFullYear();
      const month = cur.getMonth();
      const monthLabel = cur.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
      const daysInMonth = new Date(year, month + 1, 0).getDate();
      const firstDow = (new Date(year, month, 1).getDay() + 6) % 7;
      const monthStart = `${year}-${String(month+1).padStart(2,'0')}-01`;
      const monthEnd = `${year}-${String(month+1).padStart(2,'0')}-${String(daysInMonth).padStart(2,'0')}`;
      const monthOutOfPeriod = activePeriod && (
        (periodEndStr && monthStart > periodEndStr) ||
        (periodStartStr && monthEnd < periodStartStr)
      );
      html += `<div class="cal-month${monthOutOfPeriod ? ' cal-oop-month' : ''}"><div class="cal-month-name">${monthLabel}</div><div class="cal-grid">`;
      for (const d of DAY_NAMES) html += `<div class="cal-dh">${d}</div>`;
      for (let i = 0; i < firstDow; i++) html += '<div class="cal-day empty"></div>';
      for (let d = 1; d <= daysInMonth; d++) {
        const ds = `${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
        html += renderDayCell(ds, String(d), '', isInPeriod);
      }
      html += '</div></div>';
      cur.setMonth(cur.getMonth() + 1);
    }
    html += '</div>';
  }
  const wrap = document.getElementById('calendar-wrap');
  wrap.innerHTML = html;
  const scroller = wrap.closest('.cal-scroll');
  if (!scroller) return;
  _watchCalendarWidth(scroller);
  scroller._calAtEnd = !useWeekly; // newest month visible after every render
  _fitCalendarMonths(scroller);
}

// Size the month blocks so a whole number of months fills the visible width.
// Combined with scroll-snap on .cal-month, every scroll position (including the
// initial "newest month" position) starts on a month boundary instead of
// showing a sliver of the previous month at the left edge.
const CAL_MONTH_MIN_W = 200;
function _fitCalendarMonths(scroller) {
  const months = scroller.querySelector('.cal-months');
  if (!months) { scroller.classList.remove('cal-fitted'); return; }
  const width = scroller.clientWidth;
  if (!width) return; // hidden tab: the ResizeObserver refits once it is shown
  const gap = parseFloat(getComputedStyle(months).columnGap) || 24;
  const count = Math.max(1, Math.floor((width + gap) / (CAL_MONTH_MIN_W + gap)));
  const monthW = (width - (count - 1) * gap) / count;
  const oldStride = scroller._calStride || 0;
  const firstVisible = oldStride ? Math.round(scroller.scrollLeft / oldStride) : 0;
  scroller.style.setProperty('--cal-month-w', monthW.toFixed(2) + 'px');
  scroller.classList.add('cal-fitted');
  scroller._calStride = monthW + gap;
  scroller.scrollLeft = scroller._calAtEnd ? scroller.scrollWidth : firstVisible * scroller._calStride;
}

function _watchCalendarWidth(scroller) {
  if (scroller._calObserved) return;
  scroller._calObserved = true;
  // Track whether the user left the newest month in view, so a resize keeps it.
  scroller.addEventListener('scroll', () => {
    scroller._calAtEnd = scroller.scrollLeft >= scroller.scrollWidth - scroller.clientWidth - 2;
  }, { passive: true });
  if (typeof ResizeObserver === 'undefined') { window.addEventListener('resize', () => _fitCalendarMonths(scroller)); return; }
  let lastWidth = scroller.clientWidth;
  new ResizeObserver(() => {
    if (scroller.clientWidth === lastWidth) return;
    lastWidth = scroller.clientWidth;
    _fitCalendarMonths(scroller);
  }).observe(scroller);
}

// ─────────────────────────────────────────────────────────────
// GLOBAL METRIC TOGGLE (syncs volume/sets across all charts)
// ─────────────────────────────────────────────────────────────
function syncAllMetricToggles(metric) {
  // Update all toggle button states
  document.querySelectorAll('.metric-toggle').forEach(toggle => {
    toggle.querySelectorAll('.mtog').forEach(btn => {
      btn.classList.toggle('active', btn.textContent.trim().toLowerCase() === metric);
    });
  });
  // Apply to each chart
  _applyMuscleMetric(metric);
  _applyTopExMetric(metric);
  _applyWeeklyVolMetric(metric);
}

// ─────────────────────────────────────────────────────────────
// RENDER — MUSCLE DOUGHNUT
// ─────────────────────────────────────────────────────────────
let muscleMetric = 'volume'; // 'volume' | 'sets'
let _lastMusclefw = null;

function setMuscleMetric(metric, btn) {
  syncAllMetricToggles(metric);
}
function _applyMuscleMetric(metric) {
  muscleMetric = metric;
  document.getElementById('muscle-title').textContent =
    metric === 'volume' ? 'Muscle Group Distribution by Volume' : 'Muscle Group Distribution by Sets';
  renderMuscleChart(_lastMusclefw || getFilteredWorkouts());
}

function renderMuscleChart(fw) {
  _lastMusclefw = fw;
  let labels, values;
  if (muscleMetric === 'sets') {
    const mg = {};
    for (const w of fw) for (const ex of w.exercises) {
      if (ex.muscleGroup) mg[ex.muscleGroup] = (mg[ex.muscleGroup] || 0) + ex.sets.length;
      for (const sg of (ex.secondaryMuscleGroups || [])) { mg[sg] = (mg[sg] || 0) + ex.sets.length * SECONDARY_WEIGHT; }
    }
    labels = Object.keys(mg); values = Object.values(mg);
  } else {
    const mg = getMuscleGroupVolume(fw);
    labels = Object.keys(mg); values = Object.values(mg);
  }
  const total = values.reduce((a, b) => a + b, 0);
  upsertChart('muscle', {
    type: 'doughnut',
    data: { labels, datasets: [{ data: values, backgroundColor: labels.map(l => MUSCLE_COLORS[l] || '#8892b0'), borderWidth: 0 }] },
    options: { responsive: true, maintainAspectRatio: false,
      cutout: '40%',
      plugins: {
        legend: { display: true, position: 'bottom', labels: { color: cv('--muted'), font: { size: 11 }, padding: 10, usePointStyle: true, pointStyle: 'circle' } },
        tooltip: { callbacks: { label: ctx => { const t = ctx.chart.data.datasets[0].data.reduce((a,b) => a+b, 0); return ` ${ctx.label}: ${muscleMetric === 'sets' ? ctx.raw + ' sets' : fmtNum(ctx.raw) + ' ' + dispUnit()} (${((ctx.raw/t)*100).toFixed(1)}%)`; } } },
        doughnutOuterLabels: { enabled: false }
      }
    }
  });
}

// ─────────────────────────────────────────────────────────────
// RENDER — TOP EXERCISES
// ─────────────────────────────────────────────────────────────
let topExMetric = 'volume'; // 'volume' | 'sets'
let weeklyVolMetric = 'volume';
let _lastWeeklyfw = null;

function setWeeklyVolMetric(metric, btn) {
  syncAllMetricToggles(metric);
}
function _applyWeeklyVolMetric(metric) {
  weeklyVolMetric = metric;
  renderWeeklyCharts(_lastWeeklyfw || getFilteredWorkouts());
}

let _lastTopExfw = null;

function setTopExMetric(metric, btn) {
  syncAllMetricToggles(metric);
}
function _applyTopExMetric(metric) {
  topExMetric = metric;
  document.getElementById('topex-title').textContent =
    metric === 'volume' ? 'Top 10 Exercises by Volume' : 'Top 10 Exercises by Sets';
  renderTopExercises(_lastTopExfw || getFilteredWorkouts());
}

function renderTopExercises(fw) {
  _lastTopExfw = fw;
  const map = Object.create(null);
  for (const w of fw) {
    for (const ex of w.exercises) {
      const key = analyticsExerciseKey(ex);
      if (!map[key]) map[key] = { vol: 0, sets: 0 };
      map[key].sets += ex.sets.length;
      for (const s of ex.sets) map[key].vol += effectiveSetWeight(ex.name, s.weight, s.unit) * s.reps;
    }
  }
  const valFn = topExMetric === 'sets' ? e => e.sets : e => Math.round(e.vol);
  const sorted = Object.entries(map).sort((a, b) => valFn(b[1]) - valFn(a[1])).slice(0, 10);
  const isVol = topExMetric === 'volume';
  upsertChart('topEx', {
    type: 'bar',
    data: { labels: sorted.map(e => e[0]), datasets: [{ data: sorted.map(e => valFn(e[1])), backgroundColor: CHART_COLORS, borderRadius: 5 }] },
    options: {
      ...chartOpts(),
      indexAxis: 'y',
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => topExMetric === 'volume' ? ' ' + fmtNum(ctx.raw) + ' ' + dispUnit() : ' ' + ctx.raw + ' sets' } } },
      scales: {
        x: { grid: { color: cv('--chart-grid') }, ticks: { color: cv('--muted'), callback: v => topExMetric === 'volume' ? fmtNum(v) + ' ' + dispUnit() : v + ' sets' } },
        y: { grid: { display: false }, ticks: { color: cv('--text'), font: { size: 11 } } }
      }
    }
  });
}

// ─────────────────────────────────────────────────────────────
// RENDER — STRENGTH PROGRESS
// ─────────────────────────────────────────────────────────────
let _comboExercises = []; // [{key, count}] sorted by freq
let _selectedExercise = '';

function populateProgressSelect() {
  const counts = Object.create(null);
  for (const w of (_local ? allWorkouts : workouts)) {
    const keys = w.exercises.map(analyticsExerciseKey);
    for (const key of (_local ? new Set(keys) : keys)) counts[key] = (counts[key] || 0) + 1;
  }
  const exercises = getExerciseList().sort((a, b) => (counts[b.key] || 0) - (counts[a.key] || 0));
  _comboExercises = exercises.map(e => ({ key: e.key, count: counts[e.key] || 0 }));
  if (!_selectedExercise || (_local && !_comboExercises.some(exercise => exercise.key === _selectedExercise))) {
    _selectedExercise = _comboExercises[0]?.key || '';
  }

  // Set input display
  const inp = document.getElementById('exercise-combo-input');
  const cur = _comboExercises.find(e => e.key === _selectedExercise);
  if (inp) inp.value = cur ? `${cur.key} (${cur.count}×)` : '';

  // Quick-pick pills (top 5)
  const qc = document.getElementById('quick-exercises');
  if (qc) {
    const top = _comboExercises.slice(0, 5);
    qc.innerHTML = top.map(e => {
      const active = e.key === _selectedExercise ? ' active' : '';
      const short = !_local && e.key.length > 20 ? e.key.slice(0, 18) + '…' : e.key;
      return `<button class="quick-ex-btn${active}" data-key="${escapeHtml(e.key)}" onclick="selectExercise(this.dataset.key)" title="${escapeHtml(e.key)} (${e.count}×)">${escapeHtml(short)}</button>`;
    }).join('');
  }

  _buildComboList('');
  renderProgressChart();
}

function _buildComboList(filter) {
  const list = document.getElementById('exercise-combo-list');
  if (!list) return;
  const q = filter.toLowerCase();
  const matches = q ? _comboExercises.filter(e => e.key.toLowerCase().includes(q)) : _comboExercises;
  list.innerHTML = matches.slice(0, 40).map((e, i) =>
    `<div class="combo-item${e.key === _selectedExercise ? ' active' : ''}" data-key="${escapeHtml(e.key)}" onclick="selectExercise(this.dataset.key)">${escapeHtml(e.key)}<span class="combo-count">${e.count}×</span></div>`
  ).join('') || '<div class="combo-item" style="color:var(--muted);pointer-events:none">No matches</div>';
}

function selectExercise(key) {
  _selectedExercise = key;
  const inp = document.getElementById('exercise-combo-input');
  const cur = _comboExercises.find(e => e.key === key);
  if (inp && cur) inp.value = `${cur.key} (${cur.count}×)`;
  // Close dropdown
  const list = document.getElementById('exercise-combo-list');
  if (list) list.classList.remove('open');
  // Update quick-pick active state
  document.querySelectorAll('.quick-ex-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.key === key);
  });
  renderProgressChart();
}

// Combobox interaction wiring (called once on init)
function _initExerciseCombo() {
  const inp = document.getElementById('exercise-combo-input');
  const list = document.getElementById('exercise-combo-list');
  if (!inp || !list) return;

  inp.addEventListener('focus', () => { inp.select(); _buildComboList(''); list.classList.add('open'); });
  inp.addEventListener('input', () => { _buildComboList(inp.value); list.classList.add('open'); });
  inp.addEventListener('keydown', e => {
    if (e.key === 'Escape') { list.classList.remove('open'); inp.blur(); }
    if (e.key === 'Enter') {
      const first = list.querySelector('.combo-item:not([style])');
      if (first) selectExercise(first.dataset.key);
      inp.blur();
    }
  });

  // Close on outside click
  document.addEventListener('click', e => {
    if (!e.target.closest('#exercise-combo')) list.classList.remove('open');
  });
}

function _getExAllSets(exKey) {
  // Returns all individual work sets for an exercise within the Strength Progress range
  const result = [];
  const start = progressRangeStart();
  for (const w of allLiftWorkouts()) {
    if (start && w.date < start) continue;
    for (const ex of w.exercises) {
      const key = analyticsExerciseKey(ex);
      if (key !== exKey) continue;
      for (const s of ex.sets) {
        const displaySet = _local ? { ...s, weight: toDisplayWeight(s.weight, s.unit), unit: dispUnit() } : s;
        result.push({ ...displaySet, date: w.date });
      }
    }
  }
  return result;
}

function renderProgressStats(exKey, hist, repBased) {
  if (!hist.length) { document.getElementById('progress-stats').innerHTML = ''; return; }
  const allSets = _getExAllSets(exKey).filter(s => s.weight > 0);
  const bestSession = hist.reduce((best, h) => !best || h.maxE1RM > best.maxE1RM ? h : best, null);
  const bestE1RM = bestSession.maxE1RM;
  const bestSet = allSets.reduce((best, s) => {
    const e = calc1RM(s.weight, s.reps);
    return !best || e > calc1RM(best.weight, best.reps) ? s : best;
  }, null);
  const totalVol = hist.reduce((a, h) => a + h.totalVolume, 0);
  const totalReps = hist.reduce((a, h) => a + h.totalReps, 0);
  const avgSets = (hist.reduce((a, h) => a + h.sets, 0) / hist.length).toFixed(1);
  const trend = periodTrend(hist, h => repBased ? h.maxRepsInSet : h.maxE1RM, PROGRESS_RANGES[_progressRange].label);
  const trendTitle = trend ? ` title="${escapeHtml(trend.basisLong)} (${trend.from.toFixed(0)} → ${trend.to.toFixed(0)} ${repBased ? 'reps' : dispUnit()})"` : '';
  const bestReps = repBased ? Math.max(...hist.map(h => h.maxRepsInSet)) : null;
  const trendHtml = trend
    ? `<span style="color:${trend.pct > 0.05 ? 'var(--green)' : trend.pct < -0.05 ? 'var(--red)' : 'var(--muted)'}">${trend.pct >= 0 ? '+' : ''}${trend.pct.toFixed(1)}%</span> <span class="trend-basis">${escapeHtml(trend.basis)}</span>`
    : '';

  document.getElementById('progress-stats').innerHTML = `
    <div class="stat-card accent"><div class="label">Sessions</div><div class="value">${hist.length}</div><div class="sub">${avgSets} sets avg</div></div>
    <div class="stat-card green"${trendTitle}><div class="label">${repBased ? 'Best Rep Count' : 'Best e1RM'}</div><div class="value">${repBased ? `${bestReps} reps` : `${e1rmApproxMark(bestSession.maxE1RMReps)}${bestE1RM.toFixed(0)} ${dispUnit()}`}</div><div class="sub">${trendHtml}</div></div>
    ${repBased ? '' : `<div class="stat-card blue"><div class="label">Best Set</div><div class="value">${bestSet ? bestSet.weight + ' ' + dispUnit() : '—'}</div><div class="sub">${bestSet ? `× ${bestSet.reps} reps` : ''}</div></div>`}
    <div class="stat-card purple"><div class="label">Total Volume</div><div class="value">${fmtNum(totalVol)}</div><div class="sub">${dispUnit()} lifted</div></div>
    <div class="stat-card"><div class="label">Total Reps</div><div class="value">${fmtNum(totalReps)}</div><div class="sub">all sessions</div></div>
  `;
}

// Strength Progress has its own range (3M / 1Y / All), independent of the toolbar period.
const PROGRESS_RANGES = { '91': { days: 91, label: 'the last 3 months' }, '365': { days: 365, label: 'the last 12 months' }, all: { days: null, label: 'your full history' } };
let _progressRange = (() => {
  try { const saved = localStorage.getItem('barbellistics_progress_range'); return PROGRESS_RANGES[saved] ? saved : 'all'; }
  catch (e) { console.warn('Could not read the saved progress range:', e); return 'all'; }
})();
function progressRangeStart() {
  const days = PROGRESS_RANGES[_progressRange].days;
  return days ? new Date(Date.now() - days * 86400000) : null;
}
function progressHistory(exKey, history = getExerciseHistory(exKey)) {
  const start = progressRangeStart();
  return start ? history.filter(h => h.date >= start) : history;
}
function syncProgressRangeButtons() {
  document.querySelectorAll('[data-progress-range]').forEach(b => {
    const on = b.dataset.progressRange === _progressRange;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', String(on));
  });
}
function setProgressRange(range) {
  if (!PROGRESS_RANGES[range]) return;
  _progressRange = range;
  try { localStorage.setItem('barbellistics_progress_range', range); }
  catch (e) { console.warn('Could not save the progress range:', e); }
  syncProgressRangeButtons();
  renderProgressChart();
}
document.addEventListener('click', event => {
  const btn = event.target.closest?.('[data-progress-range]');
  if (btn) setProgressRange(btn.dataset.progressRange);
});

// Sessions that beat every earlier session for this metric, keyed by history entry.
const PROGRESS_RECORD_METRICS = { e1rm: h => h.maxE1RM, weight: h => h.maxWeight, maxRepsInSet: h => h.maxRepsInSet };
function progressRecords(history, metric) {
  const valueOf = PROGRESS_RECORD_METRICS[metric];
  const records = new Map();
  if (!valueOf) return records;
  // Rounding lb/kg conversions can differ by a hair; that is a tie, not a record.
  const tolerance = metric === 'maxRepsInSet' ? 0 : 0.05;
  let best = null;
  for (const h of [...history].sort((a, b) => a.date - b.date)) {
    const value = valueOf(h);
    if (!Number.isFinite(value) || value <= 0) continue;
    if (best && value > best.value + tolerance) records.set(h, { value, previous: best.value, previousDate: best.date });
    if (!best || value > best.value + tolerance) best = { value, date: h.date };
  }
  return records;
}
function fmtRecordGain(n) { return Number(n.toFixed(n >= 10 ? 0 : 1)).toLocaleString(); }
// Area fill that fades from the line colour to transparent (needs a 6-digit hex colour).
function verticalFade(color, top = 0.24) {
  const hex = /^#[0-9a-f]{6}$/i.test(String(color).trim()) ? String(color).trim() : null;
  const alpha = a => hex + Math.round(a * 255).toString(16).padStart(2, '0');
  return ({ chart }) => {
    const area = chart.chartArea;
    if (!hex) return color;
    if (!area) return alpha(top / 2);
    const gradient = chart.ctx.createLinearGradient(0, area.top, 0, area.bottom);
    gradient.addColorStop(0, alpha(top));
    gradient.addColorStop(1, alpha(0));
    return gradient;
  };
}

let _lastProgressExercise = '';
let _lastProgressRepBased = false;

function renderProgressChart() {
  const exKey = _selectedExercise;
  const metricSelect = document.getElementById('progress-metric');
  const history = getExerciseHistory(exKey);
  const repBased = _local && history.some(h => h.maxRepsInSet > 0) && !history.some(h => h.hasExternalLoad);
  if (_local && (exKey !== _lastProgressExercise || repBased !== _lastProgressRepBased)) {
    if (repBased) metricSelect.value = 'maxRepsInSet';
    else if (_lastProgressRepBased) metricSelect.value = 'e1rm';
    _lastProgressExercise = exKey;
    _lastProgressRepBased = repBased;
  }
  const metric = metricSelect.value;
  syncProgressRangeButtons();
  const hist = progressHistory(exKey, history);
  const labels = hist.map(h => localDateStr(h.date));
  const metricFn = { e1rm: h => +h.maxE1RM.toFixed(1), weight: h => h.maxWeight, volume: h => Math.round(h.totalVolume), reps: h => h.totalReps, maxRepsInSet: h => h.maxRepsInSet };
  const data = hist.map(metricFn[metric]);
  const unitLabel = _local ? dispUnit() : 'lbs';
  const yLabel = { e1rm: `Est. 1RM (${unitLabel})`, weight: `Max Weight (${unitLabel})`, volume: `Volume (${unitLabel})`, reps: 'Total Reps', maxRepsInSet: 'Max Reps in One Set' }[metric];

  renderProgressStats(exKey, hist, repBased);

  // Shared click/hover for session-based charts (x-axis = workout dates)
  const sessionOnClick = (e, elements) => {
    if (!elements.length) return;
    const date = labels[elements[0].index];
    if (!_local) return gotoWorkout(date);
    const matches = allLiftWorkouts().filter(w => localDateStr(w.date) === date &&
      w.exercises.some(ex => analyticsExerciseKey(ex) === exKey));
    window.BarbellisticsLocalUI.openEvidence(matches);
  };
  const progressOnHover = (e, elements) => { e.native.target.style.cursor = elements.length ? 'pointer' : 'default'; };

  // Mark every session that beat all earlier sessions (full history, not just the
  // visible range). Volume and total reps are workload, not records: only the max.
  const records = progressRecords(history, metric);
  const maxVal = data.length ? Math.max(...data) : 0;
  const maxIdx = data.indexOf(maxVal);
  const bestIdx = records.size ? hist.reduce((best, h, i) => records.has(h) && (best < 0 || data[i] > data[best]) ? i : best, -1) : maxIdx;
  const accent = cv('--accent'), ring = cv('--surface');
  const isRecord = i => records.has(hist[i]);
  const prRadius = data.map((_, i) => i === bestIdx ? 7 : isRecord(i) ? 5 : 2.5);
  const prHoverRadius = data.map((_, i) => i === bestIdx || isRecord(i) ? 9 : 6);
  const prBackground = data.map((_, i) => isRecord(i) && i !== bestIdx ? ring : accent);
  const prBorderColor = data.map((_, i) => i === bestIdx ? ring : isRecord(i) ? accent : 'transparent');
  const prBorderWidth = data.map((_, i) => i === bestIdx || isRecord(i) ? 2.5 : 0);
  const recordUnit = metric === 'maxRepsInSet' ? 'reps' : unitLabel;
  const recordNote = document.getElementById('progress-records-note');
  if (recordNote) {
    const shown = hist.filter(h => records.has(h)).length;
    recordNote.hidden = !records.size;
    recordNote.innerHTML = records.size ? `<span class="progress-record-key" aria-hidden="true"></span>${shown === 1 ? '1 new all-time best' : `${shown} new all-time bests`} in this range <span class="progress-record-sep">·</span> <span class="progress-record-key is-best" aria-hidden="true"></span>Best ever` : '';
  }

  upsertChart('progress', {
    type: 'line',
    data: { labels, datasets: [{ data, borderColor: accent, backgroundColor: verticalFade(accent), fill: true, cubicInterpolationMode: 'monotone', pointRadius: prRadius, pointHoverRadius: prHoverRadius, pointBackgroundColor: prBackground, pointBorderColor: prBorderColor, pointBorderWidth: prBorderWidth }] },
    options: {
      ...chartOpts(),
      onClick: sessionOnClick, onHover: progressOnHover,
      plugins: { legend: { display: false }, tooltip: { callbacks: {
        label: ctx => ` ${metric === 'e1rm' && hist[ctx.dataIndex]?.maxE1RMReps > E1RM_RELIABLE_MAX_REPS ? '~' : ''}${ctx.raw} ${yLabel.includes('Reps') ? 'reps' : unitLabel}`,
        afterLabel: ctx => {
          const reps = hist[ctx.dataIndex]?.maxE1RMReps;
          const lines = [];
          if (metric === 'e1rm' && reps > E1RM_RELIABLE_MAX_REPS) lines.push(` From a ${reps}-rep set (less reliable above ${E1RM_RELIABLE_MAX_REPS} reps)`);
          const record = records.get(hist[ctx.dataIndex]);
          if (record) lines.push(record.previous == null ? ' ★ First record'
            : ` ★ New all-time best · +${fmtRecordGain(record.value - record.previous)} ${recordUnit} vs ${localDateStr(record.previousDate)}`);
          return lines;
        },
      } } },
      scales: {
        x: { grid: { color: cv('--chart-grid') }, ticks: { color: cv('--muted'), maxTicksLimit: 10, font: { size: 10 } } },
        y: { grid: { color: cv('--chart-grid') }, ticks: { color: cv('--muted') }, title: { display: true, text: yLabel, color: cv('--muted'), font: { size: 11 } } }
      }
    }
  });

  const setsData = hist.map(h => h.sets);
  const rpeData = hist.map(h => h.avgRpe);
  const sub = chartOpts();

  upsertChart('sets', {
    type: 'bar', data: { labels, datasets: [{ data: setsData, backgroundColor: cv('--blue') + 'aa', borderRadius: 3 }] },
    options: { ...sub, onClick: sessionOnClick, onHover: progressOnHover, plugins: { ...sub.plugins, tooltip: { callbacks: { label: ctx => ` ${ctx.raw} sets` } } },
      // Sets are whole numbers: no 0.5 ticks on short or low-count histories.
      scales: { x: sub.scales.x, y: { ...sub.scales.y, beginAtZero: true, ticks: { ...(sub.scales.y.ticks || {}), precision: 0 } } } }
  });

  upsertChart('rpe', {
    type: 'line',
    data: { labels, datasets: [{ data: rpeData, borderColor: cv('--yellow'), backgroundColor: cv('--yellow') + '22', fill: true, cubicInterpolationMode: 'monotone', pointRadius: 2 }] },
    options: { ...sub, onClick: sessionOnClick, onHover: progressOnHover, scales: { x: sub.scales.x, y: { ...sub.scales.y, min: 5, max: 10 } } }
  });

  // Rep range distribution
  const allSets = _getExAllSets(exKey).filter(s => s.reps > 0);
  const repBuckets = { '1–3 (Power)': 0, '4–6 (Strength)': 0, '7–10 (Hypertrophy)': 0, '11–15 (Volume)': 0, '16+ (Endurance)': 0 };
  for (const s of allSets) {
    if (s.reps <= 3) repBuckets['1–3 (Power)']++;
    else if (s.reps <= 6) repBuckets['4–6 (Strength)']++;
    else if (s.reps <= 10) repBuckets['7–10 (Hypertrophy)']++;
    else if (s.reps <= 15) repBuckets['11–15 (Volume)']++;
    else repBuckets['16+ (Endurance)']++;
  }
  const repRangeBounds = [[1,3],[4,6],[7,10],[11,15],[16,Infinity]];
  const repColors = ['#dc2626', BRAND.accent, BRAND.accent, '#16a34a', '#7c3aed'];
  upsertChart('repRange', {
    type: 'doughnut',
    data: { labels: Object.keys(repBuckets), datasets: [{ data: Object.values(repBuckets), backgroundColor: repColors, borderWidth: 0 }] },
    options: { responsive: true, maintainAspectRatio: false,
      cutout: '40%',
      onClick: (e, elements) => {
        if (!elements.length) return;
        const [minR, maxR] = repRangeBounds[elements[0].index];
        const matchDates = new Set(allSets.filter(s => s.reps >= minR && s.reps <= maxR).map(s => localDateStr(s.date)));
        switchTab('workouts');
        requestAnimationFrame(() => _highlightWorkoutItems(matchDates));
      },
      onHover: progressOnHover,
      plugins: {
        legend: { display: true, position: 'bottom', labels: { color: cv('--muted'), font: { size: 11 }, padding: 10, usePointStyle: true, pointStyle: 'circle' } },
        tooltip: { callbacks: { label: ctx => ` ${ctx.label}: ${ctx.raw} sets (${((ctx.raw / allSets.length) * 100).toFixed(1)}%)` } },
        doughnutOuterLabels: { enabled: false }
      }
    }
  });


  // Weight frequency
  const weightCounts = {};
  for (const s of allSets.filter(s => s.weight > 0)) {
    weightCounts[s.weight] = (weightCounts[s.weight] || 0) + 1;
  }
  const sortedWeights = Object.keys(weightCounts).map(Number).sort((a, b) => a - b);
  upsertChart('weightFreq', {
    type: 'bar',
    data: { labels: sortedWeights.map(w => w + ' ' + dispUnit()), datasets: [{ label: 'Sets', data: sortedWeights.map(w => weightCounts[w]), backgroundColor: cv('--purple') + 'bb', borderRadius: 3 }] },
    options: {
      ...chartOpts(),
      onClick: (e, elements) => {
        if (!elements.length) return;
        const targetWeight = sortedWeights[elements[0].index];
        const matchDates = new Set(allSets.filter(s => s.weight === targetWeight).map(s => localDateStr(s.date)));
        switchTab('workouts');
        requestAnimationFrame(() => _highlightWorkoutItems(matchDates));
      },
      onHover: progressOnHover,
      plugins: { legend: { display: true, position: 'bottom', labels: { color: cv('--muted'), font: { size: 11 }, padding: 10, usePointStyle: true, pointStyle: 'circle' } }, tooltip: { callbacks: { label: ctx => ` ${ctx.raw} sets at ${ctx.label}` } } },
      scales: {
        x: { grid: { display: false }, ticks: { color: cv('--muted'), maxRotation: 45, font: { size: 9 } } },
        y: { grid: { color: cv('--chart-grid') }, ticks: { color: cv('--muted'), stepSize: 1, precision: 0 }, title: { display: true, text: 'Sets', color: cv('--muted'), font: { size: 10 } } }
      }
    }
  });

  // Volume per session
  const sessionVols = hist.map(h => Math.round(h.totalVolume));
  upsertChart('sessionVol', {
    type: 'bar',
    data: { labels, datasets: [{ data: sessionVols, backgroundColor: cv('--green') + 'aa', borderRadius: 4 }] },
    options: {
      ...chartOpts(),
      onClick: sessionOnClick, onHover: progressOnHover,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => ` ${fmtNum(ctx.raw)} ${unitLabel}` } } },
      scales: {
        x: { grid: { color: cv('--chart-grid') }, ticks: { color: cv('--muted'), maxTicksLimit: 10, font: { size: 10 } } },
        y: { grid: { color: cv('--chart-grid') }, ticks: { color: cv('--muted'), callback: v => fmtNum(v) }, title: { display: true, text: `Volume (${unitLabel})`, color: cv('--muted'), font: { size: 11 } } }
      }
    }
  });
}

// ─────────────────────────────────────────────────────────────
// RENDER — PR TABLE
// ─────────────────────────────────────────────────────────────
function renderPRStats(fw) {
  const isTrueMode = _prMode === 'true';
  const prs = isTrueMode ? getAllTrueMaxes(fw) : getAllPRs(fw);
  if (!prs.length) { document.getElementById('pr-stats').innerHTML = ''; return; }

  const totalExercises = prs.length;
  // Headline: heaviest free-weight compound lift (prs is sorted desc). Machine
  // and isolation records stay in the table but don't headline.
  const best = prs.find(isHeadlineLift) || null;
  const bestVal = best ? (isTrueMode ? best.weight : Math.round(best.e1rm)) : null;
  const muscles = [...new Set(prs.map(p => p.muscleGroup))];
  const top3 = muscles.slice(0, 3).join(', ');
  const metricLabel = isTrueMode ? 'True Max' : 'e1RM';

  // Recent trend uses the same window as the table.
  let improving = 0, declining = 0, totalPct = 0, trendCount = 0;
  for (const p of prs) {
    const trend = periodTrend(recentExerciseHistory(p.key), h => isTrueMode ? h.maxWeight : h.maxE1RM, prTrendLabel());
    if (!trend) continue;
    totalPct += trend.pct;
    trendCount++;
    if (trend.pct > 0.05) improving++;
    if (trend.pct < -0.05) declining++;
  }
  const avgChange = trendCount ? (totalPct / trendCount).toFixed(1) : null;
  const changeColor = avgChange > 0 ? 'var(--green)' : avgChange < 0 ? 'var(--red)' : 'var(--muted)';
  const headlineTitle = `Free-weight compound lifts only. Machine and isolation exercises (for example leg press, calf raise, leg curl, lateral raise) are listed in the table but not compared here.`;

  document.getElementById('pr-stats').innerHTML = `
    <div class="stat-card accent"><div class="label">Exercises Tracked</div><div class="value">${totalExercises}</div><div class="sub">with records</div></div>
    <div class="stat-card green" title="${escapeHtml(headlineTitle)}"><div class="label">Highest ${metricLabel}</div><div class="value">${best ? `${isTrueMode ? '' : e1rmApproxMark(best.reps)}${bestVal} ${best.unit}` : '—'}</div><div class="sub">${best ? escapeHtml(best.name) + ' · compound lifts' : 'No free-weight compound lifts'}</div></div>
    <div class="stat-card blue"><div class="label">PRs Improving</div><div class="value">${improving}</div><div class="sub">${declining ? declining + ' declining · ' : ''}${prTrendShort()}</div></div>
    <div class="stat-card purple" title="Average across exercises of the median of the last 4 weeks vs the first 4 weeks of ${prTrendLabel()}"><div class="label">Avg ${metricLabel} Change</div><div class="value">${avgChange !== null ? (avgChange > 0 ? '+' : '') + avgChange + '%' : '—'}</div><div class="sub" style="${avgChange !== null ? 'color:' + changeColor : ''}">${prTrendShort()} · all exercises</div></div>
    <div class="stat-card"><div class="label">Muscle Groups</div><div class="value">${muscles.length}</div><div class="sub">${escapeHtml(top3)}</div></div>
  `;
}

let _prMode = 'estimated'; // 'estimated' | 'true'

function setPRMode(mode, btn) {
  _prMode = mode;
  if (btn) {
    btn.closest('.metric-toggle').querySelectorAll('.mtog').forEach(b => b.classList.toggle('active', b === btn));
  }
  const header = document.getElementById('pr-rm-header');
  if (header) header.textContent = mode === 'true' ? 'True Max' : 'Est. 1RM';
  const trendHeader = document.getElementById('pr-trend-header');
  if (trendHeader) trendHeader.title = (mode === 'true' ? 'True max' : 'e1RM') + (_local ? ` trajectory over ${prTrendLabel()}` : ' trajectory over the selected period');
  // Re-render with current filter
  const fw = _local ? allLiftWorkouts() : getFilteredWorkouts();
  renderPRStats(fw);
  const prs = mode === 'true' ? getAllTrueMaxes(fw) : getAllPRs(fw);
  window._allPRs = prs;
  const activeBtn = document.querySelector('#pr-filters .filter-btn.active');
  const group = activeBtn?.textContent?.trim();
  renderPRRows(group && group !== 'All' ? prs.filter(p => p.muscleGroup === group) : prs);
}

function renderPRTable() {
  const fw = allLiftWorkouts(); // all-time, independent of the toolbar period
  renderPRStats(fw);
  const prs = _prMode === 'true' ? getAllTrueMaxes(fw) : getAllPRs(fw);
  const muscles = [...new Set(prs.map(p => p.muscleGroup))].sort();
  document.getElementById('pr-filters').innerHTML =
    `<button class="filter-btn active" onclick="filterPRs('all',this)">All</button>` +
    muscles.map(m => `<button class="filter-btn" onclick="filterPRs('${escapeHtml(m)}',this)">${escapeHtml(m)}</button>`).join('');
  window._allPRs = prs;
  renderPRRows(prs);
}

function filterPRs(group, btn) {
  document.querySelectorAll('#pr-filters .filter-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  renderPRRows(group === 'all' ? window._allPRs : window._allPRs.filter(p => p.muscleGroup === group));
}

// Build a minimal SVG sparkline for an array of [date, value] pairs
function sparklineSVG(history, W = 120, H = 38, trendPct = null) {
  if (history.length < 2) return '<span style="color:var(--muted);font-size:var(--fs-sm)">not enough data</span>';
  const vals = history.map(h => _prMode === 'true' ? h.maxWeight : h.maxE1RM);
  const min = Math.min(...vals), max = Math.max(...vals);
  const range = max - min || 1;
  const pts = vals.map((v, i) => {
    const x = (i / (vals.length - 1)) * W;
    const y = H - 4 - ((v - min) / range) * (H - 8);
    return [x, y];
  });
  const polyPts = pts.map(p => p.join(',')).join(' ');
  const areaPts = `${pts[0][0]},${H} ${polyPts} ${pts[pts.length-1][0]},${H}`;
  // Colour follows the robust period trend when given, so it matches the
  // "Period Change" badge; otherwise fall back to first vs last point.
  const dir = trendPct !== null ? (trendPct > 0.05 ? 1 : trendPct < -0.05 ? -1 : 0)
    : Math.sign(vals[vals.length - 1] - vals[0]);
  const trend = dir > 0 ? '#16a34a' : dir < 0 ? '#dc2626' : '#6b7590';
  return `<svg width="${W}" height="${H}" style="display:block;overflow:visible" viewBox="0 0 ${W} ${H}">
    <polygon points="${areaPts}" fill="${trend}" opacity="0.12"/>
    <polyline points="${polyPts}" fill="none" stroke="${trend}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${pts[0][0]}" cy="${pts[0][1]}" r="2" fill="${trend}" opacity="0.5"/>
    <circle cx="${pts[pts.length-1][0]}" cy="${pts[pts.length-1][1]}" r="3" fill="${trend}"/>
  </svg>`;
}

function getFilteredExerciseHistory(exKey) {
  const { start, end } = getPeriodRange();
  return getExerciseHistory(exKey).filter(h => (!start || h.date >= start) && (!end || h.date <= end));
}

// Personal Records uses a fixed trend window independent of the toolbar.
// Desktop chooses 1 year (52 weeks) or all time; the hosted app keeps 12 weeks.
let _prTrendRange = '12w';
try { if (_local) _prTrendRange = localStorage.getItem('bb_pr_trend_range') === 'all' ? 'all' : '1y'; }
catch (e) { console.warn('PR trend window preference unavailable:', e); _prTrendRange = '1y'; }
function prTrendWeeks() { return _prTrendRange === 'all' ? null : _prTrendRange === '1y' ? 52 : 12; }
function prTrendLabel() { const w = prTrendWeeks(); return w ? `the last ${w} weeks` : 'your full history'; }
function prTrendShort() { const w = prTrendWeeks(); return w ? `last ${w} weeks` : 'all time'; }
function syncPRTrendHeaders() {
  const trendHeader = document.getElementById('pr-trend-header');
  if (!trendHeader) return;
  const w = prTrendWeeks();
  trendHeader.textContent = w ? `Trend (${w} wks)` : 'Trend (all time)';
  trendHeader.title = `${_prMode === 'true' ? 'True max' : 'Estimated 1RM'} trajectory over ${prTrendLabel()}`;
  const changeHeader = trendHeader.previousElementSibling;
  changeHeader.textContent = w ? `${w}-wk Change` : 'All-time Change';
  changeHeader.title = `Compares early and recent logged sessions over ${prTrendLabel()}. Hover a value for the calculation.`;
  document.querySelectorAll('[data-pr-trend]').forEach(b => {
    b.classList.toggle('active', b.dataset.prTrend === _prTrendRange);
    b.setAttribute('aria-pressed', String(b.dataset.prTrend === _prTrendRange));
  });
}
function setPRTrendRange(range) {
  if (!['1y', 'all'].includes(range) || range === _prTrendRange) return;
  _prTrendRange = range;
  try { localStorage.setItem('bb_pr_trend_range', range); }
  catch (e) { console.warn('Could not save the PR trend window:', e); }
  syncPRTrendHeaders();
  setPRMode(_prMode);
}
function allLiftWorkouts() {
  return (allWorkouts.length ? allWorkouts : workouts).filter(w => w.exercises && w.exercises.length > 0);
}
function recentExerciseHistory(exKey, weeks = prTrendWeeks()) {
  if (!weeks) return getExerciseHistory(exKey);
  const start = new Date(Date.now() - weeks * 7 * 86400000);
  return getExerciseHistory(exKey).filter(h => h.date >= start);
}

function renderPRRows(prs) {
  const isTrueMode = _prMode === 'true';
  document.getElementById('pr-table-body').innerHTML = prs.map(p => {
    const hist = recentExerciseHistory(p.key);
    const trend = periodTrend(hist, h => isTrueMode ? h.maxWeight : h.maxE1RM, prTrendLabel());
    const pct = trend ? trend.pct.toFixed(1) : null;
    const color = MUSCLE_COLORS[p.muscleGroup] || '#8892b0';
    const pctColor = pct !== null ? (+pct > 0 ? 'var(--green)' : +pct < 0 ? 'var(--red)' : 'var(--muted)') : '';
    const badge = pct !== null
      ? `<span style="font-weight:var(--fw-bold);color:${pctColor}" title="${escapeHtml(trend.basisLong)}">${+pct >= 0 ? '+' : ''}${pct}%</span>`
      : '—';
    const spark = sparklineSVG(hist, undefined, undefined, trend ? trend.pct : null);
    const rmVal = isTrueMode ? p.weight : p.e1rm.toFixed(1);
    const approx = isTrueMode ? '' : e1rmApproxMark(p.reps);
    return `<tr class="pr-row" data-key="${escapeHtml(p.key)}" onclick="gotoStrengthProgress(this.dataset.key)">
      <td><strong>${escapeHtml(p.key)}</strong> <span class="pr-muscle-label" style="color:${color}">${escapeHtml(p.muscleGroup)}</span></td>
      <td>${p.weight}${p.unit} ×${p.reps}</td>
      <td><strong>${approx}${rmVal} ${p.unit}</strong></td>
      <td>${fmtDate(p.date)}</td>
      <td>${badge}</td>
      <td style="padding-top:6px;padding-bottom:6px">${spark}</td>
    </tr>`;
  }).join('');
}

// ─────────────────────────────────────────────────────────────
// RENDER — VOLUME TAB
// ─────────────────────────────────────────────────────────────
function renderVolumeTab(fw) {
  const muscles = Object.keys(getMuscleGroupVolume(fw)).sort();
  const sel = document.getElementById('muscle-select');
  const prevMuscle = sel.value;
  sel.innerHTML = muscles.map(m => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join('');
  if (prevMuscle && muscles.includes(prevMuscle)) sel.value = prevMuscle;
  renderVolumeStats(fw);
  renderMuscleVolumeChart(fw);
  renderDurationChart(fw);
  renderMonthlyMuscleChart(fw);
  renderMevMrvChart(fw);
  renderFreqMuscleChart(fw);
  renderDensityChart(fw);
  renderPPLChart(fw);
}

function renderVolumeStats(fw) {
  const weeks = getWeeklyStats(fw);
  const totalVol = fw.reduce((a, w) => a + workoutVolume(w), 0);
  const avgWeeklyVol = weeks.length ? totalVol / weeks.length : 0;
  const avgWeeklyFreq = weeks.length ? (fw.length / weeks.length).toFixed(1) : 0;
  const bestWeek = weeks.reduce((best, w) => w.volume > (best?.volume || 0) ? w : best, null);

  // Consistency: % of weeks in range with at least 1 workout
  const { start: pStart, end: pEnd } = getPeriodBounds(fw);
  const totalWeekSpan = Math.max(1, Math.ceil((pEnd - pStart) / (7 * 86400000)));
  const consistency = Math.round((weeks.length / totalWeekSpan) * 100);

  // Avg density (lbs/min)
  const withDur = fw.filter(w => w.duration && workoutVolume(w) > 0);
  const avgDensity = withDur.length
    ? (withDur.reduce((a, w) => a + workoutVolume(w) / (w.duration / 60), 0) / withDur.length).toFixed(0)
    : null;

  document.getElementById('volume-stats').innerHTML = `
    <div class="stat-card accent"><div class="label">Total Volume</div><div class="value">${fmtNum(totalVol)}</div><div class="sub">${dispUnit()} in period</div></div>
    <div class="stat-card green"><div class="label">Avg Weekly Volume</div><div class="value">${fmtNum(avgWeeklyVol)}</div><div class="sub">${dispUnit()}/week</div></div>
    <div class="stat-card blue"><div class="label">Avg Frequency</div><div class="value">${avgWeeklyFreq}</div><div class="sub">sessions/week</div></div>
    <div class="stat-card purple"><div class="label">Best Week</div><div class="value">${bestWeek ? fmtNum(bestWeek.volume) : '—'}</div><div class="sub">${bestWeek ? bestWeek.key : ''}</div></div>
    <div class="stat-card"><div class="label">Consistency</div><div class="value">${consistency}%</div><div class="sub">weeks with workout</div></div>
    ${avgDensity ? `<div class="stat-card"><div class="label">Avg Density</div><div class="value">${fmtNum(avgDensity)}</div><div class="sub">${dispUnit()}/min</div></div>` : ''}
  `;
}

// MEV/MRV — avg weekly sets per muscle with guideline reference lines
function renderMevMrvChart(fw) {
  const mev = _prefs.mev ?? 10;
  const mrv = _prefs.mrv ?? 20;
  const weeks = getWeeklyStats(fw);
  const numWeeks = weeks.length || 1;
  const muscleSetTotals = {};
  for (const w of fw) {
    for (const ex of w.exercises) {
      const g = ex.muscleGroup;
      if (g) muscleSetTotals[g] = (muscleSetTotals[g] || 0) + ex.sets.length;
      if (_includeSecondary) for (const sg of (ex.secondaryMuscleGroups || [])) {
        muscleSetTotals[sg] = (muscleSetTotals[sg] || 0) + ex.sets.length * SECONDARY_WEIGHT;
      }
    }
  }
  const muscles = Object.keys(muscleSetTotals).sort();
  const avgSets = muscles.map(m => +(muscleSetTotals[m] / numWeeks).toFixed(1));
  const barColors = avgSets.map(v => v < mev ? '#f59e0b' : v > mrv ? '#dc2626' : '#16a34a');

  // Update subtitle to reflect current values
  const subtitleEl = document.getElementById('mev-mrv-subtitle');
  if (subtitleEl) subtitleEl.textContent = `Guidelines: MEV ≥${mev} · MRV ≤${mrv} sets/week`;

  upsertChart('mevMrv', {
    type: 'bar',
    data: {
      labels: muscles,
      datasets: [
        { label: 'Avg sets/week', data: avgSets, backgroundColor: barColors, borderRadius: 5 },
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { display: true, position: 'bottom', labels: { color: cv('--muted'), font: { size: 11 }, padding: 10, usePointStyle: true, pointStyle: 'circle' } },
        tooltip: { callbacks: { label: ctx => ` ${ctx.raw} sets/week` } },
        annotation: undefined
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: cv('--text'), font: { size: 11 } } },
        y: { suggestedMax: Math.ceil(mrv * 1.15), grid: { color: cv('--chart-grid') }, ticks: { color: cv('--muted') },
          title: { display: true, text: 'Sets / week', color: cv('--muted'), font: { size: 10 } } }
      }
    },
    plugins: [{
      id: 'guidelines',
      afterDraw(chart) {
        const { ctx, chartArea: { left, right }, scales: { y } } = chart;
        [[mev, cv('--yellow'), `MEV (${mev})`], [mrv, cv('--red'), `MRV (${mrv})`]].forEach(([val, color, label]) => {
          const yPos = y.getPixelForValue(val);
          if (yPos < y.top || yPos > y.bottom) return;
          ctx.save();
          ctx.beginPath(); ctx.moveTo(left, yPos); ctx.lineTo(right, yPos);
          ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]); ctx.stroke();
          ctx.fillStyle = color; ctx.font = '10px sans-serif'; ctx.textAlign = 'right';
          // Above the line when there is room, otherwise just below it; never clipped.
          const above = yPos - 14 >= y.top;
          ctx.textBaseline = above ? 'bottom' : 'top';
          ctx.fillText(label, right - 4, above ? yPos - 3 : yPos + 3);
          ctx.restore();
        });
      }
    }]
  });
}

// Training frequency per muscle group (avg sessions/week)
function renderFreqMuscleChart(fw) {
  const weeks = getWeeklyStats(fw);
  const numWeeks = weeks.length || 1;
  // count workout sessions per muscle (multiple sessions/week counts correctly)
  const muscleSessions = {};
  for (const w of fw) {
    const hitInSession = {};
    for (const ex of w.exercises) {
      const g = ex.muscleGroup;
      if (g && !hitInSession[g]) { hitInSession[g] = true; muscleSessions[g] = (muscleSessions[g] || 0) + 1; }
      if (_includeSecondary) for (const sg of (ex.secondaryMuscleGroups || [])) {
        if (!hitInSession[sg]) { hitInSession[sg] = true; muscleSessions[sg] = (muscleSessions[sg] || 0) + 1; }
      }
    }
  }
  const muscles = Object.keys(muscleSessions).sort();
  const freqs = muscles.map(m => +(muscleSessions[m] / numWeeks).toFixed(2));
  const barColors = freqs.map(v => v >= 2 ? '#16a34a' : v >= 1 ? '#f59e0b' : '#dc2626');

  upsertChart('freqMuscle', {
    type: 'bar',
    data: { labels: muscles, datasets: [{ data: freqs, backgroundColor: barColors, borderRadius: 5 }] },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => ` ${ctx.raw}× / week` } } },
      scales: {
        x: { grid: { display: false }, ticks: { color: cv('--text'), font: { size: 11 } } },
        y: { grid: { color: cv('--chart-grid') }, ticks: { color: cv('--muted') },
          title: { display: true, text: 'Sessions / week', color: cv('--muted'), font: { size: 10 } } }
      }
    },
    plugins: [{
      id: 'freq-target',
      afterDraw(chart) {
        const { ctx, chartArea: { left, right }, scales: { y } } = chart;
        const yPos = y.getPixelForValue(2);
        if (yPos < y.top || yPos > y.bottom) return;
        ctx.save();
        ctx.beginPath(); ctx.moveTo(left, yPos); ctx.lineTo(right, yPos);
        ctx.strokeStyle = cv('--green'); ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]); ctx.stroke();
        ctx.fillStyle = cv('--green'); ctx.font = '10px sans-serif'; ctx.textAlign = 'right';
        ctx.fillText('Optimal (2×)', right - 4, yPos - 3);
        ctx.restore();
      }
    }]
  });
}

// Volume change % (week-over-week or month-over-month depending on period span)
// Workout density (weight/min)
function renderDensityChart(fw) {
  const ul = document.getElementById('density-unit-label');
  if (ul) ul.textContent = `(${dispUnit()}/min)`;
  const withDur = fw.filter(w => w.duration && workoutVolume(w) > 0);
  const labels = withDur.map(w => localDateStr(w.date));
  const data = withDur.map(w => +(workoutVolume(w) / (w.duration / 60)).toFixed(0));
  upsertChart('density', {
    type: 'scatter',
    data: { datasets: [{ data: data.map((y, i) => ({ x: labels[i], y })), backgroundColor: cv('--accent') + 'aa', pointRadius: 5 }] },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => ` ${ctx.raw.y} ${dispUnit()}/min on ${ctx.raw.x}` } } },
      scales: {
        x: { type: 'category', grid: { color: cv('--chart-grid') }, ticks: { color: cv('--muted'), maxTicksLimit: 8, font: { size: 10 } } },
        y: { grid: { color: cv('--chart-grid') }, ticks: { color: cv('--muted'), callback: v => v + ' ' + dispUnit() + '/min' },
          title: { display: true, text: dispUnit() + ' / min', color: cv('--muted'), font: { size: 10 } } }
      }
    }
  });
}

// Classifies Arms exercises as Push (triceps) or Pull (biceps) for PPL chart
function armsPPLCategory(exName) {
  const n = (exName || '').toLowerCase();
  if (/tricep|pushdown|skull|close.grip|kickback|french.press|jm.press|overhead.ext/i.test(n)) return 'Push';
  if (/dip/i.test(n)) return 'Push';
  if (/bicep|curl|preacher|concentration|hammer/i.test(n)) return 'Pull';
  return 'Pull'; // default Arms to Pull (most arm exercises)
}

// Classifies Shoulders exercises as Push (presses, front/lateral delt) or Pull (rear delt, face pulls, upright rows) for PPL chart
function shouldersPPLCategory(exName) {
  const n = (exName || '').toLowerCase();
  if (/face.?pull|reverse fly|rear.?delt|rear.?fly|band pull.?apart|pull.?apart|cuban|scarecrow|y raise|upright row/i.test(n)) return 'Pull';
  return 'Push';
}

// Push / Pull / Legs balance (by sets, with secondary muscle contribution)
function renderPPLChart(fw) {
  // Arms + Shoulders handled separately via *PPLCategory — not in Push or Pull arrays
  const PPL = { Push: ['Chest'], Pull: ['Back'], Legs: ['Legs'], Core: ['Core'], Other: ['Other'] };
  const setCounts = { Push: 0, Pull: 0, Legs: 0, Core: 0, Other: 0 };

  function pplCatForGroup(group, exName) {
    if (group === 'Arms') return armsPPLCategory(exName);
    if (group === 'Shoulders') return shouldersPPLCategory(exName);
    for (const [cat, groups] of Object.entries(PPL)) {
      if (groups.includes(group)) return cat;
    }
    return 'Other';
  }

  for (const w of fw) {
    for (const ex of w.exercises) {
      const cat = pplCatForGroup(ex.muscleGroup, ex.name);
      setCounts[cat] += ex.sets.length;
      // Secondary muscles at 50%
      if (_includeSecondary) for (const sg of (ex.secondaryMuscleGroups || [])) {
        const sCat = pplCatForGroup(sg, ex.name);
        setCounts[sCat] += ex.sets.length * SECONDARY_WEIGHT;
      }
    }
  }
  const labels = Object.keys(setCounts).filter(k => setCounts[k] > 0);
  const values = labels.map(k => +setCounts[k].toFixed(1));
  const total = values.reduce((a, b) => a + b, 0);
  const pplColors = { Push: BRAND.accent, Pull: '#2196f3', Legs: '#4caf50', Core: '#00bcd4', Other: '#8892b0' };

  upsertChart('ppl', {
    type: 'doughnut',
    data: { labels, datasets: [{ data: values, backgroundColor: labels.map(l => pplColors[l]), borderWidth: 0 }] },
    options: { responsive: true, maintainAspectRatio: false,
      cutout: '40%',
      plugins: {
        legend: { display: true, position: 'bottom', labels: { color: cv('--muted'), font: { size: 11 }, padding: 10, usePointStyle: true, pointStyle: 'circle' } },
        tooltip: { callbacks: { label: ctx => ` ${ctx.label}: ${+ctx.raw.toFixed(1)} sets (${((ctx.raw/total)*100).toFixed(1)}%)` } },
        doughnutOuterLabels: { enabled: false }
      }
    }
  });
}

function renderMuscleVolumeChart(fw) {
  fw = fw || getFilteredWorkouts();
  const muscle = document.getElementById('muscle-select').value;
  const color = MUSCLE_COLORS[muscle] || cv('--accent');
  const monthly = isMonthlyMode(fw);
  const { start, end } = getPeriodBounds(fw);

  if (monthly) {
    const monthKeys = generateMonthKeys(start, end);
    const mVol = {};
    for (const w of fw) {
      const mk = localMonthStr(w.date);
      if (!mVol[mk]) mVol[mk] = 0;
      for (const ex of w.exercises) {
        let factor = 0;
        if (ex.muscleGroup === muscle) factor = 1;
        else if (_includeSecondary && (ex.secondaryMuscleGroups || []).includes(muscle)) factor = SECONDARY_WEIGHT;
        if (factor > 0) for (const s of ex.sets) mVol[mk] += effectiveSetWeight(ex.name, s.weight, s.unit) * s.reps * factor;
      }
    }
    upsertChart('muscleVol', {
      type: 'bar',
      data: { labels: monthKeys.map(fmtMonthLabel), datasets: [{ data: monthKeys.map(mk => Math.round(mVol[mk] || 0)), backgroundColor: color + 'aa', borderRadius: 4 }] },
      options: { ...chartOpts(), plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => ' ' + fmtNum(ctx.raw) + ' ' + dispUnit() } } } }
    });
  } else {
    const weekKeys = generateWeekKeys(start, end);
    const weekVol = {};
    for (const w of fw) {
      const key = getWeekKey(w.date);
      if (!weekVol[key]) weekVol[key] = 0;
      for (const ex of w.exercises) {
        let factor = 0;
        if (ex.muscleGroup === muscle) factor = 1;
        else if (_includeSecondary && (ex.secondaryMuscleGroups || []).includes(muscle)) factor = SECONDARY_WEIGHT;
        if (factor > 0) for (const s of ex.sets) weekVol[key] += effectiveSetWeight(ex.name, s.weight, s.unit) * s.reps * factor;
      }
    }
    upsertChart('muscleVol', {
      type: 'bar',
      data: { labels: weekKeys.map(k => k.slice(5)), datasets: [{ data: weekKeys.map(k => Math.round(weekVol[k] || 0)), backgroundColor: color + 'aa', borderRadius: 4 }] },
      options: { ...chartOpts(), plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => ' ' + fmtNum(ctx.raw) + ' ' + dispUnit() } } } }
    });
  }
}

function renderDurationChart(fw) {
  const wWithDur = (fw || getFilteredWorkouts()).filter(w => w.duration);
  const labels = wWithDur.map(w => localDateStr(w.date));
  const data = wWithDur.map(w => Math.round(w.duration / 60));
  upsertChart('duration', {
    type: 'scatter',
    data: { datasets: [{ data: data.map((y, i) => ({ x: labels[i], y })), backgroundColor: cv('--green') + '99', pointRadius: 5 }] },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => ` ${ctx.raw.y} min on ${ctx.raw.x}` } } },
      scales: {
        x: { type: 'category', grid: { color: cv('--chart-grid') }, ticks: { color: cv('--muted'), maxTicksLimit: 8, font: { size: 10 } } },
        y: { grid: { color: cv('--chart-grid') }, ticks: { color: cv('--muted'), callback: v => v + 'm' }, title: { display: true, text: 'Minutes', color: cv('--muted') } }
      }
    }
  });
}

function renderMonthlyMuscleChart(fw) {
  fw = fw || getFilteredWorkouts();
  const monthly = isMonthlyMode(fw);
  const { start, end } = getPeriodBounds(fw);

  // Update title
  const titleEl = document.getElementById('monthlyMuscleTitle');
  if (titleEl) {
    const label = monthly ? 'Monthly' : 'Weekly';
    titleEl.childNodes[0].textContent = label + ' Volume by Muscle Group ';
  }

  const buckets = {};
  const allKeys = monthly ? generateMonthKeys(start, end) : generateWeekKeys(start, end);
  for (const w of fw) {
    const key = monthly ? localMonthStr(w.date) : getWeekKey(w.date);
    if (!buckets[key]) buckets[key] = {};
    for (const ex of w.exercises) {
      const g = ex.muscleGroup;
      const vol = ex.sets.reduce((a, s) => a + effectiveSetWeight(ex.name, s.weight, s.unit) * s.reps, 0);
      if (g) { buckets[key][g] = (buckets[key][g] || 0) + vol; }
      if (_includeSecondary) for (const sg of (ex.secondaryMuscleGroups || [])) {
        buckets[key][sg] = (buckets[key][sg] || 0) + vol * SECONDARY_WEIGHT;
      }
    }
  }
  const grpSet = new Set();
  for (const w of fw) for (const e of w.exercises) { if (e.muscleGroup) grpSet.add(e.muscleGroup); if (_includeSecondary) for (const sg of (e.secondaryMuscleGroups || [])) grpSet.add(sg); }
  const _mgOrder = Object.keys(MUSCLE_COLORS);
  const allGroups = [...grpSet].sort((a, b) => {
    const ia = _mgOrder.indexOf(a), ib = _mgOrder.indexOf(b);
    if (ia === -1 && ib === -1) return a.localeCompare(b);
    return (ia === -1 ? _mgOrder.length : ia) - (ib === -1 ? _mgOrder.length : ib);
  });

  const fmtLabel = monthly
    ? fmtMonthLabel
    : k => { const d = new Date(k); return d.toLocaleDateString('en', { month: 'short', day: 'numeric' }); };

  upsertChart('monthlyMuscle', {
    type: 'bar',
    data: {
      labels: allKeys.map(fmtLabel),
      datasets: allGroups.map((g, i) => ({
        label: g, data: allKeys.map(k => Math.round(buckets[k]?.[g] || 0)),
        backgroundColor: MUSCLE_COLORS[g] || CHART_COLORS[i % CHART_COLORS.length], borderRadius: 2
      }))
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      onClick: (e, elements) => { if (elements.length && monthly) gotoMonth(allKeys[elements[0].index]); },
      onHover: (e, elements) => { e.native.target.style.cursor = (elements.length && monthly) ? 'pointer' : 'default'; },
      plugins: { legend: { display: true, position: 'bottom', labels: { color: cv('--muted'), font: { size: 11 }, padding: 10, usePointStyle: true, pointStyle: 'circle' } } },
      scales: {
        x: { stacked: true, grid: { color: cv('--chart-grid') }, ticks: { color: cv('--muted'), maxTicksLimit: monthly ? undefined : 12 } },
        y: { stacked: true, grid: { color: cv('--chart-grid') }, ticks: { color: cv('--muted'), callback: v => fmtNum(v) } }
      }
    }
  });
}

// ─────────────────────────────────────────────────────────────
// RENDER — WORKOUTS LIST
// ─────────────────────────────────────────────────────────────
let _workoutsListFW = [];
let _activeMuscleFilters = new Set();
let _stdMetric = 'e1rm'; // 'e1rm' or 'true-max'
// Standards compare current strength: best of the last 12 months by default, or all-time.
let _stdWindow = (() => {
  try { return localStorage.getItem('barbellistics_std_window') === 'all' ? 'all' : 'recent'; }
  catch (e) { console.warn('Could not read the saved standards window:', e); return 'recent'; }
})();

function setWorkoutTypeFilter(type, btn) {
  activeWorkoutTypeFilter = type;
  document.querySelectorAll('#type-segment .segmented-item').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  else {
    const target = document.querySelector(`#type-segment .segmented-item[data-type="${type}"]`);
    if (target) target.classList.add('active');
  }
  filterWorkoutsList();
}

function setWorkoutSourceFilter(source, btn) {
  activeWorkoutSourceFilter = source;
  document.querySelectorAll('#source-filter-inline .segmented-item').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  filterWorkoutsList();
}

function updateSourceFilterVisibility() {
  if (_local) return window.BarbellisticsLocalIntegrations.updateSourceFilters(_workoutsListFW);
  const hasHevy = _workoutsListFW.some(w => (w._sources || [w.source]).includes('hevy'));
  const hasLift = _workoutsListFW.some(w => (w._sources || [w.source]).includes('liftosaur'));
  const hasStrong = _workoutsListFW.some(w => (w._sources || [w.source]).includes('strong'));
  const hasManual = _workoutsListFW.some(w => (w._sources || [w.source]).includes('manual'));
  const sources = [hasLift, hasHevy, hasStrong, hasManual].filter(Boolean).length;
  const row = document.getElementById('source-filter-inline');
  if (row) row.style.display = sources >= 2 ? '' : 'none';
  const sBtn = document.getElementById('src-btn-strong');
  if (sBtn) sBtn.style.display = hasStrong ? '' : 'none';
  const hBtn = document.getElementById('src-btn-hevy');
  if (hBtn) hBtn.style.display = hasHevy ? '' : 'none';
  const lBtn = document.getElementById('src-btn-liftosaur');
  if (lBtn) lBtn.style.display = hasLift ? '' : 'none';
  const mBtn = document.getElementById('src-btn-manual');
  if (mBtn) mBtn.style.display = hasManual ? '' : 'none';
}

function renderWorkoutsStats(fw) {
  const el = document.getElementById('workouts-stats');
  if (!el) return;
  if (!fw.length) { el.innerHTML = ''; return; }

  const lfw = fw.filter(w => w.exercises && w.exercises.length > 0);
  const total = fw.length;
  const totalVol = lfw.reduce((a, w) => a + workoutVolume(w), 0);
  const totalSets = lfw.reduce((a, w) => w.exercises.reduce((b, ex) => b + ex.sets.length, a), 0);
  const withDur = fw.filter(w => w.duration);
  const avgDur = withDur.length ? withDur.reduce((a, w) => a + w.duration, 0) / withDur.length : 0;

  // Longest streak (consecutive days with a workout)
  const daySet = new Set(fw.map(w => localDateStr(w.date)));
  const sortedDays = [...daySet].sort();
  let streak = 1, maxStreak = 1;
  for (let i = 1; i < sortedDays.length; i++) {
    const prev = new Date(sortedDays[i - 1] + 'T00:00:00');
    const curr = new Date(sortedDays[i] + 'T00:00:00');
    const diff = Math.round((curr - prev) / 86400000);
    if (diff === 1) { streak++; if (streak > maxStreak) maxStreak = streak; }
    else streak = 1;
  }
  if (sortedDays.length <= 1) maxStreak = sortedDays.length;

  // Top exercise by volume
  const exVols = Object.create(null);
  for (const w of lfw) for (const ex of w.exercises) {
    const key = _local ? analyticsExerciseKey(ex) : ex.name;
    exVols[key] = (exVols[key] || 0) + ex.sets.reduce((a, s) => a + effectiveSetWeight(ex.name, s.weight, s.unit) * s.reps, 0);
  }
  const topEx = Object.entries(exVols).sort((a, b) => b[1] - a[1])[0];

  // One compact strip keeps the list near the top of the page. Each item is a
  // value + short label; the title attribute carries the longer explanation.
  const u = dispUnit();
  const items = [
    { val: fmtNum(total), lbl: `workout${total !== 1 ? 's' : ''}`, title: 'Workouts in the selected period' },
    { val: fmtNum(totalVol), lbl: `${u} volume`, title: `Total load lifted (${u})` },
    { val: fmtNum(totalSets), lbl: 'sets', sub: lfw.length ? `${(totalSets / lfw.length).toFixed(1)}/session` : '', title: 'Total sets, and the average per lifting session' },
    { val: fmtDuration(avgDur), lbl: 'avg duration', title: 'Average duration of workouts with a recorded duration' },
    { val: String(maxStreak), lbl: `day${maxStreak !== 1 ? 's' : ''} longest streak`, title: 'Longest run of consecutive days with a workout' },
    { val: topEx ? topEx[0] : '—', lbl: 'top exercise', sub: topEx ? `${fmtNum(Math.round(topEx[1]))} ${u}` : '', title: 'Exercise with the most volume in the period', cls: ' wk-sum-top' },
  ];
  el.innerHTML = items.map(it => `<div class="wk-sum-item${it.cls || ''}" title="${escapeHtml(it.title)}"><span class="wk-sum-val">${escapeHtml(it.val)}</span> <span class="wk-sum-lbl">${escapeHtml(it.lbl)}</span>${it.sub ? ` <span class="wk-sum-sub">${escapeHtml(it.sub)}</span>` : ''}</div>`).join('');
}

function renderWorkoutsList(fw) {
  renderWorkoutsStats(fw);
  _workoutsListFW = [...fw].reverse(); // newest first
  _activeMuscleFilters = new Set();
  activeWorkoutTypeFilter = 'all';
  activeWorkoutSourceFilter = 'all';
  _sortField = 'date';
  _sortDesc = true;
  document.getElementById('workout-search').value = '';
  document.getElementById('workout-review-filter').value = 'all';
  _renderSearchTags();
  // Reset type segment
  document.querySelectorAll('#type-segment .segmented-item').forEach((b, i) => b.classList.toggle('active', i === 0));
  // Reset source segment
  document.querySelectorAll('#source-filter-inline .segmented-item').forEach((b, i) => b.classList.toggle('active', i === 0));
  // Reset sort segment
  document.querySelectorAll('#sort-segment .segmented-item').forEach((b, i) => b.classList.toggle('active', i === 0));
  const dirBtn = document.getElementById('sort-dir-btn');
  if (dirBtn) dirBtn.classList.remove('asc');
  updateSourceFilterVisibility();
  _renderFilteredWorkouts(_workoutsListFW);
}

function toggleMuscleFilter(group) {
  if (_activeMuscleFilters.has(group)) _activeMuscleFilters.delete(group);
  else _activeMuscleFilters.add(group);
  _renderSearchTags();
  filterWorkoutsList();
}

function _renderSearchTags() {
  const wrap = document.getElementById('search-tags');
  if (!wrap) return;
  if (!_activeMuscleFilters.size) { wrap.innerHTML = ''; return; }
  const closeSvg = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
  const tags = [..._activeMuscleFilters].map(g => {
    const c = (MUSCLE_COLORS && MUSCLE_COLORS[g]) || 'var(--accent)';
    const safe = escapeHtml(g);
    return `<span class="search-tag" style="background:color-mix(in srgb, ${c} 16%, transparent);color:${c}">${safe}<button type="button" class="search-tag-close" aria-label="Remove ${safe}" onclick="event.stopPropagation(); toggleMuscleFilter('${safe.replace(/'/g, "\\'")}')">${closeSvg}</button></span>`;
  }).join('');
  wrap.innerHTML = tags;
}

function handleSearchKey(e) {
  if (e.key === 'Backspace') {
    const inp = e.target;
    if (!inp.value && _activeMuscleFilters.size) {
      const last = [..._activeMuscleFilters].pop();
      _activeMuscleFilters.delete(last);
      _renderSearchTags();
      filterWorkoutsList();
    }
  } else if (e.key === 'Escape') {
    hideSearchSuggestions();
    e.target.blur();
  }
}

let _sortField = 'date';
let _sortDesc = true;

function _sortValue(w, field) {
  switch (field) {
    case 'effort': return w.effortScore ?? -1;
    case 'volume': return workoutVolume(w);
    case 'sets': return (w.exercises || []).reduce((a, e) => a + e.sets.length, 0);
    case 'time': return w.duration || 0;
    case 'hr': return w.avgHeartRate || 0;
    default: return w.date.getTime();
  }
}

function setWorkoutSort(field, btn) {
  _sortField = field;
  document.querySelectorAll('#sort-segment .segmented-item').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  else {
    const target = document.querySelector(`#sort-segment .segmented-item[data-sort="${field}"]`);
    if (target) target.classList.add('active');
  }
  filterWorkoutsList();
}

function toggleSortDir() {
  _sortDesc = !_sortDesc;
  const btn = document.getElementById('sort-dir-btn');
  if (btn) btn.classList.toggle('asc', !_sortDesc);
  filterWorkoutsList();
}

// Search reads every title of a combined workout (Garmin's "Indoor Running" can be Strava's
// "First HYROX"), the workout and exercise notes, exercise names and the activity type.
// Accents and case are ignored. Cached per workout object: the list is rebuilt, not mutated.
const _searchFold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const _searchTextCache = new WeakMap();
function _workoutSearchText(w) {
  let text = _searchTextCache.get(w);
  if (text != null) return text;
  const exercises = [...(w.exercises || []), ...(w.cardioExercises || [])];
  text = _searchFold([
    w.dayName, w.name, w.program, w.note, w.stravaType,
    ...(w._records || []).flatMap(r => [r.title, r.note]),
    ...exercises.flatMap(e => [e.name, e.note]),
  ].filter(Boolean).join(' \n '));
  _searchTextCache.set(w, text);
  return text;
}

function filterWorkoutsList() {
  const q = document.getElementById('workout-search').value.trim().toLowerCase();
  const reviewFilter = document.getElementById('workout-review-filter').value;
  let filtered = _workoutsListFW;

  if (reviewFilter === 'duplicate') filtered = filtered.filter(w => w._possibleDuplicates?.length);
  if (reviewFilter === 'category') filtered = filtered.filter(w => w._classification?.review);

  // Type filter
  if (activeWorkoutTypeFilter !== 'all') {
    filtered = filtered.filter(w => w.workoutType === activeWorkoutTypeFilter);
  }

  // Source filter
  if (activeWorkoutSourceFilter !== 'all') {
    filtered = filtered.filter(w =>
      (w._sources || [w.source]).includes(activeWorkoutSourceFilter)
    );
  }

  if (q) {
    const terms = _searchFold(q).split(/\s+/).filter(Boolean);
    filtered = filtered.filter(w => { const text = _workoutSearchText(w); return terms.every(t => text.includes(t)); });
  }
  if (_activeMuscleFilters.size > 0) {
    filtered = filtered.filter(w => (w.exercises || []).some(e =>
      _activeMuscleFilters.has(e.muscleGroup) || (e.secondaryMuscleGroups || []).some(sg => _activeMuscleFilters.has(sg))
    ));
  }

  // Sort
  filtered = [...filtered].sort((a, b) => {
    const av = _sortValue(a, _sortField), bv = _sortValue(b, _sortField);
    return _sortDesc ? bv - av : av - bv;
  });

  _renderFilteredWorkouts(filtered);
}

function showSearchSuggestions() {
  const input = document.getElementById('workout-search');
  const container = document.getElementById('search-suggestions');
  if (!container || !input) return;
  const q = input.value.trim().toLowerCase();

  const muscleGroups = Object.keys(MUSCLE_COLORS);
  const matchedGroups = q ? muscleGroups.filter(g => g.toLowerCase().includes(q)) : muscleGroups;

  const allExNames = [...new Set(_workoutsListFW.flatMap(w => (w.exercises || []).map(e => e.name)))].sort();
  const matchedEx = q ? allExNames.filter(n => n.toLowerCase().includes(q)).slice(0, 6) : [];

  if (!matchedGroups.length && !matchedEx.length) { container.style.display = 'none'; return; }

  let html = '';
  if (matchedGroups.length) {
    html += `<div class="search-sugg-section">Muscle Groups</div>`;
    html += matchedGroups.map(g => {
      const active = _activeMuscleFilters.has(g);
      const color = MUSCLE_COLORS[g];
      return `<div class="search-sugg-item" onmousedown="event.preventDefault(); toggleMuscleFilter('${g}'); document.getElementById('workout-search').value=''; showSearchSuggestions()">
        <span class="search-sugg-dot" style="background:${color}"></span>${g}${active ? ' ✓' : ''}
      </div>`;
    }).join('');
  }
  if (matchedEx.length) {
    html += `<div class="search-sugg-section">Exercises</div>`;
    html += matchedEx.map(n => `<div class="search-sugg-item" data-exercise="${escapeHtml(n)}" onmousedown="document.getElementById('workout-search').value=this.dataset.exercise; filterWorkoutsList(); hideSearchSuggestions()">${escapeHtml(n)}</div>`).join('');
  }

  container.innerHTML = html;
  container.style.display = 'block';
}

function hideSearchSuggestions() {
  const el = document.getElementById('search-suggestions');
  if (el) el.style.display = 'none';
}

function _workoutMuscles(w, includeSecondary) {
  const seen = new Set();
  for (const ex of (w.exercises || [])) {
    if (ex.muscleGroup) seen.add(ex.muscleGroup);
    if (includeSecondary) for (const sg of (ex.secondaryMuscleGroups || [])) seen.add(sg);
  }
  return [...seen];
}

function _pillColor(group) {
  const map = {
    Chest: { bg: BRAND.bg12, border: BRAND.bg40, color: BRAND.accent },
    Back: { bg: 'rgba(33,150,243,.12)', border: 'rgba(33,150,243,.4)', color: '#2196f3' },
    Legs: { bg: 'rgba(76,175,80,.12)', border: 'rgba(76,175,80,.4)', color: '#4caf50' },
    Shoulders: { bg: 'rgba(156,39,176,.12)', border: 'rgba(156,39,176,.4)', color: '#9c27b0' },
    Arms: { bg: 'rgba(245,158,11,.12)', border: 'rgba(245,158,11,.4)', color: '#f59e0b' },
    Core: { bg: 'rgba(0,188,212,.12)', border: 'rgba(0,188,212,.4)', color: '#00bcd4' },
    Other: { bg: 'rgba(136,146,176,.12)', border: 'rgba(136,146,176,.4)', color: '#8892b0' },
  };
  const c = map[group] || map.Other;
  return `style="background:${c.bg};border-color:${c.border};color:${c.color}"`;
}

function isActivityOnlyWorkout(w) {
  return !(w.exercises || []).length && (w.workoutType !== 'weightlifting' || ['strava','garmin'].includes(w.source));
}

function _buildWorkoutCard(w, i) {
  const isStrava = isActivityOnlyWorkout(w);
  const vol = workoutVolume(w);
  const sets = (w.exercises || []).reduce((a, ex) => a + ex.sets.length, 0);
  const muscles = _workoutMuscles(w);
  const displayDate = workoutDisplayDate(w);
  const day = displayDate.toLocaleDateString('en-US', { weekday: 'short' });
  const dateNum = displayDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const year = displayDate.getFullYear();
  const title = escapeHtml(w.dayName || w.name || w.program || 'Workout');

  let typeBadgeHtml = '';
  if (w.workoutType === 'cardio') typeBadgeHtml = `<span class="activity-badge ab-cardio">${activityIcon(w.stravaType)} ${escapeHtml(w.stravaType || 'Cardio')}</span>`;
  else if (w.workoutType === 'hiit') typeBadgeHtml = `<span class="activity-badge ab-hiit">${escapeHtml(w.stravaType === 'HighIntensityIntervalTraining' ? getHiitLabel() : (w.stravaType || getHiitLabel()))}</span>`;
  else if (w.workoutType === 'weightlifting' && isStrava) typeBadgeHtml = `<span class="activity-badge ab-wl">${escapeHtml(w.stravaType || 'Weight Training')}</span>`;
  // Merged workouts: muscle pills are enough, skip the activity badge

  // On small screens, limit pills to 3 + overflow indicator
  const isMobile = window.innerWidth <= 480;
  const visibleMuscles = isMobile && muscles.length > 3 ? muscles.slice(0, 3) : muscles;
  const overflowPill = isMobile && muscles.length > 3 ? `<span class="workout-pill" style="color:var(--muted);border-color:var(--border)">+${muscles.length - 3}</span>` : '';
  const pillsHtml = isStrava
    ? typeBadgeHtml
    : visibleMuscles.map(m => `<span class="workout-pill" ${_pillColor(m)}>${escapeHtml(m)}</span>`).join('') + overflowPill;

  let statsHtml = '';
  const score = w.effortScore;
  // Build effort badge (rendered separately, after chevron)
  let effortBadgeHtml = '';
  if (score != null) {
    const ebCls = score > 75 ? 'eb-hi' : score > 50 ? 'eb-mid' : score > 25 ? 'eb-low' : 'eb-min';
    const tip = _effortTooltip(w).replace(/"/g, '&quot;');
    effortBadgeHtml = `<div class="effort-badge ${ebCls}" data-tip="${tip}">${score}</div>`;
  }
  if (isStrava) {
    if (w.distance) statsHtml += `<div class="workout-stat"><div class="ws-val">${(w.distance/1000).toFixed(1)}</div><div class="ws-lbl">km</div></div>`;
    if (w.avgHeartRate) statsHtml += `<div class="workout-stat"><div class="ws-val">${Math.round(w.avgHeartRate)}</div><div class="ws-lbl">avg bpm</div></div>`;
    if (w.duration) statsHtml += `<div class="workout-stat"><div class="ws-val">${fmtDuration(w.duration)}</div><div class="ws-lbl">time</div></div>`;
  } else {
    if (vol > 0) statsHtml += `<div class="workout-stat"><div class="ws-val">${fmtNum(vol)}</div><div class="ws-lbl">${dispUnit()}</div></div>`;
    if (sets > 0) statsHtml += `<div class="workout-stat"><div class="ws-val">${sets}</div><div class="ws-lbl">sets</div></div>`;
    if (w.duration) statsHtml += `<div class="workout-stat"><div class="ws-val">${fmtDuration(w.duration)}</div><div class="ws-lbl">time</div></div>`;
    if (w.avgHeartRate) statsHtml += `<div class="workout-stat"><div class="ws-val">${Math.round(w.avgHeartRate)}</div><div class="ws-lbl">avg bpm</div></div>`;
  }

  return `<div class="workout-item" id="wi-${i}" data-date="${localDateStr(displayDate)}">
    <div class="workout-header" role="button" tabindex="0" onclick="openWorkoutDetail(${i})" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openWorkoutDetail(${i})}">
      <div class="workout-date-col">
        <div class="workout-date-day">${dateNum}</div>
        <div class="workout-date-sub">${day} · ${year}</div>
      </div>
      <div class="workout-center">
        <div class="workout-title">${title}${w._classification?.review ? ' <span class="workout-review">Review category</span>' : ''}</div>
        <div class="workout-pills">${pillsHtml}${w._possibleDuplicates?.length ? ' <span class="workout-review workout-duplicate-badge">Possible duplicate</span>' : ''}</div>
      </div>
      <div class="workout-stats-col">${statsHtml}</div>
      <span class="workout-chevron" aria-hidden="true">›</span>
      ${effortBadgeHtml}
    </div>
  </div>`;
}

function _appendWorkoutPage(container) {
  const start = _wlPage * WL_PAGE_SIZE;
  const slice = _wlFiltered.slice(start, start + WL_PAGE_SIZE);
  if (!slice.length) return;

  // Remove old sentinel before appending new items
  const oldSentinel = container.querySelector('.wl-sentinel');
  if (oldSentinel) oldSentinel.remove();

  const frag = document.createDocumentFragment();
  slice.forEach((w, idx) => {
    const i = start + idx;
    const wrapper = document.createElement('div');
    wrapper.innerHTML = _buildWorkoutCard(w, i);
    frag.appendChild(wrapper.firstElementChild);
  });

  _wlPage++;

  if (_wlPage * WL_PAGE_SIZE < _wlFiltered.length) {
    const sentinel = document.createElement('div');
    sentinel.className = 'wl-sentinel';
    sentinel.style.cssText = 'height:1px;margin-top:-1px';
    frag.appendChild(sentinel);
    container.appendChild(frag);
    if (_wlObserver) _wlObserver.disconnect();
    _wlObserver = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting) _appendWorkoutPage(container);
    }, { rootMargin: '300px' });
    _wlObserver.observe(sentinel);
  } else {
    container.appendChild(frag);
    if (_wlObserver) { _wlObserver.disconnect(); _wlObserver = null; }
  }
}

function _renderFilteredWorkouts(list) {
  _wlFiltered = list;
  _wlPage = 0;
  if (_wlObserver) { _wlObserver.disconnect(); _wlObserver = null; }

  const container = document.getElementById('workouts-list');
  if (!list.length) {
    container.innerHTML = '<div style="text-align:center;padding:40px;color:var(--muted)">No workouts match your search.</div>';
    return;
  }
  container.innerHTML = '';
  _appendWorkoutPage(container);

  // One-shot: restore workout overlay from URL hash once the filtered list is first populated
  if (!window._wdHashRestored && location.hash) {
    window._wdHashRestored = true;
    _restoreWorkoutFromHash();
  }
}

function _buildStravaBody(w) {
  const a = w.stravaData || {};
  const type = w.stravaType || a.sport_type || a.type || 'Workout';
  const isRun = isRunLike(type);

  const splits = a.splits_metric || a.splits_standard || [];
  const bests  = a.best_efforts || [];


  const splitsHTML = splits.length ? `
    <div style="padding:0 16px 16px">
      <h4 style="font-size:var(--fs-base);font-weight:var(--fw-bold);color:var(--muted);text-transform:uppercase;letter-spacing:var(--ls-wide);margin-bottom:10px">Splits</h4>
      <div class="ex-table-wrap"><table class="ex-table">
        <thead><tr><th>#</th><th>Distance</th><th>Time</th><th>Pace</th><th>Elev Diff</th><th>Avg HR</th></tr></thead>
        <tbody>${splits.map((sp, si) => `<tr>
          <td>${si + 1}</td>
          <td>${fmtDistance(sp.distance)}</td>
          <td>${fmtPreciseDuration(sp.moving_time)}</td>
          <td>${fmtPace(sp.average_speed)}</td>
          <td>${sp.elevation_difference !== undefined ? (sp.elevation_difference > 0 ? '+' : '') + Math.round(sp.elevation_difference) + ' m' : '—'}</td>
          <td>${sp.average_heartrate ? Math.round(sp.average_heartrate) + ' bpm' : '—'}</td>
        </tr>`).join('')}</tbody>
      </table></div>
    </div>` : '';

  const bestsHTML = bests.length ? `
    <div style="padding:0 16px 16px">
      <h4 style="font-size:var(--fs-base);font-weight:var(--fw-bold);color:var(--muted);text-transform:uppercase;letter-spacing:var(--ls-wide);margin-bottom:10px">Best Efforts</h4>
      <div class="ex-table-wrap"><table class="ex-table">
        <thead><tr><th>Name</th><th>Time</th><th>Distance</th><th>PR Rank</th></tr></thead>
        <tbody>${bests.map(be => `<tr>
          <td>${escapeHtml(be.name || '')}</td>
          <td>${fmtPreciseDuration(be.moving_time)}</td>
          <td>${fmtDistance(be.distance)}</td>
          <td>${be.pr_rank ? `#${be.pr_rank}` : '—'}</td>
        </tr>`).join('')}</tbody>
      </table></div>
    </div>` : '';

  return `
    <div class="workout-analysis">
      ${a.average_heartrate      ? `<div class="analysis-kpi"><div class="ak-lbl">Avg HR</div><div class="ak-val">${Math.round(a.average_heartrate)}</div><div class="ak-sub">bpm</div></div>` : ''}
      ${a.max_heartrate          ? `<div class="analysis-kpi"><div class="ak-lbl">Max HR</div><div class="ak-val">${Math.round(a.max_heartrate)}</div><div class="ak-sub">bpm</div></div>` : ''}
      ${a.average_watts          ? `<div class="analysis-kpi"><div class="ak-lbl">Avg Power</div><div class="ak-val">${Math.round(a.average_watts)}</div><div class="ak-sub">W</div></div>` : ''}
      ${a.weighted_average_watts ? `<div class="analysis-kpi"><div class="ak-lbl">NP</div><div class="ak-val">${Math.round(a.weighted_average_watts)}</div><div class="ak-sub">W</div></div>` : ''}
      ${a.average_cadence        ? `<div class="analysis-kpi"><div class="ak-lbl">Cadence</div><div class="ak-val">${Math.round(a.average_cadence)}</div><div class="ak-sub">${isRun ? 'spm' : 'rpm'}</div></div>` : ''}
      ${a.calories               ? `<div class="analysis-kpi"><div class="ak-lbl">Calories</div><div class="ak-val">${Math.round(a.calories)}</div><div class="ak-sub">kcal</div></div>` : ''}
      ${a.suffer_score           ? `<div class="analysis-kpi"><div class="ak-lbl">Suffer Score</div><div class="ak-val">${a.suffer_score}</div><div class="ak-sub"></div></div>` : ''}
      ${a.kilojoules             ? `<div class="analysis-kpi"><div class="ak-lbl">Work</div><div class="ak-val">${Math.round(a.kilojoules)}</div><div class="ak-sub">kJ</div></div>` : ''}
    </div>
    ${splitsHTML}${bestsHTML}`;
}

const STRAVA_PUSH_MARKER = '🏋️ Lifting Data (Barbellistics)';

function formatWorkoutForStrava(w) {
  const u = dispUnit();
  const lines = [STRAVA_PUSH_MARKER, ''];

  // ── Summary stats ──
  const exercises = w.exercises || [];
  const totalSets = exercises.reduce((a, ex) => a + (ex.sets || []).length, 0);
  const totalExercises = exercises.length;
  const vol = workoutVolume(w);
  const muscleSet = new Set();
  for (const ex of exercises) { if (ex.muscleGroup) muscleSet.add(ex.muscleGroup); }
  const muscles = [...muscleSet].sort();

  const statParts = [];
  statParts.push(`${totalExercises} exercises, ${totalSets} sets`);
  if (vol > 0) statParts.push(`Volume: ${vol >= 1000 ? (vol / 1000).toFixed(1) + 'k' : Math.round(vol)} ${u}`);
  if (muscles.length) statParts.push(`Muscles: ${muscles.join(', ')}`);
  if (w.effortScore != null) statParts.push(`Effort: ${w.effortScore}/100`);
  lines.push(statParts.join(' · '));
  lines.push('');

  for (const ex of exercises) {
    const exName = ex.equipment ? `${ex.name} (${ex.equipment})` : ex.name;
    lines.push(exName);
    // Group consecutive identical sets
    const sets = ex.sets || [];
    let i = 0;
    while (i < sets.length) {
      const s = sets[i];
      const dw = toDisplayWeight(s.weight, s.unit);
      let count = 1;
      while (i + count < sets.length) {
        const n = sets[i + count];
        const nw = toDisplayWeight(n.weight, n.unit);
        if (nw === dw && n.reps === s.reps && n.rpe === s.rpe && n.amrap === s.amrap) count++;
        else break;
      }
      const weightPart = dw > 0 ? `${dw} ${u}` : 'BW';
      const repsPart = `${s.reps}${s.amrap ? '+' : ''} reps`;
      const rpePart = s.rpe ? ` @${s.rpe}` : '';
      lines.push(`  ${count} x ${repsPart} x ${weightPart}${rpePart}`);
      i += count;
    }
    lines.push('');
  }
  return lines.join('\n').trim();
}

function _buildWorkoutFooter(w, idx) {
  const srcNames = { liftosaur: 'Liftosaur', hevy: 'Hevy', strong: 'Strong', strava: 'Strava', garmin: 'Garmin' };
  const sources = w._sources || [w.source];
  // Build source labels with links where available
  const sourceLinks = sources.map(s => {
    const name = srcNames[s] || s;
    if (s === 'strava' && w.stravaId) return `<a href="https://www.strava.com/activities/${w.stravaId}" target="_blank" rel="noopener" class="source-link strava-view-link">View on Strava</a>`;
    if (s === 'hevy' && w.hevyId) return `<a href="https://hevy.com/workout/${w.hevyId}" target="_blank" rel="noopener" class="source-link">${name} ↗</a>`;
    return name;
  }).join(' + ');
  const hasLifts = (w.exercises || []).length > 0;
  const pushBtn = '';
  const hasStrava = sources.includes('strava');
  const poweredBy = hasStrava ? ' <span class="strava-powered-inline"><svg width="10" height="10" viewBox="0 0 24 24" fill="#FC5200"><path d="M15.387 17.944l-2.089-4.116h-3.065L15.387 24l5.15-10.172h-3.066m-7.008-5.599l2.836 5.598h4.172L10.463 0l-7 13.828h4.169"/></svg> Powered by Strava</span>' : '';
  const detailBtn = idx != null ? `<div class="wd-detail-row"><button class="wd-detail-btn" onclick="event.stopPropagation();openWorkoutDetail(${idx})"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="M21 3l-7 7"/><path d="M3 21l7-7"/></svg> View Full Details</button></div>` : '';
  return (w.note ? `<div class="workout-note"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-1px;margin-right:2px"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg> ${w.note.replace(/</g,'&lt;').replace(/>/g,'&gt;')}</div>` : '')
       + detailBtn
       + `<div class="workout-source"><span class="ws-label">Data source:</span> ${sourceLinks}${pushBtn}${poweredBy}</div>`;
}

// ─────────────────────────────────────────────────────────────
// WORKOUT DETAIL VIEW — Full-screen overlay
// ─────────────────────────────────────────────────────────────
let _wdRadarChart = null;
let _wdCurrentIdx = null;
let _wdNavAnim = null;

function _fillWdNavPreview(which, w) {
  const titleEl = document.getElementById(`wd-nav-${which}-title`);
  const dateEl = document.getElementById(`wd-nav-${which}-date`);
  const effortEl = document.getElementById(`wd-nav-${which}-effort`);
  if (!titleEl || !dateEl || !effortEl) return;
  if (!w) {
    titleEl.textContent = '';
    dateEl.textContent = '';
    effortEl.textContent = '';
    effortEl.style.display = 'none';
    return;
  }
  const name = w.dayName || w.name || w.program || (w.stravaType ? w.stravaType : 'Workout');
  titleEl.textContent = name;
  try {
    dateEl.textContent = w.date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  } catch (e) {
    dateEl.textContent = '';
  }
  if (w.effortScore != null) {
    effortEl.textContent = w.effortScore;
    effortEl.style.display = '';
  } else {
    effortEl.textContent = '';
    effortEl.style.display = 'none';
  }
}

// Stable identifier for a workout — used for URL hash deep-linking
function _workoutKey(w) {
  if (!w || !w.source) return null;
  const id = w._sourceId || (w.id != null ? String(w.id) : null);
  if (!id) return null;
  return `${w.source}:${id}`;
}

function _setWorkoutHash(key, replace) {
  if (!key) return;
  const newHash = '#w=' + encodeURIComponent(key);
  if (location.hash === newHash) return;
  try {
    if (replace) history.replaceState(null, '', newHash);
    else history.pushState(null, '', newHash);
  } catch (e) { /* ignore in contexts without history API */ }
}

function _clearWorkoutHash() {
  if (!location.hash) return;
  try {
    history.replaceState(null, '', location.pathname + location.search);
  } catch (e) { /* ignore */ }
}

function _restoreWorkoutFromHash() {
  const h = (location.hash || '').replace(/^#/, '');
  if (!h) {
    if (_wdCurrentIdx != null) closeWorkoutDetail({ skipHashUpdate: true });
    return;
  }
  const params = new URLSearchParams(h);
  const key = params.get('w');
  if (!key) return;
  const idx = _wlFiltered.findIndex(wk => _workoutKey(wk) === key);
  if (idx < 0) return;
  if (_wdCurrentIdx === idx && document.getElementById('wd-overlay')?.classList.contains('open')) return;
  openWorkoutDetail(idx, { skipHashUpdate: true });
}

if (typeof window !== 'undefined' && !window._wdHashWired) {
  window._wdHashWired = true;
  window.addEventListener('hashchange', _restoreWorkoutFromHash);
}

function openWorkoutDetail(i, opts) {
  opts = opts || {};
  const w = _wlFiltered[i];
  if (!w) return;
  window.BarbellisticsWorkoutActivity?.stop();
  const wasOpen = _wdCurrentIdx != null;
  _wdCurrentIdx = i;

  const overlay = document.getElementById('wd-overlay');
  const title = w.dayName || w.name || w.program || 'Workout';
  const day = workoutDisplayDate(w).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });

  document.getElementById('wd-title').textContent = title;
  const total = _wlFiltered.length;
  const posStr = total > 1 ? ` · <span class="wd-pos">${i + 1} / ${total}</span>` : '';
  document.getElementById('wd-subtitle').innerHTML = escapeHtml(day) + posStr;
  if (_local) window.BarbellisticsLocalUI?.syncDetailActions(w); // Desktop-only Edit / Repeat header actions.

  // Prev/next button enabled state + preview
  const prevBtn = document.getElementById('wd-nav-prev');
  const nextBtn = document.getElementById('wd-nav-next');
  if (prevBtn) prevBtn.toggleAttribute('disabled', i <= 0);
  if (nextBtn) nextBtn.toggleAttribute('disabled', i >= total - 1);
  _fillWdNavPreview('prev', _wlFiltered[i - 1]);
  _fillWdNavPreview('next', _wlFiltered[i + 1]);

  const isStrava = isActivityOnlyWorkout(w);
  const hasExercises = (w.exercises || []).length > 0;
  // Any source without resistance sets uses the activity view. Sessions with
  // resistance sets keep the full lifting detail view, including mixed HIIT.
  const newContent = (window.BarbellisticsWorkoutSources?.detail(w, i) || '') + ((isStrava && !hasExercises) ? _buildWDStrava(w, i) : _buildWDLifting(w, i));
  const contentEl = document.getElementById('wd-content');

  overlay.classList.add('open');
  document.body.style.overflow = 'hidden';

  const applyContent = () => {
    if (_wdRadarChart) { try { _wdRadarChart.destroy(); } catch (_) {} _wdRadarChart = null; }
    contentEl.innerHTML = newContent;
    window.BarbellisticsWorkoutActivity?.mount(w);
    if (_local) window.BarbellisticsLocalAI?.workoutNote?.(w, contentEl);
    overlay.scrollTop = 0;
    if (!(isStrava && !hasExercises) && (w.exercises || []).length) {
      requestAnimationFrame(() => _renderWDRadar(w));
    }
    if (document.getElementById('wb-capture')) {
      _wbImages = [];
      _wbInitSectionHandlers();
      _wbSync();
    }
  };

  const reducedMotion = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canAnimate = wasOpen && opts.navDir && !reducedMotion && typeof contentEl.animate === 'function';

  if (canAnimate) {
    if (_wdNavAnim) { try { _wdNavAnim.cancel(); } catch (_) {} }
    const dir = opts.navDir;
    const offset = 48;
    const out = contentEl.animate(
      [
        { transform: 'translateX(0)', opacity: 1 },
        { transform: `translateX(${-dir * offset}px)`, opacity: 0 },
      ],
      { duration: 140, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' }
    );
    _wdNavAnim = out;
    out.finished.then(() => {
      if (_wdNavAnim !== out) return; // superseded by a newer nav
      applyContent();
      try { out.cancel(); } catch (_) {}
      const inA = contentEl.animate(
        [
          { transform: `translateX(${dir * offset}px)`, opacity: 0 },
          { transform: 'translateX(0)', opacity: 1 },
        ],
        { duration: 220, easing: 'cubic-bezier(0,0,.2,1)' }
      );
      _wdNavAnim = inA;
      inA.finished.then(() => { if (_wdNavAnim === inA) _wdNavAnim = null; }).catch(() => {});
    }).catch(() => { /* cancelled — next nav takes over */ });
  } else {
    applyContent();
  }

  // Sync URL hash so reloads / deep links land on the same workout
  if (!opts.skipHashUpdate) {
    const key = _workoutKey(w);
    if (key) _setWorkoutHash(key, /* replace */ wasOpen);
  }
}

function navWorkoutDetail(dir) {
  if (_wdCurrentIdx == null) return;
  const next = _wdCurrentIdx + dir;
  if (next < 0 || next >= _wlFiltered.length) return;
  openWorkoutDetail(next, { navDir: dir });
}

function closeWorkoutDetail(opts) {
  window.BarbellisticsWorkoutActivity?.stop();
  const overlay = document.getElementById('wd-overlay');
  overlay.classList.remove('open');
  document.body.style.overflow = '';
  _wdCurrentIdx = null;
  if (_wdNavAnim) { try { _wdNavAnim.cancel(); } catch (_) {} _wdNavAnim = null; }
  const contentEl = document.getElementById('wd-content');
  if (contentEl) contentEl.style.transform = '';
  if (_wdRadarChart) { _wdRadarChart.destroy(); _wdRadarChart = null; }
  if (!opts || !opts.skipHashUpdate) _clearWorkoutHash();
}

// Remove the currently-open workout from Barbellistics. Deletes every cloud row
// that composes the (possibly merged) entry, mirrors the change in the in-memory
// source arrays, then rebuilds. Note: an item that still exists on its source can
// reappear on the next sync — this is for cleaning up data already gone upstream.
async function deleteWorkoutDetail() {
  const w = _wlFiltered[_wdCurrentIdx];
  if (!w) return;

  // Collect every (source, source_id) row that composes this entry.
  const targets = (w._records || []).filter(r => r.sourceId).map(r => ({source:r.source, sourceId:r.sourceId}));
  const liftSourceId = w._sourceId || (w.id != null ? String(w.id) : null);
  if (!w._records && w.source && w.source !== 'strava' && liftSourceId) {
    targets.push({ source: w.source, sourceId: liftSourceId });
  }
  if (!w._records && _local && w.garminId != null && w.source !== 'garmin') targets.push({ source: 'garmin', sourceId: String(w.garminId) });
  if (!w._records && w.stravaId != null) targets.push({ source: 'strava', sourceId: String(w.stravaId) });
  if (!w._records && w.hevyId != null && w.source !== 'hevy') targets.push({ source: 'hevy', sourceId: String(w.hevyId) });

  if (!targets.length) {
    alert('This workout has no stored identifier and cannot be deleted automatically.');
    return;
  }

  const label = (w._sources && w._sources.length ? w._sources : [w.source]).join(' + ');
  const name = w.dayName || w.name || w.program || 'this workout';
  const msg = targets.length > 1
    ? `Delete "${name}"?\n\nThis removes the entire entry (${label}) from Barbellistics and cannot be undone. If any part still exists on its source, it may reappear on the next sync.`
    : `Delete "${name}"?\n\nThis removes it from Barbellistics (${label}) and cannot be undone. If it still exists on ${label}, it may reappear on the next sync.`;
  if (!confirm(msg)) return;

  const btn = document.getElementById('wd-delete-btn');
  if (btn) btn.classList.add('deleting');

  try {
    for (const t of targets) await deleteWorkoutRowFromCloud(t.source, t.sourceId);
  } catch (err) {
    console.error('deleteWorkoutDetail: cloud delete failed', err);
    if (btn) btn.classList.remove('deleting');
    alert('Could not delete this workout: ' + (err?.message || err) + '\n\nNothing was removed. Please try again.');
    return;
  }

  // Mirror the deletion in the in-memory source arrays so the rebuild won't re-add it.
  for (const t of targets) {
    const gone = id => String(id) !== t.sourceId;
    if (_local && t.source === 'garmin') window.BarbellisticsLocalIntegrations.remove(t.sourceId);
    else if (t.source === 'strava') stravaActivities = stravaActivities.filter(a => gone(a.id));
    else if (t.source === 'liftosaur') workouts = workouts.filter(x => gone(x._sourceId || x.id));
    else if (t.source === 'hevy') hevyWorkouts = hevyWorkouts.filter(x => gone(x._sourceId || x.id));
    else if (t.source === 'strong') strongWorkouts = strongWorkouts.filter(x => gone(x._sourceId || x.id));
    else if (t.source === 'manual') manualWorkouts = manualWorkouts.filter(x => gone(x._sourceId || x.id));
  }

  if (btn) btn.classList.remove('deleting');
  closeWorkoutDetail();
  buildAllWorkouts();
  renderWorkoutsList(getFilteredWorkouts());
  if (workouts.length || hevyWorkouts.length || strongWorkouts.length || stravaActivities.length || manualWorkouts.length || (_local && window.BarbellisticsLocalIntegrations.rows().length)) {
    refreshAllCharts();
  } else {
    resetApp();
  }
  updateDataSection();
}

// Keyboard: Escape closes; arrow keys navigate prev/next
document.addEventListener('keydown', e => {
  const open = document.getElementById('wd-overlay').classList.contains('open');
  if (!open) return;
  if (e.key === 'Escape') { closeWorkoutDetail(); return; }
  if (e.target.matches('input, textarea, select, [contenteditable="true"]')) return;
  if (e.key === 'ArrowLeft') { navWorkoutDetail(-1); e.preventDefault(); }
  else if (e.key === 'ArrowRight') { navWorkoutDetail(1); e.preventDefault(); }
});

// Mobile swipe navigation (horizontal swipe ≥ 60px, not while scrolling vertically)
(function bindWDSwipe() {
  let sx = 0, sy = 0, st = 0, tracking = false;
  const overlay = () => document.getElementById('wd-overlay');
  document.addEventListener('touchstart', e => {
    const ov = overlay();
    if (!ov || !ov.classList.contains('open')) { tracking = false; return; }
    if (e.target.closest('canvas, input, textarea, button, a, .set-chip')) { tracking = false; return; }
    const t = e.touches[0];
    sx = t.clientX; sy = t.clientY; st = Date.now(); tracking = true;
  }, { passive: true });
  document.addEventListener('touchend', e => {
    if (!tracking) return;
    tracking = false;
    const t = (e.changedTouches && e.changedTouches[0]) || null;
    if (!t) return;
    const dx = t.clientX - sx;
    const dy = t.clientY - sy;
    const dt = Date.now() - st;
    if (dt > 600) return;
    if (Math.abs(dx) < 60 || Math.abs(dy) > Math.abs(dx) * 0.6) return;
    navWorkoutDetail(dx < 0 ? 1 : -1);
  }, { passive: true });
})();

// Effort card — prominent score + factor breakdown + formula explanation.
// Rendered just below the hero stats in every workout detail view.
function _buildEffortCard(w) {
  if (!w || w.effortScore == null) return '';
  const u = dispUnit();
  const score = w.effortScore;
  const ebCls = score > 75 ? 'eb-hi' : score > 50 ? 'eb-mid' : score > 25 ? 'eb-low' : 'eb-min';
  const tierLabel = score > 75 ? 'Intense' : score > 50 ? 'High' : score > 25 ? 'Moderate' : 'Light';
  const type = w.workoutType || (w.exercises && w.exercises.length ? 'weightlifting' : 'cardio');
  const typeLabel = type === 'weightlifting' ? 'lifting sessions'
                   : type === 'hiit' ? `${getHiitLabel().toLowerCase()} sessions`
                   : 'cardio sessions';
  const rankText = score >= 50
    ? `Tougher than ${score}% of your ${typeLabel}`
    : `Easier than ${100 - score}% of your ${typeLabel}`;

  let factorsHtml = '', formulaText = '';

  if (type === 'weightlifting' || type === 'hiit') {
    const vol = workoutVolume(w);
    const hiitBonus = type === 'hiit' ? 1.2 : 1.0;
    if (vol > 0) {
      const exs = w.exercises || [];
      let rSum = 0, rN = 0;
      for (const ex of exs) for (const s of ex.sets) if (s.rpe) { rSum += s.rpe; rN++; }
      const avgRpe = rN > 0 ? rSum / rN : 7.0;
      const rpeMult = avgRpe / 10;
      const tSets = exs.reduce((a, e) => a + e.sets.length, 0);
      const effDurMin = w.duration ? Math.max(w.duration / 60, 30) : 0;
      const density = effDurMin > 0 ? 1 + (tSets / effDurMin) * 0.1 : 1.0;
      const rpeNote = rN > 0 ? `× ${rpeMult.toFixed(2)}` : `× 0.70 (no RPE logged)`;
      factorsHtml = `
        <div class="wd-ef-tile"><div class="wd-ef-label">Volume</div><div class="wd-ef-value">${fmtNum(vol)} ${u}</div><div class="wd-ef-note">base input</div></div>
        <div class="wd-ef-tile"><div class="wd-ef-label">Avg RPE</div><div class="wd-ef-value">${avgRpe.toFixed(1)}</div><div class="wd-ef-note">${rpeNote}</div></div>
        ${w.duration ? `<div class="wd-ef-tile"><div class="wd-ef-label">Density</div><div class="wd-ef-value">${tSets} sets / ${Math.round(effDurMin)}min</div><div class="wd-ef-note">× ${density.toFixed(2)}</div></div>` : ''}
        ${type === 'hiit' ? `<div class="wd-ef-tile"><div class="wd-ef-label">HIIT bonus</div><div class="wd-ef-value">× 1.20</div><div class="wd-ef-note">mixed modality</div></div>` : ''}
      `;
      const raw = vol * rpeMult * density * hiitBonus;
      formulaText = `Raw effort = Volume × RPE multiplier${w.duration ? ' × Density' : ''}${type === 'hiit' ? ' × 1.2 (HIIT bonus)' : ''} = ${fmtNum(Math.round(vol))} × ${rpeMult.toFixed(2)}${w.duration ? ` × ${density.toFixed(2)}` : ''}${type === 'hiit' ? ' × 1.20' : ''} ≈ <b>${fmtNum(Math.round(raw))}</b>. Your score of <b>${score}</b> is the percentile rank of this raw number against all your ${typeLabel}.`;
    } else {
      const durMin = ((w.movingTime || w.duration || 0)) / 60;
      let hrI = 1.0;
      if (w.avgHeartRate) hrI = Math.min(1.3, Math.max(0.5, w.avgHeartRate / 180));
      factorsHtml = `
        <div class="wd-ef-tile"><div class="wd-ef-label">Duration</div><div class="wd-ef-value">${durMin.toFixed(0)} min</div><div class="wd-ef-note">base input</div></div>
        ${w.avgHeartRate ? `<div class="wd-ef-tile"><div class="wd-ef-label">Avg HR</div><div class="wd-ef-value">${Math.round(w.avgHeartRate)} bpm</div><div class="wd-ef-note">× ${hrI.toFixed(2)}</div></div>` : ''}
        ${type === 'hiit' ? `<div class="wd-ef-tile"><div class="wd-ef-label">HIIT bonus</div><div class="wd-ef-value">× 1.20</div></div>` : ''}
      `;
      formulaText = `No lifting data to measure — using Duration × HR intensity${type === 'hiit' ? ' × 1.2 (HIIT bonus)' : ''}. Your score of <b>${score}</b> is the percentile rank against all your ${typeLabel}.`;
    }
  } else {
    const durMin = ((w.movingTime || w.duration || 0)) / 60;
    let hrI = 1.0;
    if (w.avgHeartRate) hrI = Math.min(1.3, Math.max(0.5, w.avgHeartRate / 180));
    else if (w.calories && durMin > 0) hrI = Math.min(1.3, Math.max(0.5, w.calories / durMin / 10));
    const terrain = Math.min(1.4, 1 + ((w.elevationGain || 0) / 500) * 0.15);
    factorsHtml = `
      <div class="wd-ef-tile"><div class="wd-ef-label">Duration</div><div class="wd-ef-value">${durMin.toFixed(0)} min</div><div class="wd-ef-note">base input</div></div>
      ${w.avgHeartRate ? `<div class="wd-ef-tile"><div class="wd-ef-label">Avg HR</div><div class="wd-ef-value">${Math.round(w.avgHeartRate)} bpm</div><div class="wd-ef-note">× ${hrI.toFixed(2)}</div></div>`
        : w.calories ? `<div class="wd-ef-tile"><div class="wd-ef-label">Intensity</div><div class="wd-ef-value">${w.calories} cal</div><div class="wd-ef-note">× ${hrI.toFixed(2)} (est)</div></div>` : ''}
      ${w.elevationGain ? `<div class="wd-ef-tile"><div class="wd-ef-label">Elevation</div><div class="wd-ef-value">${Math.round(w.elevationGain)} m</div><div class="wd-ef-note">× ${terrain.toFixed(2)}</div></div>` : ''}
    `;
    const raw = durMin * hrI * terrain;
    formulaText = `Raw effort = Duration × HR intensity${w.elevationGain ? ' × Terrain factor' : ''} = ${durMin.toFixed(0)} × ${hrI.toFixed(2)}${w.elevationGain ? ` × ${terrain.toFixed(2)}` : ''} ≈ <b>${raw.toFixed(1)}</b>. Your score of <b>${score}</b> is the percentile rank of this raw number against all your ${typeLabel}.`;
  }

  // Compact: the score is in the hero row and this summary line; the factor
  // breakdown and formula open on demand below the workout content.
  return `
    <details class="wd-effort-card wd-effort-compact">
      <summary class="wd-effort-summary">
        <span class="wd-effort-summary-label">Session effort</span>
        <span class="wd-effort-summary-value is-scored ${ebCls}">${score} / 100</span>
        <span class="wd-effort-summary-meta">${tierLabel} effort · ${rankText}</span>
        <span class="wd-effort-summary-action">Details</span>
      </summary>
      <div class="wd-effort-body">
        ${factorsHtml.trim() ? `<div class="wd-effort-factors">${factorsHtml}</div>` : ''}
        <details class="wd-effort-formula">
          <summary>How it's calculated</summary>
          <div class="wd-effort-formula-body">${formulaText}</div>
        </details>
      </div>
    </details>
  `;
}

// Compact effort tile for the detail hero row. Returns '' when there is no
// score, so unrated workouts don't get an empty headline. The desktop edition
// overrides this with the athlete's own rating or a checked estimate.
function _buildEffortHeroStat(w) {
  if (!w || w.effortScore == null) return '';
  const score = w.effortScore;
  const ebCls = score > 75 ? 'eb-hi' : score > 50 ? 'eb-mid' : score > 25 ? 'eb-low' : 'eb-min';
  const tierLabel = score > 75 ? 'Intense' : score > 50 ? 'High' : score > 25 ? 'Moderate' : 'Light';
  return `<div class="wd-hero-stat wd-hero-effort"><div class="wd-hs-val ${ebCls}">${score}</div><div class="wd-hs-lbl">Effort / 100</div><div class="wd-hs-sub">${tierLabel}</div></div>`;
}

function _buildWDLifting(w, idx) {
  const u = dispUnit();
  const vol = workoutVolume(w);
  const exercises = w.exercises || [];
  const totalSets = exercises.reduce((a, ex) => a + ex.sets.length, 0);
  const muscles = _workoutMuscles(w);

  // RPE
  const allSets = exercises.flatMap(ex => ex.sets);
  const rpeArr = allSets.filter(s => s.rpe != null).map(s => s.rpe);
  const avgRpe = rpeArr.length ? (rpeArr.reduce((a, b) => a + b, 0) / rpeArr.length).toFixed(1) : null;

  // Top lift
  let topLift = null;
  for (const ex of exercises) {
    for (const s of ex.sets) {
      if (!s.weight) continue;
      const dw = toDisplayWeight(s.weight, s.unit);
      const e = calc1RM(dw, s.reps);
      if (!topLift || e > topLift.e) topLift = { e, name: ex.name, weight: dw, reps: s.reps };
    }
  }

  // Density (vol/min)
  const density = vol && w.duration ? (vol / (w.duration / 60)).toFixed(0) : null;

  // Hero stats
  let heroHtml = '<div class="wd-hero">';
  heroHtml += `<div class="wd-hero-stat"><div class="wd-hs-val">${fmtNum(vol)}</div><div class="wd-hs-lbl">Volume (${u})</div></div>`;
  heroHtml += `<div class="wd-hero-stat"><div class="wd-hs-val">${totalSets}</div><div class="wd-hs-lbl">Total Sets</div><div class="wd-hs-sub">${exercises.length} exercises</div></div>`;
  if (w.duration) heroHtml += `<div class="wd-hero-stat"><div class="wd-hs-val">${fmtDuration(w.duration)}</div><div class="wd-hs-lbl">Duration</div>${density ? `<div class="wd-hs-sub">${fmtNum(+density)} ${u}/min</div>` : ''}</div>`;
  if (avgRpe) heroHtml += `<div class="wd-hero-stat"><div class="wd-hs-val">${avgRpe}</div><div class="wd-hs-lbl">Avg RPE</div><div class="wd-hs-sub">${rpeArr.length} rated</div></div>`;
  if (topLift) heroHtml += `<div class="wd-hero-stat"><div class="wd-hs-val">${topLift.weight}${u}</div><div class="wd-hs-lbl">Top Lift</div><div class="wd-hs-sub">${escapeHtml(topLift.name)} x${topLift.reps}</div></div>`;
  if (w.avgHeartRate) heroHtml += `<div class="wd-hero-stat"><div class="wd-hs-val">${Math.round(w.avgHeartRate)}</div><div class="wd-hs-lbl">Avg HR</div>${w.maxHeartRate ? `<div class="wd-hs-sub">max ${Math.round(w.maxHeartRate)}</div>` : ''}</div>`;
  if (w.calories) heroHtml += `<div class="wd-hero-stat"><div class="wd-hs-val">${Math.round(w.calories)}</div><div class="wd-hs-lbl">Calories</div></div>`;
  heroHtml += _buildEffortHeroStat(w) + '</div>';

  // Muscle radar chart section
  const radarSection = muscles.length >= 3 ? `
    <div class="wd-section">
      <div class="wd-section-title">Muscle Activation</div>
      <div class="wd-radar-wrap"><canvas id="wd-radar-canvas"></canvas></div>
    </div>` : '';

  // Volume per exercise bar chart
  const exVols = exercises.map(ex => ({
    name: ex.equipment ? `${ex.name}, ${ex.equipment}` : ex.name,
    vol: ex.sets.reduce((a, s) => a + effectiveSetWeight(ex.name, s.weight, s.unit) * s.reps, 0),
    sets: ex.sets.length,
    color: MUSCLE_COLORS[ex.muscleGroup || 'Other'] || '#8892b0',
    group: ex.muscleGroup || 'Other'
  })).sort((a, b) => b.vol - a.vol);
  const maxVol = Math.max(...exVols.map(e => e.vol), 1);

  let volSection = '<div class="wd-section"><div class="wd-section-title">Volume by Exercise</div>';
  for (const ex of exVols) {
    const pct = Math.max((ex.vol / maxVol) * 100, 2);
    const label = ex.vol > 0 ? `${fmtNum(ex.vol)} ${u}` : 'BW';
    const showInside = pct > 25;
    volSection += `<div class="wd-vol-bar">
      <div class="wd-vol-name" title="${escapeHtml(ex.name)}">${escapeHtml(ex.name)}</div>
      <div class="wd-vol-track">
        <div class="wd-vol-fill" style="width:${pct}%;background:${ex.color}">
          ${showInside ? `<span class="wd-vol-val">${label}</span>` : ''}
        </div>
      </div>
      ${!showInside ? `<span class="wd-vol-val-outside">${label}</span>` : ''}
    </div>`;
  }
  volSection += '</div>';

  // Side-by-side radar + volume on desktop, stacked on mobile
  let chartsRowHtml;
  if (radarSection) {
    chartsRowHtml = `<div class="wd-charts-row">${radarSection}${volSection}</div>`;
  } else {
    chartsRowHtml = volSection;
  }

  // Find previous sets for each exercise (most recent prior workout containing it)
  const prevSetsMap = {};
  const wDate = w.date;
  const sourceList = allWorkouts.length ? allWorkouts.filter(wk => wk.exercises && wk.exercises.length) : workouts;
  for (const ex of exercises) {
    const exKey = ex.equipment ? `${ex.name}, ${ex.equipment}` : ex.name;
    if (prevSetsMap[exKey]) continue;
    for (let j = sourceList.length - 1; j >= 0; j--) {
      const pw = sourceList[j];
      if (pw.date >= wDate) continue;
      for (const pex of pw.exercises) {
        const pKey = pex.equipment ? `${pex.name}, ${pex.equipment}` : pex.name;
        if (pKey === exKey) {
          prevSetsMap[exKey] = pex.sets;
          break;
        }
      }
      if (prevSetsMap[exKey]) break;
    }
  }

  // Set breakdown with historical comparison
  let intensityHtml = '<div class="wd-section wd-set-breakdown"><div class="wd-section-title">Set Breakdown</div><div class="wd-intensity-grid">';
  for (const ex of exercises) {
    const exKey = ex.equipment ? `${ex.name}, ${ex.equipment}` : ex.name;
    const color = MUSCLE_COLORS[ex.muscleGroup || 'Other'] || '#8892b0';
    const bwDisp = getBodyweightDisplay();
    const bwMult = BW_MULTIPLIER[ex.name];
    const bwOn = isBwVolumeEnabled() && bwMult != null;
    const prevSets = prevSetsMap[exKey];

    // Compute volumes for comparison
    const curExVol = ex.sets.reduce((a, s) => a + effectiveSetWeight(ex.name, s.weight, s.unit) * s.reps, 0);
    let prevExVol = 0;
    if (prevSets && prevSets.length) {
      prevExVol = prevSets.reduce((a, s) => a + effectiveSetWeight(ex.name, s.weight, s.unit) * s.reps, 0);
    }

    // Build previous summary for header
    let prevLabel = '';
    if (prevSets && prevSets.length) {
      const pTop = prevSets.reduce((a, b) => (toDisplayWeight(b.weight, b.unit) > toDisplayWeight(a.weight, a.unit) ? b : a));
      const pdw = toDisplayWeight(pTop.weight, pTop.unit);
      const setsLabel = prevSets.length === 1 ? '1 set' : `${prevSets.length} sets`;
      const topLabel = pdw > 0 ? `heaviest ${pdw}${u}` : 'BW';
      let volDelta = '';
      if (prevExVol > 0) {
        const diff = curExVol - prevExVol;
        const pct = Math.round((diff / prevExVol) * 100);
        if (Math.abs(pct) >= 1) {
          const color = diff > 0 ? 'var(--green)' : 'var(--red)';
          const sign = diff > 0 ? '+' : '';
          volDelta = ` · <span style="color:${color};font-weight:var(--fw-semibold)">${sign}${pct}% volume</span>`;
        } else {
          volDelta = ` · <span style="opacity:.8">≈ volume</span>`;
        }
      }
      prevLabel = `Last time: ${setsLabel} · ${topLabel}${volDelta}`;
    }

    const chips = ex.sets.map((s, si) => {
      const dw = toDisplayWeight(s.weight, s.unit);
      let label;
      if (dw > 0 && bwOn) label = `BW+${dw}${u} × ${s.reps}`;
      else if (dw > 0) label = `${dw}${u} × ${s.reps}`;
      else label = `BW × ${s.reps}`;
      if (s.rpe) label += ` @${s.rpe}`;
      if (s.amrap) label += '+';
      const opacity = s.rpe ? Math.min(0.4 + (s.rpe / 10) * 0.6, 1) : 0.85;

      // Compare to matching previous set (by index). Show weight delta with unit,
      // or reps delta when weight is equal; mark extra sets as "new".
      let delta = '';
      if (prevSets && si < prevSets.length) {
        const ps = prevSets[si];
        const pdw = toDisplayWeight(ps.weight, ps.unit);
        const wDiff = dw - pdw;
        const rDiff = (s.reps || 0) - (ps.reps || 0);
        if (wDiff > 0) delta = `<span class="wd-delta up">+${wDiff}${u}</span>`;
        else if (wDiff < 0) delta = `<span class="wd-delta down">${wDiff}${u}</span>`;
        else if (rDiff > 0) delta = `<span class="wd-delta up">+${rDiff} rep${rDiff === 1 ? '' : 's'}</span>`;
        else if (rDiff < 0) delta = `<span class="wd-delta down">${rDiff} rep${rDiff === -1 ? '' : 's'}</span>`;
      } else if (prevSets && si >= prevSets.length) {
        delta = `<span class="wd-delta up">new</span>`;
      }

      return `<span class="set-chip" style="border-color:${color};opacity:${opacity}"><span class="wd-set-index">Set ${si + 1}</span><span class="wd-set-result">${label}${delta}</span></span>`;
    }).join('');
    intensityHtml += `<div class="wd-intensity-cell">
      <div class="wd-ic-header"><span class="wd-ic-name" style="color:${color}">${escapeHtml(exKey)}</span>${prevLabel ? `<span class="wd-ic-prev">${prevLabel}</span>` : '<span class="wd-ic-prev" style="opacity:.5">First time</span>'}</div>
      <div class="wd-ic-sets">${chips}</div>
    </div>`;
  }
  intensityHtml += '</div></div>';

  // Muscle group summary pills: a recap, so they sit at the bottom, after the sets.
  let muscleSummary = '';
  if (muscles.length) {
    const mgSets = {};
    for (const ex of exercises) {
      const g = ex.muscleGroup || 'Other';
      mgSets[g] = (mgSets[g] || 0) + ex.sets.length;
    }
    muscleSummary = '<div class="wd-section" style="padding:14px 16px;display:flex;flex-wrap:wrap;gap:8px">';
    for (const m of Object.keys(mgSets).sort((a, b) => mgSets[b] - mgSets[a])) {
      const c = MUSCLE_COLORS[m] || '#8892b0';
      const n = mgSets[m];
      const lbl = n === 1 ? '1 set' : `${n} sets`;
      muscleSummary += `<span class="workout-pill" style="background:${c}18;border:1px solid ${c}55;color:${c};padding:4px 10px;font-size:var(--fs-base);font-weight:var(--fw-semibold)">${escapeHtml(m)} <span style="opacity:.7;font-weight:var(--fw-medium)">· ${lbl}</span></span>`;
    }
    muscleSummary += '</div>';
  }

  // Footer with source info (pass null idx to hide detail button inside overlay)
  const footerHtml = `<div class="wd-section"><div class="wd-footer">${_buildWorkoutFooter(w, null)}</div></div>`;

  // Strava push link (only in full detail view)
  const hasLifts = (w.exercises || []).length > 0;
  const pushLinkHtml = w.stravaId && hasLifts
    ? `<div class="wd-section" style="padding:10px 16px;text-align:center"><a href="#" class="strava-push-link" id="strava-push-${idx}" onclick="event.preventDefault();pushWorkoutToStrava(${idx})"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-1px;margin-right:4px"><path d="M16 4h2a2 2 0 012 2v14a2 2 0 01-2 2H6a2 2 0 01-2-2V6a2 2 0 012-2h2"/><rect x="8" y="2" width="8" height="4" rx="1" ry="1"/></svg>Push lifting stats to Strava activity notes</a><span class="sp-status" id="strava-push-status-${idx}"></span></div>`
    : '';

  // Re-parse with AI section for any AI-parsed workout (Strava-attached or manual)
  let reparseHtml = '';
  if (w._aiParsed) {
    reparseHtml = `<div class="wd-section" id="wb-reparse-section" style="padding:14px 16px;text-align:center">
      <button class="btn-outline" id="wb-reparse-btn" onclick="_showReparseUI(${idx})" style="padding:8px 20px">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.8 4.6L18 9l-4.2 1.4L12 15l-1.8-4.6L6 9l4.2-1.4z"/><path d="M19 14l.9 2.3L22 17l-2.1.7L19 20l-.9-2.3L16 17l2.1-.7z"/></svg>
        Re-parse with AI
      </button>
      <div id="wb-reparse-container" style="display:none"></div>
    </div>`;
  }

  const effortHtml = _buildEffortCard(w);
  // Workout content first; the compact session-effort line follows it.
  // Lifting: the sets lead; the heart-rate recording is supporting detail, so it sits after them.
  return heroHtml + chartsRowHtml + intensityHtml + (window.BarbellisticsWorkoutActivity?.section(w) || '') + effortHtml + muscleSummary + footerHtml + pushLinkHtml + reparseHtml;
}

function _buildWDStrava(w, idx) {
  const a = w.stravaData || {};
  const type = w.stravaType || a.sport_type || a.type || 'Workout';

  let heroHtml = '<div class="wd-hero">';
  if (w.distance) heroHtml += `<div class="wd-hero-stat"><div class="wd-hs-val">${(w.distance / 1000).toFixed(2)}</div><div class="wd-hs-lbl">Distance (km)</div></div>`;
  if (w.duration) heroHtml += `<div class="wd-hero-stat"><div class="wd-hs-val">${fmtDuration(w.duration)}</div><div class="wd-hs-lbl">Duration</div></div>`;
  if (a.average_heartrate) heroHtml += `<div class="wd-hero-stat"><div class="wd-hs-val">${Math.round(a.average_heartrate)}</div><div class="wd-hs-lbl">Avg HR</div>${a.max_heartrate ? `<div class="wd-hs-sub">max ${Math.round(a.max_heartrate)}</div>` : ''}</div>`;
  if (a.average_speed) heroHtml += `<div class="wd-hero-stat"><div class="wd-hs-val">${fmtPace(a.average_speed)}</div><div class="wd-hs-lbl">Avg Pace</div></div>`;
  if (a.average_watts) heroHtml += `<div class="wd-hero-stat"><div class="wd-hs-val">${Math.round(a.average_watts)}</div><div class="wd-hs-lbl">Avg Power (W)</div></div>`;
  if (a.calories) heroHtml += `<div class="wd-hero-stat"><div class="wd-hs-val">${Math.round(a.calories)}</div><div class="wd-hs-lbl">Calories</div></div>`;
  if (a.total_elevation_gain) heroHtml += `<div class="wd-hero-stat"><div class="wd-hs-val">${Math.round(a.total_elevation_gain)}</div><div class="wd-hs-lbl">Elevation (m)</div></div>`;
  if (a.suffer_score) heroHtml += `<div class="wd-hero-stat"><div class="wd-hs-val">${a.suffer_score}</div><div class="wd-hs-lbl">Suffer Score</div></div>`;
  heroHtml += _buildEffortHeroStat(w) + '</div>';

  // Activity type badge
  const typeBadge = `<div class="wd-section" style="padding:14px 16px;display:flex;align-items:center;gap:8px">
    <span class="activity-badge ab-cardio" style="font-size:var(--fs-base);padding:4px 12px">${activityIcon(type)} ${escapeHtml(type)}</span>
  </div>`;

  // Reuse Strava body for splits & best efforts
  const stravaBody = _buildStravaBody(w);

  const footerHtml = `<div class="wd-section"><div class="wd-footer">${_buildWorkoutFooter(w, null)}</div></div>`;

  // Whiteboard capture: any Strava activity without lifting data is eligible
  // (we only render this view when hasExercises == false, so we always show it here)
  const whiteboardHtml = w.stravaId != null ? _buildWhiteboardSection(w, idx) : '';

  const effortHtml = _buildEffortCard(w);
  return heroHtml + (window.BarbellisticsWorkoutActivity?.section(w) || '') + typeBadge + `<div class="wd-section">${stravaBody}</div>` + effortHtml + whiteboardHtml + footerHtml;
}

// ─────────────────────────────────────────────────────────────
// LOG WORKOUT: entrypoint for AI-powered workout logging
// - "New workout"   → creates a source='manual' workout
// - "Attach"        → adds AI-parsed lifts to an existing Strava activity
//                     (only eligible if activity has no lifts from any source)
// ─────────────────────────────────────────────────────────────

function _updateLogBtnState() {
  const btn = document.getElementById('log-workout-btn');
  if (!btn) return;
  if (_historyFullyLoaded) {
    btn.disabled = false;
    btn.removeAttribute('title');
    const lbl = btn.querySelector('.log-workout-btn-label');
    if (lbl) lbl.textContent = 'Log workout';
  } else {
    btn.disabled = true;
    btn.title = 'Loading history…';
    const lbl = btn.querySelector('.log-workout-btn-label');
    if (lbl) lbl.textContent = 'Loading…';
  }
}

function _getAttachCandidates() {
  const candidates = [];
  for (const w of allWorkouts) {
    if (!w.stravaId) continue;
    if (w.exercises && w.exercises.length > 0) continue;
    if (w._aiParsed) continue;
    if (w.source !== 'strava') continue;
    candidates.push(w);
  }
  candidates.sort((a, b) => b.date - a.date);
  return candidates;
}

function openLogWorkout() {
  if (_local) return window.BarbellisticsLocalUI.openWorkout();
  if (!_historyFullyLoaded) return;
  if (!isPremium()) { showUpgradePrompt(); return; }

  const candidates = _getAttachCandidates();

  let overlay = document.getElementById('log-overlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'log-overlay';
    overlay.className = 'log-overlay';
    overlay.addEventListener('click', (e) => { if (e.target === overlay) closeLogWorkout(); });
    document.body.appendChild(overlay);
  }

  const attachCount = candidates.length;
  const attachSubtext = attachCount
    ? `Add lifts to an existing workout — ${attachCount} without lifts`
    : 'No existing workouts need lifts right now';

  overlay.innerHTML = `
    <div class="log-sheet" role="dialog" aria-label="Log a workout">
      <div class="log-sheet-head">
        <h2>Log a workout</h2>
        <button class="log-sheet-close" onclick="closeLogWorkout()" aria-label="Close">&times;</button>
      </div>
      <div class="log-sheet-body" id="log-sheet-body">
        <div class="log-chooser">
          <button class="log-choice" onclick="_startNewWorkoutFlow()">
            <div class="log-choice-icon"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg></div>
            <div class="log-choice-text">
              <div class="log-choice-title">New workout</div>
              <div class="log-choice-sub">Create a fresh entry with date, type, and AI parsing</div>
            </div>
            <svg class="log-choice-chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
          </button>
          <button class="log-choice ${attachCount ? '' : 'log-choice-dim'}" onclick="_startAttachFlow()" ${attachCount ? '' : 'disabled'}>
            <div class="log-choice-icon"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10.5V19a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h8.5"/><polyline points="17 3 21 3 21 7"/><line x1="21" y1="3" x2="13" y2="11"/></svg></div>
            <div class="log-choice-text">
              <div class="log-choice-title">Attach to existing</div>
              <div class="log-choice-sub">${escapeHtml(attachSubtext)}</div>
            </div>
            <svg class="log-choice-chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
          </button>
        </div>
      </div>
    </div>
  `;
  overlay.classList.add('open');
  document.body.style.overflow = 'hidden';
}

function closeLogWorkout() {
  if (_local) window.BarbellisticsLocalAI?.cancel();
  const overlay = document.getElementById('log-overlay');
  if (!overlay) return;
  overlay.classList.remove('open');
  document.body.style.overflow = '';
  _wbImages = [];
  // A quick reopen replaces the form before this close animation finishes.
  setTimeout(() => { if (!overlay.classList.contains('open')) overlay.innerHTML = ''; }, 200);
}

// ─── New-workout flow ───
let _newWorkoutDraft = null;

function _startNewWorkoutFlow() {
  _wbImages = [];
  const today = new Date();
  const localISO = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  _newWorkoutDraft = { type: 'weightlifting', date: localISO, duration: '', name: '' };
  _renderNewWorkoutStep();
}

function _renderNewWorkoutStep() {
  const host = document.getElementById('log-sheet-body');
  if (!host) return;
  const d = _newWorkoutDraft;
  const todayISO = new Date().toISOString().slice(0, 10);
  host.innerHTML = `
    <div class="log-back-row">
      <button class="log-back-btn" onclick="openLogWorkout()" aria-label="Back">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
        Back
      </button>
    </div>
    <div class="log-form">
      <div class="log-field">
        <label class="log-field-label">Type</label>
        <div class="log-type-row">
          <button class="log-type-btn ${d.type === 'weightlifting' ? 'active' : ''}" onclick="_setNewWorkoutType('weightlifting')">Lifting</button>
          <button class="log-type-btn ${d.type === 'hiit' ? 'active' : ''}" onclick="_setNewWorkoutType('hiit')">HIIT</button>
          <button class="log-type-btn ${d.type === 'cardio' ? 'active' : ''}" onclick="_setNewWorkoutType('cardio')">Cardio</button>
        </div>
      </div>
      <div class="log-field-row">
        <div class="log-field">
          <label class="log-field-label" for="log-date">Date</label>
          <input type="date" id="log-date" class="log-input" value="${escapeHtml(d.date)}" max="${escapeHtml(todayISO)}" onchange="_newWorkoutDraft.date = this.value">
        </div>
        <div class="log-field">
          <label class="log-field-label" for="log-duration">Duration (min)</label>
          <input type="number" id="log-duration" class="log-input" min="0" inputmode="numeric" placeholder="optional" value="${escapeHtml(d.duration)}" oninput="_newWorkoutDraft.duration = this.value">
        </div>
      </div>
      <div class="log-field">
        <label class="log-field-label" for="log-name">Name (optional)</label>
        <input type="text" id="log-name" class="log-input" maxlength="80" placeholder="e.g. Leg day, Fran, Morning Run" value="${escapeHtml(d.name)}" oninput="_newWorkoutDraft.name = this.value">
      </div>
    </div>
    <div class="log-divider"></div>
    <div id="log-wb-host"></div>
  `;

  const wbHost = document.getElementById('log-wb-host');
  wbHost.innerHTML = _buildWhiteboardSection({}, -1);
  _wbInitSectionHandlers();
  _wbSync();

  const parseBtn = document.getElementById('wb-parse-btn');
  if (parseBtn) parseBtn.setAttribute('onclick', '_parseForNewWorkout()');
}

function _setNewWorkoutType(type) {
  _newWorkoutDraft.type = type;
  _renderNewWorkoutStep();
}

async function _parseForNewWorkout() {
  await _parseWhiteboard(-1);
  const saveBtn = document.querySelector('#wb-results .wb-save-actions .btn-accent');
  if (saveBtn) {
    saveBtn.setAttribute('onclick', '_saveNewWorkout()');
    saveBtn.textContent = 'Save Workout';
  }
}

async function _saveNewWorkout() {
  const exercises = _collectWbExercises();
  if (!exercises.length) { _wbShowError('Add at least one exercise before saving.'); return; }
  const d = _newWorkoutDraft;
  if (!d || !d.date) { _wbShowError('Pick a date first.'); return; }

  const saveBtn = document.querySelector('#wb-results .wb-save-actions .btn-accent');
  if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = 'Saving…'; }

  try {
    const date = new Date(d.date + 'T12:00:00');
    const durationSec = d.duration ? Math.max(0, parseInt(d.duration, 10) * 60) : null;
    const sourceId = (crypto.randomUUID ? crypto.randomUUID() : 'manual-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8));
    const name = d.name?.trim() || _defaultManualName(d.type, date);
    const comments = document.getElementById('wb-comments')?.value?.trim() || '';
    const mw = {
      _sourceId: sourceId,
      source: 'manual',
      date,
      name,
      dayName: name,
      program: null,
      week: null, dayInWeek: null,
      workoutType: d.type,
      duration: durationSec,
      exercises,
      warmupSets: [],
      note: comments || null,
      _aiParsed: true,
      _aiComments: comments,
    };

    await syncWorkoutsToCloud('manual', [mw]);
    manualWorkouts = [...manualWorkouts, mw];
    buildAllWorkouts();
    showDashboard();
    closeLogWorkout();
  } catch (err) {
    console.error('Save new workout failed:', err);
    _wbShowError('Could not save. ' + (err?.message || 'Please try again.'));
    if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = 'Save Workout'; }
  }
}

function _defaultManualName(type, date) {
  const weekday = date.toLocaleDateString('en-US', { weekday: 'long' });
  const map = { weightlifting: 'Lifting', hiit: 'HIIT', cardio: 'Cardio' };
  return `${weekday} ${map[type] || 'Workout'}`;
}

// ─── Attach-to-existing flow ───
function _startAttachFlow() {
  const host = document.getElementById('log-sheet-body');
  if (!host) return;
  const candidates = _getAttachCandidates();
  if (!candidates.length) {
    host.innerHTML = `<div class="log-empty">Nothing to attach to — all Strava activities already have lifting data.</div>`;
    return;
  }
  const rowsHtml = candidates.map(w => {
    const dayStr = w.date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    const type = w.stravaType || 'Workout';
    const dur = w.duration ? fmtDuration(w.duration) : '';
    const name = escapeHtml(w.name || w.dayName || type);
    return `
      <button class="log-attach-row" onclick="_attachToWorkout(${w.stravaId})">
        <div class="log-attach-main">
          <div class="log-attach-name">${name}</div>
          <div class="log-attach-meta">${escapeHtml(dayStr)} · ${escapeHtml(type)}${dur ? ' · ' + escapeHtml(dur) : ''}</div>
        </div>
        <svg class="log-choice-chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
      </button>`;
  }).join('');
  host.innerHTML = `
    <div class="log-back-row">
      <button class="log-back-btn" onclick="openLogWorkout()" aria-label="Back">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
        Back
      </button>
    </div>
    <div class="log-attach-list">${rowsHtml}</div>
  `;
}

function _attachToWorkout(stravaId) {
  const idx = _wlFiltered.findIndex(w => w.stravaId === stravaId);
  closeLogWorkout();
  if (idx >= 0) {
    openWorkoutDetail(idx);
    requestAnimationFrame(() => {
      const el = document.getElementById('wb-capture');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }
}

// ─────────────────────────────────────────────────────────────
// WHITEBOARD CAPTURE: AI-powered exercise extraction for HIIT/CrossFit
// Supports raw text, multiple images, clipboard paste, drag/drop.
// ─────────────────────────────────────────────────────────────

const WB_MAX_IMAGES = 4;
const WB_MAX_FILE_BYTES = 10 * 1024 * 1024; // client-side guard pre-resize
let _wbImages = []; // array of base64 strings (no data URL prefix)
let _wbPasteHandlerBound = false;

// Map backend error codes to user-friendly messages
const WB_ERROR_MESSAGES = {
  unauthorized: 'Your session expired. Please refresh the page and try again.',
  no_input: 'Add a photo or describe your workout to parse.',
  too_many_images: `You can upload up to ${WB_MAX_IMAGES} photos at once.`,
  image_too_large: 'One of your photos is too large. Try a smaller image (max 5MB).',
  bad_image: "The AI couldn't read that image. Try a clearer, better-lit photo.",
  bad_request: 'Something in your request was invalid. Please try again.',
  not_configured: 'AI parsing is temporarily unavailable. Please contact support.',
  rate_limited: 'The AI is busy right now. Please try again in a few seconds.',
  ai_timeout: 'The AI took too long. Try a shorter description or fewer photos.',
  ai_unreachable: "Couldn't reach the AI service. Check your connection and try again.",
  ai_error: 'AI parsing failed. Please try again.',
  ai_bad_response: 'The AI returned an unexpected response. Please try again.',
  internal_error: 'Something went wrong. Please try again.',
};

function _buildWhiteboardSection(w, idx) {
  if (_local) return ''; // Offline manual entry has its own form.
  const proBadge = !isPremium() ? '<span class="wb-pro-badge">PRO</span>' : '';
  return `
    <div class="wd-section wb-capture" id="wb-capture">
      <div class="wb-head">
        <h3>Add Lifting to this Workout ${proBadge}</h3>
        <p class="wb-sub">Snap a photo, paste text, or both — AI parses it into structured sets and reps.</p>
      </div>

      <div class="wb-dropzone" id="wb-dropzone" tabindex="0" aria-label="Drop or paste workout photo">
        <div class="wb-dropzone-inner" id="wb-dropzone-empty">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
          <div class="wb-dropzone-title">Drop, paste, or tap to add photo</div>
          <div class="wb-dropzone-hint">Up to ${WB_MAX_IMAGES} photos · JPG, PNG, WebP</div>
          <input type="file" accept="image/*" capture="environment" id="wb-file-input" class="wb-file-input" multiple
            onchange="_handleWbFiles(this.files); this.value='';">
        </div>
        <div class="wb-thumbs" id="wb-thumbs"></div>
      </div>

      <label class="wb-label" for="wb-comments">Notes (optional if photo is clear)</label>
      <textarea id="wb-comments" class="wb-comments" rows="3"
        placeholder="Describe what you did — as raw as you like.\ne.g. '21-15-9 thrusters @ 95lb and pullups, scaled to ring rows. 4 rounds, finished in 8:42.'"></textarea>

      <div class="wb-actions">
        <button class="btn-accent wb-parse-btn" id="wb-parse-btn" onclick="_parseWhiteboard(${idx})" disabled>
          <span class="wb-btn-label">Parse with AI</span>
          <span class="wb-spinner" aria-hidden="true"></span>
        </button>
        <span class="wb-status" id="wb-status" aria-live="polite"></span>
      </div>

      <div id="wb-error" class="wb-error" role="alert" style="display:none"></div>
      <div id="wb-results" class="wb-results" style="display:none"></div>
    </div>`;
}

function _wbSync() {
  const hasImages = _wbImages.length > 0;
  const hasText = (document.getElementById('wb-comments')?.value || '').trim().length > 0;
  const btn = document.getElementById('wb-parse-btn');
  if (btn) btn.disabled = !hasImages && !hasText;

  // Toggle empty dropzone state
  const empty = document.getElementById('wb-dropzone-empty');
  const dz = document.getElementById('wb-dropzone');
  if (empty) empty.style.display = hasImages ? 'none' : 'flex';
  if (dz) dz.classList.toggle('wb-has-thumbs', hasImages);

  _renderWbThumbs();
}

function _renderWbThumbs() {
  const host = document.getElementById('wb-thumbs');
  if (!host) return;
  if (!_wbImages.length) { host.innerHTML = ''; return; }
  host.innerHTML = _wbImages.map((b64, i) =>
    `<div class="wb-thumb">
       <img src="data:image/jpeg;base64,${b64}" alt="Photo ${i + 1}">
       <button class="wb-thumb-remove" onclick="_removeWbImage(${i})" aria-label="Remove photo ${i + 1}">&times;</button>
     </div>`
  ).join('') + (
    _wbImages.length < WB_MAX_IMAGES
      ? `<button class="wb-thumb-add" onclick="document.getElementById('wb-file-input').click()" aria-label="Add another photo">
           <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
         </button>`
      : ''
  );
}

async function _handleWbFiles(fileList) {
  if (!fileList || !fileList.length) return;
  const errEl = document.getElementById('wb-error');
  const files = Array.from(fileList);
  const slotsLeft = WB_MAX_IMAGES - _wbImages.length;
  if (slotsLeft <= 0) {
    _wbShowError(`Maximum ${WB_MAX_IMAGES} photos. Remove one to add another.`);
    return;
  }
  const toProcess = files.slice(0, slotsLeft);
  if (errEl) errEl.style.display = 'none';

  for (const file of toProcess) {
    if (!file.type || !file.type.startsWith('image/')) {
      _wbShowError(`"${file.name || 'File'}" is not an image.`);
      continue;
    }
    if (file.size > WB_MAX_FILE_BYTES) {
      _wbShowError(`"${file.name || 'File'}" is too large (max 10MB).`);
      continue;
    }
    try {
      const resized = await _resizeImage(file, 1400);
      _wbImages.push(resized.split(',')[1]);
    } catch (err) {
      console.error('Image processing failed:', err);
      _wbShowError("Couldn't read that image. Try a different file.");
    }
  }
  _wbSync();
}

function _removeWbImage(i) {
  _wbImages.splice(i, 1);
  _wbSync();
}

function _wbShowError(msg) {
  const el = document.getElementById('wb-error');
  if (!el) return;
  el.textContent = msg;
  el.style.display = 'block';
}

function _wbClearError() {
  const el = document.getElementById('wb-error');
  if (el) { el.style.display = 'none'; el.textContent = ''; }
}

function _resizeImage(file, maxDim) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read failed'));
    reader.onload = (e) => {
      const img = new Image();
      img.onerror = () => reject(new Error('decode failed'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let w = img.width, h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w > h) { h = Math.round(h * maxDim / w); w = maxDim; }
          else { w = Math.round(w * maxDim / h); h = maxDim; }
        }
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

async function _parseWhiteboard(idx) {
  if (!isPremium()) {
    showUpgradePrompt();
    return;
  }

  const comments = document.getElementById('wb-comments')?.value?.trim() || '';
  if (!_wbImages.length && !comments) return;

  const btn = document.getElementById('wb-parse-btn');
  const statusEl = document.getElementById('wb-status');
  const resultsEl = document.getElementById('wb-results');
  const labelEl = btn?.querySelector('.wb-btn-label');
  btn.classList.add('wb-loading');
  btn.disabled = true;
  if (labelEl) labelEl.textContent = _wbImages.length > 1 ? 'Analyzing photos' : _wbImages.length ? 'Analyzing photo' : 'Parsing';
  if (statusEl) statusEl.textContent = 'This usually takes ~5–15 seconds';
  _wbClearError();
  if (resultsEl) resultsEl.style.display = 'none';

  const abortCtrl = new AbortController();
  const abortTimer = setTimeout(() => abortCtrl.abort(), 45000);
  // Hard watchdog: if the finally block never runs (e.g. getSession hangs,
  // network stack is wedged), force-reset the button after 60s so the UI
  // doesn't sit on "Parsing" forever.
  const watchdog = setTimeout(() => {
    console.error('[parse-whiteboard] watchdog fired — forcing UI reset');
    const lb = document.getElementById('wb-parse-btn');
    if (lb) {
      lb.classList.remove('wb-loading');
      lb.disabled = false;
      const l = lb.querySelector('.wb-btn-label');
      if (l) l.textContent = 'Parse with AI';
    }
    _wbShowError('Parsing took longer than expected and was aborted. Check your connection and try again.');
    try { abortCtrl.abort(); } catch {}
  }, 60000);
  console.log('[parse-whiteboard] start', { textLen: comments.length, imgs: _wbImages.length });

  try {
    console.log('[parse-whiteboard] getSession…');
    // Race getSession against a 3s timeout — the Supabase auth lock can wedge
    // (multi-tab coordination, iOS Safari quirks), hanging forever. On timeout,
    // fall back to the cached _sbSession which is kept fresh via the onAuthStateChange listener.
    const freshSession = await Promise.race([
      _sbClient.auth.getSession().then(r => r?.data?.session || null).catch(() => null),
      new Promise(resolve => setTimeout(() => {
        console.warn('[parse-whiteboard] getSession timed out — using cached _sbSession');
        resolve(_sbSession || null);
      }, 3000)),
    ]);
    if (!freshSession?.access_token) throw { code: 'unauthorized' };
    console.log('[parse-whiteboard] got session, sending fetch');

    const body = { comments, unit: _prefs.unit || 'lb' };
    if (_wbImages.length === 1) body.image = _wbImages[0];
    if (_wbImages.length > 1) body.images = _wbImages.map(data => ({ data }));

    const resp = await fetch(SUPABASE_URL + '/functions/v1/parse-whiteboard', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + freshSession.access_token,
        apikey: SUPABASE_ANON_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: abortCtrl.signal,
    });
    console.log('[parse-whiteboard] response', resp.status);

    if (!resp.ok) {
      const err = await resp.json().catch(() => ({}));
      throw { code: err.error || 'ai_error', message: err.message, status: resp.status };
    }

    const data = await resp.json();
    if (!data.exercises || !data.exercises.length) {
      _wbShowError(
        (data.rawText ? `${data.rawText} ` : '') +
        'No exercises detected. Try a clearer photo or add more detail in notes.'
      );
      return;
    }

    // Enrich with muscle groups + fill schema
    for (const ex of data.exercises) {
      const mg = getMuscleGroup(ex.name, ex.equipment);
      ex.muscleGroup = mg.primary;
      ex.secondaryMuscleGroups = mg.secondaryGroups;
      if (!ex.sets) ex.sets = [];
      ex.warmupSets = [];
      ex.targetSets = [];
      ex.note = null;
      for (const s of ex.sets) {
        s.weight = s.weight || 0;
        s.reps = s.reps || 0;
        s.unit = s.unit || _prefs.unit || 'lb';
        s.rpe = s.rpe || null;
        s.amrap = s.amrap || false;
      }
    }

    _renderWbResults(data, idx);
  } catch (err) {
    console.error('[parse-whiteboard] error', err);
    if (err && err.name === 'AbortError') {
      _wbShowError('Parsing took too long. Try fewer photos or a shorter description.');
    } else if (err && err.code) {
      const msg = err.message || WB_ERROR_MESSAGES[err.code] || 'Parsing failed. Please try again.';
      _wbShowError(msg);
    } else if (err && err.message && /failed to fetch/i.test(err.message)) {
      _wbShowError('Network error — the AI service could not be reached. Check your connection or try again.');
    } else {
      _wbShowError((err && err.message) || 'Parsing failed. Please try again.');
    }
  } finally {
    clearTimeout(abortTimer);
    clearTimeout(watchdog);
    const liveBtn = document.getElementById('wb-parse-btn') || btn;
    if (liveBtn) {
      liveBtn.classList.remove('wb-loading');
      liveBtn.disabled = false;
      const l = liveBtn.querySelector('.wb-btn-label');
      if (l) l.textContent = 'Parse with AI';
    }
    const liveStatus = document.getElementById('wb-status');
    if (liveStatus) liveStatus.textContent = '';
  }
}

function _renderWbResults(data, idx) {
  const el = document.getElementById('wb-results');
  if (!el) return;

  const confBadge = data.confidence === 'low'
    ? '<span class="wb-conf wb-conf-low" title="AI was unsure — please double-check">Low confidence</span>'
    : data.confidence === 'medium'
    ? '<span class="wb-conf wb-conf-med" title="Some details may need review">Review</span>'
    : '';

  const rawTextHtml = data.rawText
    ? `<div class="wb-raw-text">
         <div class="wb-raw-head"><strong>AI read</strong>${confBadge}</div>
         <div>${escapeHtml(data.rawText)}</div>
       </div>`
    : '';

  let tableHtml = `<table class="wb-exercise-table">
    <thead><tr><th>Exercise</th><th>Sets</th><th>Reps</th><th>Weight</th><th></th></tr></thead><tbody>`;

  data.exercises.forEach((ex, i) => {
    const totalSets = ex.sets.length;
    const reps = ex.sets.length ? ex.sets[0].reps : 0;
    const weight = ex.sets.length ? ex.sets[0].weight : 0;
    const unit = ex.sets.length ? ex.sets[0].unit : (_prefs.unit || 'lb');
    tableHtml += `<tr data-wb-idx="${i}">
      <td><input class="wb-input wb-name" value="${escapeHtml(ex.name)}" data-field="name"></td>
      <td><input class="wb-input wb-num" type="number" inputmode="numeric" value="${totalSets}" data-field="sets" min="1"></td>
      <td><input class="wb-input wb-num" type="number" inputmode="numeric" value="${reps}" data-field="reps" min="0"></td>
      <td><input class="wb-input wb-num" type="number" inputmode="decimal" value="${weight}" data-field="weight" min="0"> ${escapeHtml(unit)}</td>
      <td><button class="wb-remove-ex" onclick="this.closest('tr').remove()" title="Remove">&times;</button></td>
    </tr>`;
  });

  tableHtml += '</tbody></table>';

  const hevyBtn = _creds.hevy?.connected
    ? `<button class="btn-outline wb-hevy-btn" onclick="_pushWbToHevy(${idx})">Push to Hevy</button>`
    : '';

  el.innerHTML = rawTextHtml + tableHtml +
    `<div class="wb-save-actions">
      <button class="btn-accent" onclick="_saveWbExercises(${idx})">Save Exercises</button>
      ${hevyBtn}
    </div>`;
  el.style.display = 'block';
  el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function _collectWbExercises() {
  const rows = document.querySelectorAll('#wb-results .wb-exercise-table tbody tr');
  const exercises = [];
  for (const row of rows) {
    const name = row.querySelector('[data-field="name"]').value.trim();
    if (!name) continue;
    const numSets = parseInt(row.querySelector('[data-field="sets"]').value) || 1;
    const reps = parseInt(row.querySelector('[data-field="reps"]').value) || 0;
    const weight = parseFloat(row.querySelector('[data-field="weight"]').value) || 0;
    const unit = _prefs.unit || 'lb';
    const mg = getMuscleGroup(name, null);
    const sets = [];
    for (let i = 0; i < numSets; i++) {
      sets.push({ reps, weight, unit, rpe: null, amrap: false });
    }
    exercises.push({
      name,
      equipment: null,
      muscleGroup: mg.primary,
      secondaryMuscleGroups: mg.secondaryGroups,
      sets,
      warmupSets: [],
      targetSets: [],
      note: null,
    });
  }
  return exercises;
}

async function _saveWbExercises(idx) {
  const exercises = _collectWbExercises();
  if (!exercises.length) return;

  const w = _wlFiltered[idx];
  if (!w) return;

  const saveBtn = document.querySelector('.wb-save-actions .btn-accent');
  if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = 'Saving...'; }
  const comments = document.getElementById('wb-comments')?.value?.trim() || '';

  console.log('[save-wb] start', { idx, source: w.source, stravaId: w.stravaId, _sourceId: w._sourceId, exCount: exercises.length });

  try {
    if (w.source === 'manual' && w._sourceId) {
      const mw = manualWorkouts.find(m => m._sourceId === w._sourceId);
      if (!mw) throw new Error('Could not find the manual workout to update.');
      mw.exercises = exercises;
      mw._aiParsed = true;
      mw._aiComments = comments;
      console.log('[save-wb] upserting manual', mw._sourceId);
      await syncWorkoutsToCloud('manual', [mw]);
    } else if (w.stravaId) {
      const sa = stravaActivities.find(a => (a.id || a.stravaId) === w.stravaId);
      if (!sa) throw new Error(`Strava activity ${w.stravaId} not loaded — reload and try again.`);
      sa.exercises = exercises;
      sa._aiParsed = true;
      sa._aiComments = comments;
      console.log('[save-wb] upserting strava', { id: sa.id, stravaId: sa.stravaId });
      await syncWorkoutsToCloud('strava', [sa]);
    } else {
      throw new Error('Cannot save — workout is missing a target ID.');
    }
    console.log('[save-wb] upsert OK');
  } catch (err) {
    console.error('[save-wb] failed', err);
    if (saveBtn) { saveBtn.textContent = 'Save failed'; saveBtn.disabled = false; }
    const errEl = document.getElementById('wb-error');
    if (errEl) {
      errEl.textContent = err.message || 'Save failed. Please try again.';
      errEl.style.display = 'block';
    }
    return;
  }

  // Reset the button before re-rendering, in case the overlay re-open fails.
  if (saveBtn) { saveBtn.textContent = 'Saved ✓'; saveBtn.disabled = true; }

  // Rebuild merged workouts and refresh UI
  buildAllWorkouts();
  showDashboard();
  // Re-open the detail overlay for this workout (now with exercises)
  const newIdx = _wlFiltered.findIndex(ww =>
    (w.stravaId && ww.stravaId === w.stravaId) ||
    (w._sourceId && ww._sourceId === w._sourceId)
  );
  if (newIdx >= 0) openWorkoutDetail(newIdx);
}

async function _pushWbToHevy(idx) {
  const exercises = _collectWbExercises();
  if (!exercises.length) return;

  const w = _wlFiltered[idx];
  if (!w) return;

  const btn = document.querySelector('.wb-hevy-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Pushing...'; }

  try {
    // Convert to Hevy API format
    const hevyExercises = exercises.map(ex => ({
      title: ex.name + (ex.equipment ? ` (${ex.equipment})` : ''),
      sets: ex.sets.map(s => ({
        set_type: 'normal',
        weight_kg: s.unit === 'kg' ? s.weight : Math.round(s.weight * 0.453592 * 100) / 100,
        reps: s.reps,
        rpe: s.rpe,
      })),
    }));

    const startTime = w.date instanceof Date ? w.date.toISOString() : w.date;
    const endTime = w.duration
      ? new Date(new Date(startTime).getTime() + w.duration * 1000).toISOString()
      : startTime;

    const hevyPayload = {
      title: w.dayName || w.name || 'CrossFit WOD',
      start_time: startTime,
      end_time: endTime,
      exercises: hevyExercises,
    };

    const resp = await fetch(SUPABASE_URL + '/functions/v1/proxy-api', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + _sbSession.access_token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ service: 'hevy', endpoint: '/workouts', method: 'POST', body: hevyPayload }),
    });

    if (!resp.ok) {
      const err = await resp.json().catch(() => ({}));
      throw new Error(err.error || `Hevy push failed (${resp.status})`);
    }

    if (btn) { btn.textContent = 'Pushed!'; btn.style.color = 'var(--green)'; }
  } catch (err) {
    if (btn) { btn.textContent = 'Push failed'; btn.style.color = 'var(--red)'; btn.disabled = false; }
    console.error('Hevy push error:', err);
  }
}

function _showReparseUI(idx) {
  const container = document.getElementById('wb-reparse-container');
  const btn = document.getElementById('wb-reparse-btn');
  if (!container) return;
  btn.style.display = 'none';
  _wbImages = []; // reset photo state for fresh parse
  const w = _wlFiltered[idx];
  container.innerHTML = _buildWhiteboardSection(w, idx);
  container.style.display = 'block';
  _wbInitSectionHandlers();
}

// Enable parse button + auto-grow textarea as user types
document.addEventListener('input', (e) => {
  if (e.target.id === 'wb-comments') {
    _wbClearError();
    _wbSync();
    // Auto-grow up to 6 rows
    const ta = e.target;
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight, 220) + 'px';
  }
});

// Attach drag/drop + paste handlers to the current whiteboard section.
// Called after the section is inserted into the DOM.
function _wbInitSectionHandlers() {
  const dz = document.getElementById('wb-dropzone');
  if (dz && !dz.dataset.wbHandlers) {
    dz.dataset.wbHandlers = '1';
    ['dragenter', 'dragover'].forEach(evt => {
      dz.addEventListener(evt, (e) => {
        e.preventDefault(); e.stopPropagation();
        dz.classList.add('wb-dragging');
      });
    });
    ['dragleave', 'drop'].forEach(evt => {
      dz.addEventListener(evt, (e) => {
        e.preventDefault(); e.stopPropagation();
        dz.classList.remove('wb-dragging');
      });
    });
    dz.addEventListener('drop', (e) => {
      const files = e.dataTransfer?.files;
      if (files && files.length) _handleWbFiles(files);
    });
    // Keyboard-accessible: Enter/Space opens file picker
    dz.addEventListener('keydown', (e) => {
      if (e.target === dz && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        document.getElementById('wb-file-input')?.click();
      }
    });
    // Click the empty state to open picker (not when clicking thumbs)
    const empty = document.getElementById('wb-dropzone-empty');
    if (empty) {
      empty.addEventListener('click', (e) => {
        if (e.target.closest('input,button')) return;
        document.getElementById('wb-file-input')?.click();
      });
    }
  }

  // Global paste handler: only active while wb-capture is in DOM
  if (!_wbPasteHandlerBound) {
    _wbPasteHandlerBound = true;
    document.addEventListener('paste', (e) => {
      const section = document.getElementById('wb-capture');
      if (!section || !document.body.contains(section)) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      const files = [];
      for (const it of items) {
        if (it.kind === 'file' && it.type.startsWith('image/')) {
          const f = it.getAsFile();
          if (f) files.push(f);
        }
      }
      if (files.length) {
        e.preventDefault();
        _handleWbFiles(files);
      }
    });
  }
}

function _renderWDRadar(w) {
  const canvas = document.getElementById('wd-radar-canvas');
  if (!canvas) return;

  // Destroy existing chart
  if (_wdRadarChart) { _wdRadarChart.destroy(); _wdRadarChart = null; }

  const exercises = w.exercises || [];
  const ALL_GROUPS = ['Chest', 'Back', 'Legs', 'Shoulders', 'Arms', 'Core'];

  // Compute sets and volume per muscle group (with secondary muscle contribution)
  const mgSets = {};
  const mgVol = {};
  for (const ex of exercises) {
    const g = ex.muscleGroup || 'Other';
    const vol = ex.sets.reduce((a, s) => a + effectiveSetWeight(ex.name, s.weight, s.unit) * s.reps, 0);
    if (ALL_GROUPS.includes(g)) {
      mgSets[g] = (mgSets[g] || 0) + ex.sets.length;
      mgVol[g] = (mgVol[g] || 0) + vol;
    }
    for (const sg of (ex.secondaryMuscleGroups || [])) {
      if (ALL_GROUPS.includes(sg)) {
        mgSets[sg] = (mgSets[sg] || 0) + ex.sets.length * SECONDARY_WEIGHT;
        mgVol[sg] = (mgVol[sg] || 0) + vol * SECONDARY_WEIGHT;
      }
    }
  }

  // Only use groups that appear in this workout (min 3 for radar to look good)
  const usedGroups = ALL_GROUPS.filter(g => mgSets[g] > 0);
  if (usedGroups.length < 3) return;

  const maxSets = Math.max(...usedGroups.map(g => mgSets[g] || 0), 1);
  const maxVolN = Math.max(...usedGroups.map(g => mgVol[g] || 0), 1);

  // Normalize to 0-100
  const setsData = usedGroups.map(g => ((mgSets[g] || 0) / maxSets * 100).toFixed(1));
  const volData = usedGroups.map(g => ((mgVol[g] || 0) / maxVolN * 100).toFixed(1));

  _wdRadarChart = new Chart(canvas, {
    type: 'radar',
    data: {
      labels: usedGroups,
      datasets: [
        {
          label: 'Sets',
          data: setsData,
          backgroundColor: cv('--accent') + '33',
          borderColor: cv('--accent'),
          borderWidth: 2,
          pointBackgroundColor: cv('--accent'),
          pointRadius: 4,
          pointHoverRadius: 6,
        },
        {
          label: 'Volume',
          data: volData,
          backgroundColor: cv('--blue') + '22',
          borderColor: cv('--blue'),
          borderWidth: 2,
          pointBackgroundColor: cv('--blue'),
          pointRadius: 3,
          pointHoverRadius: 5,
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      plugins: {
        legend: { display: true, position: 'bottom', labels: { color: cv('--muted'), font: { size: 11 }, padding: 10, usePointStyle: true, pointStyle: 'circle' } },
        tooltip: {
          callbacks: {
            label: ctx => {
              const g = usedGroups[ctx.dataIndex];
              if (ctx.datasetIndex === 0) return ` Sets: ${mgSets[g] || 0}`;
              return ` Volume: ${fmtNum(Math.round(mgVol[g] || 0))} ${dispUnit()}`;
            }
          }
        }
      },
      scales: {
        r: {
          beginAtZero: true,
          max: 100,
          ticks: { display: false, stepSize: 25 },
          grid: { color: cv('--border') },
          angleLines: { color: cv('--border') },
          pointLabels: { color: cv('--text'), font: { size: 12, weight: '600' } }
        }
      }
    }
  });
}

// ─────────────────────────────────────────────────────────────
// RENDER — SETS PER MUSCLE GROUP PER WEEK
// ─────────────────────────────────────────────────────────────
function renderSetsPerMuscleChart(fw) {
  const mgSet = new Set();
  for (const w of fw) for (const e of (w.exercises||[])) { if (e.muscleGroup) mgSet.add(e.muscleGroup); for (const sg of (e.secondaryMuscleGroups||[])) mgSet.add(sg); }
  const muscleGroups = [...mgSet];
  const monthly = isMonthlyMode(fw);
  const { start, end } = getPeriodBounds(fw);
  const onHover = (e, els) => { e.native.target.style.cursor = els.length ? 'pointer' : 'default'; };

  if (monthly) {
    const monthKeys = generateMonthKeys(start, end);
    const mSets = {};
    for (const w of fw) {
      const mk = localMonthStr(w.date);
      if (!mSets[mk]) mSets[mk] = {};
      for (const ex of (w.exercises||[])) {
        const g = ex.muscleGroup;
        if (g) { mSets[mk][g] = (mSets[mk][g] || 0) + ex.sets.length; }
        for (const sg of (ex.secondaryMuscleGroups||[])) {
          mSets[mk][sg] = (mSets[mk][sg] || 0) + ex.sets.length * SECONDARY_WEIGHT;
        }
      }
    }
    upsertChart('setsPerMuscle', {
      type: 'bar',
      data: {
        labels: monthKeys.map(fmtMonthLabel),
        datasets: muscleGroups.map(g => ({
          label: g, data: monthKeys.map(mk => +(mSets[mk]?.[g] || 0).toFixed(1)),
          backgroundColor: MUSCLE_COLORS[g] || '#8892b0', borderRadius: 2,
        }))
      },
      options: {
        responsive: true, maintainAspectRatio: false, onHover,
        plugins: {
          legend: { display: true, position: 'bottom', labels: { color: cv('--muted'), font: { size: 11 }, padding: 10, usePointStyle: true, pointStyle: 'circle' } },
          tooltip: { callbacks: { label: ctx => ` ${ctx.dataset.label}: ${ctx.raw} set${ctx.raw !== 1 ? 's' : ''}` } }
        },
        scales: {
          x: { stacked: true, grid: { color: cv('--chart-grid') }, ticks: { color: cv('--muted'), maxTicksLimit: 16, font: { size: 10 } } },
          y: { stacked: true, grid: { color: cv('--chart-grid') }, ticks: { color: cv('--muted'), stepSize: 1, precision: 0 } }
        }
      }
    });
  } else {
    const weekKeys = generateWeekKeys(start, end);
    const weekMuscleSets = {};
    for (const w of fw) {
      const wk = getWeekKey(w.date);
      if (!weekMuscleSets[wk]) weekMuscleSets[wk] = {};
      for (const ex of (w.exercises||[])) {
        const g = ex.muscleGroup;
        if (g) { weekMuscleSets[wk][g] = (weekMuscleSets[wk][g] || 0) + ex.sets.length; }
        for (const sg of (ex.secondaryMuscleGroups||[])) {
          weekMuscleSets[wk][sg] = (weekMuscleSets[wk][sg] || 0) + ex.sets.length * SECONDARY_WEIGHT;
        }
      }
    }
    upsertChart('setsPerMuscle', {
      type: 'bar',
      data: {
        labels: weekKeys.map(k => k.slice(5)),
        datasets: muscleGroups.map(g => ({
          label: g, data: weekKeys.map(wk => +(weekMuscleSets[wk]?.[g] || 0).toFixed(1)),
          backgroundColor: MUSCLE_COLORS[g] || '#8892b0', borderRadius: 2,
        }))
      },
      options: {
        responsive: true, maintainAspectRatio: false, onHover,
        plugins: {
          legend: { display: true, position: 'bottom', labels: { color: cv('--muted'), font: { size: 11 }, padding: 10, usePointStyle: true, pointStyle: 'circle' } },
          tooltip: { callbacks: { label: ctx => ` ${ctx.dataset.label}: ${ctx.raw} set${ctx.raw !== 1 ? 's' : ''}` } }
        },
        scales: {
          x: { stacked: true, grid: { color: cv('--chart-grid') }, ticks: { color: cv('--muted'), maxTicksLimit: 12, font: { size: 10 } } },
          y: { stacked: true, grid: { color: cv('--chart-grid') }, ticks: { color: cv('--muted'), stepSize: 1, precision: 0 } }
        }
      }
    });
  }
}

// ─────────────────────────────────────────────────────────────
// TAB SWITCHING
// ─────────────────────────────────────────────────────────────
function gotoWorkout(dateStr) {
  switchTab('workouts');
  requestAnimationFrame(() => {
    const targetIdx = _wlFiltered.findIndex(w => localDateStr(workoutDisplayDate(w)) === dateStr);
    if (targetIdx === -1) return;
    openWorkoutDetail(targetIdx);
  });
}

function gotoStrengthProgress(exKey, metric = 'weight') {
  switchTab('progress');
  if (_comboExercises.some(e => e.key === exKey)) selectExercise(exKey);
  const metricSel = document.getElementById('progress-metric');
  if (metricSel && (!_local || !_lastProgressRepBased)) metricSel.value = metric;
  renderProgressChart();
  // Scroll chart into view
  document.getElementById('progressChart')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function _highlightWorkoutItems(matchDates) {
  let first = null;
  document.querySelectorAll('#workouts-list .workout-item').forEach(el => {
    if (matchDates.has(el.dataset.date)) {
      el.style.outline = '2px solid var(--accent)';
      el.style.outlineOffset = '2px';
      if (!first) first = el;
    }
  });
  if (first) {
    const reducedMotion = _local && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    first.scrollIntoView({ behavior: reducedMotion ? 'instant' : 'smooth', block: 'center' });
  }
  setTimeout(() => {
    document.querySelectorAll('#workouts-list .workout-item').forEach(el => { el.style.outline = ''; el.style.outlineOffset = ''; });
  }, 2000);
}

function gotoWeek(weekKey) {
  switchTab('workouts');
  requestAnimationFrame(() => {
    const matchDates = new Set(
      _workoutsListFW.filter(w => getWeekKey(w.date) === weekKey).map(w => localDateStr(workoutDisplayDate(w)))
    );
    _highlightWorkoutItems(matchDates);
  });
}

function gotoMonth(monthStr) {
  switchTab('workouts');
  requestAnimationFrame(() => {
    const matchDates = new Set(
      _workoutsListFW.filter(w => localMonthStr(w.date) === monthStr).map(w => localDateStr(workoutDisplayDate(w)))
    );
    _highlightWorkoutItems(matchDates);
  });
}

const _validTabs = new Set(['overview','progress','prs','volume','cardio','crossfit','endurance','comparison','standards','workouts','clients','settings']);
const _premiumTabs = new Set(['progress','cardio','crossfit','endurance','comparison','standards']);

let _prevTab = 'overview';
let _proTeaserTimer = null;

const _proTeaserCopy = {
  progress:   { title: 'Track your strength<br>over time',       desc: 'See estimated and true 1RM trends, compare lifts, and spot plateaus before they stall your progress.' },
  cardio:     { title: 'Balance your<br>training week',           desc: 'See strength, CrossFit/HIIT and endurance together, with session counts and recorded training time.' },
  crossfit:   { title: 'Understand your<br>conditioning',         desc: 'Track CrossFit and HIIT frequency, duration, heart rate and effort trends.' },
  endurance:  { title: 'Follow your<br>endurance progress',        desc: 'Track distance, moving time, elevation and running pace alongside your strength work.' },
  standards:  { title: 'Put your strength<br>in context',          desc: 'Compare estimated 1RM or logged maxes with reference standards for your profile.' },
  comparison: { title: 'Compare your<br>training blocks',        desc: 'Put any two periods side by side \u2014 volume, frequency, PRs \u2014 and see what actually moved the needle.' },
};

function switchTab(name, pushState = true) {
  if (_local && name === 'highlights') name = 'overview';
  if (!_validTabs.has(name)) name = 'overview';
  // Changing section closes an open workout (desktop keeps the sidebar usable over it).
  // Same-tab calls (back/forward between workouts, refreshes) leave it alone.
  if (name !== (document.body.dataset.activeTab || _getActiveTab()) && document.getElementById('wd-overlay')?.classList.contains('open')) closeWorkoutDetail();
  // The Clients tab exists in the static app shell, but it is never navigable
  // until the owner-only API has authenticated this exact signed-in account.
  if (name === 'clients' && !window.BarbellisticsOwner?.hasAccess()) name = 'overview';
  const isPro = _premiumTabs.has(name);
  // Dismiss teaser overlay when navigating away
  if (!isPro || isPremium()) {
    if (_proTeaserTimer) { clearTimeout(_proTeaserTimer); _proTeaserTimer = null; }
    const overlay = document.getElementById('pro-teaser-overlay');
    if (overlay) overlay.classList.remove('active');
    document.body.style.overflow = '';
  }
  // Track previous non-premium tab for "Go back"
  if (!isPro || isPremium()) {
    const cur = _getActiveTab();
    if (cur && !_premiumTabs.has(cur)) _prevTab = cur;
  }
  document.querySelectorAll('.tab').forEach(t => { t.classList.remove('active'); t.removeAttribute('aria-current'); });
  document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
  const tabBtn = document.querySelector(`.tab[onclick="switchTab('${name}')"]`);
  if (tabBtn) { tabBtn.classList.add('active'); tabBtn.setAttribute('aria-current', 'page'); }
  const tabEl = document.getElementById(`tab-${name}`);
  if (tabEl) tabEl.classList.add('active');
  document.body.dataset.activeTab = name; // CSS hides the period filter on tabs that ignore it
  syncMobBar(name);
  if (name === 'settings') {
    _initSettingsUI();
    const section = new URLSearchParams(window.location.search).get('section') || _defaultSettingsSection;
    switchSettingsTab(section, false);
  } else if (name === 'clients') {
    window.BarbellisticsOwner?.load();
  } else if (_tabDirty[name]) {
    const fw = getFilteredWorkouts();
    _tabDirty[name] = false;
    _renderForTab(name, fw);
  }
  if (pushState) {
    const url = new URL(window.location.href);
    if (name === 'overview') { url.searchParams.delete('tab'); }
    else { url.searchParams.set('tab', name); }
    if (name !== 'settings') url.searchParams.delete('section');
    history.pushState({ tab: name }, '', url.toString());
  }
  // Show teaser overlay for premium tabs (free users)
  if (isPro && !isPremium()) {
    showProTeaser(name);
  }
  if (_local) window.BarbellisticsLocalUI.syncNavigation(name);
}

function showProTeaser(tabName) {
  if (_proTeaserTimer) clearTimeout(_proTeaserTimer);
  const overlay = document.getElementById('pro-teaser-overlay');
  if (!overlay) return;
  const copy = _proTeaserCopy[tabName] || _proTeaserCopy.progress;
  const titleEl = document.getElementById('pro-teaser-title');
  const descEl = document.getElementById('pro-teaser-desc');
  if (titleEl) titleEl.innerHTML = copy.title;
  if (descEl) descEl.textContent = copy.desc;
  // Scroll to top and reset animation
  const scroll = overlay.querySelector('.pro-teaser-scroll');
  if (scroll) scroll.scrollTop = 0;
  overlay.classList.remove('active');
  void overlay.offsetWidth;
  _proTeaserTimer = setTimeout(() => {
    overlay.classList.add('active');
    document.body.style.overflow = 'hidden';
  }, 1200);
}

function dismissProTeaser() {
  if (_proTeaserTimer) { clearTimeout(_proTeaserTimer); _proTeaserTimer = null; }
  const overlay = document.getElementById('pro-teaser-overlay');
  if (overlay) overlay.classList.remove('active');
  document.body.style.overflow = '';
  switchTab(_prevTab || 'overview');
}

// ── Mobile bottom bar ──────────────────────────────
const _mobBarTabs = new Set(['overview', 'workouts', 'prs']);
function syncMobBar(name) {
  document.querySelectorAll('.mob-bar-btn').forEach(b => {
    b.classList.toggle('active', b.getAttribute('data-tab') === name || (b.getAttribute('data-tab') === '_more' && !_mobBarTabs.has(name)));
  });
  document.querySelectorAll('.mob-more-item').forEach(b => {
    b.classList.toggle('active', b.getAttribute('data-tab') === name);
  });
}
function toggleMobMore() {
  document.getElementById('mob-more').classList.toggle('open');
}
function switchTabFromMore(name) {
  document.getElementById('mob-more').classList.remove('open');
  switchTab(name);
}
// Close More sheet on backdrop tap
document.addEventListener('click', function(e) {
  const more = document.getElementById('mob-more');
  if (more && more.classList.contains('open') && e.target === more) {
    more.classList.remove('open');
  }
});

window.addEventListener('popstate', e => {
  const params = new URLSearchParams(window.location.search);
  const tab = (e.state && e.state.tab) || params.get('tab') || 'overview';
  switchTab(tab, false);
  if (tab === 'settings') {
    const section = (e.state && e.state.section) || params.get('section') || 'sources';
    switchSettingsTab(section, false);
  }
});

// ─────────────────────────────────────────────────────────────
// IMPORT / LOAD
// ─────────────────────────────────────────────────────────────
function processInput() {
  const text = document.getElementById('paste-input').value.trim();
  if (!text) { alert('Please paste your Liftosaur history data first.'); return; }
  loadData(text);
}

async function loadData(text) {
  const parsed = parseLiftosaurExport(text);
  if (!parsed.length) {
    alert('No workout data found. Paste your Liftosaur history text, or upload the .json file from Liftosaur → Settings → Export data.');
    return false;
  }
  if (_local) {
    try {
      await syncWorkoutsToCloud('liftosaur', parsed);
      workouts = _usingSampleData ? parsed : await loadWorkoutsFromCloud('liftosaur');
      showDashboard();
      return true;
    } catch (error) { window.BarbellisticsLocalUI.showError(error); return false; }
  }
  workouts = parsed;
  try {
    await syncWorkoutsToCloud('liftosaur', workouts);
  } catch (e) {
    console.error('Liftosaur import: cloud sync failed:', e);
    alert(`Imported ${workouts.length} workout${workouts.length !== 1 ? 's' : ''}, but saving to the cloud failed (${e?.message || 'unknown error'}). They may not persist across devices — try syncing again from Settings.`);
  }
  showDashboard();
  return true;
}

let _autoPushTimer = null;
function showDashboard() {
  buildAllWorkouts(); // merge Liftosaur + Strava
  updateHybridTabVisibility();
  syncPeriodSelect(); // sync mobile <select> with activePeriod on initial load
  // Schedule auto-push for net new workouts (debounced so concurrent syncs settle)
  if (_autoPushTimer) clearTimeout(_autoPushTimer);
  if (!_local) _autoPushTimer = setTimeout(() => { _autoPushTimer = null; autoPushNewToStrava(); }, 2000);
  document.getElementById('import-section').style.display = 'none';
  document.getElementById('dashboard').style.display = 'block';
  document.getElementById('header-actions').style.display = 'flex';
  document.getElementById('sample-data-banner').style.display = _usingSampleData ? 'flex' : 'none';
  if (_local) window.BarbellisticsLocalUI.syncNavigation(_getActiveTab());
  const fw = getFilteredWorkouts();
  updatePeriodInfo();
  if (fw.length) {
    if (!_local) {
      renderStats(fw);
      renderWeeklyCharts(fw);
      renderCalendar(fw);
      renderMuscleChart(fw);
      renderTopExercises(fw);
    }
    renderPRTable(fw);
  }
  if (_local || fw.length) {
    if (!_local) _initExerciseCombo();
    populateProgressSelect();
  }
  // Restore tab from URL (or default overview), replacing current history entry so
  // the initial state has tab info for popstate to fall back to.
  const urlParams = new URLSearchParams(window.location.search);
  const savedTab = urlParams.get('tab');
  const urlTab = _local && savedTab === 'highlights' ? 'overview' : savedTab || 'overview';
  const urlSection = urlParams.get('section');
  const url = new URL(window.location.href);
  if (_local && savedTab === 'highlights') url.searchParams.delete('tab');
  history.replaceState({ tab: urlTab, section: urlSection }, '', url);
  switchTab(urlTab, false);
}

// ─────────────────────────────────────────────────────────────
// PER-SOURCE DATA CLEAR
// ─────────────────────────────────────────────────────────────
function updateDataSection() {
  if (_local) return window.BarbellisticsLocalUI.updateDataSection();
  const rowLift  = document.getElementById('data-row-liftosaur');
  const rowStrava = document.getElementById('data-row-strava');
  const rowHevy  = document.getElementById('data-row-hevy');
  const rowStrong = document.getElementById('data-row-strong');
  const emptyMsg = document.getElementById('data-empty-msg');
  const countLift  = document.getElementById('data-count-liftosaur');
  const countStrava = document.getElementById('data-count-strava');
  const countHevy  = document.getElementById('data-count-hevy');
  const countStrong = document.getElementById('data-count-strong');

  const hasLift  = workouts.length > 0;
  const hasStrava = stravaActivities.length > 0;
  const hasHevy  = hevyWorkouts.length > 0;
  const hasStrong = strongWorkouts.length > 0;

  if (rowLift)  rowLift.style.display  = hasLift  ? '' : 'none';
  if (rowStrava) rowStrava.style.display = hasStrava ? '' : 'none';
  if (rowHevy)  rowHevy.style.display  = hasHevy  ? '' : 'none';
  if (rowStrong) rowStrong.style.display = hasStrong ? '' : 'none';
  if (emptyMsg) emptyMsg.style.display = (!hasLift && !hasStrava && !hasHevy && !hasStrong) ? '' : 'none';

  if (countLift)  countLift.textContent  = `${workouts.length} workout${workouts.length !== 1 ? 's' : ''}`;
  if (countStrava) countStrava.textContent = `${stravaActivities.length} activit${stravaActivities.length !== 1 ? 'ies' : 'y'}`;
  if (countHevy)  countHevy.textContent  = `${hevyWorkouts.length} workout${hevyWorkouts.length !== 1 ? 's' : ''}`;
  if (countStrong) countStrong.textContent = `${strongWorkouts.length} workout${strongWorkouts.length !== 1 ? 's' : ''}`;

  // Toggle demo-specific vs regular clear button
  const clearAllBtn = document.getElementById('clear-all-data-btn');
  const clearDemoBtn = document.getElementById('clear-demo-data-btn');
  if (clearAllBtn) clearAllBtn.style.display = _usingSampleData ? 'none' : '';
  if (clearDemoBtn) clearDemoBtn.style.display = _usingSampleData ? '' : 'none';
}

async function clearAllSampleData() {
  if (!_usingSampleData) return;
  await Promise.all([
    deleteWorkoutsFromCloud('hevy'),
    deleteWorkoutsFromCloud('strava'),
    deleteWorkoutsFromCloud('liftosaur'),
  ]);
  workouts = [];
  hevyWorkouts = [];
  stravaActivities = [];
  _usingSampleData = false;
  localStorage.removeItem('barbellistics_sample_data');
  const banner = document.getElementById('sample-data-banner');
  if (banner) banner.style.display = 'none';
  const demoNotice = document.getElementById('sub-demo-notice');
  if (demoNotice) demoNotice.style.display = 'none';
}

async function clearDemoAndConnect() {
  await clearAllSampleData();
  resetApp();
  updateDataSection();
  switchTab('settings');
  switchSettingsTab('sources');
}

async function clearLiftosaurData() {
  workouts = [];
  await deleteWorkoutsFromCloud('liftosaur');
  buildAllWorkouts();
  renderWorkoutsList(getFilteredWorkouts());
  if (hevyWorkouts.length || stravaActivities.length) refreshAllCharts();
  else resetApp();
  updateDataSection();
  updateLiftosaurSettingsUI();
}

async function clearStravaData() {
  stravaActivities = [];
  await deleteWorkoutsFromCloud('strava');
  buildAllWorkouts();
  renderWorkoutsList(getFilteredWorkouts());
  if (workouts.length || hevyWorkouts.length) refreshAllCharts();
  else resetApp();
  updateDataSection();
  updateStravaConnectUI();
  updateHybridTabVisibility();
}

async function clearHevyData() {
  hevyWorkouts = [];
  await deleteWorkoutsFromCloud('hevy');
  buildAllWorkouts();
  renderWorkoutsList(getFilteredWorkouts());
  if (workouts.length || stravaActivities.length) refreshAllCharts();
  else resetApp();
  updateDataSection();
  updateHevyUI();
}

function resetApp() {
  workouts = []; hevyWorkouts = []; strongWorkouts = []; allWorkouts = []; activePeriod = DEFAULT_PERIOD;
  Object.values(charts).forEach(c => c.destroy()); charts = {};
  document.getElementById('import-section').style.display = '';
  document.getElementById('dashboard').style.display = 'none';
  document.getElementById('header-actions').style.display = 'none';
  document.getElementById('paste-input').value = '';
  document.getElementById('api-error').style.display = 'none';
  document.getElementById('fetch-progress').style.display = 'none';
  document.querySelectorAll('.period-pill').forEach(b => {
    const onclick = b.getAttribute('onclick') || '';
    const m = onclick.match(/setPeriod\((\d+)/);
    b.classList.toggle('active', m && Number(m[1]) === 365);
  });
  syncMoreBtnHighlight();
  const periodSel = document.querySelector('.period-select');
  if (periodSel) periodSel.value = '365';
  document.querySelectorAll('.tab').forEach((t, i) => t.classList.toggle('active', i === 0));
  document.querySelectorAll('.tab-content').forEach((t, i) => t.classList.toggle('active', i === 0));
  // Note: Strava and Hevy credentials/API keys are preserved across resets
  updateStravaUIState();
  updateHevyUI();
  updateStrongUI();
  updateDataSection();
}

async function clearStrongData() {
  strongWorkouts = [];
  await deleteWorkoutsFromCloud('strong');
  buildAllWorkouts();
  renderWorkoutsList(getFilteredWorkouts());
  if (workouts.length || hevyWorkouts.length || stravaActivities.length) refreshAllCharts();
  else resetApp();
  updateDataSection();
  updateStrongUI();
}

// ── Clear all cloud data (without deleting account) ──────────
async function clearAllCloudData() {
  if (_local) return window.BarbellisticsLocalUI.clearWorkouts();
  if (!confirm('Delete ALL workout data from every source?\n\nThis permanently removes your entire synced history (Liftosaur, Strava, Hevy, and Strong) from Barbellistics and cannot be undone. Your connections stay linked so you can re-sync later.')) return;
  await clearLiftosaurData();
  await clearStravaData();
  await clearHevyData();
  await clearStrongData();
}

// ── GDPR data export ────────────────────────────────────────
async function downloadAllUserData() {
  if (_local) return window.BarbellisticsLocalUI.exportBackup();
  if (!_sbSession) { alert('Not logged in'); return; }
  const uid = _sbSession.user.id;
  const statusEl = document.getElementById('export-status');
  const btn = document.getElementById('export-data-btn');
  if (statusEl) { statusEl.style.display = 'block'; statusEl.textContent = 'Gathering your data…'; }
  if (btn) btn.disabled = true;

  try {
    // Fetch metadata tables in parallel
    const [prefsRes, servicesRes, subsRes] = await Promise.all([
      _sbClient.from('user_preferences').select('*').eq('user_id', uid).maybeSingle(),
      _sbClient.from('connected_services').select('service, credentials, updated_at').eq('user_id', uid),
      _sbClient.from('subscriptions').select('status, plan_type, current_period_start, current_period_end, cancel_at_period_end, created_at').eq('user_id', uid).maybeSingle()
    ]);

    // Paginate workouts (Supabase caps at 1000 per query)
    const allWorkouts = [];
    const PAGE = 1000;
    let from = 0;
    while (true) {
      if (statusEl) statusEl.textContent = 'Gathering your data… ' + allWorkouts.length + ' workouts';
      const { data } = await _sbClient.from('workouts')
        .select('source, source_id, workout_date, data')
        .eq('user_id', uid)
        .order('workout_date', { ascending: true })
        .range(from, from + PAGE - 1);
      if (!data || !data.length) break;
      allWorkouts.push(...data);
      if (data.length < PAGE) break;
      from += PAGE;
    }

    // Strip internal IDs from preferences
    const prefs = prefsRes.data || {};
    delete prefs.user_id;
    delete prefs.id;

    // Clean connected services (metadata only, no secrets)
    const services = (servicesRes.data || []).map(s => ({
      service: s.service,
      connected: !!(s.credentials && s.credentials.connected),
      updated_at: s.updated_at
    }));

    // Structure the export
    const exportData = {
      _meta: {
        exported_at: new Date().toISOString(),
        service: 'Barbellistics',
        format_version: '1.0',
        description: 'Complete data export for GDPR compliance. Contains all personal data stored by Barbellistics.'
      },
      account: {
        email: _sbSession.user.email,
        created_at: _sbSession.user.created_at
      },
      preferences: prefs,
      connected_services: services,
      subscription: subsRes.data || null,
      workouts: allWorkouts.map(w => ({
        source: w.source,
        source_id: w.source_id,
        workout_date: w.workout_date,
        ...w.data
      }))
    };

    // Download as JSON
    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `barbellistics-data-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    if (statusEl) {
      statusEl.style.color = 'var(--accent)';
      statusEl.textContent = 'Download started — ' + exportData.workouts.length + ' workouts exported.';
    }
  } catch (err) {
    console.error('Data export failed:', err);
    if (statusEl) {
      statusEl.style.color = 'var(--red)';
      statusEl.textContent = 'Export failed — please try again.';
    }
  } finally {
    if (btn) btn.disabled = false;
  }
}

// ── Account deletion ─────────────────────────────────────────
function showDeleteAccountModal() {
  const modal = document.getElementById('delete-account-modal');
  modal.style.display = 'flex';
  document.getElementById('delete-confirm-input').value = '';
  document.getElementById('delete-confirm-btn').disabled = true;
  document.getElementById('delete-confirm-btn').style.opacity = '0.5';
  document.getElementById('delete-confirm-btn').style.cursor = 'not-allowed';
}

function hideDeleteAccountModal() {
  document.getElementById('delete-account-modal').style.display = 'none';
}

function toggleDeleteConfirmBtn() {
  const input = document.getElementById('delete-confirm-input');
  const btn = document.getElementById('delete-confirm-btn');
  const match = input.value.trim() === 'DELETE';
  btn.disabled = !match;
  btn.style.opacity = match ? '1' : '0.5';
  btn.style.cursor = match ? 'pointer' : 'not-allowed';
}

async function executeAccountDeletion() {
  const btn = document.getElementById('delete-confirm-btn');
  btn.disabled = true;
  btn.textContent = 'Deleting…';
  btn.style.opacity = '0.7';

  try {
    const { data, error } = await _sbClient.functions.invoke('delete-account');
    if (error) throw error;

    // Clear local state, cache, and sign out
    _sbSession = null;
    workouts = []; hevyWorkouts = []; stravaActivities = []; allWorkouts = [];
    _creds = { liftosaur: null, hevy: null, strava: null };
    if ('caches' in window) caches.delete('barbellistics-v20');
    hideDeleteAccountModal();
    await _sbClient.auth.signOut();
    showAuthSection();
  } catch (err) {
    console.error('Account deletion failed:', err);
    btn.textContent = 'Delete Forever';
    btn.disabled = false;
    btn.style.opacity = '1';
    btn.style.cursor = 'pointer';
    alert('Failed to delete account. Please try again.');
  }
}

// ─────────────────────────────────────────────────────────────
// API CONNECTION
// ─────────────────────────────────────────────────────────────
const API_BASE = 'https://www.liftosaur.com/api/v1';
// ─────────────────────────────────────────────────────────────
// STRAVA INTEGRATION
// ─────────────────────────────────────────────────────────────
const STRAVA_AUTH  = 'https://www.strava.com/oauth/authorize';
const STRAVA_TOKEN = 'https://www.strava.com/oauth/token';
const STRAVA_SCOPE = 'read,activity:read_all,activity:write';
const STRAVA_CLIENT_ID = '94827';
const STRAVA_OAUTH_STATE_KEY = 'strava_oauth_state';
const STRAVA_OAUTH_STATE_TTL_MS = 15 * 60 * 1000;

// ── Hevy constants ─────────────────────────────────────────────
const HEVY_API_BASE   = 'https://api.hevyapp.com';

// ── Token management ──────────────────────────────────────────
async function getValidStravaToken() {
  const creds = _creds.strava;
  if (!creds) return null;
  // If we have a valid in-memory token, use it
  if (creds.access_token && Date.now() / 1000 < (creds.expires_at || 0) - 60) return creds.access_token;
  // Otherwise attempt a refresh via Edge Function (server has encrypted refresh_token)
  try {
    const { data, error } = await _sbClient.functions.invoke('strava-auth', {
      body: { grant_type: 'refresh_token' }
    });
    if (error || !data?.access_token) return null;
    _creds.strava = { ...creds, access_token: data.access_token, expires_at: data.expires_at };
    return data.access_token;
  } catch { return null; }
}

// ── OAuth ──────────────────────────────────────────────────────
function saveStravaOAuthState(state) {
  const payload = JSON.stringify({ state, createdAt: Date.now() });
  try { sessionStorage.setItem(STRAVA_OAUTH_STATE_KEY, payload); } catch {}
  try { localStorage.setItem(STRAVA_OAUTH_STATE_KEY, payload); } catch {}
}

function consumeStravaOAuthState() {
  const read = (store) => {
    try { return store.getItem(STRAVA_OAUTH_STATE_KEY); } catch { return null; }
  };
  const clear = (store) => {
    try { store.removeItem(STRAVA_OAUTH_STATE_KEY); } catch {}
  };
  const parse = (raw) => {
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed?.state || Date.now() - Number(parsed.createdAt || 0) > STRAVA_OAUTH_STATE_TTL_MS) return null;
      return parsed.state;
    } catch {
      return raw;
    }
  };

  const savedState = parse(read(sessionStorage)) || parse(read(localStorage));
  clear(sessionStorage);
  clear(localStorage);
  return savedState;
}

async function connectStrava() {
  if (window.location.protocol === 'file:') {
    showStravaError('Strava OAuth requires an HTTP server — open this app via localhost or a hosted URL.');
    return;
  }
  if (!_sbSession) {
    showStravaError('You must be signed in to connect Strava.');
    return;
  }
  const redirectUri = window.location.href.split('?')[0].split('#')[0];
  const oauthState = crypto.randomUUID();
  saveStravaOAuthState(oauthState);
  window.location.href = `${STRAVA_AUTH}?client_id=${encodeURIComponent(STRAVA_CLIENT_ID)}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&approval_prompt=auto&scope=${STRAVA_SCOPE}&state=${encodeURIComponent(oauthState)}`;
}

async function handleStravaCallback() {
  const params = new URLSearchParams(window.location.search);
  const code = params.get('code');
  const error = params.get('error');
  if (error === 'access_denied') {
    history.replaceState({}, '', window.location.pathname);
    return false;
  }
  if (!code) return false;
  if (!_sbSession) { history.replaceState({}, '', window.location.pathname); return false; }
  // Verify OAuth state to prevent CSRF attacks
  const returnedState = params.get('state');
  const savedState = consumeStravaOAuthState();
  if (!returnedState || returnedState !== savedState) {
    history.replaceState({}, '', window.location.pathname);
    showStravaError('OAuth state mismatch — possible CSRF attack. Please try connecting again.');
    return false;
  }
  try {
    // Exchange code via Edge Function (client_secret stays server-side)
    const { data: d, error: fnErr } = await _sbClient.functions.invoke('strava-auth', {
      body: { code, grant_type: 'authorization_code', redirect_uri: window.location.href.split('?')[0].split('#')[0] }
    });
    if (fnErr) throw new Error(fnErr.message || 'Token exchange failed');
    if (!d?.access_token) throw new Error('No access token received');
    _creds.strava = { ...(_creds.strava || {}),
      access_token: d.access_token, expires_at: d.expires_at,
      athlete: d.athlete
    };
    history.replaceState({}, '', window.location.pathname);
    return true;
  } catch (e) {
    history.replaceState({}, '', window.location.pathname);
    console.error('Strava auth error:', e);
    showStravaError('Authentication failed. Please try again.');
    return false;
  }
}

async function disconnectStrava() {
  // Disconnect revokes the Strava OAuth link and stops syncing; past activities are
  // kept. Deleting them is a separate, confirmed action (deleteStravaData).
  _creds.strava = null;
  await deleteCredentialFromCloud('strava');
  await updateStravaConnectUI();
  updateHybridTabVisibility();
  buildAllWorkouts();
  if (workouts.length || hevyWorkouts.length || stravaActivities.length || strongWorkouts.length) refreshAllCharts();
  else resetApp();
}

// Explicit, confirmation-gated deletion of synced Strava history. Delegates to the
// shared clearStravaData() so all delete paths share one implementation.
async function deleteStravaData() {
  if (!confirm('Delete all imported Strava activities?\n\nThis permanently removes your synced Strava history and cannot be undone. Your Strava account stays connected so you can re-sync later.')) return;
  await clearStravaData();
}

// ─── Data Sources UI helpers ──────────────────────────────────
// Only records work attempted in this browser session. A saved key alone is
// not proof that an API request has succeeded.
const _sourceSyncState = {};

function _setSourceSyncState(source, status, message = '') {
  _sourceSyncState[source] = { status, message };
  _updateSourceSummary();
}

function _getSourceStatus(source) {
  const count = ({ liftosaur: workouts, hevy: hevyWorkouts, strava: stravaActivities, strong: strongWorkouts })[source].length;
  const creds = _creds[source];
  const connected = source === 'strava'
    ? !!(creds && (creds.connected || creds.access_token || creds.expires_at || creds.athlete))
    : !!creds?.connected;
  const runtime = _sourceSyncState[source];
  let state, label, detail;
  if (runtime?.status === 'syncing') {
    state = 'syncing'; label = 'Syncing…'; detail = 'Fetching your latest data. You can keep using the app.';
  } else if (runtime?.status === 'error') {
    state = 'error'; label = 'Needs attention'; detail = runtime.message;
  } else if (_usingSampleData && count && !connected) {
    state = 'demo'; label = 'Demo data'; detail = 'Sample workouts only. Connect your own app to start syncing.';
  } else if (!connected && count) {
    if (source === 'strong') {
      state = 'imported'; label = 'File imported'; detail = 'Imported from a file. Upload a new export to update this history.';
    } else {
      state = 'stored'; label = 'Saved data · not connected'; detail = 'Saved workouts are available. Connect this app to sync new workouts.';
    }
  } else if (!connected) {
    state = 'disconnected'; label = source === 'strong' ? 'No file imported' : 'Not connected';
    detail = source === 'strong' ? 'CSV import only. Strong does not sync automatically.' : 'Connect this app to start syncing.';
  } else if (getLastSync(source)) {
    state = 'synced'; label = 'Synced';
    detail = count ? 'Your last sync succeeded. Sync now to check for new workouts.' : 'Your last sync succeeded. No workouts are currently loaded.';
  } else {
    state = 'saved'; label = source === 'strava' ? 'Connected · not synced' : 'Key saved · not synced';
    detail = 'Connection saved. Run Sync now to check it and import your workouts.';
  }
  return { connected, count, state, label, detail };
}

function _setSourceCardState(source, connected) {
  const status = _getSourceStatus(source);
  const card = document.getElementById(source + '-box');
  if (card) {
    card.classList.toggle('connected', !!connected);
    card.setAttribute('aria-busy', String(status.state === 'syncing'));
    // Prevent duplicate requests and credential changes while a sync is active.
    card.querySelectorAll('button').forEach(button => { button.disabled = status.state === 'syncing'; });
  }
  const pill = document.getElementById(source + '-status-pill');
  if (pill) {
    pill.classList.toggle('connected', status.state === 'synced' || status.state === 'imported');
    pill.dataset.state = status.state;
    pill.textContent = status.label;
  }
  const detail = document.getElementById(source + '-health-detail');
  if (detail) detail.textContent = status.detail;
}
function _setSourceStatChip(id, svgPath, html) {
  const el = document.getElementById(id);
  if (!el) return;
  el.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${svgPath}</svg><span>${html}</span>`;
}
const _SRC_STAT_SVG = {
  bar: '<path d="M12 20V10"/><path d="M18 20V4"/><path d="M6 20v-6"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  strava: '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>'
};
function _updateSourceSummary() {
  const statuses = ['liftosaur', 'hevy', 'strava', 'strong'].map(source => {
    const status = _getSourceStatus(source);
    _setSourceCardState(source, status.connected || status.state === 'imported');
    const chip = document.getElementById('chip-' + source);
    if (chip) {
      chip.classList.toggle('connected', status.state === 'synced' || status.state === 'imported');
      chip.dataset.state = status.state;
    }
    const count = document.getElementById('chip-' + source + '-count');
    if (count) count.textContent = status.label;
    updateLastSyncUI(source);
    return status;
  });
  const connCount = statuses.filter(s => s.connected).length;
  const syncing = statuses.filter(s => s.state === 'syncing').length;
  const errors = statuses.filter(s => s.state === 'error').length;
  const imports = statuses.filter(s => s.state === 'imported').length;
  const stat = document.getElementById('sources-summary-stat');
  if (stat) {
    stat.textContent = `${connCount} connected` + (imports ? ` · ${imports} file import${imports === 1 ? '' : 's'}` : '')
      + (syncing ? ` · ${syncing} syncing` : '') + (errors ? ` · ${errors} need attention` : '');
  }
}

async function updateStravaConnectUI() {
  const creds = _creds.strava;
  const authForm = document.getElementById('strava-auth-form');
  const connState = document.getElementById('strava-connected-state');
  if (!authForm) return;
  const connected = creds && (creds.connected || creds.access_token || creds.expires_at || creds.athlete);
  if (connected) {
    const name = creds.athlete ? `${creds.athlete.firstname} ${creds.athlete.lastname}` : 'Connected';
    const count = stravaActivities.length;
    _setSourceStatChip('strava-connected-info', _SRC_STAT_SVG.user, escapeHtml(name));
    const countVal = document.getElementById('strava-count-val');
    if (countVal) countVal.textContent = count.toLocaleString();
    authForm.style.display = 'none';
    connState.style.display = '';
  } else {
    authForm.style.display = '';
    connState.style.display = 'none';
  }
  _updateOrphanNotice('strava', connected, stravaActivities.length);
  _setSourceCardState('strava', connected);
  _updateSourceSummary();
  refreshAllAutoReloadBtns();
}

function showStravaError(msg) {
  _setSourceSyncState('strava', 'error', msg);
  const el = document.getElementById('strava-error');
  if (!el) return;
  el.textContent = msg; el.style.display = 'block';
  el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// ─────────────────────────────────────────────────────────────
// HEVY INTEGRATION
// ─────────────────────────────────────────────────────────────
function showHevyError(msg) {
  _setSourceSyncState('hevy', 'error', msg);
  const el = document.getElementById('hevy-error');
  if (!el) return;
  el.textContent = msg; el.style.display = 'block';
}

async function updateHevyUI() {
  const connected = _creds.hevy?.connected;
  const authForm   = document.getElementById('hevy-auth-form');
  const connState  = document.getElementById('hevy-connected-state');
  if (!authForm) return;
  if (connected) {
    const n = hevyWorkouts.length;
    _setSourceStatChip('hevy-connected-info', _SRC_STAT_SVG.bar,
      `<strong>${n.toLocaleString()}</strong> workout${n !== 1 ? 's' : ''}`);
    authForm.style.display  = 'none';
    connState.style.display = '';
  } else {
    authForm.style.display  = '';
    connState.style.display = 'none';
  }
  _updateOrphanNotice('hevy', connected, hevyWorkouts.length);
  _setSourceCardState('hevy', connected);
  _updateSourceSummary();
  updateDataSection();
  refreshAllAutoReloadBtns();
}

function toggleChangeKey(service) {
  const el = document.getElementById(service + '-change-key');
  if (!el) return;
  const open = el.style.display === 'none';
  el.style.display = open ? '' : 'none';
  const button = document.getElementById(service + '-change-key-btn');
  if (button) button.setAttribute('aria-expanded', String(open));
  const input = document.getElementById(service + '-new-key-input');
  if (open) input?.focus();
  else {
    if (input) input.value = '';
    button?.focus();
  }
}

function updateLiftosaurSettingsUI() {
  const connected = _creds.liftosaur?.connected;
  const authForm  = document.getElementById('liftosaur-auth-form');
  const connState = document.getElementById('liftosaur-connected-state');
  if (!authForm) return;
  if (connected) {
    const n = workouts.length;
    _setSourceStatChip('liftosaur-connected-info', _SRC_STAT_SVG.bar,
      `<strong>${n.toLocaleString()}</strong> workout${n !== 1 ? 's' : ''}`);
    authForm.style.display  = 'none';
    connState.style.display = '';
  } else {
    authForm.style.display  = '';
    connState.style.display = 'none';
  }
  _updateOrphanNotice('liftosaur', connected, workouts.length);
  _setSourceCardState('liftosaur', connected);
  _updateSourceSummary();
  updateDataSection();
  refreshAllAutoReloadBtns();
}

// When a source is disconnected but its imported workouts are still saved, show a
// reassurance + explicit-delete affordance in the (now visible) auth form.
function _updateOrphanNotice(source, connected, count) {
  const box = document.getElementById(source + '-orphan-data');
  if (!box) return;
  const show = !connected && count > 0;
  box.style.display = show ? '' : 'none';
  if (show) {
    const c = document.getElementById(source + '-orphan-count');
    if (c) c.textContent = count.toLocaleString();
  }
}

function syncLiftosaur(forceResync = false) {
  if (forceResync) {
    workouts = [];
  }
  connectAPI();
}

async function disconnectLiftosaur() {
  // Disconnecting removes the saved API key and stops syncing, but NEVER deletes
  // historical workouts. Removing data is a separate, explicit, confirmed action
  // (deleteLiftosaurData) so a disconnect can't silently wipe a user's history.
  _creds.liftosaur = null;
  await deleteCredentialFromCloud('liftosaur');
  updateLiftosaurSettingsUI();
  buildAllWorkouts();
  if (workouts.length || hevyWorkouts.length || stravaActivities.length || strongWorkouts.length) refreshAllCharts();
  else resetApp();
}

// Explicit, confirmation-gated deletion of synced Liftosaur history. Delegates to the
// shared clearLiftosaurData() so all delete paths share one implementation. Keeps the
// stored API key intact so the user can re-sync later if they want.
async function deleteLiftosaurData() {
  if (!confirm('Delete all imported Liftosaur workouts?\n\nThis permanently removes your synced lifting history and cannot be undone. Your API key stays connected so you can re-sync later.')) return;
  await clearLiftosaurData();
}

async function connectHevy(fullResync = false) {
  if (_sourceSyncState.hevy?.status === 'syncing') return;
  const newKey = (document.getElementById('hevy-key-input')?.value || '').trim()
    || (document.getElementById('hevy-new-key-input')?.value || '').trim();
  if (!newKey && !_creds.hevy?.connected) { showHevyError('Please enter your Hevy API key.'); return; }
  _setSourceSyncState('hevy', 'syncing');
  if (newKey) {
    // Store new API key encrypted via edge function. Use a fresh session token
    // and raw fetch so we can see real HTTP status and surface errors.
    try {
      const { data: { session: freshSession } } = await _sbClient.auth.getSession();
      if (!freshSession) { showHevyError('You are signed out. Please sign in again.'); return; }
      const saveResp = await fetch(SUPABASE_URL + '/functions/v1/proxy-api', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + freshSession.access_token,
          apikey: SUPABASE_ANON_KEY,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ service: 'hevy', action: 'store_credentials', body: { api_key: newKey } }),
      });
      if (!saveResp.ok) {
        const errBody = await saveResp.json().catch(() => ({}));
        console.error('connectHevy store_credentials failed:', saveResp.status, errBody);
        showHevyError(errBody.error || `Could not save API key (${saveResp.status}). Please try again.`);
        return;
      }
    } catch (e) {
      console.error('connectHevy store_credentials exception:', e);
      showHevyError('Could not save API key. Check your internet connection and try again.');
      return;
    }
    _creds.hevy = { connected: true };
    // Clear inputs and hide change-key row
    const inp1 = document.getElementById('hevy-key-input'); if (inp1) inp1.value = '';
    const inp2 = document.getElementById('hevy-new-key-input'); if (inp2) inp2.value = '';
    const ck = document.getElementById('hevy-change-key'); if (ck) ck.style.display = 'none';
    document.getElementById('hevy-change-key-btn')?.setAttribute('aria-expanded', 'false');
    updateHevyUI();
  }
  if (!_creds.hevy?.connected) { showHevyError('Please enter your Hevy API key.'); return; }

  const errEl = document.getElementById('hevy-error');
  if (errEl) errEl.style.display = 'none';
  const progress = document.getElementById('hevy-progress');
  const bar      = document.getElementById('hevy-bar');
  const status   = document.getElementById('hevy-status');
  if (progress) { progress.style.display = 'block'; bar.style.width = '5%'; status.textContent = 'Connecting to Hevy…'; }
  showActivityBar('hevy', 'Syncing Hevy workouts…', 2);

  try {
    await clearAllSampleData();
    const allRaw = [];
    let page = 1;
    let pageCount = null;

    // If incremental sync, find the most recent cached workout date
    const newestCached = (!fullResync && hevyWorkouts.length)
      ? Math.max(...hevyWorkouts.map(w => w.date.getTime()))
      : null;

    do {
      const hevyResp = await fetch(SUPABASE_URL + '/functions/v1/proxy-api', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + _sbSession.access_token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ service: 'hevy', endpoint: `/workouts?page=${page}&pageSize=10` })
      });
      if (!hevyResp.ok) {
        showHevyError(friendlySyncError('Hevy', hevyResp.status));
        if (progress) progress.style.display = 'none'; hideActivityBar('hevy'); return;
      }
      const json = await hevyResp.json();

      const parsed = typeof json === 'string' ? JSON.parse(json) : json;
      if (pageCount === null) pageCount = parsed.page_count || 1;
      const batch = parsed.workouts || [];
      if (!batch.length) break;

      // For incremental sync: stop if all workouts in this batch are older than newest cached
      if (newestCached) {
        const batchDates = batch.map(w => new Date(w.start_time || w.created_at).getTime());
        if (Math.max(...batchDates) < newestCached) break;
      }

      allRaw.push(...batch);
      const pct = pageCount ? Math.min(95, 5 + (page / pageCount) * 90) : Math.min(95, 5 + page * 10);
      if (bar) bar.style.width = pct + '%';
      const msg = `Fetched ${allRaw.length} workout${allRaw.length !== 1 ? 's' : ''}…`;
      if (status) status.textContent = msg;
      updateActivityBar('hevy', `Hevy — ${msg}`, pct);
      page++;
    } while (page <= pageCount);

    if (!allRaw.length && !hevyWorkouts.length) {
      setLastSync('hevy');
      await updateHevyUI();
      if (progress) progress.style.display = 'none';
      updateActivityBar('hevy', 'Hevy — no workouts found', 100);
      hideActivityBar('hevy', 2000);
      return;
    }

    if (bar) bar.style.width = '100%';
    if (status) status.textContent = `Loaded ${allRaw.length} workouts. Processing…`;
    updateActivityBar('hevy', `Hevy — loaded ${allRaw.length} workouts`, 100);

    const parsedWkts = parseHevyWorkouts(allRaw);
    let toUpload;
    if (fullResync || !hevyWorkouts.length) {
      hevyWorkouts = parsedWkts;
      toUpload = parsedWkts;
    } else {
      // Merge: add new workouts, avoid duplicates by date+title
      const existingKeys = new Set(hevyWorkouts.map(w => `${w.date.toISOString()}|${w.dayName}`));
      const newOnes = parsedWkts.filter(w => !existingKeys.has(`${w.date.toISOString()}|${w.dayName}`));
      hevyWorkouts = [...hevyWorkouts, ...newOnes].sort((a, b) => a.date - b.date);
      toUpload = newOnes;
    }

    _creds.hevy = { connected: true };
    if (toUpload.length) await syncWorkoutsToCloud('hevy', toUpload);
    setLastSync('hevy');

    buildAllWorkouts();
    if (workouts.length || hevyWorkouts.length || strongWorkouts.length || stravaActivities.length) showDashboard();
    await updateHevyUI();
    if (progress) progress.style.display = 'none';
    updateActivityBar('hevy', `Hevy — ${hevyWorkouts.length} workouts synced`, 100);
    hideActivityBar('hevy', 2000);

  } catch (e) {
    showHevyError('Could not reach Hevy. Check your internet connection and try again.');
    if (progress) progress.style.display = 'none';
    updateActivityBar('hevy', 'Hevy — sync failed', 100);
    hideActivityBar('hevy', 3000);
  }
}

function syncHevy(fullResync = false) { connectHevy(fullResync); }

async function disconnectHevy() {
  // Disconnect removes the API key and stops syncing; historical workouts are kept.
  // Deleting data is a separate, confirmed action (deleteHevyData).
  _creds.hevy = null;
  await deleteCredentialFromCloud('hevy');
  await updateHevyUI();
  buildAllWorkouts();
  if (workouts.length || hevyWorkouts.length || stravaActivities.length || strongWorkouts.length) refreshAllCharts();
  else resetApp();
}

// Explicit, confirmation-gated deletion of synced Hevy history. Delegates to the
// shared clearHevyData() so all delete paths share one implementation. Keeps the API key.
async function deleteHevyData() {
  if (!confirm('Delete all imported Hevy workouts?\n\nThis permanently removes your synced Hevy history and cannot be undone. Your API key stays connected so you can re-sync later.')) return;
  await clearHevyData();
}

// Explicit, confirmation-gated deletion of synced Strong history.
async function deleteStrongData() {
  if (!confirm('Delete all imported Strong workouts?\n\nThis permanently removes your imported Strong history and cannot be undone. Re-import your CSV to add it back.')) return;
  await clearStrongData();
}

// ── Sync ───────────────────────────────────────────────────────
function stripGPS(act) {
  const a = { ...act };
  delete a.map; delete a.start_latlng; delete a.end_latlng;
  delete a.segment_efforts;
  if (a.laps) {
    a.laps = a.laps.map(l => { const ll = { ...l }; delete ll.start_latlng; delete ll.end_latlng; return ll; });
  }
  return a;
}

// Rate-aware fetch: retries on 429 with live countdown in the status element.
// Persists the rate-limit expiry so re-clicks resume the existing countdown.
async function rateAwareFetch(url, token, statusEl, maxRetries = 3) {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const r = await fetch(url, { headers: { 'Authorization': `Bearer ${token}` } });
    window.BarbellisticsWorkoutActivity?.observeResponse(r);
    if (r.status !== 429) return r;
    if (attempt === maxRetries) return r;
    // Strava sends X-Retry-After (seconds until window resets)
    const wait = parseInt(r.headers.get('X-Retry-After') || r.headers.get('Retry-After') || '900');
    const until = Date.now() + wait * 1000;
    _stravaRateLimitUntil = until;
    localStorage.setItem('strava_rate_limit_until', String(until));
    await _waitStravaRateLimit(statusEl);
  }
}

// Counts down from the in-memory rate-limit expiry timestamp.
async function _waitStravaRateLimit(statusEl) {
  while (true) {
    const rem = Math.ceil((_stravaRateLimitUntil - Date.now()) / 1000);
    if (rem <= 0) break;
    if (statusEl) statusEl.textContent = `Rate limited — resuming in ${rem}s…`;
    await new Promise(res => setTimeout(res, 1000));
  }
  _stravaRateLimitUntil = 0;
  localStorage.removeItem('strava_rate_limit_until');
}

// ── Push workout to Strava description ────────────────────────
async function pushWorkoutToStrava(idx) {
  const btn = document.getElementById(`strava-push-${idx}`);
  const statusEl = document.getElementById(`strava-push-status-${idx}`);
  if (!btn) return;

  const w = _wlFiltered[idx];
  if (!w || !w.stravaId || !(w.exercises || []).length) return;

  // Loading state
  const origText = btn.textContent;
  btn.style.pointerEvents = 'none';
  btn.style.opacity = '.5';
  btn.textContent = '⏳ Pushing…';
  if (statusEl) statusEl.textContent = '';

  try {
    const token = await getValidStravaToken();
    if (!token) throw new Error('No Strava token — please connect Strava first.');

    // GET current activity to read existing description
    const getRes = await fetch(`https://www.strava.com/api/v3/activities/${w.stravaId}`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    if (getRes.status === 401 || getRes.status === 403) {
      throw { reauth: true, message: 'Strava permissions need updating. Please re-authorize.' };
    }
    if (getRes.status === 429) {
      throw new Error('Strava rate limit reached. Please try again later.');
    }
    if (!getRes.ok) throw new Error(`Failed to read Strava activity (${getRes.status})`);

    const activity = await getRes.json();
    const existing = activity.description || '';

    // Format lifting data
    const liftText = formatWorkoutForStrava(w);

    // Build new description: replace if marker exists, otherwise append
    let newDesc;
    const markerIdx = existing.indexOf(STRAVA_PUSH_MARKER);
    if (markerIdx >= 0) {
      newDesc = existing.substring(0, markerIdx).trimEnd() + (markerIdx > 0 ? '\n\n' : '') + liftText;
    } else {
      newDesc = existing ? existing.trimEnd() + '\n\n' + liftText : liftText;
    }

    // PUT updated description
    const putRes = await fetch(`https://www.strava.com/api/v3/activities/${w.stravaId}`, {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ description: newDesc })
    });
    if (putRes.status === 401 || putRes.status === 403) {
      throw { reauth: true, message: 'Strava permissions need updating. Please re-authorize.' };
    }
    if (putRes.status === 429) {
      throw new Error('Strava rate limit reached. Please try again later.');
    }
    if (!putRes.ok) throw new Error(`Failed to update Strava activity (${putRes.status})`);

    // Success — track as pushed
    const pids = _getPushedIds(); pids.add(w.stravaId); _savePushedIds(pids);
    btn.style.color = 'var(--green)';
    btn.textContent = '✓ Pushed to Strava notes';
    setTimeout(() => {
      btn.textContent = origText;
      btn.style.color = '';
      btn.style.pointerEvents = '';
      btn.style.opacity = '';
    }, 3000);

  } catch (err) {
    btn.style.pointerEvents = '';
    btn.style.opacity = '';
    if (err && err.reauth) {
      btn.style.color = 'var(--red)';
      btn.textContent = 'Re-auth needed';
      if (statusEl) statusEl.innerHTML = ` <a href="#" onclick="reauthorizeStrava();return false" style="color:var(--strava);font-size:var(--fs-base)">Re-authorize Strava ↗</a>`;
    } else {
      btn.style.color = 'var(--red)';
      btn.textContent = 'Push failed';
      console.error('Strava push error:', err);
      if (statusEl) statusEl.textContent = ' Push failed — please try again';
    }
  }
}

async function reauthorizeStrava() {
  if (!_sbSession) {
    alert('You must be signed in to reconnect Strava.');
    return;
  }
  const redirectUri = window.location.href.split('?')[0].split('#')[0];
  const oauthState = crypto.randomUUID();
  saveStravaOAuthState(oauthState);
  window.location.href = `${STRAVA_AUTH}?client_id=${encodeURIComponent(STRAVA_CLIENT_ID)}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&approval_prompt=force&scope=${STRAVA_SCOPE}&state=${encodeURIComponent(oauthState)}`;
}

// ── Global Strava push bar ────────────────────────────────────
function _getPushedIds() {
  return new Set(_prefs.strava_pushed_ids || []);
}
function _savePushedIds(set) {
  _prefs.strava_pushed_ids = [...set];
  savePreferencesToCloud({ strava_pushed_ids: _prefs.strava_pushed_ids });
}
function isStravaAutoPush() {
  return _prefs.strava_autopush === true;
}
function setStravaAutoPush(val) {
  _prefs.strava_autopush = !!val;
  savePreferencesToCloud({ strava_autopush: _prefs.strava_autopush });
  _applyAutoPushBtns();
}
function _applyAutoPushBtns() {
  const on = isStravaAutoPush();
  const yes = document.getElementById('strava-autopush-yes');
  const no  = document.getElementById('strava-autopush-no');
  if (yes) yes.classList.toggle('active', on);
  if (no)  no.classList.toggle('active', !on);
  const toggle = document.getElementById('strava-autopush-toggle');
  if (toggle) {
    toggle.classList.toggle('on', on);
    toggle.setAttribute('aria-checked', on ? 'true' : 'false');
    _updateToggleStateLabel(toggle, on);
  }
}

// ── Global Activity Bar ─────────────────────────────────────
// Single unified banner at the bottom. Multiple concurrent sources
// share one bar — progress is averaged, status shown per source.
const _gabSources = {};        // key → { text, pct, done, shownAt, hideTimer }
let _gabEl = null;             // single DOM element
const GAB_MIN_SHOW_MS = 2500;
const GAB_COLORS = { liftosaur: 'var(--accent)', strava: '#FC5200', 'strava-sync': '#FC5200', 'strava-push': '#FC5200', hevy: '#7c3aed' };
const GAB_ICONS  = { liftosaur: '', strava: '', 'strava-sync': '', 'strava-push': '', hevy: '' };
const GAB_LABELS = { liftosaur: 'Liftosaur', hevy: 'Hevy', 'strava-sync': 'Strava', 'strava-push': 'Strava Push', strava: 'Strava' };

function _gabEnsureEl() {
  if (_gabEl) return _gabEl;
  const container = document.getElementById('global-activity-bar');
  if (!container) return null;
  const el = document.createElement('div');
  el.className = 'gab-item';
  el.id = 'gab-unified';
  el.innerHTML = `<div class="gab-inner">
    <div class="gab-spinner"></div>
    <div class="gab-track"><div class="gab-fill" style="background:var(--accent)"></div></div>
    <span class="gab-text"></span>
    <button class="gab-close" onclick="dismissActivityBar()" title="Dismiss">✕</button>
  </div>`;
  container.appendChild(el);
  _gabEl = el;
  return el;
}

function _gabRender() {
  const keys = Object.keys(_gabSources);
  if (!keys.length) {
    if (_gabEl && _gabEl.parentNode) { _gabEl.parentNode.removeChild(_gabEl); _gabEl = null; }
    return;
  }
  const el = _gabEnsureEl();
  if (!el) return;
  const activeKeys = keys.filter(k => !_gabSources[k].done);
  const allDone = activeKeys.length === 0;
  // Combined progress: average of all sources (done ones count as 100)
  const totalPct = keys.reduce((s, k) => s + (_gabSources[k].pct || 0), 0);
  const avgPct = Math.round(totalPct / keys.length);
  el.querySelector('.gab-fill').style.width = Math.min(100, avgPct) + '%';
  // Pick fill color: single source → that source's color, multi → accent
  if (keys.length === 1) {
    el.querySelector('.gab-fill').style.background = GAB_COLORS[keys[0]] || 'var(--accent)';
  } else {
    el.querySelector('.gab-fill').style.background = 'var(--accent)';
  }
  // Build status text
  let statusText;
  if (keys.length === 1) {
    statusText = _gabSources[keys[0]].text;
  } else {
    const parts = keys.map(k => {
      const s = _gabSources[k];
      const label = GAB_LABELS[k] || k;
      if (s.done) return `${label} done`;
      return `${label} ${Math.round(s.pct || 0)}%`;
    });
    statusText = `Syncing — ${parts.join(' · ')}`;
  }
  el.querySelector('.gab-text').textContent = statusText;
  // Spinner / done state
  if (allDone) {
    el.classList.add('gab-done');
  } else {
    el.classList.remove('gab-done');
  }
}

function showActivityBar(key, text, pct) {
  let src = _gabSources[key];
  if (!src) {
    src = { text: '', pct: 0, done: false, shownAt: Date.now(), hideTimer: null };
    _gabSources[key] = src;
  }
  if (src.hideTimer) { clearTimeout(src.hideTimer); src.hideTimer = null; }
  src.done = false;
  if (text != null) src.text = text;
  if (pct != null) src.pct = pct;
  _gabRender();
}

function updateActivityBar(key, text, pct) { showActivityBar(key, text, pct); }

function hideActivityBar(key, delay) {
  const src = _gabSources[key];
  if (!src) return;
  const elapsed = Date.now() - src.shownAt;
  const minWait = Math.max(0, GAB_MIN_SHOW_MS - elapsed);
  const totalDelay = minWait + (delay || 0);
  src.done = true;
  src.pct = 100;
  if (src.hideTimer) clearTimeout(src.hideTimer);
  src.hideTimer = setTimeout(() => {
    delete _gabSources[key];
    _gabRender();
  }, totalDelay);
  _gabRender();
}

function dismissActivityBar(key) {
  if (key) {
    const src = _gabSources[key];
    if (src && src.hideTimer) clearTimeout(src.hideTimer);
    delete _gabSources[key];
  } else {
    // Dismiss all
    Object.keys(_gabSources).forEach(k => {
      if (_gabSources[k].hideTimer) clearTimeout(_gabSources[k].hideTimer);
      delete _gabSources[k];
    });
  }
  _gabRender();
}

// Legacy compat wrappers (used by _pushWorkoutsToStrava)
function showGlobalBar(text, pct) { showActivityBar('strava-push', text, pct); }
function updateGlobalBar(text, pct) { showActivityBar('strava-push', text, pct); }
function hideGlobalBar() { hideActivityBar('strava-push'); }


// Core: push a list of workouts to Strava with progress on the global bar
async function _pushWorkoutsToStrava(eligible, label) {
  if (!eligible.length) {
    showGlobalBar(`${label}: no matching workouts.`, 100);
    setTimeout(hideGlobalBar, 3000);
    return;
  }

  const token = await getValidStravaToken();
  if (!token) {
    showGlobalBar(`${label}: not connected to Strava.`, 0);
    setTimeout(hideGlobalBar, 4000);
    return;
  }

  const pushedIds = _getPushedIds();
  showGlobalBar(`${label}: 0 / ${eligible.length}…`, 0);

  let pushed = 0, skipped = 0, failed = 0;
  for (let i = 0; i < eligible.length; i++) {
    const w = eligible[i];
    const pct = ((i + 1) / eligible.length * 100).toFixed(1);
    updateGlobalBar(`${label}: ${i + 1} / ${eligible.length}…`, pct);

    try {
      const getRes = await fetch(`https://www.strava.com/api/v3/activities/${w.stravaId}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (getRes.status === 429) {
        const wait = parseInt(getRes.headers.get('X-Retry-After') || getRes.headers.get('Retry-After') || '900');
        updateGlobalBar(`Rate limited — resuming in ${wait}s…`, pct);
        await new Promise(res => setTimeout(res, wait * 1000));
        i--; continue;
      }
      if (getRes.status === 403 || getRes.status === 401) {
        updateGlobalBar(`${label}: re-authorization needed.`, pct);
        failed = eligible.length - i;
        break;
      }
      if (!getRes.ok) { failed++; continue; }

      const activity = await getRes.json();
      const existing = activity.description || '';
      const liftText = formatWorkoutForStrava(w);

      let newDesc;
      const markerIdx = existing.indexOf(STRAVA_PUSH_MARKER);
      if (markerIdx >= 0) {
        const existingBlock = existing.substring(markerIdx);
        if (existingBlock.trim() === liftText.trim()) {
          skipped++;
          pushedIds.add(w.stravaId);
          _savePushedIds(pushedIds);
          continue;
        }
        newDesc = existing.substring(0, markerIdx).trimEnd() + (markerIdx > 0 ? '\n\n' : '') + liftText;
      } else {
        newDesc = existing ? existing.trimEnd() + '\n\n' + liftText : liftText;
      }

      const putRes = await fetch(`https://www.strava.com/api/v3/activities/${w.stravaId}`, {
        method: 'PUT',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ description: newDesc })
      });
      if (putRes.status === 429) {
        const wait = parseInt(putRes.headers.get('X-Retry-After') || putRes.headers.get('Retry-After') || '900');
        updateGlobalBar(`Rate limited — resuming in ${wait}s…`, pct);
        await new Promise(res => setTimeout(res, wait * 1000));
        i--; continue;
      }
      if (putRes.ok) {
        pushed++;
        pushedIds.add(w.stravaId);
        _savePushedIds(pushedIds);
      } else { failed++; }
    } catch {
      failed++;
    }
  }

  const parts = [`${pushed} pushed`];
  if (skipped) parts.push(`${skipped} up-to-date`);
  if (failed) parts.push(`${failed} failed`);
  updateGlobalBar(`${label}: ${parts.join(', ')}`, 100);
  setTimeout(hideGlobalBar, 5000);
}

// Auto-push: only net-new workouts not yet pushed
async function autoPushNewToStrava() {
  if (!isStravaAutoPush()) return;
  const pushedIds = _getPushedIds();
  const cutoff = new Date(Date.now() - 7 * 86400000); // only last 7 days
  const eligible = allWorkouts.filter(w =>
    w.stravaId && (w.exercises || []).length > 0 && !pushedIds.has(w.stravaId) && w.date >= cutoff
  );
  if (!eligible.length) return; // nothing new, stay silent
  await _pushWorkoutsToStrava(eligible, 'Auto-push');
}

// ── Strava period helper ─────────────────────────────────────
function getStravaPeriodDays() { return null; } // always load all history

let _stravaIsSyncing = false;

async function syncStravaActivities(forceFullResync = false) {
  if (_stravaIsSyncing || _sourceSyncState.strava?.status === 'syncing') return;
  _setSourceSyncState('strava', 'syncing');

  const token = await getValidStravaToken();
  if (!token) { showStravaError('Not connected to Strava.'); return; }

  const progress = document.getElementById('strava-progress');
  const bar      = document.getElementById('strava-bar');
  const statusEl = document.getElementById('strava-status');
  const errEl    = document.getElementById('strava-error');
  if (errEl) errEl.style.display = 'none';
  progress.style.display = 'block';
  bar.style.width = '2%';
  showActivityBar('strava-sync', 'Syncing Strava activities…', 2);

  // If there's an active rate-limit, wait it out before trying anything
  if (_stravaRateLimitUntil > Date.now()) {
    _stravaIsSyncing = true;
    try { await _waitStravaRateLimit(statusEl); } finally { _stravaIsSyncing = false; }
  }

  _stravaIsSyncing = true;
  bar.style.width = '5%';
  statusEl.textContent = 'Fetching activity list…';
  updateActivityBar('strava-sync', 'Strava — fetching activity list…', 5);

  try {
    await clearAllSampleData();
    // ── Step 1: use existing in-memory activities (for incremental sync) ──
    const existing = forceFullResync ? [] : (stravaActivities || []);
    const cachedIds = new Set(existing.map(a => a.id));

    // ── Step 2: paginate summary list (newest-first, period-filtered) ──
    // Incremental: use newest cached activity as anchor (1-day overlap buffer)
    let afterParam = '';
    if (!forceFullResync && existing.length) {
      const newest = existing.reduce((a, b) =>
        new Date(a.start_date) > new Date(b.start_date) ? a : b);
      const afterUnix = Math.floor(new Date(newest.start_date).getTime() / 1000) - 86400;
      afterParam = `&after=${afterUnix}`;
    } else {
      const periodDays = getStravaPeriodDays();
      const afterUnix = periodDays ? Math.floor((Date.now() - periodDays * 86400_000) / 1000) : null;
      afterParam = afterUnix ? `&after=${afterUnix}` : '';
    }

    const summaries = [];
    const MAX_PAGES = 100;
    let page = 1;
    let earlyStop = false;
    while (page <= MAX_PAGES) {
      const r = await rateAwareFetch(
        `${STRAVA_API}/athlete/activities?per_page=200&page=${page}${afterParam}`, token, statusEl);
      if (!r.ok) throw new Error(`List error: ${r.status} ${r.statusText}`);
      const batch = await r.json();
      if (!batch.length) break;
      summaries.push(...batch);
      // Incremental sync early-termination: stop when entire page is already cached
      if (!forceFullResync && batch.every(s => cachedIds.has(s.id))) {
        earlyStop = true;
        break;
      }
      page++;
      bar.style.width = '10%';
      const msg = `Found ${summaries.length} activities…`;
      statusEl.textContent = msg;
      updateActivityBar('strava-sync', `Strava — ${msg}`, 10);
    }

    if (!summaries.length) {
      setLastSync('strava');
      statusEl.textContent = 'No activities found.';
      updateActivityBar('strava-sync', 'Strava — no activities found', 100);
      setTimeout(() => { progress.style.display = 'none'; }, 2000);
      hideActivityBar('strava-sync', 2000);
      return;
    }

    // ── Step 3: resolve new activities ──
    const toFetch = summaries
      .filter(s => !cachedIds.has(s.id))
      .sort((a, b) => new Date(b.start_date) - new Date(a.start_date));

    if (!toFetch.length) {
      statusEl.textContent = `All ${summaries.length} activities already synced.`;
      stravaActivities = existing;
      await updateStravaConnectUI();
      setLastSync('strava');
      updateActivityBar('strava-sync', `Strava — ${summaries.length} activities up to date`, 100);
      setTimeout(() => { progress.style.display = 'none'; }, 2000);
      hideActivityBar('strava-sync', 2000);
      showDashboard();
      return;
    }

    const allActivities = [...existing];

    // Light sync: use summary data directly (no per-activity API calls)
    const msg = `${summaries.length} total · saving ${toFetch.length} new…`;
    statusEl.textContent = msg;
    updateActivityBar('strava-sync', `Strava — ${msg}`, 50);
    const newStripped = toFetch.map(stripGPS);
    allActivities.push(...newStripped);
    bar.style.width = '95%';

    bar.style.width = '100%';
    statusEl.textContent = `Done — ${allActivities.length} activities total.`;
    stravaActivities = allActivities;
    await updateStravaConnectUI();
    if (newStripped.length) await syncWorkoutsToCloud('strava', newStripped);
    setLastSync('strava');
    updateActivityBar('strava-sync', `Strava — ${allActivities.length} activities synced`, 100);
    setTimeout(() => { progress.style.display = 'none'; }, 1500);
    hideActivityBar('strava-sync', 2000);
    showDashboard();

  } catch (e) {
    showStravaError('Could not sync Strava activities. Check your internet connection and try again.');
    progress.style.display = 'none';
    updateActivityBar('strava-sync', 'Strava — sync failed', 100);
    hideActivityBar('strava-sync', 3000);
  } finally {
    _stravaIsSyncing = false;
  }
}

// ── Formatting helpers ────────────────────────────────────────
function fmtPreciseDuration(seconds) {
  if (!seconds) return '0:00';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.round(seconds % 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}:${String(s).padStart(2, '0')}`;
}
function fmtDistance(meters) {
  if (!meters) return '—';
  const km = meters / 1000;
  return km >= 1 ? `${km.toFixed(1)} km` : `${Math.round(meters)} m`;
}
function fmtPace(mps) {
  if (!mps) return '—';
  const secPerKm = 1000 / mps;
  const m = Math.floor(secPerKm / 60);
  const s = Math.round(secPerKm % 60);
  return `${m}:${String(s).padStart(2, '0')} /km`;
}
function fmtSpeed(mps) { return `${(mps * 3.6).toFixed(1)} km/h`; }
function isRunLike(t)  { return ['Run','VirtualRun','TrailRun'].includes(t); }
function isRideLike(t) { return ['Ride','VirtualRide','EBikeRide','MountainBikeRide','GravelRide'].includes(t); }

// ── Filtering ─────────────────────────────────────────────────
// All activity charts use the same canonical sessions as the workout list.
// Missing measurements stay absent; raw provider records are never counted twice.
function getAnalyticsActivities() {
  return allWorkouts.map(window.BarbellisticsWorkoutModel.toActivity);
}

function getFilteredStravaActivities() {
  if (_local) return getFilteredWorkouts().map(window.BarbellisticsWorkoutModel.toActivity);
  const activities = getAnalyticsActivities();
  if (!activePeriod) return activities;
  const { start, end } = getPeriodRange();
  if (!start) return activities;
  return activities.filter(a => {
    const d = new Date(a.start_date);
    return d >= start && (!end || d <= end);
  });
}

// ── CrossFit / HIIT tab ───────────────────────────────────────
function getFilteredHiitActivities() {
  if (_local) return getFilteredStravaActivities().filter(a => STRAVA_HIIT_TYPES.has(a.sport_type || a.type || ''));
  const acts = getAnalyticsActivities().filter(a => STRAVA_HIIT_TYPES.has(a.sport_type || a.type || ''));
  if (!activePeriod) return acts;
  const { start, end } = getPeriodRange();
  if (!start) return acts;
  return acts.filter(a => {
    const d = new Date(a.start_date);
    return d >= start && (!end || d <= end);
  });
}

function renderCrossfitStats(acts) {
  const totalSessions = acts.length;
  const totalTime  = acts.reduce((s, a) => s + (a.moving_time || a.elapsed_time || 0), 0);
  const avgDurSec  = totalSessions ? Math.round(totalTime / totalSessions) : 0;
  const totalCal   = acts.reduce((s, a) => s + (a.calories || 0), 0);
  const hrActs     = acts.filter(a => a.average_heartrate);
  const avgHR      = hrActs.length ? Math.round(hrActs.reduce((s, a) => s + a.average_heartrate, 0) / hrActs.length) : null;
  const typeCounts = {};
  acts.forEach(a => { const t = a.sport_type || a.type || 'Unknown'; typeCounts[t] = (typeCounts[t] || 0) + 1; });
  const topType = Object.entries(typeCounts).sort((a, b) => b[1] - a[1])[0];

  const HIIT_COLOR = categoryColor('hiit');
  document.getElementById('crossfit-stats').innerHTML = `
    <div class="stat-card" style="border-color:color-mix(in srgb, var(--cat-hiit) 30%, transparent)">
      <div class="label">Sessions</div>
      <div class="value" style="color:${HIIT_COLOR}">${totalSessions}</div>
      <div class="sub">${topType ? `${topType[0]} ×${topType[1]}` : ''}</div>
    </div>
    <div class="stat-card blue">
      <div class="label">Avg Duration</div>
      <div class="value">${fmtDuration(avgDurSec)}</div>
      <div class="sub">${fmtDuration(totalTime)} total</div>
    </div>
    ${avgHR ? `<div class="stat-card" style="border-color:rgba(220,38,38,.3)"><div class="label">Avg Heart Rate</div><div class="value" style="color:#dc2626">${avgHR}</div><div class="sub">bpm</div></div>` : ''}
    ${totalCal ? `<div class="stat-card green"><div class="label">Total Calories</div><div class="value">${(totalCal / 1000).toFixed(1)}k</div><div class="sub">kcal</div></div>` : ''}
  `;
}

function renderCrossfitCharts(acts) {
  const HIIT_COLOR = categoryColor('hiit');
  const sorted = [...acts].sort((a, b) => new Date(a.start_date) - new Date(b.start_date));
  const { start: pStart, end: pEnd } = getPeriodRange();
  const now = new Date(); now.setHours(23, 59, 59, 999);
  const periodStart = pStart || (sorted.length ? new Date(sorted[0].start_date) : now);
  const periodEnd   = pEnd   || now;
  const monthly = (periodEnd - periodStart) / 86400000 >= 365;

  // ── Session Frequency ──────────────────────────────────────
  if (monthly) {
    const mKeys = generateMonthKeys(periodStart, periodEnd);
    const mCount = {};
    acts.forEach(a => { const mk = localMonthStr(new Date(a.start_date)); mCount[mk] = (mCount[mk] || 0) + 1; });
    charts.crossfitFreqChart = upsertChart('crossfitFreq', {
      type: 'bar',
      data: { labels: mKeys.map(fmtMonthLabel), datasets: [{ label: 'Sessions', data: mKeys.map(k => mCount[k] || 0), backgroundColor: HIIT_COLOR + '99', borderColor: HIIT_COLOR, borderWidth: 1 }] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } },
        scales: { x: { ticks: { color: cv('--muted'), maxTicksLimit: 16 } }, y: { ticks: { color: cv('--muted') }, beginAtZero: true } } }
    });
  } else {
    const wKeys = generateWeekKeys(periodStart, periodEnd);
    const wCount = {};
    acts.forEach(a => {
      const d = new Date(a.start_date);
      const mon = new Date(d); mon.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      const key = localDateStr(mon);
      wCount[key] = (wCount[key] || 0) + 1;
    });
    const wLabels = wKeys.map(k => { const d = new Date(k); return d.toLocaleDateString('en', { month: 'short', day: 'numeric' }); });
    charts.crossfitFreqChart = upsertChart('crossfitFreq', {
      type: 'bar',
      data: { labels: wLabels, datasets: [{ label: 'Sessions', data: wKeys.map(k => wCount[k] || 0), backgroundColor: HIIT_COLOR + '99', borderColor: HIIT_COLOR, borderWidth: 1 }] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } },
        scales: { x: { ticks: { color: cv('--muted'), maxRotation: 45, maxTicksLimit: 12 } }, y: { ticks: { color: cv('--muted') }, beginAtZero: true } } }
    });
  }

  // ── Effort Distribution ────────────────────────────────
  {
    const hiitWorkouts = getFilteredWorkouts().filter(w => w.workoutType === 'hiit' && w.effortScore != null);
    const buckets = { 'Low (0–25)': 0, 'Moderate (25–50)': 0, 'High (50–75)': 0, 'Intense (75–100)': 0 };
    hiitWorkouts.forEach(w => {
      if (w.effortScore > 75) buckets['Intense (75–100)']++;
      else if (w.effortScore > 50) buckets['High (50–75)']++;
      else if (w.effortScore > 25) buckets['Moderate (25–50)']++;
      else buckets['Low (0–25)']++;
    });
    upsertChart('crossfitEffortDist', {
      type: 'doughnut',
      data: { labels: Object.keys(buckets), datasets: [{ data: Object.values(buckets), backgroundColor: ['#9ca3af', '#2196f3', BRAND.accent, '#ef4444'], borderWidth: 0 }] },
      options: { responsive: true, maintainAspectRatio: false, cutout: '40%',
        plugins: {
          legend: { display: true, position: 'bottom', labels: { color: cv('--muted'), font: { size: 11 }, padding: 10, usePointStyle: true, pointStyle: 'circle' } },
          tooltip: { callbacks: { label: ctx => { const total = hiitWorkouts.length; return ` ${ctx.label}: ${ctx.raw} sessions (${total ? ((ctx.raw/total)*100).toFixed(1) : 0}%)`; } } }
        }
      }
    });
  }

  // ── Avg Heart Rate Trend ──────────────────────────────────
  const hrActs = sorted.filter(a => a.average_heartrate);
  const hrCard = document.getElementById('crossfitHRChart')?.closest('.chart-card');
  if (hrActs.length) {
    if (hrCard) hrCard.style.display = ''; // a period without HR hid it; show it again
    charts.crossfitHRChart = upsertChart('crossfitHR', {
      type: 'line',
      data: {
        labels: hrActs.map(a => new Date(a.start_date).toLocaleDateString('en', { month: 'short', day: 'numeric' })),
        datasets: [{ label: 'Avg HR (bpm)', data: hrActs.map(a => Math.round(a.average_heartrate)),
          borderColor: '#dc2626', backgroundColor: '#dc262620', pointRadius: 3, cubicInterpolationMode: 'monotone', fill: true }]
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } },
        scales: { x: { ticks: { color: cv('--muted'), maxRotation: 45, maxTicksLimit: 12 } }, y: { ticks: { color: cv('--muted') }, beginAtZero: false } } }
    });
  } else {
    // Clear chart area if no HR data
    const canvas = document.getElementById('crossfitHRChart');
    if (canvas) { const ctx = canvas.getContext('2d'); ctx.clearRect(0, 0, canvas.width, canvas.height); }
    const wrap = canvas && canvas.closest('.chart-card');
    if (wrap) wrap.style.display = 'none';
  }

  // ── Duration per Session ──────────────────────────────────
  charts.crossfitDurChart = upsertChart('crossfitDur', {
    type: 'bar',
    data: {
      labels: sorted.map(a => new Date(a.start_date).toLocaleDateString('en', { month: 'short', day: 'numeric' })),
      datasets: [{ label: 'Duration (min)', data: sorted.map(a => Math.round((a.moving_time || a.elapsed_time || 0) / 60)),
        backgroundColor: HIIT_COLOR + '99', borderColor: HIIT_COLOR, borderWidth: 1 }]
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } },
      scales: { x: { ticks: { color: cv('--muted'), maxRotation: 45, maxTicksLimit: 12 } }, y: { ticks: { color: cv('--muted') }, beginAtZero: true } } }
  });
}

// ── Comparison Tab ────────────────────────────────────────────

let _cmpMetric = 'volume';
let _cmpCumulData = null; // cached cumulative data for metric switching
let _cmpMuscleFilter = '';  // '' = all, or muscle group name
let _cmpExerciseFilter = ''; // '' = all, or exercise name

function getPreviousPeriodRange() {
  if (!activePeriod) return null; // all-time: no comparison

  const { start, end } = getPeriodRange();
  if (!start) return null;
  if (_local) {
    const days = calendarDaySpan(localDateStr(start), localDateStr(end)) + 1;
    if (days < 1) return null;
    const prevStart = new Date(start);
    // This week so far is compared with the same weekdays last week.
    prevStart.setDate(prevStart.getDate() - (activePeriod === 'this-week' ? 7 : days));
    const prevEnd = new Date(prevStart);
    prevEnd.setDate(prevEnd.getDate() + days - 1);
    prevEnd.setHours(23, 59, 59, 999);
    return { start: prevStart, end: prevEnd };
  }

  if (typeof activePeriod === 'number') {
    const prevStart = new Date(start);
    prevStart.setDate(prevStart.getDate() - activePeriod);
    return { start: prevStart, end: new Date(start.getTime() - 1) };
  }

  if (activePeriod === 'this-week') {
    const prevStart = new Date(start);
    prevStart.setDate(prevStart.getDate() - 7);
    const prevEnd = new Date(start.getTime() - 1);
    return { start: prevStart, end: prevEnd };
  }

  if (activePeriod === 'last-week') {
    const prevStart = new Date(start);
    prevStart.setDate(prevStart.getDate() - 7);
    const prevEnd = new Date(start.getTime() - 1);
    return { start: prevStart, end: prevEnd };
  }

  if (activePeriod === 'custom' && start) {
    const dur = (end || new Date()).getTime() - start.getTime();
    const prevStart = new Date(start.getTime() - dur);
    const prevEnd = new Date(start.getTime() - 1);
    return { start: prevStart, end: prevEnd };
  }

  return null;
}

function comparisonExerciseKey(exercise) {
  return _local ? analyticsExerciseKey(exercise) : exercise.name;
}

function computeCumulativeMetrics(ws, periodStart, periodDays, muscleFilter, exerciseFilter) {
  const buckets = { volume: new Array(periodDays).fill(0), sets: new Array(periodDays).fill(0),
    reps: new Array(periodDays).fill(0), effort: new Array(periodDays).fill(0),
    workouts: new Array(periodDays).fill(0), duration: new Array(periodDays).fill(0) };

  for (const w of ws) {
    const dayOffset = _local ? calendarDaySpan(localDateStr(periodStart), workoutCalendarDay(w))
      : Math.floor((w.date.getTime() - periodStart.getTime()) / 86400000);
    if (dayOffset < 0 || dayOffset >= periodDays) continue;

    // If filtering by muscle/exercise, check if workout has matching exercises
    let hasMatch = !muscleFilter && !exerciseFilter;
    if (w.exercises && (muscleFilter || exerciseFilter)) {
      hasMatch = w.exercises.some(ex =>
        (!muscleFilter || ex.muscleGroup === muscleFilter || (ex.secondaryMuscleGroups || []).includes(muscleFilter)) &&
        (!exerciseFilter || comparisonExerciseKey(ex) === exerciseFilter)
      );
    }
    if (!hasMatch && (muscleFilter || exerciseFilter)) continue;

    buckets.workouts[dayOffset] += 1;
    buckets.effort[dayOffset] += (w.effortScore || 0);
    buckets.duration[dayOffset] += (w.duration || w.movingTime || 0);

    if (w.exercises) {
      for (const ex of w.exercises) {
        if (muscleFilter && ex.muscleGroup !== muscleFilter && !(ex.secondaryMuscleGroups || []).includes(muscleFilter)) continue;
        if (exerciseFilter && comparisonExerciseKey(ex) !== exerciseFilter) continue;
        for (const s of ex.sets) {
          buckets.sets[dayOffset] += 1;
          buckets.reps[dayOffset] += (s.reps || 0);
          buckets.volume[dayOffset] += effectiveSetWeight(ex.name, s.weight, s.unit) * (s.reps || 0);
        }
      }
    }
  }

  // Convert to cumulative
  for (const key of Object.keys(buckets)) {
    for (let i = 1; i < periodDays; i++) {
      buckets[key][i] += buckets[key][i - 1];
    }
  }

  return buckets;
}

function renderComparisonTab(fw) {
  const prevRange = getPreviousPeriodRange();
  const noPeriodEl = document.getElementById('cmp-no-period');
  const contentEl = document.getElementById('cmp-period-content');

  if (!prevRange) {
    if (noPeriodEl) noPeriodEl.style.display = '';
    if (contentEl) contentEl.style.display = 'none';
  } else {
    if (noPeriodEl) noPeriodEl.style.display = 'none';
    if (contentEl) contentEl.style.display = '';

    const { start: curStart, end: curEnd } = getPeriodRange();
    const now = curEnd || new Date();
    const periodDays = (_local ? calendarDaySpan(localDateStr(curStart), localDateStr(now))
      : Math.ceil((now.getTime() - curStart.getTime()) / 86400000)) + 1;

    const src = allWorkouts.length ? allWorkouts : workouts;
    const curWs = workoutsInPeriod(src, curStart, now);
    const prevWs = workoutsInPeriod(src, prevRange.start, prevRange.end);

    // Populate muscle group pills + exercise dropdown
    _populateCmpFilters(curWs.concat(prevWs));

    const curCumul = computeCumulativeMetrics(curWs, curStart, periodDays, _cmpMuscleFilter, _cmpExerciseFilter);
    const prevCumul = computeCumulativeMetrics(prevWs, prevRange.start, periodDays, _cmpMuscleFilter, _cmpExerciseFilter);

    _cmpCumulData = { curCumul, prevCumul, periodDays, curStart, prevStart: prevRange.start };

    // Render summary cards
    renderCmpSummaryCards(curCumul, prevCumul, periodDays);

    // Render race chart
    renderCmpRaceChart();
  }
}

function _populateCmpFilters(ws) {
  // Muscle group pills
  const pillsCont = document.getElementById('cmp-muscle-pills');
  if (pillsCont && !pillsCont.dataset.init) {
    pillsCont.dataset.init = '1';
    const groups = Object.keys(MUSCLE_COLORS);
    let h = '<button class="cmp-muscle-pill' + (!_cmpMuscleFilter ? ' active' : '') + '" onclick="setCmpMuscleFilter(\'\',this)">All</button>';
    for (const g of groups) {
      const c = MUSCLE_COLORS[g];
      const isAct = _cmpMuscleFilter === g;
      h += `<button class="cmp-muscle-pill${isAct ? ' active' : ''}" onclick="setCmpMuscleFilter('${g}',this)" style="${isAct ? 'background:' + c : ''}">${g}</button>`;
    }
    pillsCont.innerHTML = h;
  }

  // Exercise dropdown sorted by frequency
  const sel = document.getElementById('cmp-exercise-filter');
  if (!sel) return;
  const freq = Object.create(null);
  for (const w of ws) {
    if (!w.exercises) continue;
    for (const ex of w.exercises) {
      if (_cmpMuscleFilter && ex.muscleGroup !== _cmpMuscleFilter && !(ex.secondaryMuscleGroups || []).includes(_cmpMuscleFilter)) continue;
      const key = comparisonExerciseKey(ex);
      freq[key] = (freq[key] || 0) + 1;
    }
  }
  if (_local && !freq[_cmpExerciseFilter]) _cmpExerciseFilter = '';
  const sorted = Object.entries(freq).sort((a, b) => b[1] - a[1]);
  let opts = '<option value="">All exercises</option>';
  for (const [name, count] of sorted) {
    const selected = _cmpExerciseFilter === name ? ' selected' : '';
    opts += `<option value="${escapeHtml(name)}"${selected}>${escapeHtml(name)} (${count})</option>`;
  }
  sel.innerHTML = opts;
}

function setCmpMuscleFilter(group, btn) {
  _cmpMuscleFilter = group;
  _cmpExerciseFilter = ''; // reset exercise when muscle changes
  // Reset pill init so it re-renders active state
  const pillsCont = document.getElementById('cmp-muscle-pills');
  if (pillsCont) delete pillsCont.dataset.init;
  const fw = getFilteredWorkouts();
  renderComparisonTab(fw);
}

function setCmpExerciseFilter(val) {
  _cmpExerciseFilter = val;
  const fw = getFilteredWorkouts();
  // Re-render just the period section (not full tab to avoid resetting pills)
  const prevRange = getPreviousPeriodRange();
  if (!prevRange) return;
  const { start: curStart, end: curEnd } = getPeriodRange();
  const now = curEnd || new Date();
  const periodDays = (_local ? calendarDaySpan(localDateStr(curStart), localDateStr(now))
    : Math.ceil((now.getTime() - curStart.getTime()) / 86400000)) + 1;
  const src = allWorkouts.length ? allWorkouts : workouts;
  const curWs = workoutsInPeriod(src, curStart, now);
  const prevWs = workoutsInPeriod(src, prevRange.start, prevRange.end);
  const curCumul = computeCumulativeMetrics(curWs, curStart, periodDays, _cmpMuscleFilter, _cmpExerciseFilter);
  const prevCumul = computeCumulativeMetrics(prevWs, prevRange.start, periodDays, _cmpMuscleFilter, _cmpExerciseFilter);
  _cmpCumulData = { curCumul, prevCumul, periodDays, curStart, prevStart: prevRange.start };
  renderCmpSummaryCards(curCumul, prevCumul, periodDays);
  renderCmpRaceChart();
}

function renderCmpSummaryCards(cur, prev, days) {
  const grid = document.getElementById('cmp-summary-grid');
  if (!grid) return;

  const unit = dispUnit();
  const metrics = [
    { key: 'volume', label: 'Volume', fmt: v => fmtNum(v) + ' ' + unit },
    { key: 'sets', label: 'Sets', fmt: v => fmtNum(v) },
    { key: 'reps', label: 'Reps', fmt: v => fmtNum(v) },
    { key: 'effort', label: 'Effort', fmt: v => Math.round(v) },
    { key: 'workouts', label: 'Workouts', fmt: v => v },
    { key: 'duration', label: 'Duration', fmt: v => fmtDuration(v) },
  ];

  let html = '';
  for (const m of metrics) {
    const curVal = cur[m.key][days - 1] || 0;
    const prevVal = prev[m.key][days - 1] || 0;
    const pct = prevVal > 0 ? ((curVal - prevVal) / prevVal * 100) : (curVal > 0 ? 100 : 0);
    const changeClass = pct > 0 ? 'cmp-change-pos' : pct < 0 ? 'cmp-change-neg' : 'cmp-change-zero';
    const sign = pct > 0 ? '+' : '';
    const activeClass = m.key === _cmpMetric ? ' active' : '';
    html += `<div class="cmp-summary-card${activeClass}" onclick="setCmpMetric('${m.key}')">
      <div class="cmp-summary-label">${m.label}</div>
      <div class="cmp-summary-value">${m.fmt(curVal)}<span class="cmp-change ${changeClass}">${sign}${Math.round(pct)}%</span></div>
      <div class="cmp-summary-sub">prev: ${m.fmt(prevVal)}</div>
    </div>`;
  }
  grid.innerHTML = html;
}

function renderCmpRaceChart() {
  if (!_cmpCumulData) return;
  const { curCumul, prevCumul, periodDays, curStart, prevStart } = _cmpCumulData;
  const metric = _cmpMetric;
  const _MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const fmtD = d => _MONTHS[d.getMonth()] + ' ' + d.getDate();
  const labels = [];
  for (let i = 0; i < periodDays; i++) {
    const d = new Date(curStart); d.setDate(d.getDate() + i);
    labels.push(fmtD(d));
  }

  const curData = curCumul[metric];
  const prevData = prevCumul[metric];

  const unit = dispUnit();
  const metricLabels = {
    volume: 'Volume (' + unit + ')', sets: 'Sets', reps: 'Reps',
    effort: 'Effort Score', workouts: 'Workouts', duration: 'Duration (min)'
  };

  // For duration, convert seconds to minutes for display
  const displayCur = metric === 'duration' ? curData.map(v => Math.round(v / 60)) : curData;
  const displayPrev = metric === 'duration' ? prevData.map(v => Math.round(v / 60)) : prevData;

  upsertChart('cmpRace', {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: 'Current Period',
          data: displayCur,
          borderColor: cv('--accent'),
          backgroundColor: verticalFade(cv('--accent'), 0.2),
          fill: true,
          cubicInterpolationMode: 'monotone',
          pointRadius: 0,
          pointHoverRadius: 4,
          borderWidth: 2.5,
        },
        {
          label: 'Previous Period',
          data: displayPrev,
          borderColor: cv('--muted'),
          backgroundColor: 'transparent',
          fill: false,
          cubicInterpolationMode: 'monotone',
          pointRadius: 0,
          pointHoverRadius: 4,
          borderWidth: 2,
          borderDash: [6, 3],
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      // Desktop: a day opens the workouts recorded that day (the current period first,
      // otherwise the matching day of the previous period).
      ...(_local ? {
        onClick: (e, els) => {
          if (!els.length) return;
          const i = els[0].index;
          const dayIn = start => { const d = new Date(start); d.setDate(d.getDate() + i); return localDateStr(d); };
          const src = allWorkouts.length ? allWorkouts : workouts;
          const on = ds => src.filter(w => localDateStr(workoutDisplayDate(w)) === ds)
            .sort((a, b) => workoutDisplayDate(a) - workoutDisplayDate(b));
          const matches = on(dayIn(curStart));
          const fallback = matches.length ? matches : (prevStart ? on(dayIn(prevStart)) : []);
          if (fallback.length) window.BarbellisticsLocalUI.openEvidence(fallback);
        },
        onHover: (e, els) => { e.native.target.style.cursor = els.length ? 'pointer' : 'default'; },
      } : {}),
      plugins: {
        bbCrosshair: { enabled: true },
        legend: { display: true, position: 'bottom', labels: { color: cv('--muted'), font: { size: 11 }, padding: 10, usePointStyle: true, pointStyle: 'circle' } },
        tooltip: {
          callbacks: {
            title: ctx => {
              const i = ctx[0].dataIndex;
              const cd = new Date(curStart); cd.setDate(cd.getDate() + i);
              const pd = new Date(prevStart); pd.setDate(pd.getDate() + i);
              return fmtD(cd) + '  vs  ' + fmtD(pd);
            },
            label: ctx => {
              const val = ctx.raw;
              if (metric === 'volume') return ctx.dataset.label + ': ' + fmtNum(val) + ' ' + unit;
              if (metric === 'duration') return ctx.dataset.label + ': ' + val + ' min';
              return ctx.dataset.label + ': ' + fmtNum(val);
            },
            afterBody: ctx => {
              const cur = ctx.find(c => c.datasetIndex === 0), prev = ctx.find(c => c.datasetIndex === 1);
              if (!cur || !prev) return '';
              const diff = cur.raw - prev.raw;
              const unitText = metric === 'volume' ? ' ' + unit : metric === 'duration' ? ' min' : '';
              const day = `Day ${cur.dataIndex + 1} of ${periodDays}`;
              if (Math.abs(diff) < 1e-9) return ['', day + ' · level with the previous period'];
              const pct = prev.raw > 0 ? ` (${diff > 0 ? '+' : '−'}${Math.abs(diff / prev.raw * 100).toFixed(Math.abs(diff / prev.raw) < 0.1 ? 1 : 0)}%)` : '';
              return ['', `${diff > 0 ? '▲' : '▼'} ${fmtNum(Math.abs(diff))}${unitText}${pct} ${diff > 0 ? 'ahead of' : 'behind'} the previous period`, day];
            }
          }
        }
      },
      scales: {
        x: { ticks: { color: cv('--muted'), maxTicksLimit: 14, font: { size: 10 } }, grid: { display: false } },
        y: { beginAtZero: true, ticks: { color: cv('--muted'), callback: v => metric === 'volume' ? fmtNum(v) : v } }
      }
    }
  });
}

function setCmpMetric(metric) {
  _cmpMetric = metric;
  document.querySelectorAll('.cmp-summary-card').forEach((c, i) => {
    const keys = ['volume','sets','reps','effort','workouts','duration'];
    c.classList.toggle('active', keys[i] === metric);
  });
  renderCmpRaceChart();
}

// ── Strength Standards ────────────────────────────────────────

let _profileSaveTimer = null;

function debouncedSaveProfilePref(key, val) {
  clearTimeout(_profileSaveTimer);
  _profileSaveTimer = setTimeout(() => saveProfilePref(key, val), 800);
}

async function saveProfilePref(key, val) {
  clearTimeout(_profileSaveTimer);
  _prefs[key] = val || null;
  const result = await savePreferencesToCloud({ [key]: val || null });
  _showProfileSaveStatus(result && result.ok !== false);
  const fw = getFilteredWorkouts();
  renderStrengthStandards(fw);
}

function _showProfileSaveStatus(success) {
  const containerId = 'profile-save-status';
  let el = document.getElementById(containerId);
  if (!el) {
    const flexParent = document.getElementById('settings-sex')?.closest('div[style*="display:flex"]');
    if (!flexParent) return;
    el = document.createElement('span');
    el.id = containerId;
    el.style.cssText = 'font-size:var(--fs-base);font-weight:var(--fw-medium);margin-left:8px;padding:4px 10px;border-radius:6px;transition:opacity .4s;align-self:end;';
    flexParent.appendChild(el);
  }
  el.textContent = success ? '\u2713 Saved' : '\u2717 Save failed';
  el.style.color = success ? 'var(--accent)' : '#e53e3e';
  el.style.opacity = '1';
  clearTimeout(el._hideTimer);
  el._hideTimer = setTimeout(() => { el.style.opacity = '0'; }, 2000);
}

function ageBandFromAge(age) {
  if (!age || age < 20) return '20-29';
  if (age < 30) return '20-29';
  if (age < 40) return '30-39';
  if (age < 50) return '40-49';
  if (age < 60) return '50-59';
  if (age < 70) return '60-69';
  return '70+';
}

function findWeightClass(sex, bwKg) {
  const classes = sex === 'male'
    ? [59, 66, 74, 83, 93, 105, 120, 121]
    : [47, 52, 57, 63, 69, 76, 84, 85];

  // Find the bracket the user falls into
  for (let i = 0; i < classes.length; i++) {
    if (bwKg <= classes[i]) return classes[i];
  }
  return classes[classes.length - 1]; // heaviest class
}

function getAdjustedStandards(lift, sex, weightClass, ageBand) {
  const standards = _getStrengthStandards();
  if (!standards) return null;
  const liftData = standards[lift];
  if (!liftData || !liftData[sex]) return null;
  const raw = liftData[sex][weightClass];
  if (!raw) return null;

  const ageM = _getAgeMultipliers();
  const mult = (ageM[sex] && ageM[sex][ageBand]) || 1.0;
  const isKg = dispUnit() === 'kg';
  const conv = isKg ? 1 : 2.205;

  return {
    p25: Math.round(raw[0] * mult * conv),
    p50: Math.round(raw[1] * mult * conv),
    p75: Math.round(raw[2] * mult * conv),
    p100: raw[3] != null ? Math.round(raw[3] * conv) : null, // P100 not age-adjusted
  };
}

function _stdLevelInfo(val, std) {
  if (val == null) return { label: '—', style: 'background:var(--surface2);color:var(--muted)' };
  if (val < std.p25) return { label: 'Beginner', style: 'background:var(--surface2);color:var(--muted)' };
  if (val < std.p50) return { label: 'Novice', style: 'background:rgba(147,197,253,0.2);color:#60a5fa' };
  if (val < std.p75) return { label: 'Intermediate', style: 'background:rgba(96,165,250,0.2);color:#3b82f6' };
  if (std.p100 != null && val >= std.p100) return { label: 'Elite', style: 'background:rgba(29,78,216,0.2);color:#1d4ed8' };
  return { label: 'Advanced', style: `background:${BRAND.bg12};color:${BRAND.accent}` };
}

function _stdBarHTML(std, curVal, prevVal) {
  // Show each reference level explicitly; the scale also accommodates lifts above it.
  const maxVal = Math.max(std.p100 || std.p75 * 1.35, curVal || 0, prevVal || 0, 1);
  const position = value => Math.min(100, Math.max(0, value / maxVal * 100)).toFixed(1);
  const levels = [
    { label: 'Novice', value: std.p25 },
    { label: 'Intermediate', value: std.p50 },
    { label: 'Advanced', value: std.p75 },
    ...(std.p100 != null ? [{ label: 'Elite', value: std.p100 }] : []),
  ];
  const next = curVal == null ? null : levels.find(level => curVal < level.value);
  const summary = curVal == null ? (_stdWindow === 'all' ? 'No lift recorded yet' : 'No lift in the last 12 months') : next
    ? `${next.value - curVal} ${dispUnit()} to ${next.label} (${next.value} ${dispUnit()})`
    : 'Highest reference level reached';
  const marker = curVal == null ? '' : `<span class="std-scale-marker" style="left:${position(curVal)}%" aria-hidden="true"></span>`;
  const thresholds = levels.map(level => `<span class="std-scale-tick" style="left:${position(level.value)}%" aria-hidden="true"></span>`).join('');
  const referenceText = levels.map(level => `${level.label} ${level.value}`).join(' · ');
  return `<div class="std-scale" aria-label="${escapeHtml(summary)}. Reference levels: ${escapeHtml(referenceText)} ${escapeHtml(dispUnit())}">
    <div class="std-scale-track"><span class="std-scale-fill" style="width:${position(curVal || 0)}%"></span>${thresholds}${marker}</div>
    <div class="std-scale-summary">${escapeHtml(summary)}</div>
    <div class="std-scale-reference">${escapeHtml(referenceText)} <span>${escapeHtml(dispUnit())}</span></div>
  </div>`;
}

function _stdDeltaHTML(curVal, prevVal, unit) {
  if (curVal == null || prevVal == null) return '';
  const diff = curVal - prevVal;
  if (diff === 0) return `<div class="std-card-delta flat">No change from previous period</div>`;
  const arrow = diff > 0 ? '▲' : '▼';
  const cls = diff > 0 ? 'up' : 'down';
  return `<div class="std-card-delta ${cls}">${arrow} ${Math.abs(diff)} ${unit} vs previous period</div>`;
}

function setStdMetric(metric, btn) {
  _stdMetric = metric;
  btn.parentElement.querySelectorAll('.mtog').forEach(b => b.classList.toggle('active', b === btn));
  renderStrengthStandards(getFilteredWorkouts());
}

function setStdWindow(win) {
  if (win !== 'recent' && win !== 'all') return;
  _stdWindow = win;
  try { localStorage.setItem('barbellistics_std_window', win); }
  catch (e) { console.warn('Could not save the standards window:', e); }
  renderStrengthStandards(getFilteredWorkouts());
}
document.addEventListener('click', event => {
  const btn = event.target.closest?.('[data-std-window]');
  if (btn) setStdWindow(btn.dataset.stdWindow);
});

// A standards card opens Strength Progress for the exercise behind its number,
// on the metric the card shows (Est. 1RM or Max Weight).
function openStandardProgress(card) {
  const exKey = card?.dataset.exKey;
  if (!exKey) return;
  // Don't land on an empty chart: widen the range if this lift has nothing in it.
  if (progressRangeStart() && !progressHistory(exKey).length) setProgressRange('all');
  gotoStrengthProgress(exKey, _stdMetric === 'true-max' ? 'weight' : 'e1rm');
}
document.addEventListener('click', event => {
  const card = event.target.closest?.('#std-bars-container .std-card-link');
  if (card) openStandardProgress(card);
});
document.addEventListener('keydown', event => {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  const card = event.target.closest?.('#std-bars-container .std-card-link');
  if (!card || card !== event.target) return;
  event.preventDefault();
  openStandardProgress(card);
});

// Current and comparison workouts for Strength Standards. Independent of the
// toolbar period: "recent" = last 12 months vs the 12 months before;
// "all" = all-time best vs your all-time best as of a year ago.
function strengthStandardsWindows() {
  const yearAgo = Date.now() - 365 * 86400000;
  const twoYearsAgo = Date.now() - 2 * 365 * 86400000;
  const src = allLiftWorkouts();
  if (_stdWindow === 'all') return { cur: src, prev: src.filter(w => +w.date < yearAgo) };
  return { cur: src.filter(w => +w.date >= yearAgo), prev: src.filter(w => +w.date >= twoYearsAgo && +w.date < yearAgo) };
}

function renderStrengthStandards(fw) {
  const container = document.getElementById('std-bars-container');
  if (!container) return;

  // Time basis: fixed windows, independent of the toolbar period.
  document.querySelectorAll('[data-std-window]').forEach(b => {
    const on = b.dataset.stdWindow === _stdWindow;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', String(on));
  });
  const winNote = document.getElementById('std-window-note');
  if (winNote) {
    const recentEmpty = _stdWindow === 'recent' && !strengthStandardsWindows().cur.length;
    winNote.textContent = _stdWindow === 'all'
      ? 'All-time best, compared with your all-time best a year ago.'
      : recentEmpty ? 'No lifts logged in the last 12 months. Choose All time to see your best ever.'
      : 'Best of the last 12 months, compared with the 12 months before.';
  }

  // Display profile info
  const sexDisplay = document.getElementById('std-sex-display');
  const ageDisplay = document.getElementById('std-age-display');
  const bwDisplay = document.getElementById('std-bw-display');
  const bwKg = getBodyweightKg();
  if (sexDisplay) sexDisplay.textContent = _prefs.sex ? (_prefs.sex === 'male' ? 'Male' : 'Female') : 'Sex not set';
  if (ageDisplay) ageDisplay.textContent = _prefs.age ? _prefs.age + ' yrs' : 'Age not set';
  if (bwDisplay) {
    if (bwKg) {
      const isKg = dispUnit() === 'kg';
      bwDisplay.textContent = isKg ? Math.round(bwKg) + ' kg' : Math.round(bwKg * 2.205) + ' lbs';
    } else {
      bwDisplay.textContent = 'BW not set';
    }
  }

  if (!_prefs.sex || !bwKg) {
    container.innerHTML = '<div class="std-prompt">Set your <strong>sex</strong>, <strong>age</strong>, and <strong>bodyweight</strong> in <a href="#" onclick="event.preventDefault();switchTab(\'settings\')" style="color:var(--accent)">Settings</a> to see how you compare.</div>';
    return;
  }

  const sex = _prefs.sex;
  const ageBand = ageBandFromAge(_prefs.age);
  const wc = findWeightClass(sex, bwKg);
  const unit = dispUnit();
  const isKg = unit === 'kg';

  // Current PRs in the standards window (estimated 1RM or true max based on toggle)
  const { cur: curWs, prev: prevWs } = strengthStandardsWindows();
  const curPRs = _stdMetric === 'true-max' ? getAllTrueMaxes(curWs) : getAllPRs(curWs);
  const curMap = {};
  const keyMap = {}; // standard lift -> exercise key that set the shown value (opens Strength Progress)
  for (const pr of curPRs) {
    const sn = EXERCISE_TO_STANDARD[pr.name.toLowerCase()];
    if (sn && !curMap[sn]) {
      keyMap[sn] = pr.key;
      let val = pr.e1rm;
      if ((sn === 'Weighted Pull-Up' || sn === 'Weighted Dip') && bwKg) val += (isKg ? bwKg : bwKg * 2.205);
      curMap[sn] = Math.round(val);
    }
  }

  // Lifts with no entry in the window still link to their all-time best exercise
  for (const pr of getAllPRs(allLiftWorkouts())) {
    const sn = EXERCISE_TO_STANDARD[pr.name.toLowerCase()];
    if (sn && !keyMap[sn]) keyMap[sn] = pr.key;
  }

  // Comparison PRs: the same window ending a year ago
  const prevMap = {};
  if (prevWs.length) {
    const prevPRs = _stdMetric === 'true-max' ? getAllTrueMaxes(prevWs) : getAllPRs(prevWs);
    for (const pr of prevPRs) {
      const sn = EXERCISE_TO_STANDARD[pr.name.toLowerCase()];
      if (sn && !prevMap[sn]) {
        let val = pr.e1rm;
        if ((sn === 'Weighted Pull-Up' || sn === 'Weighted Dip') && bwKg) val += (isKg ? bwKg : bwKg * 2.205);
        prevMap[sn] = Math.round(val);
      }
    }
  }

  // Build Big 3 Total card
  let big3Current = null, big3Prev = null;
  const big3Has = BIG3_LIFTS.every(l => curMap[l] != null);
  if (big3Has) big3Current = BIG3_LIFTS.reduce((s, l) => s + curMap[l], 0);
  const big3PrevHas = BIG3_LIFTS.every(l => prevMap[l] != null);
  if (big3PrevHas) big3Prev = BIG3_LIFTS.reduce((s, l) => s + prevMap[l], 0);

  // Convert Big 3 Total to lbs for club checks
  const totalLbs = big3Current != null ? (isKg ? Math.round(big3Current * 2.205) : big3Current) : null;

  let html = '<div class="std-grid">';

  // Render all lifts in order (sentinel __BIG3_TOTAL__ inserts total card inline)
  for (const liftName of ALL_STANDARD_LIFTS) {

    // Big 3 Total sentinel — render inline after the 3 big lifts
    if (liftName === '__BIG3_TOTAL__') {
      const sqStd = getAdjustedStandards('Back Squat', sex, wc, ageBand);
      const bnStd = getAdjustedStandards('Bench Press', sex, wc, ageBand);
      const dlStd = getAdjustedStandards('Deadlift', sex, wc, ageBand);
      if (sqStd && bnStd && dlStd) {
        const totalStdVals = {
          p25: sqStd.p25 + bnStd.p25 + dlStd.p25,
          p50: sqStd.p50 + bnStd.p50 + dlStd.p50,
          p75: sqStd.p75 + bnStd.p75 + dlStd.p75,
          p100: (sqStd.p100 != null && bnStd.p100 != null && dlStd.p100 != null) ? sqStd.p100 + bnStd.p100 + dlStd.p100 : null,
        };
        const totalBarHTML = _stdBarHTML(totalStdVals, big3Current, big3Prev);
        const totalLevel = _stdLevelInfo(big3Current, totalStdVals);
        const totalDelta = _stdDeltaHTML(big3Current, big3Prev, unit);
        let clubHTML = '';
        if (totalLbs != null) {
          const achieved = TOTAL_CLUBS.filter(c => totalLbs >= c.lbs);
          const next = TOTAL_CLUBS.find(c => totalLbs < c.lbs);
          if (achieved.length) {
            const top = achieved[achieved.length - 1];
            clubHTML += `<span class="std-total-club" style="background:${top.color};color:#fff">${top.label}</span>`;
          }
          if (next) {
            const need = next.lbs - totalLbs;
            const needDisp = isKg ? Math.round(need / 2.205) + ' kg' : need + ' lbs';
            clubHTML += `<div class="std-total-next">${needDisp} to ${next.label}</div>`;
          }
        }
        html += `<div class="std-card std-card-total${big3Current == null ? ' std-card-empty' : ''}">
          <div class="std-card-name" style="font-size:var(--fs-base);font-weight:var(--fw-bold)">Big 3 Total</div>
          ${big3Current != null ? `<div class="std-card-value">${big3Current} <span class="std-card-unit">${unit}</span></div>` : '<div class="std-card-nodata">Need squat, bench and deadlift data</div>'}
          <span class="std-card-pct" style="${totalLevel.style}">${totalLevel.label}</span>
          ${totalBarHTML}
          ${totalDelta}
          <div class="std-total-clubs">${clubHTML}</div>
        </div>`;
      }
      continue;
    }

    const std = getAdjustedStandards(liftName, sex, wc, ageBand);
    const curVal = curMap[liftName] || null;
    const prevVal = prevMap[liftName] || null;
    const hasData = curVal != null;
    const isBig3 = BIG3_LIFTS.includes(liftName);

    let displayName = escapeHtml(liftName);
    if (liftName.startsWith('Dumbbell')) displayName += ' <span class="std-card-note">(per hand)</span>';
    if (liftName.startsWith('Weighted')) displayName += ' <span class="std-card-note">(+BW)</span>';

    const exKey = keyMap[liftName];
    const cardClass = `std-card${!hasData ? ' std-card-empty' : ''}${isBig3 ? ' std-card-big3' : ''}${exKey ? ' std-card-link' : ''}`;
    const linkAttrs = exKey
      ? ` role="button" tabindex="0" data-ex-key="${escapeHtml(exKey)}" aria-label="${escapeHtml(liftName)}: open Strength Progress for ${escapeHtml(exKey)}" title="Open Strength Progress for ${escapeHtml(exKey)}"`
      : '';

    if (!std) {
      html += `<div class="${cardClass}"${linkAttrs}><div class="std-card-name">${displayName}${exKey ? '<span class="std-card-go" aria-hidden="true">›</span>' : ''}</div><div class="std-card-nodata">No standards</div></div>`;
      continue;
    }

    const level = _stdLevelInfo(curVal, std);
    const barHTML = _stdBarHTML(std, curVal, prevVal);
    const deltaHTML = _stdDeltaHTML(curVal, prevVal, unit);

    html += `<div class="${cardClass}"${linkAttrs}>
      <div class="std-card-name">${displayName}${exKey ? '<span class="std-card-go" aria-hidden="true">›</span>' : ''}</div>
      ${hasData ? `<div class="std-card-value">${curVal} <span class="std-card-unit">${unit}</span></div>` : '<div class="std-card-nodata">No data</div>'}
      <span class="std-card-pct" style="${level.style}">${level.label}</span>
      ${barHTML}
      ${deltaHTML}
    </div>`;
  }

  html += '</div>';
  container.innerHTML = html;
}

// ── Hybrid Training Overview ───────────────────────────────────
function renderHybridSection() {
  const fw = getFilteredWorkouts();
  document.getElementById('hybrid-empty').style.display = fw.length ? 'none' : 'block';
  if (!fw.length) { document.getElementById('hybrid-section').style.display = 'none'; return; }
  document.getElementById('hybrid-section').style.display = 'block';

  // Count sessions by modality using the filtered unified workout list
  let liftCount = 0, hiitCount = 0, cardioCount = 0;
  fw.forEach(w => {
    if (w.workoutType === 'weightlifting') liftCount++;
    else if (w.workoutType === 'hiit') hiitCount++;
    else cardioCount++;
  });
  const total = liftCount + hiitCount + cardioCount || 1;

  const pct = n => Math.round((n / total) * 100);
  const duration = w => w.duration || w.movingTime || 0;
  const recorded = fw.filter(w => duration(w) > 0);
  const timeFor = type => {
    const rows = recorded.filter(w => w.workoutType === type);
    return rows.length ? fmtDuration(rows.reduce((sum, w) => sum + duration(w), 0)) + ' recorded' : 'Duration unavailable';
  };
  const trainingDays = new Set(fw.map(w => localDateStr(w.date))).size;
  document.getElementById('hybrid-data-note').textContent =
    `Each merged session is counted once. Duration recorded for ${recorded.length} of ${fw.length} sessions. A CrossFit/HIIT session can also include strength work.`;

  document.getElementById('hybrid-stats').innerHTML = `
    <div class="stat-card" style="border-color:color-mix(in srgb, var(--cat-lifting) 30%, transparent)">
      <div class="label">Weightlifting</div>
      <div class="value" style="color:var(--cat-lifting)">${liftCount}</div>
      <div class="sub">${pct(liftCount)}% of sessions · ${timeFor('weightlifting')}</div>
    </div>
    <div class="stat-card" style="border-color:color-mix(in srgb, var(--cat-hiit) 30%, transparent)">
      <div class="label">CrossFit / HIIT</div>
      <div class="value" style="color:var(--cat-hiit)">${hiitCount}</div>
      <div class="sub">${pct(hiitCount)}% of sessions · ${timeFor('hiit')}</div>
    </div>
    <div class="stat-card" style="border-color:color-mix(in srgb, var(--cat-cardio) 30%, transparent)">
      <div class="label">Cardio</div>
      <div class="value" style="color:var(--cat-cardio)">${cardioCount}</div>
      <div class="sub">${pct(cardioCount)}% of sessions · ${timeFor('cardio')}</div>
    </div>
    <div class="stat-card blue">
      <div class="label">Total Sessions</div>
      <div class="value">${total}</div>
      <div class="sub">Across all training types</div>
    </div>
    <div class="stat-card">
      <div class="label">Training Days</div>
      <div class="value">${trainingDays}</div>
      <div class="sub">Unique days with a logged session</div>
    </div>
  `;

  // ── Training Split doughnut ───────────────────────────────
  charts.hybridSplitChart = upsertChart('hybridSplit', {
    type: 'doughnut',
    data: {
      labels: ['Weightlifting', 'CrossFit/HIIT', 'Cardio'],
      datasets: [{ data: [liftCount, hiitCount, cardioCount],
        backgroundColor: ['weightlifting', 'hiit', 'cardio'].map(categoryColor),
        borderColor: ['weightlifting', 'hiit', 'cardio'].map(categoryColor), borderWidth: 2 }]
    },
    options: { responsive: true, maintainAspectRatio: false, cutout: '40%',
      plugins: { legend: { display: true, position: 'bottom', labels: { color: cv('--muted'), font: { size: 11 }, padding: 10, usePointStyle: true, pointStyle: 'circle' } } } }
  });


  // ── Weekly Modality Distribution stacked bar ──────────────
  const { start: pStart, end: pEnd } = getPeriodRange();
  const now = new Date(); now.setHours(23, 59, 59, 999);
  const allDates = fw.map(w => new Date(w.date));
  const periodStart = pStart || (allDates.length ? new Date(Math.min(...allDates)) : now);
  const periodEnd   = pEnd   || now;
  const monthly = (periodEnd - periodStart) / 86400000 >= 365;

  function weekMonKey(d) {
    if (monthly) return localMonthStr(d);
    const mon = new Date(d); mon.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return localDateStr(mon);
  }

  const wLift = {}, wHiit = {}, wCardio = {};
  fw.forEach(w => {
    const k = weekMonKey(new Date(w.date));
    if (w.workoutType === 'weightlifting') wLift[k]  = (wLift[k]  || 0) + 1;
    else if (w.workoutType === 'hiit')     wHiit[k]  = (wHiit[k]  || 0) + 1;
    else                                   wCardio[k] = (wCardio[k]|| 0) + 1;
  });

  const keys = monthly
    ? generateMonthKeys(periodStart, periodEnd)
    : generateWeekKeys(periodStart, periodEnd);
  const labels = monthly
    ? keys.map(fmtMonthLabel)
    : keys.map(k => { const d = new Date(k); return d.toLocaleDateString('en', { month: 'short', day: 'numeric' }); });

  charts.hybridWeeklyChart = upsertChart('hybridWeekly', {
    type: 'bar',
    data: {
      labels,
      datasets: [
        { label: 'Weightlifting', data: keys.map(k => wLift[k]  || 0), backgroundColor: categoryColor('weightlifting') + 'cc', stack: 'mod' },
        { label: 'CrossFit/HIIT', data: keys.map(k => wHiit[k]  || 0), backgroundColor: categoryColor('hiit') + 'cc', stack: 'mod' },
        { label: 'Cardio',        data: keys.map(k => wCardio[k]|| 0), backgroundColor: categoryColor('cardio') + 'cc', stack: 'mod' },
      ]
    },
    options: { responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: true, position: 'bottom', labels: { color: cv('--muted'), font: { size: 11 }, padding: 10, usePointStyle: true, pointStyle: 'circle' } } },
      scales: { x: { stacked: true, ticks: { color: cv('--muted'), maxRotation: 45, maxTicksLimit: 16 } },
                y: { stacked: true, ticks: { color: cv('--muted') }, beginAtZero: true } } }
  });
}

// ── Rendering ─────────────────────────────────────────────────
function renderCardioTab() {
  // Endurance uses the same filtered, merged sessions as the other analytics.
  const hasEndurance = getFilteredEnduranceActivities().length > 0;
  if (!hasEndurance) {
    document.getElementById('cardio-empty').style.display = 'block';
    document.getElementById('cardio-content').style.display = 'none';
    return;
  }
  document.getElementById('cardio-empty').style.display = 'none';
  document.getElementById('cardio-content').style.display = 'block';
  renderCardioStats();
  renderCardioCharts();
}

function renderCrossfitSection() {
  const acts = getFilteredHiitActivities();
  const section = document.getElementById('crossfit-section');
  // Update section title with HIIT label
  const titleEl = document.getElementById('crossfit-section-title');
  if (titleEl) titleEl.textContent = getHiitLabel();
  if (!acts.length) {
    section.style.display = 'block';
    document.getElementById('crossfit-empty').style.display = 'block';
    document.getElementById('crossfit-content').style.display = 'none';
    return;
  }
  section.style.display = 'block';
  document.getElementById('crossfit-empty').style.display = 'none';
  document.getElementById('crossfit-content').style.display = 'block';
  renderCrossfitStats(acts);
  renderCrossfitCharts(acts);
}

function getFilteredEnduranceActivities() {
  return getFilteredStravaActivities().filter(a => !STRAVA_HIIT_TYPES.has(a.sport_type || a.type || '') && (a.sport_type || a.type) !== 'WeightTraining');
}

function renderCardioStats() {
  const acts = getFilteredEnduranceActivities();
  const totalDist  = acts.reduce((s, a) => s + (a.distance || 0), 0);
  const totalTime  = acts.reduce((s, a) => s + (a.moving_time || 0), 0);
  const totalElev  = acts.reduce((s, a) => s + (a.total_elevation_gain || 0), 0);
  const totalCal   = acts.reduce((s, a) => s + (a.calories || 0), 0);
  const typeCounts = {};
  acts.forEach(a => { const t = a.sport_type || a.type || 'Unknown'; typeCounts[t] = (typeCounts[t] || 0) + 1; });
  const topType = Object.entries(typeCounts).sort((a, b) => b[1] - a[1])[0];
  const hrActs = acts.filter(a => a.average_heartrate);
  const avgHR  = hrActs.length ? Math.round(hrActs.reduce((s, a) => s + a.average_heartrate, 0) / hrActs.length) : null;

  document.getElementById('cardio-stats').innerHTML = `
    <div class="stat-card" style="border-color:rgba(252,76,2,.3)">
      <div class="label">Activities</div>
      <div class="value" style="color:var(--strava)">${acts.length}</div>
      <div class="sub">${topType ? `${topType[0]} ×${topType[1]}` : ''}</div>
    </div>
    <div class="stat-card blue">
      <div class="label">Total Distance</div>
      <div class="value">${(totalDist / 1000).toFixed(0)} km</div>
      <div class="sub">${(totalDist / 1609).toFixed(0)} mi</div>
    </div>
    <div class="stat-card green">
      <div class="label">Moving Time</div>
      <div class="value">${fmtDuration(totalTime)}</div>
      <div class="sub">${(totalTime / 3600).toFixed(1)} hours</div>
    </div>
    <div class="stat-card purple">
      <div class="label">Elevation Gain</div>
      <div class="value">${Math.round(totalElev).toLocaleString()} m</div>
      <div class="sub">${Math.round(totalElev * 3.281).toLocaleString()} ft</div>
    </div>
    ${avgHR ? `<div class="stat-card"><div class="label">Avg Heart Rate</div><div class="value">${avgHR}</div><div class="sub">bpm</div></div>` : ''}
    ${totalCal ? `<div class="stat-card"><div class="label">Total Calories</div><div class="value">${(totalCal / 1000).toFixed(1)}k</div><div class="sub">kcal</div></div>` : ''}
  `;
}

function renderCardioCharts() {
  const acts = getFilteredEnduranceActivities();
  const STRAVA_COLOR = '#FC5200';

  // Activity type doughnut
  const typeCounts = {};
  acts.forEach(a => { const raw = a.sport_type || a.type || 'Unknown'; const t = raw === 'HighIntensityIntervalTraining' ? getHiitLabel() : raw; typeCounts[t] = (typeCounts[t] || 0) + 1; });
  const typeLabels = Object.keys(typeCounts).sort((a, b) => typeCounts[b] - typeCounts[a]);
  charts.stravaTypeChart = upsertChart('stravaType', {
    type: 'doughnut',
    data: {
      labels: typeLabels,
      datasets: [{ data: typeLabels.map(t => typeCounts[t]),
        backgroundColor: [STRAVA_COLOR,BRAND.accent,BRAND.accent,'#16a34a','#7c3aed','#b45309','#dc2626','#0891b2'].slice(0, typeLabels.length) }]
    },
    options: { responsive: true, maintainAspectRatio: false,
      cutout: '40%',
      plugins: { legend: { display: true, position: 'bottom', labels: { color: cv('--muted'), font: { size: 11 }, padding: 10, usePointStyle: true, pointStyle: 'circle' } } },
      onClick: (e, elements) => {
        if (!elements.length) return;
        const type = typeLabels[elements[0].index];
        const match = [...acts].sort((a, b) => new Date(b.start_date) - new Date(a.start_date))
          .find(a => { const raw = a.sport_type || a.type || 'Unknown'; return (raw === 'HighIntensityIntervalTraining' ? getHiitLabel() : raw) === type; });
        if (match) gotoWorkout(localDateStr(new Date(match.start_date)));
      },
      onHover: (e, elements) => { e.native.target.style.cursor = elements.length ? 'pointer' : 'default'; } }
  });


  // Compute period bounds for Strava charts (linear x-axis + monthly-mode logic)
  const { start: stravaStart, end: stravaEnd } = getPeriodRange();
  const stravaNow = new Date(); stravaNow.setHours(23, 59, 59, 999);
  const sortedActs = [...acts].sort((a, b) => new Date(a.start_date) - new Date(b.start_date));
  const sPeriodStart = stravaStart || (sortedActs.length ? new Date(sortedActs[0].start_date) : stravaNow);
  const sPeriodEnd   = stravaEnd   || stravaNow;
  const stravaMonthly = (sPeriodEnd - sPeriodStart) / 86400000 >= 365;

  if (stravaMonthly) {
    // ── Monthly distance ───────────────────────────────────────
    const mKeys = generateMonthKeys(sPeriodStart, sPeriodEnd);
    const mDist = {}, mElev = {};
    acts.forEach(a => {
      const mk = localMonthStr(new Date(a.start_date));
      mDist[mk] = (mDist[mk] || 0) + (a.distance || 0);
      mElev[mk] = (mElev[mk] || 0) + (a.total_elevation_gain || 0);
    });
    const mLabels = mKeys.map(fmtMonthLabel);
    charts.stravaDistChart = upsertChart('stravaDist', {
      type: 'bar',
      data: {
        labels: mLabels,
        datasets: [{ label: 'km', data: mKeys.map(mk => +((mDist[mk] || 0) / 1000).toFixed(1)),
          backgroundColor: STRAVA_COLOR + '99', borderColor: STRAVA_COLOR, borderWidth: 1 }]
      },
      options: { responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { x: { ticks: { color: cv('--muted'), maxTicksLimit: 16 } }, y: { ticks: { color: cv('--muted') }, beginAtZero: true } },
        onClick: (e, elements) => {
          if (!elements.length) return;
          const mk = mKeys[elements[0].index];
          const act = acts.find(a => localMonthStr(new Date(a.start_date)) === mk);
          if (act) gotoWorkout(localDateStr(new Date(act.start_date)));
        },
        onHover: (e, elements) => { e.native.target.style.cursor = elements.length ? 'pointer' : 'default'; } }
    });
    charts.stravaElevChart = upsertChart('stravaElev', {
      type: 'bar',
      data: {
        labels: mLabels,
        datasets: [{ label: 'm', data: mKeys.map(mk => Math.round(mElev[mk] || 0)),
          backgroundColor: '#16a34a99', borderColor: '#16a34a', borderWidth: 1 }]
      },
      options: { responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { x: { ticks: { color: cv('--muted'), maxTicksLimit: 16 } }, y: { ticks: { color: cv('--muted') }, beginAtZero: true } },
        onClick: (e, elements) => {
          if (!elements.length) return;
          const mk = mKeys[elements[0].index];
          const act = acts.find(a => localMonthStr(new Date(a.start_date)) === mk);
          if (act) gotoWorkout(localDateStr(new Date(act.start_date)));
        },
        onHover: (e, elements) => { e.native.target.style.cursor = elements.length ? 'pointer' : 'default'; } }
    });
  } else {
    // ── Weekly distance (full linear range) ───────────────────
    const wKeys = generateWeekKeys(sPeriodStart, sPeriodEnd);
    const weeklyDist = {}, weeklyElev = {};
    acts.forEach(a => {
      const d = new Date(a.start_date);
      const mon = new Date(d); mon.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      const key = localDateStr(mon);
      weeklyDist[key] = (weeklyDist[key] || 0) + (a.distance || 0);
      weeklyElev[key] = (weeklyElev[key] || 0) + (a.total_elevation_gain || 0);
    });
    const wLabels = wKeys.map(k => { const d = new Date(k); return d.toLocaleDateString('en', { month: 'short', day: 'numeric' }); });
    charts.stravaDistChart = upsertChart('stravaDist', {
      type: 'bar',
      data: {
        labels: wLabels,
        datasets: [{ label: 'km', data: wKeys.map(k => +((weeklyDist[k] || 0) / 1000).toFixed(1)),
          backgroundColor: STRAVA_COLOR + '99', borderColor: STRAVA_COLOR, borderWidth: 1 }]
      },
      options: { responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { x: { ticks: { color: cv('--muted'), maxRotation: 45, maxTicksLimit: 12 } }, y: { ticks: { color: cv('--muted') }, beginAtZero: true } },
        onClick: (e, elements) => {
          if (!elements.length) return;
          const weekStart = new Date(wKeys[elements[0].index]);
          const weekEnd = new Date(weekStart); weekEnd.setDate(weekStart.getDate() + 7);
          const act = acts.find(a => { const d = new Date(a.start_date); return d >= weekStart && d < weekEnd; });
          if (act) gotoWorkout(localDateStr(new Date(act.start_date)));
        },
        onHover: (e, elements) => { e.native.target.style.cursor = elements.length ? 'pointer' : 'default'; } }
    });
    charts.stravaElevChart = upsertChart('stravaElev', {
      type: 'bar',
      data: {
        labels: wLabels,
        datasets: [{ label: 'm', data: wKeys.map(k => Math.round(weeklyElev[k] || 0)),
          backgroundColor: '#16a34a99', borderColor: '#16a34a', borderWidth: 1 }]
      },
      options: { responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { x: { ticks: { color: cv('--muted'), maxRotation: 45, maxTicksLimit: 12 } }, y: { ticks: { color: cv('--muted') }, beginAtZero: true } },
        onClick: (e, elements) => {
          if (!elements.length) return;
          const weekStart = new Date(wKeys[elements[0].index]);
          const weekEnd = new Date(weekStart); weekEnd.setDate(weekStart.getDate() + 7);
          const act = acts.find(a => { const d = new Date(a.start_date); return d >= weekStart && d < weekEnd; });
          if (act) gotoWorkout(localDateStr(new Date(act.start_date)));
        },
        onHover: (e, elements) => { e.native.target.style.cursor = elements.length ? 'pointer' : 'default'; } }
    });
  }

  // Run pace trend
  const runs = acts.filter(a => isRunLike(a.sport_type || a.type) && a.average_speed && a.distance > 500);
  const pacePaceWrap = document.getElementById('strava-pace-wrap');
  if (runs.length > 1) {
    const sorted = [...runs].sort((a, b) => new Date(a.start_date) - new Date(b.start_date));
    charts.stravaPaceChart = upsertChart('stravaPace', {
      type: 'line',
      data: {
        labels: sorted.map(a => { const d = new Date(a.start_date); return d.toLocaleDateString('en', { month: 'short', day: 'numeric' }); }),
        datasets: [{ label: 'min/km', data: sorted.map(a => +(1000 / a.average_speed / 60).toFixed(3)),
          borderColor: STRAVA_COLOR, backgroundColor: STRAVA_COLOR + '20', fill: true, cubicInterpolationMode: 'monotone', pointRadius: 2 }]
      },
      options: { responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { color: cv('--muted'), maxRotation: 45, maxTicksLimit: 12 } },
          y: { reverse: true, ticks: { color: cv('--muted'),
            callback: v => { const m = Math.floor(v); const s = Math.round((v - m) * 60); return `${m}:${String(s).padStart(2,'0')}`; } } }
        },
        onClick: (e, elements) => {
          if (!elements.length) return;
          const run = sorted[elements[0].index];
          if (run) gotoWorkout(localDateStr(new Date(run.start_date)));
        },
        onHover: (e, elements) => { e.native.target.style.cursor = elements.length ? 'pointer' : 'default'; }
      }
    });
    pacePaceWrap.style.display = '';
  } else {
    if (charts.stravaPaceChart) { charts.stravaPaceChart.destroy(); delete charts.stravaPaceChart; }
    pacePaceWrap.style.display = 'none';
  }
}



/* Escape key handler removed — settings is now a regular tab */

// ── Calendar tooltip (JS-positioned so it escapes overflow containers) ──────
(function() {
  const tip = document.createElement('div');
  tip.id = 'cal-tip';
  document.body.appendChild(tip);

  function show(el) {
    tip.textContent = el.dataset.tip;
    tip.style.display = 'block';
    position(el);
  }
  function hide() { tip.style.display = 'none'; }

  function position(el) {
    const r = el.getBoundingClientRect();
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let left = r.left + r.width / 2 - tw / 2;
    let top  = r.top - th - 8;
    if (top < 8) top = r.bottom + 8;            // flip below if too close to top
    if (left < 8) left = 8;
    if (left + tw > window.innerWidth - 8) left = window.innerWidth - tw - 8;
    tip.style.left = left + 'px';
    tip.style.top  = top  + 'px';
  }

  document.addEventListener('mouseover', e => {
    const el = e.target.closest('[data-tip]');
    el ? show(el) : hide();
  });
  document.addEventListener('mouseout', e => {
    const el = e.target.closest('[data-tip]');
    if (el && !el.contains(e.relatedTarget)) hide();
  });
})();

window.addEventListener('DOMContentLoaded', async () => {
  // Delegated click handler for data-goto-date (replaces inline onclick="gotoWorkout(...)")
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-goto-date]');
    if (el) gotoWorkout(el.dataset.gotoDate);
  });
  // Calendar days are focusable; Enter and Space open them like a click.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const el = e.target.closest?.('[data-goto-date][role="button"]');
    if (!el) return;
    e.preventDefault();
    el.click();
  });

  // Apply default theme (will be overridden by Supabase prefs after login)
  applyTheme('light');
  applyHiitLabel();

  if (_local) {
    try {
      window.BarbellisticsLocalUI.setup();
      showAppSection();
      await initApp();
    } catch (error) {
      hideAppLoading();
      window.BarbellisticsLocalUI.showError(error);
    }
    return;
  }

  // ── Auth: check session ──
  const { data: { session } } = await _sbClient.auth.getSession();
  _sbSession = session;

  // Global error boundary — catch unhandled promise rejections
  window.addEventListener('unhandledrejection', (e) => {
    console.error('Unhandled promise rejection:', e.reason);
    e.preventDefault();
  });

  // Listen for auth state changes
  _sbClient.auth.onAuthStateChange(async (event, session) => {
    try {
      _sbSession = session;
      if (event === 'PASSWORD_RECOVERY') {
        const newPw = prompt('Enter your new password (min 6 characters):');
        if (newPw && newPw.length >= 6) {
          const { error } = await _sbClient.auth.updateUser({ password: newPw });
          if (error) alert('Password update failed: ' + error.message);
          else alert('Password updated successfully! You are now signed in.');
        }
      }
      if (session) {
        showAppSection();
        await initAppForCurrentSession();
      } else {
        resetInitAppState();
        showAuthSection();
      }
    } catch (err) {
      console.error('Auth state change error:', err);
      hideAppLoading();
      showAuthSection();
    }
  });

  try {
    if (!session) {
      // Not logged in — show auth screen
      showAuthSection();
      return;
    }

    // Logged in — show app
    showAppSection();
    await initAppForCurrentSession();
  } catch (err) {
    console.error('App initialization error:', err);
    hideAppLoading();
  }
});

async function initApp() {
  // ARCH RISK: Boot is intentionally phased for fast first paint: recent data
  // renders before older history and deferred settings updates. Preserve that
  // ordering unless a change explicitly accepts slower startup.
  const domainHint = document.getElementById('strava-domain-hint');
  if (domainHint) domainHint.textContent = window.location.hostname || 'localhost';
  _exerciseDB = BUILTIN_EXERCISE_DB;
  const stravaJustConnected = _local ? false : await handleStravaCallback();

  // ── Phase 1: Fire metadata + recent-workouts fetch in parallel ──
  // Recent window = last 12 months so default activePeriod (365d) is fully accurate on first paint.
  const sinceISO = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString();
  const prefsP  = loadPreferencesFromCloud();
  const credsP  = loadCredentialsFromCloud();
  const subP    = loadSubscriptionStatus();
  const stdP    = loadStrengthStandards();
  const localSourcesP = _local ? window.BarbellisticsLocalIntegrations.load() : Promise.resolve();
  const recentP = Promise.all([
    loadWorkoutsFromCloud('liftosaur', { since: sinceISO }),
    loadWorkoutsFromCloud('hevy',      { since: sinceISO }),
    loadWorkoutsFromCloud('strong',    { since: sinceISO }),
    loadWorkoutsFromCloud('strava',    { since: sinceISO }),
    loadWorkoutsFromCloud('manual',    { since: sinceISO })
  ]);

  // ── Phase 2: Apply theme as soon as prefs arrive ──
  await prefsP;
  if (_local) await window.BarbellisticsLocalUI.applyAppearance();
  else applyTheme(_prefs.theme || 'light');
  applyHiitLabel();
  apply1RMFormulaSetting();
  syncMoreBtnHighlight();

  await localSourcesP;
  // ── Phase 3: Render recent-window dashboard as soon as it arrives ──
  const [recentLift, recentHevy, recentStrong, recentStrava, recentManual] = await recentP.catch(err => {
    if (_local) throw err;
    console.error('Recent workout fetch failed:', err);
    return [[], [], [], [], []];
  });
  workouts = recentLift;
  hevyWorkouts = recentHevy;
  strongWorkouts = recentStrong;
  stravaActivities = recentStrava;
  manualWorkouts = recentManual;
  _lastRecentRefresh = Date.now();

  updateHybridTabVisibility();
  if (workouts.length || hevyWorkouts.length || strongWorkouts.length || stravaActivities.length || manualWorkouts.length || (_local && window.BarbellisticsLocalIntegrations.rows().length)) {
    showDashboard();
    updateLiftosaurSettingsUI();
  } else {
    document.getElementById('import-section').style.display = '';
  }
  hideAppLoading();

  // ── Phase 4: Wait for remaining metadata ──
  await Promise.all([credsP, subP, stdP]);
  // Keep startup quiet and cheap: Liftosaur does not currently expose the
  // public exercise-definition endpoint this used to call, and Hevy templates
  // require a saved Hevy API key.
  if (_creds.hevy?.connected) refreshHevyExerciseDB();

  // ── Phase 5: Background-fetch older history, merge, and re-render ──
  showHistoryLoadingPill();
  Promise.all([
    loadWorkoutsFromCloud('liftosaur', { until: sinceISO }),
    loadWorkoutsFromCloud('hevy',      { until: sinceISO }),
    loadWorkoutsFromCloud('strong',    { until: sinceISO }),
    loadWorkoutsFromCloud('strava',    { until: sinceISO }),
    loadWorkoutsFromCloud('manual',    { until: sinceISO })
  ]).then(([oldLift, oldHevy, oldStrong, oldStrava, oldManual]) => {
    if (_local) _localWorkoutHistoryReady = true;
    if (!oldLift.length && !oldHevy.length && !oldStrong.length && !oldStrava.length && !oldManual.length) return;
    // Prepend older (oldest-first) to recent, then dedup by source_id in case a
    // concurrent sync inserted a backdated workout that now appears in both sets.
    workouts         = dedupWorkoutsBySourceId([...oldLift,   ...workouts]);
    hevyWorkouts     = dedupWorkoutsBySourceId([...oldHevy,   ...hevyWorkouts]);
    strongWorkouts   = dedupWorkoutsBySourceId([...oldStrong, ...strongWorkouts]);
    stravaActivities = dedupWorkoutsBySourceId([...oldStrava, ...stravaActivities]);
    manualWorkouts   = dedupWorkoutsBySourceId([...oldManual, ...manualWorkouts]);
    showDashboard();
    updateDataSection();
    // Refresh Settings source-count displays (chips, per-source connection cards)
    _updateSourceSummary();
    updateLiftosaurSettingsUI();
    updateHevyUI();
    updateStravaConnectUI();
  }).catch(err => {
    if (_local) _localWorkoutHistoryReady = false;
    console.error('Background history load failed:', err);
  }).finally(() => {
    _historyFullyLoaded = true;
    hideHistoryLoadingPill();
    _updateLogBtnState();
    if (_local) {
      window.BarbellisticsLocalPersonalization.maybeStartOnboarding();
      _local.ready().catch(error => window.BarbellisticsLocalUI.showError(error));
    }
  });

  // ── Phase 6: Deferred UI updates (settings panel, not visible on dashboard) ──
  await updateStravaConnectUI();
  if (stravaJustConnected) updateHybridTabVisibility();
  await updateHevyUI();
  updateStrongUI();
  refreshAllAutoReloadBtns();
  updateLastSyncUI('liftosaur');
  updateLastSyncUI('hevy');
  updateLastSyncUI('strava');
  updateDataSection();

  // ── Phase 7: Auto-reload from APIs if enabled ──
  const arPrefs = getAutoReloadPrefs();
  const savedKey = _creds.liftosaur?.connected;
  if (savedKey && arPrefs.liftosaur !== false && !isSyncCooldownActive('liftosaur')) connectAPI();
  if (arPrefs.hevy === true && _creds.hevy?.connected && !isSyncCooldownActive('hevy')) syncHevy();
  if (stravaJustConnected) syncStravaActivities();
  else if (arPrefs.strava === true && (_creds.strava?.access_token || _creds.strava?.expires_at || _creds.strava?.athlete) && !isSyncCooldownActive('strava')) syncStravaActivities();

  // Sync user contact to Resend for email segmentation (fire-and-forget, once per load)
  if (_sbSession?.access_token) {
    fetch(SUPABASE_URL + '/functions/v1/sync-resend', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + _sbSession.access_token, 'Content-Type': 'application/json' },
      body: '{}'
    }).catch(() => {});
  }

  // Clear plan selection from sessionStorage (prevents stale state on future visits)
  sessionStorage.removeItem('selectedPlan');

  // Handle checkout return
  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get('subscription') === 'success') {
    window.history.replaceState({}, '', window.location.pathname);
    setTimeout(() => loadSubscriptionStatus(), 2000);
  } else if (urlParams.get('subscription') === 'canceled') {
    window.history.replaceState({}, '', window.location.pathname);
  }
  // Auto-trigger checkout if user signed up with a Pro plan selected
  const planParam = urlParams.get('plan');
  if (planParam && (planParam === 'pro' || planParam === 'pro_yearly') && !isPremium()) {
    window.history.replaceState({}, '', window.location.pathname + (urlParams.get('tab') ? '?tab=' + urlParams.get('tab') : ''));
    setTimeout(() => startCheckout(planParam === 'pro_yearly' ? 'yearly' : 'monthly'), 800);
  }
  if (urlParams.get('tab') === 'settings') switchTab('settings');
}

async function connectAPI() {
  if (_sourceSyncState.liftosaur?.status === 'syncing') return;
  const newKey = (document.getElementById('api-key-input')?.value || '').trim()
    || (document.getElementById('liftosaur-new-key-input')?.value || '').trim();
  if (!newKey && !_creds.liftosaur?.connected) { showApiError('Please enter your API key.'); return; }
  _setSourceSyncState('liftosaur', 'syncing');
  if (newKey) {
    // Store new API key encrypted via edge function. Use a fresh session token
    // and raw fetch so we can see real HTTP status and surface errors.
    try {
      const { data: { session: freshSession } } = await _sbClient.auth.getSession();
      if (!freshSession) { showApiError('You are signed out. Please sign in again.'); return; }
      const saveResp = await fetch(SUPABASE_URL + '/functions/v1/proxy-api', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + freshSession.access_token,
          apikey: SUPABASE_ANON_KEY,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ service: 'liftosaur', action: 'store_credentials', body: { api_key: newKey } }),
      });
      if (!saveResp.ok) {
        const errBody = await saveResp.json().catch(() => ({}));
        console.error('connectAPI store_credentials failed:', saveResp.status, errBody);
        showApiError(errBody.error || `Could not save API key (${saveResp.status}). Please try again.`);
        return;
      }
    } catch (e) {
      console.error('connectAPI store_credentials exception:', e);
      showApiError('Could not save API key. Check your internet connection and try again.');
      return;
    }
    _creds.liftosaur = { connected: true };
    // Clear inputs and hide change-key row
    const inp1 = document.getElementById('api-key-input'); if (inp1) inp1.value = '';
    const inp2 = document.getElementById('liftosaur-new-key-input'); if (inp2) inp2.value = '';
    const ck = document.getElementById('liftosaur-change-key'); if (ck) ck.style.display = 'none';
    document.getElementById('liftosaur-change-key-btn')?.setAttribute('aria-expanded', 'false');
    updateLiftosaurSettingsUI();
  }
  if (!_creds.liftosaur?.connected) { showApiError('Please enter your API key.'); return; }

  document.getElementById('api-error').style.display = 'none';
  const progress = document.getElementById('fetch-progress');
  const bar = document.getElementById('fetch-bar');
  const status = document.getElementById('fetch-status');
  progress.style.display = 'block';
  bar.style.width = '5%';
  status.textContent = 'Connecting to Liftosaur…';
  showActivityBar('liftosaur', 'Syncing Liftosaur workouts…', 2);

  try {
    await clearAllSampleData();
    const allText = [];
    const MAX_PAGES = 100;
    let cursor = null, page = 0, total = null;

    do {
      let endpoint = '/history?limit=200';
      if (cursor) endpoint += '&cursor=' + encodeURIComponent(cursor);

      const liftResp = await fetch(SUPABASE_URL + '/functions/v1/proxy-api', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + _sbSession.access_token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ service: 'liftosaur', endpoint })
      });

      if (!liftResp.ok) {
        showApiError(friendlySyncError('Liftosaur', liftResp.status));
        progress.style.display = 'none'; hideActivityBar('liftosaur'); return;
      }

      const parsed = await liftResp.json();
      const records = parsed?.data?.records || parsed?.records || parsed?.history || [];
      if (total === null) total = parsed?.data?.total || parsed?.total || null;

      for (const r of records) {
        const text = r.text || r.data || r.history || r.workout || r.content || r.body || '';
        if (text) allText.push(typeof text === 'string' ? text.trim() : JSON.stringify(text));
      }

      const hasMore = parsed?.data?.hasMore || parsed?.hasMore || false;
      cursor = hasMore ? (parsed?.data?.nextCursor ?? parsed?.nextCursor ?? parsed?.data?.cursor ?? parsed?.cursor ?? null) : null;
      page++;

      const pct = total ? Math.min(95, 5 + (allText.length / total) * 90) : Math.min(95, 5 + page * 15);
      bar.style.width = pct + '%';
      const msg = `Fetched ${allText.length} workout${allText.length !== 1 ? 's' : ''}…`;
      status.textContent = msg;
      updateActivityBar('liftosaur', `Liftosaur — ${msg}`, pct);

    } while (cursor && page < MAX_PAGES);

    if (!allText.length) {
      setLastSync('liftosaur');
      updateLiftosaurSettingsUI();
      progress.style.display = 'none'; hideActivityBar('liftosaur'); return;
    }

    bar.style.width = '100%';
    status.textContent = `Loaded ${allText.length} workouts. Analyzing…`;
    updateActivityBar('liftosaur', `Liftosaur — loaded ${allText.length} workouts`, 100);
    _creds.liftosaur = { connected: true };

    const combined = allText.join('\n\n');
    workouts = parseLiftoHistory(combined);
    if (!workouts.length) {
      showApiError(`Fetched ${allText.length} records but couldn't read them. The Liftosaur export format may have changed — try the file export fallback below.`);
      progress.style.display = 'none'; hideActivityBar('liftosaur'); return;
    }
    await syncWorkoutsToCloud('liftosaur', workouts);
    setLastSync('liftosaur');
    showDashboard();
    updateLiftosaurSettingsUI();
    progress.style.display = 'none';
    updateActivityBar('liftosaur', `Liftosaur — ${workouts.length} workouts synced`, 100);
    hideActivityBar('liftosaur', 2000);

  } catch (e) {
    showApiError('Could not reach Liftosaur. Check your internet connection and try again.\n\nYou can also use the file export fallback below.');
    progress.style.display = 'none';
    updateActivityBar('liftosaur', 'Liftosaur — sync failed', 100);
    hideActivityBar('liftosaur', 3000);
  }
}

function showApiError(msg) {
  _setSourceSyncState('liftosaur', 'error', msg);
  const el = document.getElementById('api-error');
  el.textContent = msg; el.style.display = 'block';
}


// ─── Sync cooldown & last-synced tracking ─────────────────────
// Strava has strict shared-quota rate limits (100 req / 15 min) so it stays at
// 1h. Liftosaur and Hevy have looser limits — 15min feels closer to "realtime"
// without risking abuse. Manual syncs bypass cooldown entirely.
const SYNC_COOLDOWN_MS = {
  liftosaur: 15 * 60 * 1000,
  hevy:      15 * 60 * 1000,
  strava:    60 * 60 * 1000,
  strong:    15 * 60 * 1000
};

// Cooldown timestamps: DB is the source of truth so cooldowns are shared
// across devices (matters most for Strava's shared-quota rate limits).
// localStorage mirrors the DB as an offline fallback.
function getLastSync(source) {
  const db = _dbLastSync[source];
  if (db) return db;
  const ts = localStorage.getItem('barbellistics_last_sync_' + source);
  return ts ? parseInt(ts, 10) : 0;
}
function setLastSync(source) {
  const now = Date.now();
  _dbLastSync[source] = now;
  localStorage.setItem('barbellistics_last_sync_' + source, now.toString());
  updateLastSyncUI(source);
  delete _sourceSyncState[source];
  _updateSourceSummary();
  // Fire-and-forget DB write; if it fails (offline / transient), localStorage
  // still guards against local double-sync until the next successful write.
  if (_sbSession) {
    _sbClient.from('connected_services').update({
      last_sync_at: new Date(now).toISOString()
    }).eq('user_id', _sbSession.user.id).eq('service', source).then(({ error }) => {
      if (error) console.warn(`setLastSync(${source}) DB write failed:`, error.message);
    });
  }
}
function isSyncCooldownActive(source) {
  const cd = SYNC_COOLDOWN_MS[source] ?? 15 * 60 * 1000;
  return (Date.now() - getLastSync(source)) < cd;
}
function updateLastSyncUI(source) {
  const el = document.getElementById(source + '-last-sync');
  if (!el) return;
  const ts = getLastSync(source);
  el.title = ts ? new Date(ts).toLocaleString() : '';
  if (!ts) {
    const hasData = (source === 'strava' && stravaActivities.length) ||
                    (source === 'hevy' && hevyWorkouts.length) ||
                    (source === 'liftosaur' && workouts.length) ||
                    (source === 'strong' && strongWorkouts.length);
    el.textContent = hasData ? (_usingSampleData ? 'Demo data · no sync' : 'Sync time unavailable') : 'Never synced';
    return;
  }
  const ago = Date.now() - ts;
  const mins = Math.floor(ago / 60000);
  if (mins < 1) el.textContent = 'Last synced: just now';
  else if (mins < 60) el.textContent = 'Last synced: ' + mins + 'm ago';
  else if (mins < 1440) el.textContent = 'Last synced: ' + Math.floor(mins / 60) + 'h ago';
  else el.textContent = 'Last synced: ' + Math.floor(mins / 1440) + 'd ago';
}

// ─── Auto-reload preferences ──────────────────────────────────
function _updateToggleStateLabel(toggle, on) {
  let control = toggle.closest('.toggle-control');
  if (!control) {
    control = document.createElement('span');
    control.className = 'toggle-control';
    toggle.before(control);
    const label = document.createElement('span');
    label.className = 'toggle-state-label';
    label.setAttribute('aria-hidden', 'true');
    control.append(label, toggle);
  }
  control.querySelector('.toggle-state-label').textContent = on ? 'On' : 'Off';
}

// Liftosaur + Hevy default on: looser API limits, users expect their latest
// logged workout to appear. Strava defaults off because its shared-quota rate
// limit (100 req / 15 min) makes opt-out the safer default.
function getAutoReloadPrefs() {
  return _prefs.auto_reload || { liftosaur: true, hevy: true, strava: false };
}

function setAutoReload(source, value) {
  _prefs.auto_reload = { ..._prefs.auto_reload, [source]: value };
  savePreferencesToCloud({ auto_reload: _prefs.auto_reload });
  _applyAutoReloadBtns(source, value);
}

function _applyAutoReloadBtns(source, value) {
  const yes = document.getElementById(`${source}-auto-yes`);
  const no  = document.getElementById(`${source}-auto-no`);
  if (yes) yes.classList.toggle('active', value === true);
  if (no)  no.classList.toggle('active', value === false);
  const toggle = document.getElementById(`${source}-auto-toggle`);
  if (toggle) {
    toggle.classList.toggle('on', value === true);
    toggle.setAttribute('aria-checked', value === true ? 'true' : 'false');
    _updateToggleStateLabel(toggle, value === true);
  }
}

function toggleAutoReload(source) {
  const prefs = getAutoReloadPrefs();
  const current = source === 'liftosaur'
    ? (prefs.liftosaur !== false)
    : (prefs[source] === true);
  setAutoReload(source, !current);
}

function toggleStravaAutoPush() {
  setStravaAutoPush(!isStravaAutoPush());
}

function refreshAllAutoReloadBtns() {
  const prefs = getAutoReloadPrefs();
  // Liftosaur defaults to true (historical behaviour), Hevy/Strava default to false
  _applyAutoReloadBtns('liftosaur', prefs.liftosaur !== false);
  _applyAutoReloadBtns('hevy',  prefs.hevy  === true);
  _applyAutoReloadBtns('strava', prefs.strava === true);
  _applyAutoPushBtns();
}

// ─────────────────────────────────────────────────────────────
// FILE DRAG & DROP
// ─────────────────────────────────────────────────────────────
const dropZone = document.getElementById('drop-zone');
const fileInput = document.getElementById('file-input');

dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('drag-over'); });
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
dropZone.addEventListener('drop', e => {
  e.preventDefault(); dropZone.classList.remove('drag-over');
  const file = e.dataTransfer.files[0]; if (file) readFile(file);
});
fileInput.addEventListener('change', e => { if (e.target.files[0]) readFile(e.target.files[0]); });

function readFile(file) {
  const reader = new FileReader();
  reader.onload = e => {
    document.getElementById('paste-input').value = e.target.result;
    // loadData handles its own success/error UI (and showDashboard navigates to
    // the overview tab on success), so no extra .then is needed here.
    loadData(e.target.result);
  };
  reader.onerror = () => {
    console.error('Liftosaur import: file read failed:', reader.error);
    alert('Could not read that file. Please try a different export file.');
  };
  reader.readAsText(file);
}

// ── Strong CSV file handlers ──
const strongDropZone = document.getElementById('strong-drop-zone');
const strongFileInput = document.getElementById('strong-file-input');
if (strongDropZone) {
  strongDropZone.addEventListener('dragover', e => { e.preventDefault(); strongDropZone.classList.add('drag-over'); });
  strongDropZone.addEventListener('dragleave', () => strongDropZone.classList.remove('drag-over'));
  strongDropZone.addEventListener('drop', e => {
    e.preventDefault(); strongDropZone.classList.remove('drag-over');
    const file = e.dataTransfer.files[0]; if (file) readStrongFile(file);
  });
}
if (strongFileInput) {
  strongFileInput.addEventListener('change', e => { if (e.target.files[0]) readStrongFile(e.target.files[0]); });
}

async function readStrongFile(file) {
  const unit = _strongUnit || dispUnit();
  const errEl = document.getElementById('strong-error');
  if (errEl) errEl.textContent = '';
  try {
    const text = await file.text();
    const parsed = parseStrongCSV(text, unit);
    if (!parsed.length) {
      if (errEl) errEl.textContent = 'No workout data found in CSV. Check the file format.';
      if (_local) window.BarbellisticsLocalUI.showError(new Error('No workouts found. Choose a Strong CSV export.'));
      return;
    }
    await syncWorkoutsToCloud('strong', parsed);
    strongWorkouts = _local ? await loadWorkoutsFromCloud('strong') : parsed;
    updateStrongUI();
    showDashboard();
  } catch (err) {
    console.error('Strong CSV import error:', err);
    if (_local) window.BarbellisticsLocalUI.showError(err);
    if (errEl) errEl.textContent = 'Import failed — check that the file is a valid Strong CSV export';
  }
}

function updateStrongUI() {
  const form = document.getElementById('strong-import-form');
  const state = document.getElementById('strong-connected-state');
  const connected = strongWorkouts.length > 0;
  if (connected) {
    if (form) form.style.display = 'none';
    if (state) state.style.display = '';
    _setSourceStatChip('strong-connected-info', _SRC_STAT_SVG.bar,
      `<strong>${strongWorkouts.length.toLocaleString()}</strong> workout${strongWorkouts.length !== 1 ? 's' : ''}`);
  } else {
    if (form) form.style.display = '';
    if (state) state.style.display = 'none';
  }
  _setSourceCardState('strong', connected);
  _updateSourceSummary();
}

async function disconnectStrong() {
  if (!confirm('Clear all Strong data?')) return;
  strongWorkouts = [];
  if (_local) await _local.deleteWorkouts('strong');
  else if (_sbSession) {
    await _sbClient.from('workouts').delete()
      .eq('user_id', _sbSession.user.id).eq('source', 'strong');
  }
  updateStrongUI();
  buildAllWorkouts();
  if (workouts.length || hevyWorkouts.length || stravaActivities.length) {
    const fw = getFilteredWorkouts();
    refreshAllCharts(fw);
  } else {
    document.getElementById('dashboard').style.display = 'none';
    document.getElementById('import-section').style.display = '';
  }
  updateDataSection();
}

// ─────────────────────────────────────────────────────────────
// DEMO DATA  (6-month hybrid athlete: Hevy Sep–Dec 2025, Liftosaur Dec 2025–Mar 2026, Strava throughout)
// ─────────────────────────────────────────────────────────────
function loadSampleData_LEGACY() {
  const sample = `2024-09-02T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Squat Day" / week: 1 / duration: 3600s / exercises: {
  Squat, Barbell / 3x5 135lb, 5x5 185lb / target: 5x5 185lb
  Romanian Deadlift / 3x10 135lb
  Leg Press / 3x12 220lb
}

2024-09-04T09:00:00Z / program: "5/3/1 For Beginners" / dayName: "Bench Day" / week: 1 / duration: 3300s / exercises: {
  Bench Press, Barbell / 5x5 125lb / target: 5x5 125lb
  Overhead Press, Barbell / 3x10 75lb
  Barbell Row / 5x5 110lb
}

2024-09-06T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Deadlift Day" / week: 1 / duration: 3600s / exercises: {
  Deadlift, Barbell / 1x5 235lb / target: 1x5 235lb
  Squat, Barbell / 3x5 165lb
  Pull Ups / 3x5 0lb
}

2024-09-09T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Squat Day" / week: 2 / duration: 3500s / exercises: {
  Squat, Barbell / 3x5 135lb, 5x5 185lb
  Romanian Deadlift / 3x10 135lb
  Face Pulls / 3x15 30lb
}

2024-09-11T09:00:00Z / program: "5/3/1 For Beginners" / dayName: "Bench Day" / week: 2 / duration: 3200s / exercises: {
  Bench Press, Barbell / 5x5 125lb
  Overhead Press, Barbell / 3x10 75lb
  Barbell Row / 5x5 110lb
}

2024-09-13T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Deadlift Day" / week: 2 / duration: 3700s / exercises: {
  Deadlift, Barbell / 1x5 240lb
  Squat, Barbell / 3x5 165lb
  Pull Ups / 3x5 0lb
}

2024-09-16T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Squat Day" / week: 3 / duration: 3600s / exercises: {
  Squat, Barbell / 3x5 135lb, 5x5 190lb
  Romanian Deadlift / 3x10 135lb
  Leg Press / 3x12 230lb
}

2024-09-18T09:00:00Z / program: "5/3/1 For Beginners" / dayName: "Bench Day" / week: 3 / duration: 3400s / exercises: {
  Bench Press, Barbell / 5x5 125lb
  Overhead Press, Barbell / 3x10 75lb
  Barbell Row / 5x5 110lb
  Dumbbell Curl / 3x12 25lb
}

2024-09-20T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Deadlift Day" / week: 3 / duration: 3800s / exercises: {
  Deadlift, Barbell / 1x5 245lb
  Squat, Barbell / 3x5 165lb
  Pull Ups / 3x6 0lb
}

2024-09-23T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Squat Day" / week: 4 / duration: 3700s / exercises: {
  Squat, Barbell / 3x5 135lb, 5x5 190lb
  Romanian Deadlift / 3x10 140lb
}

2024-09-25T09:00:00Z / program: "5/3/1 For Beginners" / dayName: "Bench Day" / week: 4 / duration: 3300s / exercises: {
  Bench Press, Barbell / 5x5 130lb
  Overhead Press, Barbell / 3x10 75lb
  Barbell Row / 5x5 115lb
}

2024-09-27T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Deadlift Day" / week: 4 / duration: 3900s / exercises: {
  Deadlift, Barbell / 1x5 250lb
  Squat, Barbell / 3x5 170lb
  Pull Ups / 3x6 0lb
}

2024-09-30T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Squat Day" / week: 5 / duration: 3600s / exercises: {
  Squat, Barbell / 3x5 135lb, 5x5 195lb
  Romanian Deadlift / 3x10 140lb
  Leg Press / 3x12 240lb
}

2024-10-02T09:00:00Z / program: "5/3/1 For Beginners" / dayName: "Bench Day" / week: 5 / duration: 3200s / exercises: {
  Bench Press, Barbell / 5x5 130lb
  Overhead Press, Barbell / 3x10 80lb
  Barbell Row / 5x5 115lb
}

2024-10-04T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Deadlift Day" / week: 5 / duration: 3800s / exercises: {
  Deadlift, Barbell / 1x5 255lb
  Squat, Barbell / 3x5 170lb
  Pull Ups / 3x6 0lb
}

2024-10-07T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Squat Day" / week: 6 / duration: 3700s / exercises: {
  Squat, Barbell / 3x5 135lb, 5x5 195lb
  Romanian Deadlift / 3x10 140lb
  Good Mornings / 3x12 65lb
}

2024-10-09T09:00:00Z / program: "5/3/1 For Beginners" / dayName: "Bench Day" / week: 6 / duration: 3400s / exercises: {
  Bench Press, Barbell / 5x5 130lb
  Overhead Press, Barbell / 3x10 80lb
  Barbell Row / 5x5 115lb
  Tricep Pushdown / 3x12 50lb
}

2024-10-11T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Deadlift Day" / week: 6 / duration: 3900s / exercises: {
  Deadlift, Barbell / 1x5 260lb
  Squat, Barbell / 3x5 170lb
  Pull Ups / 3x7 0lb
}

2024-10-14T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Squat Day" / week: 7 / duration: 3800s / exercises: {
  Squat, Barbell / 3x5 135lb, 3x5 185lb, 5x5 200lb
  Romanian Deadlift / 3x10 145lb
  Leg Press / 3x12 250lb
}

2024-10-16T09:00:00Z / program: "5/3/1 For Beginners" / dayName: "Bench Day" / week: 7 / duration: 3300s / exercises: {
  Bench Press, Barbell / 5x5 135lb
  Overhead Press, Barbell / 3x10 80lb
  Barbell Row / 5x5 120lb
}

2024-10-18T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Deadlift Day" / week: 7 / duration: 4000s / exercises: {
  Deadlift, Barbell / 1x5 265lb
  Squat, Barbell / 3x5 175lb
  Pull Ups / 3x7 0lb
}

2024-10-21T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Squat Day" / week: 8 / duration: 3700s / exercises: {
  Squat, Barbell / 3x5 135lb, 5x5 200lb
  Romanian Deadlift / 3x10 145lb
}

2024-10-23T09:00:00Z / program: "5/3/1 For Beginners" / dayName: "Bench Day" / week: 8 / duration: 3200s / exercises: {
  Bench Press, Barbell / 5x5 135lb
  Overhead Press, Barbell / 3x10 80lb
  Barbell Row / 5x5 120lb
  Dumbbell Curl / 3x12 27.5lb
}

2024-10-25T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Deadlift Day" / week: 8 / duration: 4100s / exercises: {
  Deadlift, Barbell / 1x5 270lb
  Squat, Barbell / 3x5 175lb
  Pull Ups / 3x8 0lb
}

2024-10-28T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Squat Day" / week: 9 / duration: 3900s / exercises: {
  Squat, Barbell / 3x5 135lb, 3x5 185lb, 5x5 205lb
  Romanian Deadlift / 3x10 145lb
  Leg Press / 3x12 260lb
}

2024-10-30T09:00:00Z / program: "5/3/1 For Beginners" / dayName: "Bench Day" / week: 9 / duration: 3400s / exercises: {
  Bench Press, Barbell / 5x5 135lb
  Overhead Press, Barbell / 3x10 85lb
  Barbell Row / 5x5 120lb
}

2024-11-01T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Deadlift Day" / week: 9 / duration: 4000s / exercises: {
  Deadlift, Barbell / 1x5 275lb
  Squat, Barbell / 3x5 175lb
  Pull Ups / 3x8 0lb
}

2024-11-04T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Squat Day" / week: 10 / duration: 3800s / exercises: {
  Squat, Barbell / 3x5 135lb, 5x5 205lb
  Romanian Deadlift / 3x10 150lb
  Good Mornings / 3x12 75lb
}

2024-11-06T09:00:00Z / program: "5/3/1 For Beginners" / dayName: "Bench Day" / week: 10 / duration: 3300s / exercises: {
  Bench Press, Barbell / 5x5 140lb
  Overhead Press, Barbell / 3x10 85lb
  Barbell Row / 5x5 125lb
  Tricep Pushdown / 3x12 55lb
}

2024-11-08T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Deadlift Day" / week: 10 / duration: 4100s / exercises: {
  Deadlift, Barbell / 1x5 280lb
  Squat, Barbell / 3x5 180lb
  Pull Ups / 3x8 0lb
}

2024-11-11T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Squat Day" / week: 11 / duration: 3900s / exercises: {
  Squat, Barbell / 3x5 135lb, 3x5 185lb, 5x5 210lb
  Romanian Deadlift / 3x10 150lb
  Leg Press / 3x12 270lb
}

2024-11-13T09:00:00Z / program: "5/3/1 For Beginners" / dayName: "Bench Day" / week: 11 / duration: 3400s / exercises: {
  Bench Press, Barbell / 5x5 140lb
  Overhead Press, Barbell / 3x10 85lb
  Barbell Row / 5x5 125lb
}

2024-11-15T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Deadlift Day" / week: 11 / duration: 4200s / exercises: {
  Deadlift, Barbell / 1x5 285lb
  Squat, Barbell / 3x5 180lb
  Pull Ups / 3x9 0lb
}

2024-11-18T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Squat Day" / week: 12 / duration: 3800s / exercises: {
  Squat, Barbell / 3x5 135lb, 5x5 210lb
  Romanian Deadlift / 3x10 150lb
}

2024-11-20T09:00:00Z / program: "5/3/1 For Beginners" / dayName: "Bench Day" / week: 12 / duration: 3300s / exercises: {
  Bench Press, Barbell / 5x5 140lb
  Overhead Press, Barbell / 3x10 85lb
  Barbell Row / 5x5 125lb
  Dumbbell Curl / 3x12 30lb
}

2024-11-22T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Deadlift Day" / week: 12 / duration: 4200s / exercises: {
  Deadlift, Barbell / 1x5 290lb
  Squat, Barbell / 3x5 180lb
  Pull Ups / 3x9 0lb
}

2024-11-25T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Squat Day" / week: 13 / duration: 4000s / exercises: {
  Squat, Barbell / 3x5 135lb, 3x5 185lb, 5x5 215lb
  Romanian Deadlift / 3x10 155lb
  Leg Press / 3x12 280lb
}

2024-11-27T09:00:00Z / program: "5/3/1 For Beginners" / dayName: "Bench Day" / week: 13 / duration: 3500s / exercises: {
  Bench Press, Barbell / 5x5 145lb
  Overhead Press, Barbell / 3x10 90lb
  Barbell Row / 5x5 130lb
}

2024-11-29T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Deadlift Day" / week: 13 / duration: 4300s / exercises: {
  Deadlift, Barbell / 1x5 295lb
  Squat, Barbell / 3x5 185lb
  Pull Ups / 3x9 0lb
}

2024-12-02T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Squat Day" / week: 14 / duration: 3900s / exercises: {
  Squat, Barbell / 3x5 135lb, 5x5 215lb
  Romanian Deadlift / 3x10 155lb
  Good Mornings / 3x12 80lb
}

2024-12-04T09:00:00Z / program: "5/3/1 For Beginners" / dayName: "Bench Day" / week: 14 / duration: 3400s / exercises: {
  Bench Press, Barbell / 5x5 145lb
  Overhead Press, Barbell / 3x10 90lb
  Barbell Row / 5x5 130lb
  Tricep Pushdown / 3x12 60lb
}

2024-12-06T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Deadlift Day" / week: 14 / duration: 4300s / exercises: {
  Deadlift, Barbell / 1x5 300lb
  Squat, Barbell / 3x5 185lb
  Pull Ups / 3x9 0lb
}

2024-12-09T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Squat Day" / week: 15 / duration: 4000s / exercises: {
  Squat, Barbell / 3x5 135lb, 3x5 185lb, 5x5 220lb
  Romanian Deadlift / 3x10 155lb
  Leg Press / 3x12 290lb
}

2024-12-11T09:00:00Z / program: "5/3/1 For Beginners" / dayName: "Bench Day" / week: 15 / duration: 3500s / exercises: {
  Bench Press, Barbell / 5x5 145lb
  Overhead Press, Barbell / 3x10 90lb
  Barbell Row / 5x5 130lb
}

2024-12-13T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Deadlift Day" / week: 15 / duration: 4400s / exercises: {
  Deadlift, Barbell / 1x5 305lb
  Squat, Barbell / 3x5 185lb
  Pull Ups / 3x9 0lb
}

2024-12-16T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Squat Day" / week: 16 / duration: 3900s / exercises: {
  Squat, Barbell / 3x5 135lb, 5x5 220lb
  Romanian Deadlift / 3x10 155lb
}

2024-12-18T09:00:00Z / program: "5/3/1 For Beginners" / dayName: "Bench Day" / week: 16 / duration: 3400s / exercises: {
  Bench Press, Barbell / 5x5 150lb
  Overhead Press, Barbell / 3x10 90lb
  Barbell Row / 5x5 130lb
  Dumbbell Curl / 3x12 30lb
}

2024-12-20T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Deadlift Day" / week: 16 / duration: 4400s / exercises: {
  Deadlift, Barbell / 1x5 310lb
  Squat, Barbell / 3x5 185lb
  Pull Ups / 3x9 0lb
}

2025-01-06T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Squat Day" / week: 17 / duration: 3600s / exercises: {
  Squat, Barbell / 3x5 135lb, 3x5 185lb, 5x5 225lb / target: 5x5 225lb
  Romanian Deadlift / 3x10 155lb / target: 3x10 155lb
  Leg Press / 3x12 270lb
}

2025-01-08T09:00:00Z / program: "5/3/1 For Beginners" / dayName: "Bench Day" / week: 17 / duration: 3300s / exercises: {
  Bench Press, Barbell / 5x5 155lb / target: 5x5 155lb
  Overhead Press, Barbell / 3x10 95lb / target: 3x10 95lb
  Barbell Row / 5x5 135lb
}

2025-01-10T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Deadlift Day" / week: 17 / duration: 3900s / exercises: {
  Deadlift, Barbell / 1x5+ 315lb @8 / target: 1x5+ 315lb
  Squat, Barbell / 3x5 190lb
  Pull Ups / 3x8 0lb
}

2025-01-13T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Squat Day" / week: 18 / duration: 3700s / exercises: {
  Squat, Barbell / 5x5 230lb
  Romanian Deadlift / 3x10 165lb
}

2025-01-15T09:00:00Z / program: "5/3/1 For Beginners" / dayName: "Bench Day" / week: 18 / duration: 3200s / exercises: {
  Bench Press, Barbell / 5x5 160lb
  Overhead Press, Barbell / 3x10 100lb
  Barbell Row / 5x5 140lb
}

2025-01-17T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Deadlift Day" / week: 18 / duration: 4000s / exercises: {
  Deadlift, Barbell / 1x5+ 335lb @8.5
  Squat, Barbell / 3x5 195lb
  Pull Ups / 3x9 0lb
}

2025-01-20T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Squat Day" / week: 19 / duration: 3700s / exercises: {
  Squat, Barbell / 5x5 235lb
  Romanian Deadlift / 3x10 170lb
  Leg Press / 3x12 300lb
}

2025-01-22T09:00:00Z / program: "5/3/1 For Beginners" / dayName: "Bench Day" / week: 19 / duration: 3400s / exercises: {
  Bench Press, Barbell / 5x5 165lb
  Overhead Press, Barbell / 3x10 105lb
  Barbell Row / 5x5 145lb
  Face Pulls / 3x15 35lb
}

2025-01-24T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Deadlift Day" / week: 19 / duration: 4100s / exercises: {
  Deadlift, Barbell / 1x5+ 345lb @8.5
  Squat, Barbell / 3x5 200lb
  Pull Ups / 3x9 0lb
}

2025-01-27T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Squat Day" / week: 20 / duration: 3800s / exercises: {
  Squat, Barbell / 5x5 240lb @7
  Romanian Deadlift / 3x10 175lb
}

2025-01-29T09:00:00Z / program: "5/3/1 For Beginners" / dayName: "Bench Day" / week: 20 / duration: 3300s / exercises: {
  Bench Press, Barbell / 5x5 170lb
  Overhead Press, Barbell / 3x10 105lb
  Barbell Row / 5x5 150lb
}

2025-01-31T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Deadlift Day" / week: 20 / duration: 4200s / exercises: {
  Deadlift, Barbell / 1x5+ 355lb @9
  Squat, Barbell / 3x5 205lb
  Pull Ups / 3x9 0lb
}

2025-02-03T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Squat Day" / week: 21 / duration: 3800s / exercises: {
  Squat, Barbell / 5x5 250lb @7
  Romanian Deadlift / 3x10 185lb
}

2025-02-05T09:00:00Z / program: "5/3/1 For Beginners" / dayName: "Bench Day" / week: 21 / duration: 3400s / exercises: {
  Bench Press, Barbell / 5x5 175lb @7
  Overhead Press, Barbell / 3x10 110lb
  Barbell Row / 5x5 155lb
}

2025-02-07T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Deadlift Day" / week: 21 / duration: 4100s / exercises: {
  Deadlift, Barbell / 1x5+ 365lb @9
  Squat, Barbell / 3x5 215lb
  Pull Ups / 3x10 0lb
}

2025-02-10T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Squat Day" / week: 22 / duration: 3900s / exercises: {
  Squat, Barbell / 5x5 255lb @7.5
  Romanian Deadlift / 3x10 188lb
  Leg Press / 3x12 320lb
}

2025-02-12T09:00:00Z / program: "5/3/1 For Beginners" / dayName: "Bench Day" / week: 22 / duration: 3400s / exercises: {
  Bench Press, Barbell / 5x5 178lb @7.5
  Overhead Press, Barbell / 3x10 112lb
  Barbell Row / 5x5 158lb
  Tricep Pushdown / 3x12 65lb
}

2025-02-14T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Deadlift Day" / week: 22 / duration: 4200s / exercises: {
  Deadlift, Barbell / 1x5+ 370lb @9
  Squat, Barbell / 3x5 220lb
  Pull Ups / 3x10 0lb
}

2025-02-17T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Squat Day" / week: 23 / duration: 3900s / exercises: {
  Squat, Barbell / 5x5 260lb @8
  Romanian Deadlift / 3x10 190lb
}

2025-02-19T09:00:00Z / program: "5/3/1 For Beginners" / dayName: "Bench Day" / week: 23 / duration: 3500s / exercises: {
  Bench Press, Barbell / 5x5 180lb @8
  Overhead Press, Barbell / 3x10 113lb
  Barbell Row / 5x5 162lb
}

2025-02-21T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Deadlift Day" / week: 23 / duration: 4300s / exercises: {
  Deadlift, Barbell / 1x5+ 375lb @9
  Squat, Barbell / 3x5 225lb
  Pull Ups / 3x10 0lb
}

2025-02-24T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Squat Day" / week: 24 / duration: 4000s / exercises: {
  Squat, Barbell / 5x5 265lb @8
  Romanian Deadlift / 3x10 193lb
  Leg Press / 3x12 330lb
}

2025-02-26T09:00:00Z / program: "5/3/1 For Beginners" / dayName: "Bench Day" / week: 24 / duration: 3500s / exercises: {
  Bench Press, Barbell / 5x5 183lb @8
  Overhead Press, Barbell / 3x10 115lb
  Barbell Row / 5x5 165lb
}

2025-02-28T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Deadlift Day" / week: 24 / duration: 4300s / exercises: {
  Deadlift, Barbell / 1x5+ 380lb @9
  Squat, Barbell / 3x5 230lb
  Pull Ups / 3x10 0lb
}

2025-03-03T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Squat Day" / week: 25 / duration: 3900s / exercises: {
  Squat, Barbell / 5x5 270lb @8
  Romanian Deadlift / 3x10 195lb
  Leg Press / 3x12 340lb
}

2025-03-05T09:00:00Z / program: "5/3/1 For Beginners" / dayName: "Bench Day" / week: 25 / duration: 3500s / exercises: {
  Bench Press, Barbell / 5x5 185lb @8
  Overhead Press, Barbell / 3x10 115lb
  Barbell Row / 5x5 165lb
}

2025-03-07T08:30:00Z / program: "5/3/1 For Beginners" / dayName: "Deadlift Day" / week: 25 / duration: 4200s / exercises: {
  Deadlift, Barbell / 1x5+ 385lb @9
  Squat, Barbell / 3x5 235lb
  Pull Ups / 3x10 0lb
}`;
  document.getElementById('paste-input').value = sample;
  loadData(sample);
}

// ── New multi-source demo data ────────────────────────────────
// Demo dates are authored as fixed 2025–26 timestamps. Shift them by a whole
// number of weeks so the newest session lands in the last few days: weekdays,
// UTC times and same-day merge pairs are unchanged. Sessions that would fall
// today or later are dropped, so the newest kept one is at most ~3 days old.
const SAMPLE_DAY_MS = 86400000;
const SAMPLE_WEEK_MS = 7 * SAMPLE_DAY_MS;
function sampleDateShift(newestMs, now = new Date()) {
  const cutoff = new Date(now);
  cutoff.setHours(0, 0, 0, 0); // start of today, local time
  const weeks = Math.ceil((cutoff.getTime() - 3 * SAMPLE_DAY_MS - newestMs) / SAMPLE_WEEK_MS);
  const offsetMs = weeks * SAMPLE_WEEK_MS;
  return {
    weeks,
    cutoffMs: cutoff.getTime(),
    shift: value => new Date(new Date(value).getTime() + offsetMs),
    keep: value => new Date(value).getTime() + offsetMs < cutoff.getTime(),
  };
}

function loadSampleData() {
  _usingSampleData = true;
  localStorage.setItem('barbellistics_sample_data', 'true');

  // ── Helpers ────────────────────────────────────────────────
  // Build a parsed Hevy exercise object (weights in kg)
  const hEx = (name, equip, setsArr) => {
    const mg = getMuscleGroup(name, equip);
    return {
    name, equipment: equip || null,
    muscleGroup: mg.primary,
    secondaryMuscleGroups: mg.secondaryGroups,
    note: null,
    sets: setsArr.map(([w, r]) => ({ reps: r, amrap: false, weight: w, unit: 'kg', rpe: null })),
    warmupSets: [], targetSets: [],
  };};
  // Build a Hevy workout object
  const hW = (ds, name, dur, exercises) => ({
    date: new Date(ds), dayName: name, program: null, week: null, dayInWeek: null,
    duration: dur, note: null, source: 'hevy', exercises,
  });
  // Build a Strava activity object
  const sAct = (id, name, type, ds, moveSec, distM, hr, elev, cal) => ({
    id, name, sport_type: type, type, start_date: ds,
    moving_time: moveSec, elapsed_time: Math.round(moveSec * 1.08),
    distance: distM || 0, average_heartrate: hr || null,
    total_elevation_gain: elev || 0, calories: cal || null,
  });

  // ── HEVY: PPL program (Sep 22 – Dec 19, 2025) ─────────────
  // Push Day – 13 sessions every Monday (Sep 22 → Dec 15)
  const pushW = [[80,8],[82.5,8],[85,8],[87.5,8],[90,8],[92.5,8],[95,8],[97.5,8],[100,8],[100,8],[102.5,8],[102.5,8],[105,8]];
  const ohpW  = [50,50,52.5,52.5,55,55,57.5,57.5,60,60,62.5,62.5,65];
  const pushDates = ['2025-09-22','2025-09-29','2025-10-06','2025-10-13','2025-10-20','2025-10-27','2025-11-03','2025-11-10','2025-11-17','2025-11-24','2025-12-01','2025-12-08','2025-12-15'];

  // Pull Day – 13 sessions every Wednesday (Sep 24 → Dec 17)
  const dlW  = [120,125,130,132.5,135,140,142.5,145,150,152.5,155,157.5,160];
  const rowW = [75,77.5,80,82.5,85,87.5,90,92.5,95,97.5,100,100,102.5];
  const pullDates = ['2025-09-24','2025-10-01','2025-10-08','2025-10-15','2025-10-22','2025-10-29','2025-11-05','2025-11-12','2025-11-19','2025-11-26','2025-12-03','2025-12-10','2025-12-17'];

  // Legs Day – 13 sessions every Friday (Sep 26 → Dec 19)
  const sqW  = [100,102.5,105,107.5,110,112.5,115,117.5,120,122.5,125,127.5,130];
  const rdlW = [80,82.5,85,87.5,90,92.5,95,97.5,100,102.5,105,107.5,110];
  const legDates = ['2025-09-26','2025-10-03','2025-10-10','2025-10-17','2025-10-24','2025-10-31','2025-11-07','2025-11-14','2025-11-21','2025-11-28','2025-12-05','2025-12-12','2025-12-19'];

  hevyWorkouts = [
    ...pushDates.map((d, i) => hW(`${d}T07:30:00Z`, 'Push Day', 3300 + i * 30, [
      hEx('Bench Press', 'Barbell', [[pushW[i][0]*0.6,10],[pushW[i][0],pushW[i][1]],[pushW[i][0],pushW[i][1]],[pushW[i][0],Math.max(6,pushW[i][1]-Math.floor(i/4))]]),
      hEx('Overhead Press', 'Barbell', [[ohpW[i],8],[ohpW[i],8],[ohpW[i],Math.max(6,8-Math.floor(i/6))]]),
      hEx('Dips', null, [[0,12],[0,12],[0,10+Math.floor(i/4)]]),
      hEx('Tricep Pushdown', null, [[25+Math.floor(i/2)*2.5,12],[25+Math.floor(i/2)*2.5,12],[25+Math.floor(i/2)*2.5,12]]),
    ])),
    ...pullDates.map((d, i) => hW(`${d}T07:30:00Z`, 'Pull Day', 3600 + i * 40, [
      hEx('Deadlift', 'Barbell', [[dlW[i]*0.55,5],[dlW[i],5],[dlW[i],5],[dlW[i],Math.max(3,5-Math.floor(i/5))]]),
      hEx('Barbell Row', null, [[rowW[i],8],[rowW[i],8],[rowW[i],8]]),
      hEx('Pull Ups', null, [[Math.floor(i/2)*2.5,Math.min(10,7+Math.floor(i/3))],[Math.floor(i/2)*2.5,Math.min(9,7+Math.floor(i/3))],[Math.floor(i/2)*2.5,Math.min(8,7+Math.floor(i/3))]]),
      hEx('Dumbbell Curl', 'Dumbbell', [[15+Math.floor(i/3)*2.5,12],[15+Math.floor(i/3)*2.5,12],[15+Math.floor(i/3)*2.5,12]]),
    ])),
    ...legDates.map((d, i) => hW(`${d}T07:30:00Z`, 'Legs Day', 3600 + i * 45, [
      hEx('Squat', 'Barbell', [[sqW[i]*0.6,10],[sqW[i],5],[sqW[i],5],[sqW[i],Math.max(3,5-Math.floor(i/6))]]),
      hEx('Romanian Deadlift', 'Barbell', [[rdlW[i],10],[rdlW[i],10],[rdlW[i],10]]),
      hEx('Leg Press', null, [[120+i*5,12],[120+i*5,12],[120+i*5,12]]),
      hEx('Calf Raise', null, [[80+i*2.5,15],[80+i*2.5,15],[80+i*2.5,15]]),
    ])),
  ];

  // ── STRAVA: runs, CrossFit, rides (Sep 2025 – Mar 2026) ────
  // Days marked "merged" share a date with a lifting session → will be merged
  stravaActivities = [
    // Sep 2025
    sAct(101,'Morning Run','Run','2025-09-23T06:30:00Z',2400,8000,152,35,380),
    sAct(102,'CrossFit Thursday','CrossFit','2025-09-25T06:00:00Z',2700,0,168,0,320),
    sAct(103,'Easy Tuesday Run','Run','2025-09-30T06:30:00Z',3120,10000,148,42,470),
    // Oct 2025
    sAct(104,'Thursday Run','Run','2025-10-02T06:30:00Z',2280,7500,155,28,360),
    sAct(105,'CrossFit Tuesday','CrossFit','2025-10-07T06:00:00Z',2880,0,171,0,340),
    sAct(106,'Thursday Run','Run','2025-10-09T06:30:00Z',2820,9000,150,45,430),
    sAct(107,'Easy Run','Run','2025-10-14T06:30:00Z',2160,6800,145,22,320),
    sAct(108,'CrossFit Thursday','CrossFit','2025-10-16T06:00:00Z',3000,0,165,0,355),
    sAct(109,'Saturday Long Run','Run','2025-10-18T08:00:00Z',3900,12000,158,65,580),
    sAct(110,'AM Run + Push Day','Run','2025-10-20T05:45:00Z',1800,5000,148,18,240),   // merged with Push Day
    sAct(111,'CrossFit Thursday','CrossFit','2025-10-23T06:00:00Z',2820,0,169,0,335),
    sAct(112,'Saturday Ride','Ride','2025-10-25T09:00:00Z',4800,35000,142,180,650),
    sAct(113,'Tuesday Run','Run','2025-10-28T06:30:00Z',2640,8500,153,38,400),
    sAct(114,'CrossFit Thursday','CrossFit','2025-10-30T06:00:00Z',3120,0,172,0,370),
    // Nov 2025
    sAct(115,'AM Run + Push Day','Run','2025-11-03T05:45:00Z',1920,5500,146,20,258),   // merged with Push Day
    sAct(116,'Thursday Run','Run','2025-11-06T06:30:00Z',3180,10000,151,55,478),
    sAct(117,'Saturday CrossFit','CrossFit','2025-11-08T09:00:00Z',3600,0,166,0,420),
    sAct(118,'AM Run + Push Day','Run','2025-11-10T05:45:00Z',1680,4800,145,15,225),   // merged with Push Day
    sAct(119,'Thursday Run','Run','2025-11-13T06:30:00Z',2280,7200,149,32,345),
    sAct(120,'Saturday Ride','Ride','2025-11-15T09:00:00Z',4500,30000,138,145,570),
    sAct(121,'Tuesday CrossFit','CrossFit','2025-11-18T06:00:00Z',3000,0,167,0,355),
    sAct(122,'AM Run + Legs Day','Run','2025-11-21T05:45:00Z',2400,7000,152,40,330),   // merged with Legs Day
    sAct(123,'Tuesday Run','Run','2025-11-25T06:30:00Z',3480,11000,154,58,520),
    sAct(124,'CrossFit Thursday','CrossFit','2025-11-27T06:00:00Z',3000,0,169,0,355),
    sAct(125,'Saturday Ride','Ride','2025-11-29T09:00:00Z',5700,40000,145,195,760),
    // Dec 2025
    sAct(126,'Tuesday Run','Run','2025-12-02T06:30:00Z',2880,9000,150,45,430),
    sAct(127,'CrossFit Thursday','CrossFit','2025-12-04T06:00:00Z',3600,0,170,0,420),
    sAct(128,'Saturday Long Run','Run','2025-12-06T08:00:00Z',4500,14000,157,72,660),
    sAct(129,'Tuesday Run','Run','2025-12-09T06:30:00Z',2640,8200,151,38,390),
    sAct(130,'CrossFit Thursday','CrossFit','2025-12-11T06:00:00Z',3240,0,168,0,385),
    sAct(131,'Saturday Ride','Ride','2025-12-13T09:00:00Z',4920,35000,140,178,660),
    sAct(132,'Tuesday Run','Run','2025-12-16T06:30:00Z',2280,7000,148,30,335),
    sAct(133,'CrossFit Thursday','CrossFit','2025-12-18T06:00:00Z',3000,0,165,0,355),
    sAct(134,'Saturday Run','Run','2025-12-20T08:00:00Z',3300,10000,153,48,470),
    sAct(135,'AM Run + Lifting','Run','2025-12-22T06:00:00Z',2040,6200,147,25,290),    // merged with Lower B
    sAct(136,'AM Run + Lifting','Run','2025-12-26T06:00:00Z',2520,7800,150,35,370),    // merged with Lower A
    // Jan 2026
    sAct(137,'AM Run + Lifting','Run','2026-01-07T06:00:00Z',2280,7000,149,32,335),    // merged with Lower B
    sAct(138,'AM CrossFit + Lifting','CrossFit','2026-01-09T06:00:00Z',2700,0,168,0,320), // merged with Upper A → mixed day
    sAct(139,'Tuesday Run','Run','2026-01-13T06:30:00Z',3120,10000,152,55,470),
    sAct(140,'CrossFit Thursday','CrossFit','2026-01-15T06:00:00Z',3300,0,170,0,390),
    sAct(141,'Saturday Ride','Ride','2026-01-17T09:00:00Z',5520,40000,143,188,740),
    sAct(142,'AM Run + Lifting','Run','2026-01-19T05:45:00Z',1800,5200,146,18,245),    // merged with Upper A
    sAct(143,'AM CrossFit + Lifting','CrossFit','2026-01-21T06:00:00Z',2700,0,165,0,320), // merged with Lower A → mixed day
    sAct(144,'Thursday Run','Run','2026-01-22T06:30:00Z',2760,8800,150,40,415),
    sAct(145,'Saturday Ride','Ride','2026-01-24T09:00:00Z',6300,45000,146,210,840),
    sAct(146,'AM Run + Lifting','Run','2026-01-26T05:45:00Z',1920,5800,147,22,275),    // merged with Lower B
    sAct(147,'CrossFit Thursday','CrossFit','2026-01-29T06:00:00Z',3600,0,172,0,425),
    sAct(148,'Saturday Long Run','Run','2026-01-31T08:00:00Z',3900,12500,155,68,585),
    // Feb 2026
    sAct(149,'AM Run + Lifting','Run','2026-02-02T05:45:00Z',2220,6800,148,30,325),    // merged with Upper B
    sAct(150,'CrossFit Thursday','CrossFit','2026-02-05T06:00:00Z',3300,0,169,0,390),
    sAct(151,'Saturday Ride','Ride','2026-02-07T09:00:00Z',6900,50000,148,245,920),
    sAct(152,'AM Run + Lifting','Run','2026-02-09T05:45:00Z',1680,5000,145,18,238),    // merged with Lower A
    sAct(153,'CrossFit Thursday','CrossFit','2026-02-12T06:00:00Z',3480,0,171,0,412),
    sAct(154,'Saturday Long Run','Run','2026-02-14T08:00:00Z',4920,15000,158,88,730),
    sAct(155,'AM Run + Lifting','Run','2026-02-16T05:45:00Z',2520,7500,151,38,358),    // merged with Upper A
    sAct(156,'CrossFit Thursday','CrossFit','2026-02-19T06:00:00Z',3600,0,173,0,425),
    sAct(157,'Saturday Ride','Ride','2026-02-21T09:00:00Z',6480,45000,145,215,865),
    sAct(158,'AM Run + Lifting','Run','2026-02-23T05:45:00Z',1920,5800,148,22,275),    // merged with Lower B
    sAct(159,'CrossFit Thursday','CrossFit','2026-02-26T06:00:00Z',3300,0,169,0,390),
    sAct(160,'Saturday Long Run','Run','2026-02-28T08:00:00Z',4200,13000,156,72,630),
    // Mar 2026
    sAct(161,'AM Run + Lifting','Run','2026-03-02T05:45:00Z',2280,6800,149,30,325),    // merged with Upper B
    sAct(162,'CrossFit Thursday','CrossFit','2026-03-05T06:00:00Z',3600,0,171,0,425),
    sAct(163,'Saturday Ride','Ride','2026-03-07T09:00:00Z',7500,55000,150,268,1000),
    sAct(164,'AM Run + Lifting','Run','2026-03-09T05:45:00Z',1680,5000,145,18,238),    // merged with Lower A
    sAct(165,'CrossFit Thursday','CrossFit','2026-03-12T06:00:00Z',3480,0,173,0,412),
    sAct(166,'Saturday Long Run','Run','2026-03-14T08:00:00Z',5280,16000,159,95,790),
    sAct(167,'AM Run + Lifting','Run','2026-03-16T05:45:00Z',2400,7200,152,42,345),    // merged with Upper A
    sAct(168,'CrossFit Thursday','CrossFit','2026-03-19T06:00:00Z',3600,0,172,0,425),
  ];

  // ── LIFTOSAUR: Custom Sprint 2026 (Dec 15, 2025 – Mar 20, 2026) ──
  // Dec 15-19: same dates as last 3 Hevy sessions → Liftosaur wins (priority merge demo)
  // Some Fri/Mon/Wed also have a Strava activity on the same day → enriched merge

  const prog = 'Custom Sprint 2026';

  // Helper: describe one text block; dates are shifted before the text is built.
  const lsBlock = (dateStr, dayName, week, durSec, exercises) => ({ iso: `${dateStr}T08:00:00Z`, dayName, week, durSec, exercises });
  const lsText = ({ iso, dayName, week, durSec, exercises }) => {
    const exLines = exercises.map(([n, eq, sets]) => `  ${eq ? n + ', ' + eq : n} / ${sets}`).join('\n');
    return `${iso.replace('.000Z', 'Z')} / program: "${prog}" / dayName: "${dayName}" / week: ${week} / duration: ${durSec}s / exercises: {\n${exLines}\n}`;
  };

  // Session arrays: [date, week, durSec, ...weights]
  // Upper A: Bench(4x8), Row(4x8), OHP(3x8), Pull Ups(3x8), Tricep(3x12)
  const upperA = [
    ['2025-12-15',1,3600, 185,165,125],
    ['2025-12-24',2,3540, 190,170,127.5],
    ['2026-01-09',4,3660, 195,175,130],
    ['2026-01-19',6,3600, 200,180,132.5],
    ['2026-01-28',8,3720, 205,185,135],
    ['2026-02-06',10,3660, 210,190,137.5],
    ['2026-02-16',12,3780, 215,195,140],
    ['2026-02-25',14,3720, 220,200,142.5],
    ['2026-03-06',16,3840, 225,205,145],
    ['2026-03-16',18,3780, 225,210,147.5],
  ];
  // Upper B: Bench(4x10), Row(4x8), Pull Ups(4x8), Lateral Raise(3x15), Dips(3x12)
  const upperB = [
    ['2025-12-19',1,3480, 175,170],
    ['2026-01-05',3,3540, 180,175],
    ['2026-01-14',5,3600, 185,180],
    ['2026-01-23',7,3660, 190,185],
    ['2026-02-02',9,3720, 195,190],
    ['2026-02-11',11,3660, 200,195],
    ['2026-02-20',13,3720, 205,200],
    ['2026-03-02',15,3780, 210,205],
    ['2026-03-11',17,3720, 215,210],
    ['2026-03-20',19,3840, 220,215],
  ];
  // Lower A: Squat(3x5), Deadlift(1x5), RDL(3x10), Leg Press(3x12)
  const lowerA = [
    ['2025-12-17',1,3900, 245,295,185,315],
    ['2025-12-26',2,3840, 250,305,190,325],
    ['2026-01-12',5,3960, 255,315,195,335],
    ['2026-01-21',7,3900, 260,325,200,345],
    ['2026-01-30',9,4020, 265,335,205,355],
    ['2026-02-09',11,3960, 270,345,210,365],
    ['2026-02-18',13,4080, 275,355,215,375],
    ['2026-02-27',15,4020, 280,365,220,385],
    ['2026-03-09',17,4140, 285,375,225,395],
    ['2026-03-18',19,4080, 290,385,230,405],
  ];
  // Lower B: Squat(3x5), RDL(3x10), Hip Thrust(3x12), Leg Curl(3x12)
  const lowerB = [
    ['2025-12-22',2,3780, 250,190,225,120],
    ['2026-01-07',4,3840, 255,195,235,125],
    ['2026-01-16',6,3900, 260,200,245,130],
    ['2026-01-26',8,3960, 265,205,255,135],
    ['2026-02-04',10,4020, 270,210,265,140],
    ['2026-02-13',12,3960, 275,215,275,145],
    ['2026-02-23',14,4020, 280,220,285,150],
    ['2026-03-04',16,4080, 285,225,295,155],
    ['2026-03-13',18,4140, 290,230,305,160],
  ];

  const sessions = [];

  for (const [d, wk, dur, bench, row, ohp] of upperA) {
    sessions.push([d, lsBlock(d, 'Upper A', wk, dur, [
      ['Bench Press','Barbell',`4x8 ${bench}lb`],
      ['Barbell Row',null,`4x8 ${row}lb`],
      ['Overhead Press','Barbell',`3x8 ${ohp}lb`],
      ['Pull Ups',null,'3x8 0lb'],
      ['Tricep Pushdown',null,'3x12 50lb'],
    ])]);
  }
  for (const [d, wk, dur, bench, row] of upperB) {
    sessions.push([d, lsBlock(d, 'Upper B', wk, dur, [
      ['Bench Press','Barbell',`4x10 ${bench}lb`],
      ['Barbell Row',null,`4x8 ${row}lb`],
      ['Pull Ups',null,'4x8 0lb'],
      ['Lateral Raise','Dumbbell','3x15 20lb'],
      ['Dips',null,'3x12 0lb'],
    ])]);
  }
  for (const [d, wk, dur, sq, dl, rdl, lp] of lowerA) {
    sessions.push([d, lsBlock(d, 'Lower A', wk, dur, [
      ['Squat','Barbell',`3x5 ${sq}lb`],
      ['Deadlift','Barbell',`1x5 ${dl}lb`],
      ['Romanian Deadlift',null,`3x10 ${rdl}lb`],
      ['Leg Press',null,`3x12 ${lp}lb`],
    ])]);
  }
  for (const [d, wk, dur, sq, rdl, ht, lc] of lowerB) {
    sessions.push([d, lsBlock(d, 'Lower B', wk, dur, [
      ['Squat','Barbell',`3x5 ${sq}lb`],
      ['Romanian Deadlift',null,`3x10 ${rdl}lb`],
      ['Hip Thrust','Barbell',`3x12 ${ht}lb`],
      ['Leg Curl',null,`3x12 ${lc}lb`],
    ])]);
  }

  // Move every source by the same whole-week offset (see sampleDateShift).
  const newest = Math.max(
    ...hevyWorkouts.map(w => w.date.getTime()),
    ...stravaActivities.map(a => Date.parse(a.start_date)),
    ...sessions.map(([, block]) => Date.parse(block.iso)));
  const shift = sampleDateShift(newest);
  hevyWorkouts = hevyWorkouts.filter(w => shift.keep(w.date)).map(w => ({ ...w, date: shift.shift(w.date) }));
  stravaActivities = stravaActivities.filter(a => shift.keep(a.start_date))
    .map(a => ({ ...a, start_date: shift.shift(a.start_date).toISOString().replace('.000Z', 'Z') }));
  const shiftedSessions = sessions.filter(([, block]) => shift.keep(block.iso))
    .map(([, block]) => ({ ...block, iso: shift.shift(block.iso).toISOString() }));

  // Persist demo data (the desktop edition keeps it in memory; swallow errors)
  syncWorkoutsToCloud('hevy', hevyWorkouts).catch(err => console.error('demo hevy sync failed:', err));
  syncWorkoutsToCloud('strava', stravaActivities).catch(err => console.error('demo strava sync failed:', err));

  // Sort chronologically
  shiftedSessions.sort((a, b) => a.iso.localeCompare(b.iso));
  const liftText = shiftedSessions.map(lsText).join('\n\n');

  document.getElementById('paste-input').value = liftText;
  loadData(liftText);
}

// Demo button
document.querySelector('.how-to').insertAdjacentHTML('afterend',
  '<p style="text-align:center;margin-top:14px"><button class="btn btn-secondary" onclick="loadSampleData()" style="font-size:var(--fs-base)">Try with demo data</button></p>'
);

// ─────────────────────────────────────────────────────────────
// STRAVA OAUTH & ACTIVITY FETCHING
// ─────────────────────────────────────────────────────────────

function updateStravaUIState() {
  const creds = _creds.strava;
  const setupDiv = document.getElementById('strava-setup');
  const statusDiv = document.getElementById('strava-connected-status');

  if (creds && creds.access_token && creds.athlete) {
    if (statusDiv) {
      statusDiv.style.display = 'block';
      statusDiv.textContent = `Connected as ${creds.athlete.firstname} ${creds.athlete.lastname} · ${stravaActivities.length} activities loaded`;
    }
    if (setupDiv) {
      setupDiv.innerHTML = `<button class="btn btn-secondary" onclick="refreshStravaActivities()" style="margin-right:8px">Refresh Activities</button>
        <button class="btn btn-secondary" onclick="disconnectStrava()" style="background:var(--bg)">Disconnect</button>`;
    }
  } else {
    if (statusDiv) statusDiv.style.display = 'none';
    // No client_id input to pre-fill — shared Strava app handles credentials server-side
  }
  updateStravaPanel();
}


async function fetchStravaActivities(accessToken) {
  const statusDiv = document.getElementById('strava-connected-status');
  if (statusDiv) { statusDiv.style.display = 'block'; statusDiv.textContent = 'Fetching Strava activities…'; }

  try {
    const all = [];
    const MAX_PAGES = 100;
    let page = 1;
    while (page <= MAX_PAGES) {
      const url = `${STRAVA_API}/athlete/activities?per_page=200&page=${page}`;
      const res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
      window.BarbellisticsWorkoutActivity?.observeResponse(res);
      if (!res.ok) { showStravaError(friendlySyncError('Strava', res.status)); return; }
      const batch = await res.json();
      if (!batch.length) break;
      all.push(...batch);
      if (batch.length < 200) break;
      page++;
    }
    stravaActivities = all;
    await syncWorkoutsToCloud('strava', stravaActivities);
    updateStravaUIState();

    // If Liftosaur is already loaded, rebuild merged list and refresh
    if (workouts.length || allWorkouts.length) {
      buildAllWorkouts();
      refreshAllCharts();
    }
  } catch (e) {
    showStravaError('Could not fetch Strava activities. Check your internet connection and try again.');
  }
}

async function refreshStravaActivities() {
  const token = await getValidStravaToken();
  if (!token) { showStravaError('Not connected to Strava.'); return; }
  await fetchStravaActivities(token);
}


// showStravaError defined earlier (line ~5337)

function _initSettingsUI() {
  window.BarbellisticsWorkoutSources?.render();
  applyHiitLabel();
  applyBodyweightDisplay();
  apply1RMFormulaSetting();
  applyHybridTabSetting();
  updateDataSection();
  refreshAllAutoReloadBtns();
  _updateSourceSummary();
  document.querySelectorAll('#unit-toggle .unit-btn').forEach(b => b.classList.toggle('active', b.dataset.unit === dispUnit()));
  if (!_strongUnit) setStrongUnit(dispUnit());
  // Profile fields
  const sexSel = document.getElementById('settings-sex');
  const ageInp = document.getElementById('settings-age');
  if (sexSel) sexSel.value = _prefs.sex || '';
  if (ageInp) ageInp.value = _prefs.age || '';
  // MEV / MRV
  const mevInp = document.getElementById('settings-mev');
  const mrvInp = document.getElementById('settings-mrv');
  if (mevInp) mevInp.value = _prefs.mev ?? 10;
  if (mrvInp) mrvInp.value = _prefs.mrv ?? 20;
  // Workout goals
  const goalMonthly = document.getElementById('settings-goal-monthly');
  const goalWeekly = document.getElementById('settings-goal-weekly');
  if (goalMonthly) goalMonthly.value = _prefs.workout_goal_monthly ?? 20;
  if (goalWeekly) goalWeekly.value = _prefs.workout_goal_weekly ?? 4;
}

/**
 * Unified save for all preferences on the Preferences sub-tab.
 * `exclude` lists field IDs to leave out (the desktop edition skips fields
 * that fail validation). `_prefs` only changes after a successful save.
 * Returns { ok, error }.
 */
async function saveAllPreferences(options = {}) {
  const exclude = new Set(options.exclude || []);
  const field = id => exclude.has(id) ? null : document.getElementById(id);
  const updates = {};

  // ── Bodyweight ── (stored in kg)
  const bwInp = field('settings-bodyweight');
  if (bwInp) {
    const val = parseFloat(bwInp.value);
    updates.bodyweight = (!isFinite(val) || val <= 0) ? null
      : Math.round((dispUnit() === 'lb' ? val / 2.20462 : val) * 100) / 100;
  }

  // ── BW toggle ──
  const bwCb = field('settings-bw-toggle');
  if (bwCb) updates.bw_volume_enabled = bwCb.checked;

  // ── Sex ──
  const sexSel = field('settings-sex');
  if (sexSel) updates.sex = sexSel.value || null;

  // ── Age ──
  const ageInp = field('settings-age');
  if (ageInp) updates.age = ageInp.value ? parseInt(ageInp.value) : null;

  // ── HIIT label ──
  const hiitInp = field('settings-hiit-label');
  if (hiitInp) {
    const hiitVal = (hiitInp.value || '').trim();
    if (hiitVal) updates.hiit_label = hiitVal;
  }

  // ── 1RM formula ──
  const ormSel = field('settings-1rm-formula');
  if (ormSel) updates.orm_formula = ormSel.value;

  // ── MEV / MRV ──
  const mevInp = field('settings-mev');
  if (mevInp) updates.mev = mevInp.value ? parseInt(mevInp.value) : 10;
  const mrvInp = field('settings-mrv');
  if (mrvInp) updates.mrv = mrvInp.value ? parseInt(mrvInp.value) : 20;

  // ── Workout goals ──
  const goalMonthlyInp = field('settings-goal-monthly');
  if (goalMonthlyInp) updates.workout_goal_monthly = goalMonthlyInp.value ? parseInt(goalMonthlyInp.value) : 20;
  const goalWeeklyInp = field('settings-goal-weekly');
  if (goalWeeklyInp) updates.workout_goal_weekly = goalWeeklyInp.value ? parseInt(goalWeeklyInp.value) : 4;

  // ── Hybrid tab ──
  const hybridSel = field('settings-hybrid-tab');
  if (hybridSel) updates.show_hybrid_tab = hybridSel.value === 'auto' ? null : hybridSel.value === 'true';

  // Save all at once
  const result = await savePreferencesToCloud(updates);
  const ok = !!result && result.ok !== false;
  if (ok) Object.assign(_prefs, updates);

  // Show saved confirmation
  const msg = document.getElementById('prefs-saved-msg');
  if (msg) {
    msg.textContent = ok ? 'Preferences saved' : 'Save failed — please try again';
    msg.style.color = ok ? 'var(--accent)' : 'var(--red)';
    msg.classList.add('visible');
    clearTimeout(msg._hideTimer);
    msg._hideTimer = setTimeout(() => msg.classList.remove('visible'), 3000);
  }

  // Apply side-effects
  if (ok) {
    applyHiitLabel();
    updateHybridTabVisibility();
    _statsCache = {};
    invalidateRenderCache();
    const fw = getFilteredWorkouts();
    renderStrengthStandards(fw);
    refreshAllCharts();
    // MEV/MRV chart must re-render even if volume tab isn't active
    const lfw = fw.filter(w => w.exercises && w.exercises.length > 0);
    if (lfw.length) renderMevMrvChart(lfw);
  }
  return ok ? { ok: true } : { ok: false, error: result?.error || 'Could not save preferences.' };
}

const _validSettingsSections = new Set(['sources', 'preferences', 'data', 'subscription']);
// The desktop edition opens Settings on Preferences (its first tab); hosted keeps Connections.
const _defaultSettingsSection = _local ? 'preferences' : 'sources';
function switchSettingsTab(section, pushState = true) {
  if (!_validSettingsSections.has(section)) section = _defaultSettingsSection;
  document.querySelectorAll('.settings-sidebar-item').forEach(b => {
    b.classList.remove('active');
    b.removeAttribute('aria-current');
  });
  document.querySelectorAll('.settings-tab-content').forEach(t => t.classList.remove('active'));
  const btn = document.querySelector(`.settings-sidebar-item[data-section="${section}"]`)
    || document.querySelector(`.settings-sidebar-item[onclick="switchSettingsTab('${section}')"]`);
  if (btn) {
    btn.classList.add('active');
    btn.setAttribute('aria-current', 'page');
  }
  const content = document.getElementById(`settings-${section}`);
  if (content) content.classList.add('active');
  if (section === 'exercise-aliases') window.BarbellisticsExerciseAliases?.render();
  if (pushState) document.querySelector('.settings-body')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  if (pushState) {
    const url = new URL(window.location.href);
    url.searchParams.set('tab', 'settings');
    if (section === _defaultSettingsSection) url.searchParams.delete('section');
    else url.searchParams.set('section', section);
    history.pushState({ tab: 'settings', section }, '', url.toString());
  }
}

// kept for backward compat (called from DOMContentLoaded)
function updateStravaPanel() {}


// ─────────────────────────────────────────────────────────────
// SERVICE WORKER
// ─────────────────────────────────────────────────────────────
if (!_local && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

// ─────────────────────────────────────────────────────────────
// IOS "ADD TO HOME SCREEN" NUDGE
// ─────────────────────────────────────────────────────────────
(function showIOSBanner() {
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const isStandalone = ('standalone' in navigator) && navigator.standalone;
  if (!isIOS || isStandalone || localStorage.getItem('ios_a2hs_dismissed')) return;
  const banner = document.createElement('div');
  banner.id = 'ios-banner';
  banner.innerHTML = `<p>📲 Add to your Home Screen for the best experience — tap <strong>Share</strong> → <strong>Add to Home Screen</strong></p><button class="ios-dismiss" aria-label="Dismiss">×</button>`;
  banner.querySelector('.ios-dismiss').onclick = () => {
    banner.remove();
    localStorage.setItem('ios_a2hs_dismissed', '1');
  };
  document.body.appendChild(banner);
})();

// ── Back to top button visibility ────────────────────────────
window.addEventListener('scroll', () => {
  document.getElementById('back-to-top').classList.toggle('visible', window.scrollY > 400);
}, { passive: true });
