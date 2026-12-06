import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync, writeFileSync, utimesSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { MapTiles, parseTile } = require('../map-tiles.cjs');

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
function setup(t, options = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'bb-tiles-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const calls = [];
  let on = true;
  const tiles = new MapTiles({ directory, version: '1.0.0', enabled: () => on,
    request: async tile => { calls.push(`${tile.z}/${tile.x}/${tile.y}`); return PNG; }, ...options });
  return { tiles, calls, directory, set: value => { on = value; } };
}

test('only real tile coordinates are accepted', () => {
  assert.deepEqual(parseTile('/map-tiles/14/4823/5828.png'), { z: 14, x: 4823, y: 5828 });
  for (const path of ['/map-tiles/20/0/0.png', '/map-tiles/2/4/0.png', '/map-tiles/2/0/4.png', '/map-tiles/1/0/0.jpg',
    '/map-tiles/../../etc/passwd', '/map-tiles/1/0/0.png?x', '/map-tiles/-1/0/0.png', '/map-tiles/1/0/0/0.png']) assert.equal(parseTile(path), null, path);
});

test('a tile is fetched once, cached on disk and served offline later', async t => {
  const { tiles, calls, directory } = setup(t);
  const first = await tiles.response('/map-tiles/3/2/1.png');
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await first.arrayBuffer()), PNG);
  assert.ok(existsSync(join(directory, '3/2/1.png')));
  await tiles.response('/map-tiles/3/2/1.png');
  assert.deepEqual(calls, ['3/2/1']); // The second view came from disk.

  // An old tile is refreshed; if the network fails, the old one is still shown.
  utimesSync(join(directory, '3/2/1.png'), new Date(Date.now() - 40 * 86400000), new Date(Date.now() - 40 * 86400000));
  tiles.request = async () => { throw new Error('offline'); };
  const offline = await tiles.response('/map-tiles/3/2/1.png');
  assert.equal(offline.status, 200);
  assert.equal((await tiles.response('/map-tiles/3/2/2.png')).status, 504); // Never fetched, nothing to show.
});

test('nothing is fetched or served while the street map is off', async t => {
  const { tiles, calls, set } = setup(t);
  set(false);
  assert.equal((await tiles.response('/map-tiles/3/2/1.png')).status, 403);
  assert.equal((await tiles.response('/map-tiles/30/2/1.png')).status, 404);
  assert.deepEqual(calls, []);
});

test('a server answer that is not a PNG is refused and not cached', async t => {
  const { tiles, directory } = setup(t, { request: async () => Buffer.from('<html>blocked</html>') });
  assert.equal((await tiles.response('/map-tiles/3/2/1.png')).status, 504);
  assert.equal(existsSync(join(directory, '3/2/1.png')), false);
});

test('at most two downloads run at once and duplicate requests share one', async t => {
  let active = 0, peak = 0;
  const calls = [];
  const { tiles } = setup(t, { request: async tile => {
    calls.push(tile.y); active++; peak = Math.max(peak, active);
    await new Promise(resolve => setTimeout(resolve, 10)); active--; return PNG;
  } });
  const results = await Promise.all([0, 1, 2, 3, 4, 0].map(y => tiles.response(`/map-tiles/3/0/${y}.png`)));
  assert.ok(results.every(r => r.status === 200));
  assert.equal(peak, 2);
  assert.deepEqual(calls.sort(), [0, 1, 2, 3, 4]);
});

test('the cache is trimmed oldest first when it grows past its limit', async t => {
  const { tiles, directory } = setup(t);
  mkdirSync(join(directory, '5/1'), { recursive: true });
  for (let y = 0; y < 10; y++) {
    const file = join(directory, `5/1/${y}.png`);
    writeFileSync(file, Buffer.alloc(1000));
    utimesSync(file, new Date(1e12 + y * 1000), new Date(1e12 + y * 1000));
  }
  assert.equal(await tiles.prune(5000), 6); // Down to 80% of the limit.
  assert.equal(existsSync(join(directory, '5/1/0.png')), false);
  assert.equal(existsSync(join(directory, '5/1/9.png')), true);
});
