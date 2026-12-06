// Desktop-only sync status views: the Overview strip, the toolbar button and the Settings
// card lines. describe() is pure so the wording can be tested without a window.
(() => {
  const NAMES = { hevy:'Hevy', liftosaur:'Liftosaur', strava:'Strava', garmin:'Garmin' };
  const MINUTE = 60000, HOUR = 60 * MINUTE;
  const plural = (n, one, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
  const list = names => names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
  const clock = (iso, now) => {
    const d = new Date(iso);
    const time = d.toLocaleTimeString([], { hour:'numeric', minute:'2-digit' });
    return d.toDateString() === now.toDateString() ? `at ${time}` : `${d.toLocaleDateString([], { month:'short', day:'numeric' })} at ${time}`;
  };
  function ago(iso, now = new Date()) {
    const time = Date.parse(iso || '');
    if (!Number.isFinite(time)) return 'never';
    const elapsed = Math.max(0, now - time);
    if (elapsed < 45000) return 'just now';
    if (elapsed < HOUR) return `${Math.round(elapsed / MINUTE)} min ago`;
    if (elapsed < 24 * HOUR) return `${Math.floor(elapsed / HOUR)} h ago`;
    const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
    if (new Date(time).toDateString() === yesterday.toDateString()) return 'yesterday';
    return new Date(time).toLocaleDateString([], { month:'short', day:'numeric' });
  }
  function problem(status, now) {
    const name = NAMES[status.provider], retry = status.nextAutoAt ? ` Trying again ${clock(status.nextAutoAt, now)}.` : '';
    if (status.errorKind === 'locked') return { short:'Key locked', long:`Barbellistics couldn't unlock your saved ${name} key on this computer. Reconnect ${name} in Settings → Sources.` };
    if (status.errorKind === 'auth') return { short:'Reconnect needed', long:`${name} refused access. Reconnect it in Settings → Sources to resume syncing.` };
    if (status.errorKind === 'rate') return { short:'Paused · rate limit', long:`${name} asked us to slow down.${retry || ' Try again later.'}` };
    if (status.errorKind === 'offline') return { short:'Offline · will retry', long:`Couldn't reach ${name}. Check your connection.${retry}` };
    return { short:'Sync failed', long:`${name}: ${status.error || 'sync failed.'}${retry}` };
  }
  function sourceLine(status, now = new Date()) {
    if (!status.connected) return 'Not connected';
    const parts = [];
    if (status.lastSync) {
      const r = status.lastResult;
      parts.push(`Last synced ${ago(status.lastSync, now)}`);
      if (r) parts.push(r.added ? `${plural(r.added, 'new workout')}${r.updated ? `, ${r.updated.toLocaleString()} updated` : ''}`
        : r.updated ? `${r.updated.toLocaleString()} updated` : 'nothing new');
    } else parts.push('Not synced yet');
    parts.push(`${plural(status.savedCount || 0, 'workout')} saved`);
    return parts.join(' · ');
  }
  function sourceChip(status, running, now) {
    const label = NAMES[status.provider];
    if (running) return { provider:status.provider, label, tone:'syncing', text:status.progress || 'Syncing…', title:`${label} is syncing.` };
    if (status.error) { const p = problem(status, now); return { provider:status.provider, label, tone:'error', text:p.short, title:p.long }; }
    if (!status.lastSync) return { provider:status.provider, label, tone:'idle', text:'Not synced yet', title:`${label} is connected but has not synced.` };
    const r = status.lastResult;
    const scope = r?.scope === 'recent' ? 'recent activities' : 'full history';
    return { provider:status.provider, label, tone:'synced', text:ago(status.lastSync, now),
      title:`${label}: ${sourceLine(status, now)}.${r ? ` Checked ${plural(r.downloaded || 0, 'workout')} (${scope}).` : ''}` };
  }
  // What the most recent sync actually brought in, across every app that took part.
  function latestResult(connected, now) {
    const synced = connected.filter(s => s.lastSync && s.lastResult);
    if (!synced.length) return null;
    const newest = Math.max(...synced.map(s => Date.parse(s.lastSync)));
    const batch = synced.filter(s => newest - Date.parse(s.lastSync) < 10 * MINUTE);
    const added = batch.reduce((sum, s) => sum + (s.lastResult.added || 0), 0);
    const updated = batch.reduce((sum, s) => sum + (s.lastResult.updated || 0), 0);
    const checked = batch.reduce((sum, s) => sum + (s.lastResult.downloaded || 0), 0);
    const items = batch.flatMap(s => (s.lastResult.newest || []).map(item => ({ ...item, source:NAMES[s.provider] })))
      .sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 3);
    const when = ago(new Date(newest).toISOString(), now);
    const text = added
      ? `Last successful sync (${when}) added ${plural(added, 'workout')}${updated ? ` and updated ${updated.toLocaleString()}` : ''}.`
      : updated ? `Last successful sync (${when}) updated ${plural(updated, 'workout')}; nothing new.`
      : `Last successful sync (${when}) checked ${plural(checked, 'workout')}; nothing new.`;
    return { added, updated, checked, items, text };
  }
  function describe(state, now = new Date()) {
    const connected = state.connected || (state.statuses || []).filter(s => s.connected);
    const running = new Set(state.running || []);
    const sources = connected.map(s => sourceChip(s, running.has(s.provider) || s.operation === 'syncing', now));
    const result = latestResult(connected, now);
    const auto = state.autoEnabled !== false ? 'New workouts are checked every hour while the app is open.' : 'Automatic sync is off. Turn it on in Settings → Sources.';
    if (state.loaded === false) return { tone:'idle', title:'Checking your connected apps…', sources, result:null,
      detail:'Sync status appears in a moment.', action:null, actionLabel:'' };
    if (!connected.length) return { tone:'empty', title:'Sync your training apps', sources, result:null,
      detail:'Connect Hevy, Liftosaur, Strava or Garmin once, and new workouts arrive here on their own.', action:'connect', actionLabel:'Connect apps' };
    const busy = sources.filter(s => s.tone === 'syncing');
    if (busy.length) return { tone:'syncing', title:`Syncing ${list(busy.map(s => s.label))}…`, sources, result,
      detail:'Your saved history stays available while new workouts download.', action:'cancel', actionLabel:'Cancel' };
    if (state.pendingReload) return { tone:'fresh', title:'New workouts downloaded', sources, result,
      detail:'They appear as soon as you close the open workout.', action:'sync', actionLabel:'Sync now' };
    const failing = connected.filter(s => s.error);
    if (failing.length) {
      const first = problem(failing[0], now);
      return { tone:'error', title:`${list(failing.map(s => NAMES[s.provider]))} ${failing.length === 1 ? 'needs' : 'need'} attention`, sources, result,
        detail:first.long, action:failing.some(s => ['auth', 'locked'].includes(s.errorKind)) ? 'settings' : 'sync', actionLabel:failing.some(s => ['auth', 'locked'].includes(s.errorKind)) ? 'Open Sources' : 'Try again' };
    }
    const times = connected.map(s => Date.parse(s.lastSync || ''));
    if (times.some(t => !Number.isFinite(t))) return { tone:'idle', title:'Ready to sync', sources, result,
      detail:`${list(connected.filter(s => !s.lastSync).map(s => NAMES[s.provider]))} ${connected.filter(s => !s.lastSync).length === 1 ? 'has' : 'have'} not synced yet. ${auto}`, action:'sync', actionLabel:'Sync now' };
    const oldest = new Date(Math.min(...times)).toISOString();
    const fresh = now - Date.parse(oldest) < 2 * HOUR;
    return { tone:fresh ? 'synced' : 'stale', title:fresh ? 'Up to date' : `Last synced ${ago(oldest, now)}`, sources, result,
      detail:`All apps synced ${ago(oldest, now) === 'just now' ? 'just now' : `within ${ago(oldest, now).replace(' ago', '')}`}. ${auto}`, action:'sync', actionLabel:'Sync now' };
  }

  // ── DOM (desktop window only) ───────────────────────────────────────────────
  const SYNC_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.3-4.9L4 8"/><path d="M4 3v5h5"/><path d="M4 13a8 8 0 0 0 14.3 4.9L20 16"/><path d="M20 21v-5h-5"/></svg>';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  function openSources(provider) {
    switchTab('settings'); switchSettingsTab('sources');
    const card = provider && document.getElementById(`local-provider-${provider}`);
    if (card) { card.scrollIntoView({ block:'center' }); card.querySelector('button:not([hidden]):not(:disabled)')?.focus(); }
  }
  function act(action) {
    const sync = window.BarbellisticsLocalSync;
    if (action === 'cancel') return sync.cancelAll();
    if (action === 'connect' || action === 'settings') return openSources();
    return sync.syncAll('manual');
  }
  // Replace one part of the sync bar only when its markup changed. `after` lists the siblings
  // it follows, nearest first, so a part that reappears returns to its place.
  function place(parent, cls, html, after) {
    const current = parent.querySelector(`:scope > .${cls}`);
    if (current ? current.dataset.drawn === html : !html) return;
    let next = null;
    if (html) {
      const template = document.createElement('template'); template.innerHTML = html.trim();
      next = template.content.firstElementChild; next.dataset.drawn = html;
    }
    if (current && next) current.replaceWith(next);
    else if (current) current.remove();
    else {
      const anchor = after.map(name => parent.querySelector(`:scope > .${name}`)).find(Boolean);
      if (anchor) anchor.after(next); else parent.prepend(next);
    }
  }
  function renderStrip(state) {
    const tab = document.getElementById('tab-overview');
    if (!tab) return;
    let strip = document.getElementById('local-sync-strip');
    if (!strip) {
      strip = document.createElement('section'); strip.id = 'local-sync-strip'; strip.className = 'sync-strip';
      strip.setAttribute('aria-label', 'Sync status');
      strip.addEventListener('click', event => {
        const chip = event.target.closest('[data-sync-source]');
        const button = event.target.closest('[data-sync-action]');
        if (chip) openSources(chip.dataset.syncSource);
        else if (button) Promise.resolve(act(button.dataset.syncAction)).catch(window.BarbellisticsLocalUI.showError);
      });
      // One line inside the Overview's Training Summary banner when it is drawn, else at the top.
      const slot = document.getElementById('glance-sync-slot');
      if (slot) slot.replaceWith(strip); else tab.prepend(strip);
    }
    strip.hidden = !!_usingSampleData;
    const view = describe(state);
    strip.dataset.tone = view.tone;
    const newItems = view.result?.items || [];
    const itemLine = item => `${item.name || 'Workout'} (${item.source} · ${new Date(item.date).toLocaleDateString([], { weekday:'short', month:'short', day:'numeric' })})`;
    const items = newItems.length
      ? `<ul class="sync-strip-new">${newItems.map(item => `<li><strong>${esc(item.name || 'Workout')}</strong><span>${esc(item.source)} · ${esc(new Date(item.date).toLocaleDateString([], { weekday:'short', month:'short', day:'numeric' }))}</span></li>`).join('')}</ul>` : '';
    const resultTitle = view.result ? [view.result.text, ...newItems.map(itemLine)].join('\n') : '';
    const hadFocus = strip.contains(document.activeElement) ? (document.activeElement.dataset.syncAction ? '[data-sync-action]' : `[data-sync-source="${document.activeElement.dataset.syncSource}"]`) : null;
    // Progress text changes every second while a sync runs. Only the parts that changed are
    // replaced, so the Cancel button (and anything focused or being clicked) stays put.
    let main = strip.querySelector(':scope > .sync-strip-main');
    if (!main) {
      main = document.createElement('div'); main.className = 'sync-strip-main';
      main.innerHTML = `<span class="sync-strip-icon" aria-hidden="true">${SYNC_ICON}</span>`;
      strip.prepend(main);
    }
    // One line: status, app chips, what the last sync added, action. The longer wording stays in
    // the hover title and for screen readers.
    place(main, 'sync-strip-copy', `<div class="sync-strip-copy" title="${esc(view.detail)}"><strong>${esc(view.title)}</strong><span class="sync-strip-detail">${esc(view.detail)}</span></div>`, ['sync-strip-icon']);
    place(strip, 'sync-strip-sources', view.sources.length ? `<ul class="sync-strip-sources" aria-label="Connected apps">${view.sources.map(s => `<li><button type="button" class="sync-source" data-tone="${esc(s.tone)}" data-sync-source="${esc(s.provider)}" title="${esc(s.title)}"><span class="sync-source-dot" aria-hidden="true"></span><strong>${esc(s.label)}</strong><span>${esc(s.text)}</span></button></li>`).join('')}</ul>` : '', ['sync-strip-main']);
    place(strip, 'sync-strip-result', view.result ? `<div class="sync-strip-result" title="${esc(resultTitle)}">${view.result.added ? `<span class="sync-strip-added" aria-hidden="true">+${view.result.added.toLocaleString()} new</span>` : ''}<div class="sync-strip-result-detail"><p>${esc(view.result.text)}</p>${items}</div></div>` : '', ['sync-strip-sources', 'sync-strip-main']);
    place(strip, 'sync-strip-action', view.action ? `<button type="button" class="btn ${['cancel'].includes(view.action) || view.tone === 'synced' ? 'btn-secondary' : 'btn-primary'} sync-strip-action" data-sync-action="${esc(view.action)}">${view.action === 'sync' ? SYNC_ICON : ''}<span>${esc(view.actionLabel)}</span></button>` : '', ['sync-strip-result', 'sync-strip-sources', 'sync-strip-main']);
    strip.setAttribute('aria-busy', String(view.tone === 'syncing'));
    if (hadFocus) strip.querySelector(hadFocus)?.focus(); // Live updates must not steal keyboard focus.
  }
  function renderToolbar(state) {
    let button = document.getElementById('desktop-sync-now');
    if (!button) {
      const anchor = document.getElementById('desktop-import-workouts');
      if (!anchor) return;
      button = document.createElement('button'); button.type = 'button'; button.id = 'desktop-sync-now'; button.className = 'desktop-icon-button desktop-sync-button';
      button.innerHTML = `${SYNC_ICON}<span class="desktop-sync-badge" aria-hidden="true"></span>`;
      button.addEventListener('click', () => {
        const sync = window.BarbellisticsLocalSync;
        const current = describe(sync.snapshot());
        Promise.resolve(current.tone === 'syncing' ? null : current.tone === 'empty' ? openSources() : sync.syncAll('manual')).catch(window.BarbellisticsLocalUI.showError);
      });
      anchor.before(button);
    }
    const view = describe(state);
    button.hidden = !!_usingSampleData;
    button.dataset.tone = view.tone;
    const label = view.tone === 'syncing' ? view.title : view.tone === 'empty' ? 'Connect apps to sync' : `Sync now · ${view.title}`;
    button.title = label; button.setAttribute('aria-label', label);
    button.setAttribute('aria-busy', String(view.tone === 'syncing'));
  }
  function render(state) { renderStrip(state); renderToolbar(state); }
  function setup() { window.BarbellisticsLocalSync?.subscribe(render); }

  window.BarbellisticsLocalSyncStatus = { describe, sourceLine, ago, setup, render, openSources };
})();
