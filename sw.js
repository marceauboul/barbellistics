const CACHE = 'barbellistics-v80';
const STATIC = [
  '/',
  '/index.html',
  '/app.html',
  '/wods/',
  '/wods/wod-common.css',
  '/wods/wod-common.js',
  '/wods/fran/',
  '/app.css',
  '/app.js',
  '/js/workout-model.js',
  '/js/workout-activity-data.js',
  '/js/workout-activity.js',
  '/js/workout-source-settings.js',
  '/js/local-edition.js',
  '/js/local-records.js',
  '/js/local-records.css',
  '/js/local-ai.js',
  '/js/local-integrations.js',
  '/js/local-updates.js',
  '/js/local-edition.css',
  '/owner.css',
  '/owner.js',
  '/icon.svg',
  '/manifest.json',
  'https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js',
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(c => c.addAll(STATIC)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  // Skip non-GET requests (Cache API only supports GET)
  if (e.request.method !== 'GET') return;

  const url = e.request.url;

  // Skip non-http(s) schemes (e.g. chrome-extension://)
  if (!url.startsWith('http')) return;
  // Private API responses use the account-scoped recording cache, never the
  // shared PWA cache. Issue authenticated Strava requests directly.
  const requestUrl = new URL(url);
  if (requestUrl.hostname === 'www.strava.com' && requestUrl.pathname.startsWith('/api/')) return;

  // Network-first for HTML pages and API calls (always serve fresh)
  if (url.includes('liftosaur.com/api') || url.includes('supabase.co') ||
      e.request.destination === 'document' ||
      url.endsWith('/') || url.endsWith('.html')) {
    e.respondWith(
      fetch(e.request)
        .then(res => {
          if (res && res.status === 200) {
            const clone = res.clone();
            caches.open(CACHE).then(c => c.put(e.request, clone));
          }
          return res;
        })
        .catch(() => caches.match(e.request))
    );
    return;
  }

  // Cache-first for static assets
  e.respondWith(
    caches.match(e.request).then(cached => {
      if (cached) return cached;
      return fetch(e.request).then(res => {
        if (!res || res.status !== 200 || res.type === 'opaque') return res;
        const clone = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, clone));
        return res;
      });
    })
  );
});
