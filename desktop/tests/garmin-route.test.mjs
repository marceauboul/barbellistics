import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import zlib from 'node:zlib';
const require = createRequire(import.meta.url);
const { unzipFit, fitTrack, routeFromDownload, FIT_EPOCH } = require('../garmin-route.cjs');
const { WorkoutProviders } = require('../providers.cjs');
const { LocalStore } = require('../store.cjs');

const semis = degrees => Math.round(degrees / 180 * 2 ** 31);
// A small FIT file: a file_id message, record definitions (little and big endian, one with a
// developer field), full and compressed timestamps, an invalid position and a lap message.
function fit() {
  const parts = [];
  const def = (local, global, fields, { big = false, developer = 0 } = {}) => {
    const head = Buffer.alloc(5); head[1] = big ? 1 : 0; big ? head.writeUInt16BE(global, 2) : head.writeUInt16LE(global, 2); head[4] = fields.length;
    parts.push(Buffer.from([0x40 | (developer ? 0x20 : 0) | local]), head, Buffer.from(fields.flatMap(([n, size, base]) => [n, size, base])));
    if (developer) parts.push(Buffer.from([1, 0, developer, 0]));
  };
  const record = (header, values, big = false) => {
    const body = Buffer.alloc(values.reduce((sum, [, size]) => sum + size, 0)); let at = 0;
    for (const [value, size, signed] of values) {
      if (size === 4) signed ? (big ? body.writeInt32BE(value, at) : body.writeInt32LE(value, at)) : (big ? body.writeUInt32BE(value, at) : body.writeUInt32LE(value, at));
      else body[at] = value;
      at += size;
    }
    parts.push(Buffer.from([header]), body);
  };
  const t0 = 1000000000;
  def(0, 0, [[0, 1, 0]]); record(0, [[4, 1]]); // file_id
  def(1, 20, [[253, 4, 0x86], [0, 4, 0x85], [1, 4, 0x85], [3, 1, 2]], { developer: 2 });
  const devBytes = [[0, 1], [0, 1]];
  record(1, [[t0, 4], [semis(45.3), 4, true], [semis(-79.2), 4, true], [140, 1], ...devBytes]);
  record(1, [[t0 + 1, 4], [0x7fffffff, 4, true], [0x7fffffff, 4, true], [141, 1], ...devBytes]); // no fix yet
  def(2, 20, [[0, 4, 0x85], [1, 4, 0x85]]); // compressed timestamp record: positions only
  record(0x80 | (2 << 5) | ((t0 + 3) % 32), [[semis(45.31), 4, true], [semis(-79.21), 4, true]]);
  def(3, 20, [[253, 4, 0x86], [0, 4, 0x85], [1, 4, 0x85]], { big: true });
  record(3, [[t0 + 40, 4], [semis(45.32), 4, true], [semis(-79.22), 4, true]], true);
  def(4, 19, [[253, 4, 0x86], [3, 4, 0x85]]); // lap: has latitude-like field numbers, ignored
  record(4, [[t0 + 41, 4], [semis(10), 4, true]]);
  const data = Buffer.concat(parts), header = Buffer.alloc(14);
  header[0] = 14; header[1] = 0x20; header.writeUInt16LE(2132, 2); header.writeUInt32LE(data.length, 4); header.write('.FIT', 8, 'latin1');
  return { file: Buffer.concat([header, data, Buffer.alloc(2)]), t0 };
}
function zip(name, content, { stored = false, streamed = false } = {}) {
  const body = stored ? content : zlib.deflateRawSync(content), nameBytes = Buffer.from(name);
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(stored ? 0 : 8, 8);
  local.writeUInt32LE(streamed ? 0 : body.length, 18); local.writeUInt32LE(streamed ? 0 : content.length, 22); local.writeUInt16LE(nameBytes.length, 26);
  const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(stored ? 0 : 8, 10);
  central.writeUInt32LE(body.length, 20); central.writeUInt32LE(content.length, 24); central.writeUInt16LE(nameBytes.length, 28); central.writeUInt32LE(0, 42);
  const centralAt = 30 + nameBytes.length + body.length;
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10);
  end.writeUInt32LE(46 + nameBytes.length, 12); end.writeUInt32LE(centralAt, 16);
  return Buffer.concat([local, nameBytes, body, central, nameBytes, end]);
}

test('FIT records yield timed positions; invalid fixes, other messages and developer bytes are skipped', () => {
  const { file, t0 } = fit();
  const track = fitTrack(file);
  assert.deepEqual(track.time, [t0, t0 + 3, t0 + 40].map(t => t + FIT_EPOCH));
  assert.equal(track.latlng.length, 3);
  assert.ok(Math.abs(track.latlng[0][0] - 45.3) < 1e-6 && Math.abs(track.latlng[0][1] + 79.2) < 1e-6);
  assert.ok(Math.abs(track.latlng[2][0] - 45.32) < 1e-6);
});
test('the original-file ZIP is read through its central directory, deflated or stored', () => {
  const { file } = fit();
  for (const options of [{}, { stored: true }, { streamed: true }]) assert.deepEqual(unzipFit(zip('123_ACTIVITY.fit', file, options)), file);
  const route = routeFromDownload(zip('123_ACTIVITY.fit', file));
  assert.equal(route.route_requested, true); assert.equal(route.time.data.length, route.latlng.data.length);
  assert.deepEqual(unzipFit(file), file); // A bare FIT file is accepted too.
});
test('truncated, foreign or malicious files are refused with a readable error', () => {
  const { file } = fit();
  assert.throws(() => routeFromDownload(Buffer.from('not a zip')), /could not be read/);
  assert.throws(() => routeFromDownload(zip('notes.txt', Buffer.from('hello'))), /could not be read/);
  assert.throws(() => fitTrack(file.subarray(0, 40)), /could not be read/);
  const lying = Buffer.from(file); lying.writeUInt32LE(10 ** 6, 4); // Header claims far more data.
  assert.throws(() => fitTrack(lying), /could not be read/);
  const orphan = Buffer.from(file); orphan[14] = 0x05; // Data message before any definition.
  assert.throws(() => fitTrack(orphan), /could not be read/);
});

const directories = [], stores = [];
afterEach(() => { stores.splice(0).forEach(store => store.close()); directories.splice(0).forEach(dir => rmSync(dir, { recursive: true, force: true })); });
function providers(transport, garmin = { key: 'synthetic-garmin-key', region: 'global' }) {
  const directory = mkdtempSync(join(tmpdir(), 'barbellistics-garmin-route-')); directories.push(directory);
  const store = new LocalStore(join(directory, 'test.sqlite')); stores.push(store);
  const vault = value => ({ value, generation: 0, configured() { return !!this.value; }, async read() { return structuredClone(this.value); }, async save() {}, remove() { this.value = null; } });
  const vaults = { hevy: vault(null), liftosaur: vault(null), strava: vault(null), garmin: vault(garmin) };
  store.saveWorkouts('garmin', [{ id: 7392882020, _sourceId: '7392882020', start_date: '2021-08-29T12:35:17.000Z', date: '2021-08-29T12:35:17.000Z', name: 'Multisport', type: 'Other' }]);
  return new WorkoutProviders(vaults, store, async () => {}, transport);
}
test('a Garmin route is downloaded only for a saved activity, as a binary original file', async () => {
  const { file } = fit(), calls = [];
  const s = providers(async (url, options) => { calls.push({ url, options }); return options.method === 'POST' ? 'synthetic.jwt.token' : zip('a.fit', file); });
  const route = await s.garminRoute('7392882020');
  assert.equal(route.latlng.data.length, 3);
  assert.equal(calls[1].url, 'https://personal.connectapi.garmin.com/download-service/files/activity/7392882020');
  assert.equal(calls[1].options.binary, true); assert.equal(calls[1].options.headers.Authorization, 'Bearer synthetic.jwt.token');
  await assert.rejects(s.garminRoute('1'), /no longer saved/);
  await assert.rejects(s.garminRoute('../activity'), /saved Garmin/);
  assert.equal(calls.length, 2);
  const missing = providers(async (url, options) => { if (options.method === 'POST') return 'synthetic.jwt.token'; throw Object.assign(new Error('gone'), { status: 404 }); });
  assert.deepEqual((await missing.garminRoute('7392882020')).latlng.data, []);
  await assert.rejects(providers(async () => [], null).garminRoute('7392882020'), /Connect Garmin/);
});
