import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const context = {};
runInNewContext(readFileSync(new URL('../../js/workout-route.js', import.meta.url), 'utf8'), context);
const { decode, svg, nearest, distanceMarks, colorScale, trackColor } = context.BarbellisticsWorkoutRoute;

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
