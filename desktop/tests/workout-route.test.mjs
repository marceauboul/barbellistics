import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const context = {};
runInNewContext(readFileSync(new URL('../../js/workout-route.js', import.meta.url), 'utf8'), context);
const { decode, svg, nearest, distanceMarks, colorScale, trackColor, layout, tiles } = context.BarbellisticsWorkoutRoute;

test('decodes Google/Strava encoded polylines', () => {
  // The reference example from Google's polyline documentation.
  assert.deepEqual(JSON.parse(JSON.stringify(decode('_p~iF~ps|U_ulLnnqC_mqNvxq`@'))), [[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]]);
  assert.deepEqual(JSON.parse(JSON.stringify(decode(''))), []);
  assert.equal(decode('_p~iF~ps|U_ul').length, 1); // A truncated string keeps the complete points only.
});

test('the map fits the route, keeps gaps and marks start, finish and kilometres', () => {
  const points = [[45.5, -73.6], [45.501, -73.6], null, [45.502, -73.601], [45.503, -73.603]];
  const map = svg([{ points, values:[3, 3.2, null, 3.4, 3.8] }], { width:400, height:200, marks:[{ track:0, index:3, label:1 }] });
  assert.match(map.html, /route-start/);
  assert.match(map.html, /route-finish/);
  assert.match(map.html, /route-mark/);
  assert.match(map.html, /route-scale/);
  for (const match of map.html.matchAll(/(?:cx|cy)="(-?[\d.]+)"/g)) assert.ok(Number(match[1]) >= 0 && Number(match[1]) <= 400);
  assert.equal(map.kept[0].filter(p => p === null).length, 1); // The gap splits the line.
  const end = map.kept[0].filter(Boolean).at(-1);
  assert.equal(nearest(map.kept, end.x + 1, end.y).i, 4);
  assert.equal(svg([{ points:[[45, -73]] }]), null); // One point is not a route.
});

test('colour scale ignores outliers; distance marks and track colours', () => {
  const values = [...Array(100).keys()].map(v => v === 99 ? 1000 : v);
  const scale = colorScale(values);
  assert.ok(scale.high < 100);
  assert.equal(colorScale([5, 5, 5]), null);
  assert.deepEqual(JSON.parse(JSON.stringify(distanceMarks([0, 600, 1200, 2500], 1000))), [{ index:2, value:1000 }, { index:3, value:2000 }]);
  assert.equal(trackColor('Swim'), '#0ea5e9');
  assert.equal(trackColor('Ride'), '#f59e0b');
  assert.equal(trackColor('Run'), '#ef4444');
});

test('street map tiles cover the view and sit where OpenStreetMap puts each point', () => {
  const points = [[45.5, -73.6], [45.51, -73.58], [45.52, -73.61]];
  const view = layout([{ points }], 720, 380);
  const cover = tiles(view);
  assert.ok(cover.zoom >= 12 && cover.zoom <= 19, `zoom ${cover.zoom}`);
  assert.ok(cover.tiles.length > 0 && cover.tiles.length <= 40);
  // The tiles fill the whole view, edge to edge.
  assert.ok(Math.min(...cover.tiles.map(t => t.left)) <= 0 && Math.min(...cover.tiles.map(t => t.top)) <= 0);
  assert.ok(Math.max(...cover.tiles.map(t => t.left + t.size)) >= 720 && Math.max(...cover.tiles.map(t => t.top + t.size)) >= 380);
  // Each GPS point lands inside the tile OSM numbers for it (standard slippy-map formula).
  const n = 2 ** cover.zoom;
  for (const [lat, lng] of points) {
    const x = Math.floor((lng + 180) / 360 * n), r = lat * Math.PI / 180;
    const y = Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n);
    const tile = cover.tiles.find(t => t.x === x && t.y === y);
    assert.ok(tile, `tile ${x}/${y} at zoom ${cover.zoom}`);
    const [px, py] = view.project([lat, lng]);
    assert.ok(px >= tile.left - 1e-6 && px <= tile.left + tile.size + 1e-6 && py >= tile.top - 1e-6 && py <= tile.top + tile.size + 1e-6);
  }
  // Tile pixels are at least as fine as the view's, and the count limit lowers the zoom.
  assert.ok(cover.tiles[0].size >= 128 && cover.tiles[0].size <= 256.001);
  assert.ok(tiles(view, 4).zoom < cover.zoom && tiles(view, 4).tiles.length <= 4);
  // A walk round the block never asks for more than OSM's highest zoom.
  assert.equal(tiles(layout([{ points:[[45.5, -73.6], [45.50001, -73.60001]] }], 720, 380)).zoom, 19);
});

test('the street map draws tiles instead of the grid only when asked, with tile numbers only', () => {
  const points = [[45.5, -73.6], [45.51, -73.58]];
  const plain = svg([{ points }], { width:400, height:200 });
  assert.doesNotMatch(plain.html, /map-tiles/);
  assert.match(plain.html, /route-grid/);
  assert.doesNotMatch(plain.html, /data-street-map-toggle/); // No desktop bridge, no toggle.
  const map = svg([{ points }], { width:400, height:200, streetMap:true });
  assert.match(map.html, /<g class="route-tiles" aria-hidden="true"><image href="map-tiles\/\d+\/\d+\/\d+\.png"/);
  assert.doesNotMatch(map.html, /route-grid/);
  for (const [, href] of map.html.matchAll(/href="([^"]+)"/g)) assert.match(href, /^map-tiles\/\d+\/\d+\/\d+\.png$/);
  assert.ok(map.html.indexOf('route-tiles') < map.html.indexOf('route-line')); // Tiles under the route.
});
