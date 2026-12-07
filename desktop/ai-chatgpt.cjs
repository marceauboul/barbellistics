// Sign in with ChatGPT (plan usage, open-source local app path).
// Structured output is not documented for plan usage, so workouts are requested as plain JSON
// and pass the same local validation as every other provider.
// OAuth 2.0 authorization code + PKCE on a short-lived 127.0.0.1 listener, dynamic client
// registration, rotating refresh tokens in protected storage, and streamed Responses calls.
// Tokens never reach the renderer, logs or backups.
const nodeHttp = require('node:http');
const { createHash, randomBytes, randomUUID, timingSafeEqual, createPublicKey, verify } = require('node:crypto');
const { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync, unlinkSync } = require('node:fs');
const { dirname } = require('node:path');
const { ProtectedVault } = require('./credentials.cjs');
const http = require('./ai-http.cjs');
const { SYSTEM_PROMPT, JSON_ONLY, ANALYSIS_PROMPT, ANALYSIS_JSON_ONLY } = require('./ai-schema.cjs');
const { validateParseInput, parseInstruction, validateWorkout, validateNote, notePrompt, usageOf, canceled, validateAnalysis } = require('./ai.cjs');

const AUTH_HOST = 'auth.openai.com';
const ISSUER = 'https://auth.openai.com';
const RESOURCE = 'https://api.openai.com/v1';
const SCOPE = 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct';
const PLAN_SCOPE = 'chatgpt.tokens.use.direct';
const CALLBACK_PATH = '/auth/callback';
const APP_NAME = 'Barbellistics';
const USAGE_URL = 'https://chatgpt.com/settings/usage';
const TERMINAL_REFRESH = new Set(['invalid_grant', 'invalid_refresh_token', 'token_expired', 'refresh_token_expired', 'refresh_token_invalidated', 'refresh_token_reused']);
const b64url = buffer => Buffer.from(buffer).toString('base64url');

function validateTokens(value) {
  const text = (v, max = 8192) => typeof v === 'string' && v.length > 0 && v.length <= max;
  if (!value || typeof value !== 'object' || !text(value.clientId, 200) || !text(value.refreshToken) || !text(value.accessToken)
      || !Number.isFinite(value.expiresAt) || !text(value.sub, 300) || !text(value.model, 100)) throw new Error('Invalid ChatGPT sign-in.');
  return { clientId: value.clientId, refreshToken: value.refreshToken, accessToken: value.accessToken, expiresAt: value.expiresAt,
    sub: value.sub, email: typeof value.email === 'string' ? value.email.slice(0, 320) : null, model: value.model,
    modelLabel: typeof value.modelLabel === 'string' ? value.modelLabel.slice(0, 100) : value.model };
}

class ChatGPTVault extends ProtectedVault {
  constructor(file, safeStorage, platform = process.platform) {
    super(file, safeStorage, platform, { validate: validateTokens,
      missing: 'Continue with ChatGPT in Settings → AI first.',
      unreadable: 'The ChatGPT sign-in could not be unlocked. Continue with ChatGPT again in Settings → AI.' });
  }
}

// Non-secret registration: a stable opaque host ID and the client ID issued on first sign-in.
class Registration {
  constructor(file) { this.file = file; }
  read() {
    try {
      const data = existsSync(this.file) ? JSON.parse(readFileSync(this.file, 'utf8')) : {};
      const hostId = typeof data.hostId === 'string' && /^urn:uuid:[0-9a-f-]{36}$/.test(data.hostId) ? data.hostId : null;
      const clientId = typeof data.clientId === 'string' && /^[A-Za-z0-9_.-]{3,200}$/.test(data.clientId) ? data.clientId : null;
      if (hostId) return { hostId, clientId };
    } catch (error) { console.error('ChatGPT registration file unreadable; creating a new one.', error.message); }
    const fresh = { hostId: `urn:uuid:${randomUUID()}`, clientId: null };
    this.write(fresh);
    return fresh;
  }
  write(value) {
    mkdirSync(dirname(this.file), { recursive: true, mode: 0o700 });
    const temporary = `${this.file}.${randomUUID()}.tmp`;
    try { writeFileSync(temporary, JSON.stringify(value), { mode: 0o600, flag: 'wx' }); renameSync(temporary, this.file); }
    finally { if (existsSync(temporary)) unlinkSync(temporary); }
  }
}

const sameSecret = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

// A single-use loopback listener. Returns the redirect URI once listening and a promise of the callback query.
async function startLoopback(state, signal, timeout = 300000) {
  let finish, timer;
  const result = new Promise((resolve, reject) => { finish = (error, value) => error ? reject(error) : resolve(value); });
  result.catch(() => {});
  let used = false;
  const server = nodeHttp.createServer((request, response) => {
    const headers = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'", 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
    const reply = (status, text, complete) => { response.writeHead(status, headers); response.end(`<h1>${text}</h1><p>You can close this tab and return to Barbellistics.</p>`, complete); };
    let url, query;
    try {
      url = new URL(request.url, 'http://127.0.0.1');
      // Form decoding would turn a literal "+" in the code into a space; keep it as sent.
      query = new URLSearchParams(url.search.slice(1).replace(/\+/g, '%2B'));
    } catch { reply(400, 'Invalid callback'); return; }
    if (used || request.method !== 'GET' || request.headers.host !== `127.0.0.1:${server.address()?.port}` || url.pathname !== CALLBACK_PATH
        || !sameSecret(query.get('state'), state)) { reply(400, 'Invalid callback'); return; }
    used = true;
    if (query.has('error')) {
      const declined = query.get('error') === 'access_denied';
      console.error('ChatGPT sign-in callback returned an error:', query.get('error')?.slice(0, 100), query.get('error_description')?.slice(0, 300));
      reply(200, declined ? 'ChatGPT sign-in canceled' : 'ChatGPT sign-in failed', () => finish(new Error(declined ? 'ChatGPT sign-in was canceled. If ChatGPT said a required permission is unavailable, that account’s plan or workspace can’t share usage with other apps: sign in with a personal Plus or Pro account, or use an OpenAI API key instead.' : 'ChatGPT sign-in failed. Try again.')));
      return;
    }
    reply(200, 'Almost done: Barbellistics is finishing sign-in', () => finish(null, query));
  });
  server.maxHeadersCount = 40; server.requestTimeout = 10000; server.headersTimeout = 10000;
  const abort = () => finish(canceled('OpenAI'));
  signal?.addEventListener('abort', abort, { once: true });
  const close = async () => {
    clearTimeout(timer); signal?.removeEventListener('abort', abort);
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  };
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  server.on('error', error => finish(error));
  timer = setTimeout(() => finish(new Error('ChatGPT sign-in timed out. Click Continue with ChatGPT to try again.')), timeout);
  return { redirectUri: `http://127.0.0.1:${server.address().port}${CALLBACK_PATH}`, result, close };
}

function friendly(error, action = 'request') {
  if (error?.canceled) return error;
  if (error?.kind === 'canceled') return canceled('your ChatGPT plan');
  if (error?.kind === 'timeout') return new Error('ChatGPT took too long to answer. Try again.');
  if (error?.kind === 'network') return new Error('Could not reach ChatGPT. Check your internet connection and try again.');
  if (error?.kind === 'too-large') return new Error('ChatGPT returned too much data. Try a shorter workout.');
  if (error?.kind === 'unreadable') return new Error('ChatGPT returned an unreadable response. Try again.');
  if (!(error instanceof http.ProviderHTTPError) && !error?.planCode) return error;
  const code = error.code || error.planCode;
  if (code === 'subscription_sharing_user_not_eligible') return new Error('This ChatGPT account can’t use its plan in other apps. Plan usage needs ChatGPT Plus or Pro.');
  if (code === 'subscription_sharing_usage_limit_exceeded') return Object.assign(new Error('Your ChatGPT plan limit is reached for now. Check Manage usage, or try again later.'), { limit: true });
  if (['subscription_sharing_usage_unavailable', 'subscription_sharing_user_unavailable'].includes(code)) return new Error('ChatGPT plan usage is temporarily unavailable. Try again in a few minutes.');
  if (code === 'subscription_sharing_invalid_user') return Object.assign(new Error('ChatGPT no longer accepts this sign-in. Continue with ChatGPT again in Settings → AI.'), { signedOut: true });
  if (code === 'subscription_sharing_unsupported_capability') return Object.assign(new Error('ChatGPT plan usage does not support this request.'), { unsupported: true, param: error.param });
  if (error.status === 401) return Object.assign(new Error('ChatGPT did not accept this sign-in. Continue with ChatGPT again in Settings → AI.'), { auth: true });
  if (error.status === 403) return new Error('ChatGPT blocked this request for your account, workspace or region.');
  if (error.status === 429) return Object.assign(new Error('Your ChatGPT plan limit is reached for now. Check Manage usage, or try again later.'), { limit: true });
  if (error.status === 400 && action === 'parse') return new Error('ChatGPT could not accept this request. Try fewer photos or a shorter description.');
  return new Error('ChatGPT is unavailable right now. Try again later.');
}

function decodeJWT(token) {
  const parts = typeof token === 'string' ? token.split('.') : [];
  if (parts.length !== 3) throw new Error('Invalid ID token.');
  const [header, payload] = parts.slice(0, 2).map(part => JSON.parse(Buffer.from(part, 'base64url').toString('utf8')));
  return { header, payload, signingInput: `${parts[0]}.${parts[1]}`, signature: Buffer.from(parts[2], 'base64url') };
}

function extractJSON(text) {
  const trimmed = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').trim();
  const start = trimmed.indexOf('{'); const end = trimmed.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('no-json');
  return JSON.parse(trimmed.slice(start, end + 1));
}

class ChatGPTProvider {
  constructor(vault, registrationFile, openExternal, request = http.request) {
    this.id = 'chatgpt'; this.vault = vault; this.registration = new Registration(registrationFile);
    this.openExternal = openExternal; this.request = request; this.jwks = null; this.refreshing = null;
    this.cached = null;
  }
  async info() {
    const configured = this.vault.configured();
    let account = null, modelLabel = null, model = null;
    if (configured) {
      try { const saved = this.cached || await this.vault.read(); this.cached = saved; account = saved.email; model = saved.model; modelLabel = saved.modelLabel; }
      catch (error) { console.error('ChatGPT sign-in could not be read:', error.message); }
    }
    return { id: 'chatgpt', name: 'ChatGPT', configured, model, modelLabel: modelLabel || 'Your ChatGPT plan', account,
      billing: 'ChatGPT plan', usageUrl: USAGE_URL, images: true, transcribe: false };
  }
  async call(options, action) {
    try { return await this.request(options); }
    catch (error) { throw friendly(error, action); }
  }
  async tokenRequest(fields, signal) {
    try {
      const { json } = await this.request({ host: AUTH_HOST, path: '/api/accounts/oauth/token', method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
        body: new URLSearchParams(fields).toString(), signal, timeout: 30000 });
      if (!json || typeof json.access_token !== 'string' || !json.access_token || json.access_token.length > 8192) throw new Error('ChatGPT returned an invalid sign-in. Try again.');
      return json;
    } catch (error) {
      if (error instanceof http.ProviderHTTPError) {
        const grant = fields.grant_type;
        // Codes and descriptions only: never tokens, codes or verifiers.
        console.error(`ChatGPT ${grant} request failed: HTTP ${error.status}`, error.code || '', error.description || '');
        const invalidClient = error.code === 'invalid_client';
        const terminal = grant === 'refresh_token' && TERMINAL_REFRESH.has(error.code);
        const detail = error.code || `HTTP ${error.status}`;
        throw Object.assign(new Error(terminal ? 'Your ChatGPT sign-in expired. Continue with ChatGPT again in Settings → AI.'
          : invalidClient ? 'ChatGPT did not recognise this app registration. Try Continue with ChatGPT again.'
            : grant === 'authorization_code' ? `ChatGPT did not accept the sign-in (${detail}). Click Continue with ChatGPT to try again.`
              : `ChatGPT sign-in failed (${detail}). Try again.`), { terminal, invalidClient, oauthError: error.code });
      }
      throw friendly(error, 'sign-in');
    }
  }
  async keys(signal, refresh = false) {
    if (this.jwks && !refresh) return this.jwks;
    const { json } = await this.call({ host: AUTH_HOST, path: '/.well-known/jwks.json', signal, timeout: 20000, maxBytes: 256 * 1024 }, 'sign-in');
    if (!Array.isArray(json?.keys)) throw new Error('ChatGPT sign-in keys are unavailable. Try again.');
    this.jwks = json.keys.filter(key => key && key.kty === 'RSA' && typeof key.kid === 'string');
    return this.jwks;
  }
  async verifyIdToken(token, clientId, nonce, signal) {
    let jwt;
    try { jwt = decodeJWT(token); } catch { throw new Error('ChatGPT returned an invalid sign-in. Try again.'); }
    const { header, payload } = jwt;
    if (header.alg !== 'RS256' || typeof header.kid !== 'string' || header.jku || header.x5u) throw new Error('ChatGPT returned an unsupported sign-in token.');
    let jwk = (await this.keys(signal)).filter(key => key.kid === header.kid);
    if (jwk.length === 0) jwk = (await this.keys(signal, true)).filter(key => key.kid === header.kid);
    if (jwk.length !== 1) throw new Error('ChatGPT sign-in could not be verified. Try again.');
    const publicKey = createPublicKey({ key: jwk[0], format: 'jwk' });
    if (publicKey.asymmetricKeyDetails?.modulusLength < 2048 || !verify('RSA-SHA256', Buffer.from(jwt.signingInput), publicKey, jwt.signature)) {
      throw new Error('ChatGPT sign-in could not be verified. Try again.');
    }
    const now = Date.now() / 1000; const skew = 5;
    const audience = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (payload.iss !== ISSUER || !audience.includes(clientId) || (audience.length > 1 || payload.azp) && payload.azp !== clientId
        || !Number.isFinite(payload.exp) || payload.exp < now - skew || !Number.isFinite(payload.iat) || payload.iat > now + skew
        || typeof payload.sub !== 'string' || !payload.sub || !sameSecret(payload.nonce, nonce) || ('sid' in payload && (typeof payload.sid !== 'string' || !payload.sid))) {
      throw new Error('ChatGPT sign-in could not be verified. Check your computer’s clock and try again.');
    }
    return { sub: payload.sub, email: payload.email_verified === true && typeof payload.email === 'string' ? payload.email : null };
  }
  async chooseModel(accessToken, signal) {
    const { json } = await this.call({ host: 'api.openai.com', path: '/v1/models', headers: { authorization: `Bearer ${accessToken}` }, signal, timeout: 20000 }, 'connect');
    const list = Array.isArray(json?.models) ? json.models : Array.isArray(json?.data) ? json.data : [];
    const visible = list.filter(model => model && (model.visibility === undefined || model.visibility === 'list'))
      .map(model => ({ slug: model.slug || model.id, label: model.display_name || model.slug || model.id }))
      .filter(model => typeof model.slug === 'string' && /^[A-Za-z0-9._:-]{1,100}$/.test(model.slug));
    if (!visible.length) throw new Error('No ChatGPT models are available to this account for other apps.');
    return { model: visible[0].slug, modelLabel: String(visible[0].label).slice(0, 100) };
  }
  // One browser authorization and code exchange. A new registration's issued client ID is saved as soon
  // as the callback supplies it: the registration exists from then on, even if the exchange fails.
  async authorizeOnce(signal) {
    const registration = this.registration.read();
    const first = !registration.clientId;
    const verifier = b64url(randomBytes(48));
    const state = b64url(randomBytes(32)); const nonce = b64url(randomBytes(32));
    const loop = await startLoopback(state, signal);
    let params;
    try {
      const authorize = new URL('https://auth.openai.com/api/accounts/authorize');
      authorize.search = new URLSearchParams({
        client_id: registration.clientId || 'dynamic_agent_client',
        ...(first ? { agent_name_hint: APP_NAME } : {}),
        ext_agent_host_id: registration.hostId, response_type: 'code', redirect_uri: loop.redirectUri,
        scope: SCOPE, resource: RESOURCE, state, nonce,
        code_challenge: b64url(createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256',
      }).toString();
      if (authorize.origin !== ISSUER) throw new Error('Unsupported sign-in address.');
      await this.openExternal(authorize.href);
      params = await loop.result;
    } finally { await loop.close(); }
    const code = params.get('code');
    const returned = params.get('client_id');
    if (params.has('iss') && params.get('iss') !== ISSUER) throw new Error('ChatGPT sign-in came back from an unexpected server. Try again.');
    if (!code || code.length > 4096) throw new Error('ChatGPT sign-in did not complete. Try again.');
    if (returned && !/^[A-Za-z0-9_.-]{3,200}$/.test(returned)) throw new Error('ChatGPT returned an invalid app registration. Try again.');
    if (!first && returned && returned !== registration.clientId) throw new Error('ChatGPT returned a different app registration. Try again.');
    const clientId = registration.clientId || returned;
    if (!clientId || clientId === 'dynamic_agent_client') throw new Error('ChatGPT did not finish registering Barbellistics. Try again.');
    if (first) this.registration.write({ hostId: registration.hostId, clientId });
    if (signal?.aborted) throw canceled('OpenAI');
    try {
      const tokens = await this.tokenRequest({ grant_type: 'authorization_code', client_id: clientId, code, code_verifier: verifier,
        redirect_uri: loop.redirectUri, resource: RESOURCE }, signal);
      return { tokens, params, clientId, nonce };
    } catch (error) {
      // A stale registration is forgotten so the next attempt registers again.
      if (error.invalidClient) this.registration.write({ hostId: registration.hostId, clientId: null });
      console.error('ChatGPT sign-in callback:', `params=${[...params.keys()].join(',')} code=${code.length} chars client=${clientId.split('_')[0]}_… first=${first}`);
      throw Object.assign(error, { first });
    }
  }
  async connect(_input, signal) {
    await this.vault.available();
    let attempt;
    try { attempt = await this.authorizeOnce(signal); }
    catch (error) {
      // OpenAI's documented recovery: discard the code and authorize again with the issued client ID.
      // After a new registration this is one more account confirmation in the browser, without consent.
      if (!(error.oauthError === 'invalid_grant' && error.first) || signal?.aborted) throw error;
      console.error('ChatGPT refused the first code; authorizing again with the issued client ID.');
      attempt = await this.authorizeOnce(signal);
    }
    const { tokens, params, clientId, nonce } = attempt;
    const granted = String(tokens.scope || params.get('scope') || '').split(/[ +]+/);
    if (!granted.includes(PLAN_SCOPE)) throw new Error('Allow Barbellistics to use your ChatGPT plan to continue. Identity sign-in alone is not enough.');
    if (typeof tokens.refresh_token !== 'string' || !tokens.refresh_token) throw new Error('ChatGPT did not return a lasting sign-in. Try again.');
    const identity = await this.verifyIdToken(tokens.id_token, clientId, nonce, signal);
    const model = await this.chooseModel(tokens.access_token, signal);
    if (signal?.aborted) throw canceled('OpenAI');
    const saved = validateTokens({ clientId, refreshToken: tokens.refresh_token, accessToken: tokens.access_token,
      expiresAt: Date.now() + Math.max(60, Number(tokens.expires_in) || 3600) * 1000, ...identity, ...model });
    await this.vault.save(saved, signal);
    this.cached = saved;
  }
  async accessToken(signal, force = false) {
    const saved = this.cached || await this.vault.read(); this.cached = saved;
    if (!force && saved.expiresAt - 60000 > Date.now()) return saved;
    // Refresh tokens rotate: one refresh at a time, and the new token is stored before use.
    if (!this.refreshing) {
      this.refreshing = (async () => {
        try {
          const tokens = await this.tokenRequest({ grant_type: 'refresh_token', client_id: saved.clientId,
            refresh_token: saved.refreshToken, resource: RESOURCE }, signal);
          const next = validateTokens({ ...saved, accessToken: tokens.access_token,
            refreshToken: typeof tokens.refresh_token === 'string' && tokens.refresh_token ? tokens.refresh_token : saved.refreshToken,
            expiresAt: Date.now() + Math.max(60, Number(tokens.expires_in) || 3600) * 1000 });
          await this.vault.save(next);
          this.cached = next;
          return next;
        } catch (error) {
          if (error.terminal) { this.vault.remove(); this.cached = null; }
          throw error;
        } finally { this.refreshing = null; }
      })();
    }
    return this.refreshing;
  }
  async test(signal) {
    const saved = await this.accessToken(signal);
    await this.chooseModel(saved.accessToken, signal);
  }
  async remove() {
    const saved = this.cached || (this.vault.configured() ? await this.vault.read().catch(() => null) : null);
    this.cached = null;
    let revoked = !saved;
    if (saved) {
      try {
        const { json } = await this.request({ host: AUTH_HOST, path: '/.well-known/openid-configuration', timeout: 15000, maxBytes: 128 * 1024 });
        const endpoint = new URL(json?.revocation_endpoint);
        if (endpoint.protocol !== 'https:' || endpoint.host !== AUTH_HOST) throw new Error('unexpected revocation endpoint');
        await this.request({ host: AUTH_HOST, path: endpoint.pathname + endpoint.search, method: 'POST', timeout: 15000,
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ token: saved.refreshToken, token_type_hint: 'refresh_token', client_id: saved.clientId }).toString() });
        revoked = true;
      } catch (error) { console.error('ChatGPT token revocation failed:', error?.status || error?.kind || 'error'); }
    }
    this.vault.remove();
    return { revoked };
  }
  // One streamed Responses call. Only response.completed counts as success.
  async stream(body, signal, action) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const saved = await this.accessToken(signal, attempt > 0);
      let text = ''; let usage = null; let completed = false;
      try {
        await this.request({ host: 'api.openai.com', path: '/v1/responses', method: 'POST', signal, timeout: 90000, maxBytes: 2 * 1024 * 1024,
          headers: { authorization: `Bearer ${saved.accessToken}`, 'content-type': 'application/json', accept: 'text/event-stream' },
          body: JSON.stringify({ model: saved.model, store: false, stream: true, ...body }),
          stream: ({ event, data }) => {
            let value; try { value = JSON.parse(data); } catch { return; }
            const type = value?.type || event;
            if (type === 'response.output_text.delta' && typeof value.delta === 'string') {
              text += value.delta;
              if (text.length > 200000) throw Object.assign(new Error('too-large'), { kind: 'too-large' });
            } else if (type === 'response.completed') { completed = true; usage = value.response?.usage; }
            else if (type === 'response.incomplete') throw new Error('The answer was cut off. Try a shorter workout or section.');
            else if (type === 'response.failed' || type === 'error') {
              const failure = value.response?.error || value.error || value;
              throw friendly(Object.assign(new Error('failed'), { planCode: typeof failure?.code === 'string' ? failure.code : 'failed', status: 0, param: failure?.param }), action);
            }
          } });
      } catch (raw) {
        const error = raw?.planCode !== undefined || raw?.kind || raw instanceof http.ProviderHTTPError ? friendly(raw, action) : raw;
        if (error.auth && attempt === 0) continue; // One forced refresh, then one retry.
        if (error.signedOut) { this.vault.remove(); this.cached = null; }
        throw error;
      }
      if (signal.aborted) throw canceled('your ChatGPT plan');
      if (!completed) throw new Error('ChatGPT stopped before finishing. Try again.');
      return { text, usage };
    }
    throw new Error('ChatGPT did not accept this sign-in. Continue with ChatGPT again in Settings → AI.');
  }
  async parse(input, signal) {
    const valid = validateParseInput(input);
    const content = [...valid.images.map(image => ({ type: 'input_image', image_url: `data:${image.media_type};base64,${image.data}` })),
      { type: 'input_text', text: parseInstruction(valid) }];
    const body = { instructions: SYSTEM_PROMPT + JSON_ONLY, input: [{ role: 'user', content }] };
    const saved = this.cached || await this.vault.read();
    const result = await this.stream(body, signal, 'parse');
    let data;
    try { data = extractJSON(result.text); }
    catch { throw new Error('ChatGPT returned an invalid workout. Try a clearer photo or description.'); }
    // Plan usage has no per-call price: cost 0 keeps it out of the unpriced count.
    return { ...validateWorkout(data, { provider: 'ChatGPT', model: saved.model, modelLabel: saved.modelLabel }, result.usage), cost: 0 };
  }
  async note(kind, facts, signal) {
    const result = await this.stream({ instructions: notePrompt(kind), input: [{ role: 'user', content: [{ type: 'input_text', text: facts }] }] }, signal, 'note');
    return { text: validateNote(result.text), usage: usageOf(result.usage), cost: 0 };
  }
  async analyze(message, signal) {
    const saved = this.cached || await this.vault.read();
    const result = await this.stream({ instructions: ANALYSIS_PROMPT + ANALYSIS_JSON_ONLY, input: [{ role: 'user', content: [{ type: 'input_text', text: message }] }] }, signal, 'note');
    let data;
    try { data = extractJSON(result.text); }
    catch { throw new Error('ChatGPT returned an unreadable analysis. Try again.'); }
    return { analysis: validateAnalysis(data, 'ChatGPT'), usage: usageOf(result.usage), cost: 0, modelLabel: saved.modelLabel };
  }
}

module.exports = { ChatGPTProvider, ChatGPTVault, Registration, startLoopback, decodeJWT, extractJSON, friendly, validateTokens, SCOPE, USAGE_URL };
