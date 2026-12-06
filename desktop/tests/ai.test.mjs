import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, existsSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import https from 'node:https';
const require = createRequire(import.meta.url);
const { CredentialVault, LocalAI, providerRequest, parseInput, parsedResult, MODEL } = require('../ai.cjs');
const KEY = 'sk-ant-synthetic-test-key-1234567890';
const directories = [];
const originalRequest = https.request;
afterEach(() => { https.request = originalRequest; for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true }); });
function vault() {
  const directory = mkdtempSync(join(tmpdir(), 'barbellistics-ai-')); directories.push(directory);
  const encryptionKey = randomBytes(32);
  // An authenticated encryption stand-in for OS storage. No real API keys or Keychain prompts.
  const storage = {
    isAsyncEncryptionAvailable: async () => true,
    encryptStringAsync: async value => {
      const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', encryptionKey, iv);
      const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
      return Buffer.concat([iv, cipher.getAuthTag(), encrypted]);
    },
    decryptStringAsync: async bytes => {
      const decipher = createDecipheriv('aes-256-gcm', encryptionKey, bytes.subarray(0, 12));
      decipher.setAuthTag(bytes.subarray(12, 28));
      return { result: Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8'), shouldReEncrypt: false };
    },
  };
  return new CredentialVault(join(directory, 'credentials', 'claude.enc'), storage, 'darwin');
}
function response(overrides = {}) {
  return { stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'record_workout', input: {
    exercises: [{ name: 'Back Squat', equipment: 'Barbell', sets: [{ reps: 5, weight: 100, unit: 'kg', rpe: 8 }] }],
    rawText: 'A squat session.', confidence: 'high',
  } }], usage: { input_tokens: 210, output_tokens: 80 }, ...overrides };
}
const input = { text: '3 x 5 squat 100kg', unit: 'kg', images: [] };

test('credentials are encrypted separately, restricted, and removable', async () => {
  const store = vault(); assert.equal(store.configured(), false);
  await store.save(KEY); assert.equal(store.configured(), true);
  assert.equal(readFileSync(store.file).includes(Buffer.from(KEY)), false);
  if (process.platform !== 'win32') assert.equal(statSync(store.file).mode & 0o777, 0o600);
  assert.equal(await store.read(), KEY);
  store.remove(); assert.equal(store.configured(), false);
  await assert.rejects(store.read(), /Connect your Claude API key/);
});

test('unavailable secure storage fails closed without a plaintext file', async () => {
  const store = vault(); store.crypto.isAsyncEncryptionAvailable = async () => false;
  await assert.rejects(store.save(KEY), /Secure credential storage is unavailable/);
  assert.equal(existsSync(store.file), false);
  store.crypto.isAsyncEncryptionAvailable = async () => true; store.platform = 'linux';
  await assert.rejects(store.save(KEY), /Secure credential storage is unavailable/);
});

test('removing a key during encryption prevents a late write from restoring it', async () => {
  const store = vault(); let release;
  store.crypto.encryptStringAsync = () => new Promise(resolve => { release = resolve; });
  const saving = store.save(KEY); await new Promise(resolve => setImmediate(resolve));
  store.remove(); release(Buffer.from('encrypted'));
  await assert.rejects(saving, /canceled/); assert.equal(store.configured(), false);
});

test('failed connection keeps the previous saved key and does not disclose provider errors', async () => {
  const store = vault(); await store.save(KEY);
  const ai = new LocalAI(store, async () => { throw new Error('Connection rejected'); });
  await assert.rejects(ai.connect('claude', 'sk-ant-another-synthetic-key-123456'), /Connection rejected/);
  assert.equal(await store.read(), KEY);
  const status = await ai.status();
  assert.deepEqual(Object.keys(status).sort(), ['active', 'configured', 'model', 'modelLabel', 'notes', 'provider', 'providers', 'transcribe', 'usage']);
  assert.equal(JSON.stringify(status).includes(KEY), false);
});

test('connection test uses only the model endpoint; parse returns a draft and token usage', async () => {
  const store = vault(); const requests = [];
  const ai = new LocalAI(store, async (path, key, body) => {
    requests.push({ path, key, body }); return body ? response() : { id: MODEL };
  });
  await ai.connect('claude', KEY); await ai.test('claude');
  const parsed = await ai.parse(input);
  assert.equal(requests[0].path, `/v1/models/${MODEL}`); assert.equal(requests[0].body, null);
  assert.equal(requests[2].path, '/v1/messages'); assert.equal(requests[2].body.max_tokens, 4096);
  assert.equal(requests[2].body.messages[0].content.length, 1);
  assert.equal(parsed.exercises[0].sets[0].unit, 'kg');
  assert.deepEqual(parsed.usage, { input_tokens: 210, output_tokens: 80 });
  assert.equal(JSON.stringify(parsed).includes(KEY), false);
});

test('empty, oversized, unsupported image and unit inputs fail before network access', () => {
  assert.throws(() => parseInput({ ...input, text: '' }), /Describe/);
  assert.throws(() => parseInput({ ...input, text: 'a'.repeat(10001) }), /10,000/);
  assert.throws(() => parseInput({ ...input, images: Array(5).fill({}) }), /four/);
  assert.throws(() => parseInput({ ...input, unit: 'stone' }), /four/);
  assert.throws(() => parseInput({ ...input, images: [{ media_type: 'image/jpeg', data: Buffer.from('<svg/>').toString('base64') }] }), /valid JPG/);
  const png = Buffer.from([137,80,78,71,13,10,26,10]).toString('base64');
  assert.throws(() => parseInput({ ...input, images: [{ media_type: 'image/jpeg', data: png }] }), /valid JPG/);
});

test('structured drafts reject nonfinite, negative, excessive and incomplete values', () => {
  for (const change of [
    data => { data.content = []; },
    data => { data.stop_reason = 'max_tokens'; },
    data => { data.content[0].input.exercises[0].sets[0].weight = Infinity; },
    data => { data.content[0].input.exercises[0].sets[0].reps = -1; },
    data => { data.content[0].input.exercises[0].sets[0].rpe = 11; },
    data => { data.content[0].input.exercises[0].sets[0].unit = 'stones'; },
    data => { data.content[0].input.exercises[0].sets = []; },
    data => { data.content[0].input.exercises[0].sets = Array(101).fill({}); },
    data => { data.content[0].input.exercises[0].equipment = '<script>'; },
  ]) { const data = response(); change(data); assert.throws(() => parsedResult(data)); }
  const empty = response(); empty.content[0].input.exercises = [];
  assert.deepEqual(parsedResult(empty).exercises, []);
});

test('cancel and remove abort a pending parse and never deliver a late draft', async () => {
  const store = vault(); await store.save(KEY); let release, seenSignal;
  const ai = new LocalAI(store, (_path, _key, _body, signal) => { seenSignal = signal; return new Promise(resolve => { release = resolve; }); });
  const pending = ai.parse(input); await new Promise(resolve => setImmediate(resolve));
  await assert.rejects(ai.parse(input), /current AI request/);
  await ai.remove('claude'); assert.equal(seenSignal.aborted, true); release(response());
  await assert.rejects(pending, /canceled/); assert.equal(store.configured(), false);
});

function mockHTTPS(status, value, seen = []) {
  https.request = (options, callback) => {
    const request = new EventEmitter();
    request.destroy = error => { request.emit('error', error || new Error('closed')); request.emit('close'); };
    request.end = payload => {
      seen.push({ options, payload });
      setImmediate(() => {
        const stream = new PassThrough(); stream.statusCode = status; callback(stream);
        stream.end(typeof value === 'string' ? value : JSON.stringify(value));
        stream.on('end', () => request.emit('close'));
      });
    };
    return request;
  };
}

test('HTTPS transport pins the provider and sends bounded nonstreaming payloads', async () => {
  const seen = []; mockHTTPS(200, response(), seen);
  await providerRequest('/v1/messages', KEY, { max_tokens: 4096 }, new AbortController().signal);
  assert.equal(seen[0].options.hostname, 'api.anthropic.com'); assert.equal(seen[0].options.port, 443);
  assert.equal(seen[0].options.headers['x-api-key'], KEY);
  assert.equal(seen[0].options.headers['content-length'], Buffer.byteLength(seen[0].payload));
  assert.throws(() => providerRequest('https://another-host.example', KEY, null), /Unsupported/);
});

test('HTTP errors and redirects never echo upstream bodies or retry another host', async () => {
  for (const status of [301, 302, 400, 401, 402, 403, 404, 413, 429, 500, 529]) {
    const seen = []; mockHTTPS(status, { error: { message: `sensitive ${KEY}` } }, seen);
    await assert.rejects(providerRequest('/v1/messages', KEY, {}, new AbortController().signal), error => !error.message.includes(KEY));
    assert.equal(seen.length, 1);
  }
});

test('invalid and oversized provider responses are rejected', async () => {
  mockHTTPS(200, 'not-json');
  await assert.rejects(providerRequest('/v1/messages', KEY, {}, new AbortController().signal), /unreadable/);
  mockHTTPS(200, 'x'.repeat(1024 * 1024 + 1));
  await assert.rejects(providerRequest('/v1/messages', KEY, {}, new AbortController().signal), /too much/);
});
