import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import '../../js/workout-activity-data.js';
const require = createRequire(import.meta.url);
const { sanitize, budget } = require('../strava-details.cjs');
const { recording, zones, chartPoints, rateBudget } = globalThis.BarbellisticsActivityData;

test('zones weight irregular timestamps and exclude gaps, missing samples and the last unbounded sample', () => {
  const data = recording({ time:{ data:[0,2,12,52,54,56,58] }, heartrate:{ data:[90,110,130,150,170,null,180] } });
  assert.deepEqual(zones(data,200).seconds,[12,0,2,0,0]);
  assert.equal(zones(data,200).covered,14);
  assert.equal(zones(data,0),null); assert.equal(zones(data,250),null);
  assert.ok(chartPoints(data,'heartrate').some(point => point.y === null && point.x === 13/60));
});
test('invalid HR, misaligned streams and out-of-order times never invent a recording', () => {
  const data = recording({ time:{ data:[0,1,2,3] }, heartrate:{ data:[0,150,999,'160'] }, watts:{ data:[100] } });
  assert.deepEqual(data.series.heartrate,[null,150,null,null]); assert.equal(data.series.watts,undefined);
  assert.equal(zones(data,190).covered,0);
  assert.deepEqual(recording({ time:{ data:[0,2,1] } }).time,[]);
});
test('long graph recordings retain brief spikes and gaps without changing zone calculations', () => {
  const time = Array.from({length:20000},(_,i)=>i), hr = time.map(()=>140);
  hr[12345]=220;hr[10000]=null;
  const data=recording({time:{data:time},heartrate:{data:hr}}), points=chartPoints(data,'heartrate');
  assert.ok(points.length<10000);assert.ok(points.some(p=>p.y===220));assert.ok(points.some(p=>p.y===null));
  assert.equal(zones(data,200).covered,19997);
});
test('both editions reserve sync reads using the stricter read and overall limits', () => {
  const now = Date.parse('2026-12-01T10:04:00Z');
  const headers = { 'x-ratelimit-limit':'200,2000', 'x-ratelimit-usage':'70,500', 'x-readratelimit-limit':'100,1000', 'x-readratelimit-usage':'95,500' };
  assert.deepEqual(budget(headers,200,now),rateBudget(new Headers(headers),200,now));
  assert.equal(budget(headers,200,now).detailsUntil,Date.parse('2026-12-01T10:15:00Z'));
  assert.equal(budget(headers,200,now).readUntil,0);
  headers['x-readratelimit-usage']='95,1000';
  assert.equal(budget(headers,200,now).readUntil,Date.parse('2026-12-02T00:00:00Z'));
});
test('429 blocks the window without Retry-After and honors a longer server pause', () => {
  const now = Date.parse('2026-12-01T10:04:00Z');
  assert.equal(budget({},429,now).readUntil,Date.parse('2026-12-01T10:15:00Z'));
  const headers = { 'retry-after':'7200' };
  assert.equal(budget(headers,429,now).readUntil,now+7200000);
  assert.deepEqual(budget(headers,429,now),rateBudget(new Headers(headers),429,now));
});
test('desktop details allowlist removes location and profiles from recordings, laps and summaries', () => {
  const value = sanitize('summary',{ id:17,device_name:'Garmin Forerunner',calories:400,athlete:{ id:5 },map:{ polyline:'not a polyline!' },laps:[{ distance:1000,average_heartrate:140,start_latlng:[1,2] }] },17);
  assert.equal(value.map,undefined);assert.equal(value.polyline,undefined);assert.equal(value.athlete,undefined);assert.equal(value.laps[0].start_latlng,undefined);
  assert.equal(value.device_name,'Garmin Forerunner');assert.equal(value.calories,400);
  assert.throws(() => sanitize('summary',{ id:18 },17),/different workout/);
  assert.deepEqual(sanitize('streams',{ time:{ data:[0,1] },heartrate:{ data:[130,140] },latlng:{ data:[[45.5,-73.6],[91,2]] } },17),{ time:{ data:[0,1] },heartrate:{ data:[130,140] },latlng:{ data:[[45.5,-73.6],null] },route_requested:true });
  assert.equal(sanitize('summary',{ id:17,map:{ polyline:'_p~iF~ps|U_ulLnnqC' } },17).polyline,'_p~iF~ps|U_ulLnnqC');
});
