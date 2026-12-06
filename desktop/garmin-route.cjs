// Reads the GPS track out of a Garmin original activity file (a ZIP holding one FIT file).
// Garmin's Personal API has no route endpoint: the original file is the only source of
// positions. Only timestamps and coordinates leave this module; the file itself is never
// saved. Every offset is bounds-checked: the bytes come from the network.
const zlib = require('node:zlib');

const MAX_ZIP = 25 * 1024 * 1024, MAX_FIT = 60 * 1024 * 1024, MAX_POINTS = 200000;
const FIT_EPOCH = 631065600; // 1989-12-31T00:00:00Z in Unix seconds.
const SEMICIRCLE = 180 / 2 ** 31;
const unreadable = () => new Error('Garmin returned an activity file that could not be read.');

const isFit = buffer => buffer.length >= 12 && buffer.toString('latin1', 8, 12) === '.FIT';

// The first .fit entry of a ZIP, found through the central directory (sizes in local
// headers may be zero when the archive was streamed).
function unzipFit(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length > MAX_ZIP) throw unreadable();
  if (isFit(buffer)) return buffer;
  let end = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65557); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw unreadable();
  const count = buffer.readUInt16LE(end + 10);
  let offset = buffer.readUInt32LE(end + 16);
  for (let n = 0; n < count; n++) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== 0x02014b50) throw unreadable();
    const method = buffer.readUInt16LE(offset + 10), size = buffer.readUInt32LE(offset + 20), unpacked = buffer.readUInt32LE(offset + 24);
    const nameLength = buffer.readUInt16LE(offset + 28), extra = buffer.readUInt16LE(offset + 30), comment = buffer.readUInt16LE(offset + 32);
    const local = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString('utf8', offset + 46, Math.min(buffer.length, offset + 46 + nameLength));
    offset += 46 + nameLength + extra + comment;
    if (!/\.fit$/i.test(name)) continue;
    if (local + 30 > buffer.length || buffer.readUInt32LE(local) !== 0x04034b50) throw unreadable();
    const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    if (start + size > buffer.length || unpacked > MAX_FIT) throw unreadable();
    const data = buffer.subarray(start, start + size);
    let fit;
    try { fit = method === 0 ? data : method === 8 ? zlib.inflateRawSync(data, { maxOutputLength: MAX_FIT }) : null; }
    catch { throw unreadable(); }
    if (!fit || !isFit(fit)) throw unreadable();
    return fit;
  }
  throw unreadable();
}

// Record messages (global 20) carry position_lat (0), position_long (1) and the timestamp
// (253). Compressed-timestamp headers count from the last full timestamp seen.
function fitTrack(fit) {
  if (!Buffer.isBuffer(fit) || !isFit(fit)) throw unreadable();
  const headerSize = fit[0];
  const end = headerSize + fit.readUInt32LE(4);
  if (headerSize < 12 || end > fit.length) throw unreadable(); // Truncated or lying about its size.
  const definitions = new Array(16), time = [], latlng = [];
  let offset = headerSize, last = null;
  while (offset < end) {
    const header = fit[offset++];
    if (header & 0x80) { // Compressed timestamp data message.
      const def = definitions[(header >> 5) & 3];
      if (!def) throw unreadable();
      if (last != null) {
        // Arithmetic, not bitwise: FIT timestamps are unsigned 32-bit.
        const delta = header & 0x1f, low = last % 32;
        last = last - low + delta + (delta < low ? 32 : 0);
      }
      offset = readMessage(fit, offset, end, def, last, time, latlng, value => { last = value; });
    } else if (header & 0x40) { // Definition message.
      if (offset + 5 > end) throw unreadable();
      const little = fit[offset + 1] === 0;
      const global = little ? fit.readUInt16LE(offset + 2) : fit.readUInt16BE(offset + 2);
      const count = fit[offset + 4];
      offset += 5;
      const fields = [];
      let size = 0;
      for (let i = 0; i < count; i++, offset += 3) {
        if (offset + 3 > end) throw unreadable();
        fields.push({ number: fit[offset], size: fit[offset + 1], at: size });
        size += fit[offset + 1];
      }
      if (header & 0x20) { // Developer fields: skipped, but their bytes count.
        if (offset >= end) throw unreadable();
        const extra = fit[offset++];
        for (let i = 0; i < extra; i++, offset += 3) { if (offset + 3 > end) throw unreadable(); size += fit[offset + 1]; }
      }
      definitions[header & 0x0f] = { little, global, fields, size };
    } else {
      const def = definitions[header & 0x0f];
      if (!def) throw unreadable();
      offset = readMessage(fit, offset, end, def, null, time, latlng, value => { last = value; });
    }
    if (latlng.length > MAX_POINTS) throw new Error('This Garmin activity has too many GPS points to draw.');
  }
  return { time, latlng };
}

function readMessage(fit, offset, end, def, compressed, time, latlng, setLast) {
  if (offset + def.size > end) throw unreadable();
  let stamp = compressed, lat = null, lon = null;
  for (const field of def.fields) {
    const at = offset + field.at;
    if (field.number === 253 && field.size === 4) {
      const value = def.little ? fit.readUInt32LE(at) : fit.readUInt32BE(at);
      if (value !== 0xffffffff) { stamp = value; setLast(value); }
    } else if (def.global === 20 && (field.number === 0 || field.number === 1) && field.size === 4) {
      const value = def.little ? fit.readInt32LE(at) : fit.readInt32BE(at);
      if (value !== 0x7fffffff) field.number === 0 ? (lat = value * SEMICIRCLE) : (lon = value * SEMICIRCLE);
    }
  }
  if (def.global === 20 && stamp != null && lat != null && lon != null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0)) {
    time.push(stamp + FIT_EPOCH);
    latlng.push([Math.round(lat * 1e6) / 1e6, Math.round(lon * 1e6) / 1e6]);
  }
  return offset + def.size;
}

// The download as the renderer receives it: times (Unix seconds) and coordinates only.
function routeFromDownload(buffer) {
  const track = fitTrack(unzipFit(buffer));
  return { time: { data: track.time }, latlng: { data: track.latlng }, route_requested: true };
}

module.exports = { unzipFit, fitTrack, routeFromDownload, FIT_EPOCH };
