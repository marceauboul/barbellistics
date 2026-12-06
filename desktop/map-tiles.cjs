// Street map under GPS routes (on by default, one click to turn off): OpenStreetMap raster tiles, fetched here in
// the desktop process and kept on disk. The page never reaches the network; it asks
// for barbellistics://app/map-tiles/z/x/y.png and gets a tile only while the
// street map is on. OSM tile policy: identify the app, show the
// attribution, cache, no bulk downloads, few parallel requests.
// https://operations.osmfoundation.org/policies/tiles/
const https = require('node:https');
const { mkdir, readFile, writeFile, rename, stat, readdir, unlink } = require('node:fs/promises');
const { join } = require('node:path');

const SERVER = 'https://tile.openstreetmap.org';
const MAX_ZOOM = 19;
const MAX_TILE_BYTES = 1024 * 1024;
const FRESH_MS = 30 * 24 * 60 * 60 * 1000; // Reuse a tile for 30 days, then ask again (stale is served offline).
const PARALLEL = 2;
const CACHE_LIMIT = 200 * 1024 * 1024;
const PRUNE_EVERY = 100;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const TILE_PATH = /^\/map-tiles\/(\d{1,2})\/(\d{1,7})\/(\d{1,7})\.png$/;

// '/map-tiles/z/x/y.png' → { z, x, y } or null. Coordinates must exist at that zoom.
function parseTile(pathname) {
  const match = TILE_PATH.exec(pathname);
  if (!match) return null;
  const [z, x, y] = match.slice(1).map(Number);
  if (z > MAX_ZOOM || x >= 2 ** z || y >= 2 ** z) return null;
  return { z, x, y };
}

function download({ z, x, y }, userAgent) {
  return new Promise((resolve, reject) => {
    let settled = false, request;
    const finish = (error, value) => { if (settled) return; settled = true; clearTimeout(deadline); error ? reject(error) : resolve(value); };
    const deadline = setTimeout(() => { finish(new Error('Map tile request timed out.')); request?.destroy(); }, 20000);
    deadline.unref();
    request = https.get(`${SERVER}/${z}/${x}/${y}.png`, { headers: { 'User-Agent': userAgent, Accept: 'image/png' }, timeout: 15000 }, response => {
      response.on('error', () => finish(new Error('Map tile download was interrupted.')));
      if (response.statusCode !== 200) { response.resume(); finish(new Error(`Map tile server answered ${response.statusCode}.`)); return; }
      const chunks = [];
      let length = 0;
      response.on('data', chunk => {
        if (settled) return;
        length += chunk.length;
        if (length > MAX_TILE_BYTES) { finish(new Error('Map tile is too large.')); response.destroy(); return; }
        chunks.push(chunk);
      });
      response.on('end', () => finish(null, Buffer.concat(chunks)));
    });
    request.on('timeout', () => request.destroy(new Error('Map tile request timed out.')));
    request.on('error', error => finish(new Error(`Map tiles unavailable: ${error.message}`)));
  });
}

class MapTiles {
  // enabled(): the user's current choice. request(tile): PNG bytes (tests inject one).
  constructor({ directory, version, enabled, request, now = Date.now }) {
    const userAgent = `BarbellisticsLocal/${version} (+https://github.com/marceauboul/barbellistics)`;
    Object.assign(this, { directory, enabled, now, request: request || (tile => download(tile, userAgent)) });
    this.active = 0;
    this.queue = [];
    this.pending = new Map();
    this.writes = 0;
    this.warned = 0;
  }

  file({ z, x, y }) { return join(this.directory, String(z), String(x), `${y}.png`); }

  // Two downloads at a time; the same tile asked twice shares one download and one cache write.
  fetch(tile) {
    const key = `${tile.z}/${tile.x}/${tile.y}`;
    if (this.pending.has(key)) return this.pending.get(key);
    const job = new Promise((resolve, reject) => { this.queue.push({ tile, resolve, reject }); this.next(); })
      .then(async bytes => {
        if (!Buffer.isBuffer(bytes) || !bytes.subarray(0, 8).equals(PNG)) throw new Error('Map tile server sent something that is not a PNG.');
        await this.store(tile, bytes);
        return bytes;
      })
      .finally(() => this.pending.delete(key));
    this.pending.set(key, job);
    return job;
  }

  next() {
    while (this.active < PARALLEL && this.queue.length) {
      const { tile, resolve, reject } = this.queue.shift();
      this.active++;
      Promise.resolve().then(() => this.request(tile)).then(resolve, reject).finally(() => { this.active--; this.next(); });
    }
  }

  async cached(tile) {
    const file = this.file(tile);
    try {
      const [bytes, info] = await Promise.all([readFile(file), stat(file)]);
      return bytes.subarray(0, 8).equals(PNG) ? { bytes, fresh: this.now() - info.mtimeMs < FRESH_MS } : null;
    } catch (error) {
      if (error.code !== 'ENOENT') console.warn('Could not read a cached map tile:', error.message);
      return null;
    }
  }

  async store(tile, bytes) {
    const file = this.file(tile), temporary = `${file}.${process.pid}.tmp`;
    try {
      await mkdir(join(this.directory, String(tile.z), String(tile.x)), { recursive: true });
      await writeFile(temporary, bytes);
      await rename(temporary, file);
      if (++this.writes % PRUNE_EVERY === 1) this.prune().catch(error => console.warn('Could not trim the map tile cache:', error.message));
    } catch (error) { console.warn('Could not cache a map tile:', error.message); }
  }

  // Keeps the cache under CACHE_LIMIT by removing the least recently fetched tiles.
  async prune(limit = CACHE_LIMIT) {
    const files = [];
    const walk = async (directory, depth) => {
      let entries;
      try { entries = await readdir(directory, { withFileTypes: true }); } catch (error) { if (error.code === 'ENOENT') return; throw error; }
      for (const entry of entries) {
        const path = join(directory, entry.name);
        if (entry.isDirectory() && depth < 2) await walk(path, depth + 1);
        else if (entry.isFile() && entry.name.endsWith('.png')) { const info = await stat(path); files.push({ path, size: info.size, time: info.mtimeMs }); }
      }
    };
    await walk(this.directory, 0);
    let total = files.reduce((sum, file) => sum + file.size, 0);
    if (total <= limit) return 0;
    let removed = 0;
    for (const file of files.sort((a, b) => a.time - b.time)) {
      if (total <= limit * 0.8) break;
      await unlink(file.path).catch(() => {});
      total -= file.size; removed++;
    }
    return removed;
  }

  // The protocol handler's answer for one tile path.
  async response(pathname) {
    const tile = parseTile(pathname);
    if (!tile) return new Response('Unknown map tile', { status: 404 });
    if (!this.enabled()) return new Response('Street map is off', { status: 403 });
    const saved = await this.cached(tile);
    let bytes = saved?.fresh ? saved.bytes : null;
    if (!bytes) {
      try {
        bytes = await this.fetch(tile);
      } catch (error) {
        // Offline or refused: an old tile is better than none. Log once a minute, not once per tile.
        if (this.now() - this.warned > 60000) { this.warned = this.now(); console.warn('Map tile download failed:', error.message); }
        if (!saved) return new Response('Map tile unavailable', { status: 504 });
        bytes = saved.bytes;
      }
    }
    return new Response(bytes, { status: 200, headers: { 'Content-Type': 'image/png', 'Cache-Control': 'private, max-age=86400' } });
  }
}

module.exports = { MapTiles, parseTile, MAX_ZOOM };
