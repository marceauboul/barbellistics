const http = require('node:http');
const { randomBytes } = require('node:crypto');

// A short-lived loopback listener is used only while the user authorizes Strava.
// No provider password, OAuth code or token is rendered in the app or callback page.
async function authorizeStrava(clientId, openExternal, signal, timeout = 180000) {
  const state = randomBytes(32).toString('hex');
  const path = `/strava/${randomBytes(24).toString('hex')}`;
  let finish, timer;
  const result = new Promise((resolve, reject) => { finish = (error, code) => error ? reject(error) : resolve(code); });
  // Attach a rejection handler before listen/openExternal can yield.
  result.catch(() => {});
  const server = http.createServer((request, response) => {
    const headers = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'", 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
    const reply = (status, text, complete) => { response.writeHead(status, headers); response.end(`<h1>${text}</h1><p>You can close this tab and return to Barbellistics.</p>`, complete); };
    let url;
    try { url = new URL(request.url, 'http://127.0.0.1'); } catch { reply(400, 'Invalid callback'); return; }
    if (request.method !== 'GET' || request.headers.host !== `127.0.0.1:${server.address()?.port}` || url.pathname !== path || url.searchParams.get('state') !== state) {
      reply(400, 'Invalid callback'); return;
    }
    if (url.searchParams.has('error')) { reply(200, 'Strava connection canceled', () => finish(new Error('Strava authorization was declined.'))); return; }
    const scopes = (url.searchParams.get('scope') || '').split(/[ ,]+/);
    const code = url.searchParams.get('code');
    if (!scopes.includes('activity:read_all') || !code || code.length > 2048) {
      reply(400, 'Workout access was not granted', () => finish(new Error('Allow access to private activities to connect Strava.'))); return;
    }
    reply(200, 'Authorization received', () => finish(null, code));
  });
  server.maxHeadersCount = 40;
  server.requestTimeout = 10000; server.headersTimeout = 10000;
  const abort = () => finish(new Error('Strava connection canceled.'));
  signal?.addEventListener('abort', abort, { once: true });
  try {
    if (signal?.aborted) throw new Error('Strava connection canceled.');
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    server.on('error', error => finish(error));
    timer = setTimeout(() => finish(new Error('Strava authorization timed out. Click Connect to try again.')), timeout);
    if (signal?.aborted) throw new Error('Strava connection canceled.');
    const redirect = `http://127.0.0.1:${server.address().port}${path}`;
    const url = new URL('https://www.strava.com/oauth/authorize');
    url.search = new URLSearchParams({ client_id: clientId, redirect_uri: redirect, response_type: 'code',
      approval_prompt: 'force', scope: 'activity:read_all', state }).toString();
    await openExternal(url.href);
    return { code: await result, redirect };
  } finally {
    clearTimeout(timer); signal?.removeEventListener('abort', abort);
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
}
module.exports = { authorizeStrava };
