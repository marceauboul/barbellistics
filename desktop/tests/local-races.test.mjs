import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const window = {};
runInNewContext(readFileSync(new URL('../../js/local-races.js', import.meta.url), 'utf8'), { window });
const { suggest, raceTitle, sportOf, kindOf, standardDistance, stateOf, withMark, collect, eventName, fmtClock, fmtSpeedFor } = window.BarbellisticsLocalRaces;

let id = 0;
const run = (name, extra = {}) => ({ source:'strava', _sourceId:String(++id), date:new Date('2026-04-12T08:00:00Z'), name, dayName:name,
  stravaType:'Run', workoutType:'cardio', distance:42400, duration:12600, ...extra });
const lift = (name, extra = {}) => ({ source:'hevy', _sourceId:String(++id), date:new Date('2026-05-01T10:00:00Z'), dayName:name,
  workoutType:'weightlifting', exercises:[{ name:'Squat', sets:[{ weight:180, reps:1, unit:'kg' }, { weight:400, reps:1, unit:'lb' }] }], ...extra });

test('event names are suggested as races in English and French', () => {
  for (const name of ['Paris Marathon 2026', 'Semi-marathon de Boulogne', 'Half Marathon', 'Ironman 70.3 Nice', 'HYROX Paris',
    'Saturday parkrun', '10 km de Lille', 'Trail des Templiers', 'Les Foulées de Vincennes', 'Spring 5K Race', 'Paris 10K', 'Lisbon Half', 'Gran Fondo Ventoux', '15km du Mont Saint Hilaire', 'Ironman 70.3 Muskoka - run', 'First HYROX ✅ 1:03', 'Finisher 🏅'])
    assert.ok(suggest(run(name)), name);
  for (const name of ['CrossFit Open 26.1', 'Powerlifting meet', 'Championnat régional', 'Local throwdown'])
    assert.ok(suggest(lift(name, { date:new Date('2026-03-01T10:00:00Z') })), name);
});

test('training sessions that mention a race, default names and lift variations are not suggested', () => {
  for (const name of ['Marathon pace long run', 'Race pace intervals', 'Pre-race shakeout', 'Course à pied du matin', 'Course du soir',
    'Morning Run', 'Easy 10K', '10k tempo', 'Long run 21.1 km', 'Treadmill 5k', 'Marathon prep week 6', 'Afternoon Ride', 'Upper back + shoulder — post-Hyrox', 'Relax 10k. Next week duathlon sprint !',
    'That was tough! It smelled bad half the time', 'Brick workout - 5km after bike ride', 'Metcon finisher', 'Half murph WOD',
    'Tapper week - last tiny workout before race day Saturday', '1km défis famille', 'Back in the 10km range', '5K à fond (home)'])
    assert.equal(suggest(run(name)), null, name);
  assert.equal(suggest(lift('Comp squat + bench')), null);
  assert.equal(suggest(lift('Meet prep heavy singles')), null);
  assert.equal(suggest(run('')), null);
});

test('Strava and Garmin race flags are suggestions whatever the name says', () => {
  assert.match(suggest(run('Morning Run', { stravaId:1, stravaData:{ workout_type:1 } })).reason, /Strava/);
  assert.match(suggest(run('Ride', { garminId:2, stravaData:{ workout_type:11 } })).reason, /Garmin/);
  assert.equal(suggest(run('Morning Run', { stravaData:{ workout_type:2 } })), null); // 2 = long run, not a race.
});

test('sport, kind and standard distance', () => {
  assert.equal(sportOf(run('Paris Marathon')), 'Running');
  assert.equal(kindOf(run('Paris Marathon')), 'race');
  assert.equal(sportOf(lift('Powerlifting meet')), 'Strength');
  assert.equal(kindOf(lift('Powerlifting meet')), 'competition');
  assert.equal(kindOf({ dayName:'HYROX Paris', workoutType:'hiit' }), 'race');
  assert.equal(sportOf({ dayName:'Ironman 70.3 - Bike', stravaType:'Ride', workoutType:'cardio' }), 'Cycling'); // A leg keeps its sport.
  assert.equal(sportOf({ dayName:'Ironman 70.3', workoutType:'hiit' }), 'Triathlon');
  assert.equal(standardDistance(run('Ironman 70.3 Muskoka - run', { distance:21100 })), null);
  assert.equal(standardDistance(run('Paris Marathon')), 'Marathon');
  assert.equal(standardDistance(run('Semi de Paris', { distance:21300 })), 'Half marathon');
  assert.equal(standardDistance(run('Spring race', { distance:5080 })), '5K');
  assert.equal(standardDistance(run('Spring race', { distance:7000 })), null);
  assert.equal(standardDistance(run('Ultra-trail du Mont-Blanc', { distance:171000 })), null);
});

test('your mark wins over the suggestion; marks are saved on one key and can be cleared', () => {
  const marathon = run('Paris Marathon');
  const plain = run('Morning Run');
  assert.equal(stateOf(marathon, {}).status, 'suggested');
  assert.equal(stateOf(plain, {}).status, null);
  let marks = withMark({}, plain, 'race');
  assert.deepEqual({ ...marks }, { [`strava:${plain._sourceId}`]:'race' });
  assert.equal(stateOf(plain, marks).status, 'confirmed');
  marks = withMark(marks, marathon, 'not_race');
  assert.equal(stateOf(marathon, marks).status, 'dismissed');
  marks = withMark(marks, plain, null);
  assert.equal(stateOf(plain, marks).status, null);
  // A combined workout keeps a single answer across its recordings.
  const combined = { ...run('Morning Run'), _records:[{ key:'strava:combined' }, { key:'garmin:combined' }] };
  marks = withMark({ 'garmin:combined':'not_race' }, combined, 'race');
  assert.deepEqual(JSON.stringify(Object.entries(marks).filter(([k]) => k.includes(combined._sourceId) || k.endsWith(':combined'))), JSON.stringify([[`strava:${combined._sourceId}`, 'race']]));
  assert.throws(() => withMark({}, { name:'x' }, 'race'), /stable recording ID/);
});

test('collect lists confirmed and suggested races newest first; personal bests use confirmed races only', () => {
  const fast = run('Paris Marathon', { date:new Date('2025-04-06T08:00:00Z'), duration:11000 });
  const slow = run('Berlin Marathon', { date:new Date('2025-09-21T08:00:00Z'), duration:12000 });
  const fasterButUnconfirmed = run('Valencia Marathon', { date:new Date('2025-12-07T08:00:00Z'), duration:10000 });
  const dismissed = run('Race pace 10K', { distance:10000 });
  const meet = lift('Powerlifting meet');
  const marks = { ...withMark({}, fast, 'race'), ...withMark({}, slow, 'race'), ...withMark({}, meet, 'race') };
  const { rows, bests } = collect([fast, slow, fasterButUnconfirmed, dismissed, meet, run('Morning Run')], marks);
  assert.deepEqual([...rows].map(r => r.workout), [meet, fasterButUnconfirmed, slow, fast]);
  assert.deepEqual([...rows].map(r => r.status), ['confirmed', 'suggested', 'confirmed', 'confirmed']);
  assert.equal(bests.length, 1);
  assert.equal(bests[0].workout, fast);
  assert.equal(rows.find(r => r.workout === fast).pb, true);
  assert.equal(rows.find(r => r.workout === fasterButUnconfirmed).pb, false);
  assert.equal(rows[0].kind, 'competition');
});

test('race time and pace formatting', () => {
  assert.equal(fmtClock(11000), '3:03:20');
  assert.equal(fmtClock(1185), '19:45');
  assert.equal(fmtClock(null), '—');
  assert.equal(fmtSpeedFor({ sport:'Running', speed:5000 / 1200 }), '4:00 /km');
  assert.equal(fmtSpeedFor({ sport:'Cycling', speed:10 }), '36.0 km/h');
  assert.equal(fmtSpeedFor({ sport:'Swimming', speed:1 }), '1:40 /100 m');
});

const at = (time, extra) => ({ source:'strava', _sourceId:String(++id), date:new Date(`2021-08-29T${time}:00`), workoutType:'cardio', ...extra });
test('same-day legs become one triathlon with transitions and a start-to-finish time', () => {
  const swim = at('07:00', { dayName:'Ironman 70.3 Muskoka- Swim', stravaType:'Swim', distance:1900, duration:2400 });
  const bike = at('07:45', { dayName:'Ironman 70.3 Muskoka - Bike', stravaType:'Ride', distance:90000, duration:10800, avgHeartRate:150 });
  const run = at('10:50', { dayName:'Ironman 70.3 Muskoka - run', stravaType:'Run', distance:21100, duration:7200, avgHeartRate:160 });
  const evening = at('19:00', { dayName:'Ice bath', workoutType:'weightlifting', exercises:[] });
  const { events, bests } = collect([run, evening, swim, bike], {});
  assert.equal(events.length, 1);
  const [event] = events;
  assert.equal(event.name, 'Ironman 70.3 Muskoka');
  assert.equal(event.sport, 'Triathlon');
  assert.deepEqual([...event.members].map(m => m.workout), [swim, bike, run]);
  assert.deepEqual([...event.transitions].map(t => t.seconds), [300, 300]); // T1 and T2.
  assert.equal(event.time, 2400 + 300 + 10800 + 300 + 7200);
  assert.equal(event.distance, 113000);
  assert.equal(Math.round(event.avgHeartRate), Math.round((150 * 10800 + 160 * 7200) / 18000));
  assert.equal(event.standard, null); // A triathlon's run leg is not a half-marathon PB.
  assert.equal(bests.length, 0);
});

test('same-day workouts of the same kind are suggested to join; dismissed ones stay out', () => {
  const wod1 = at('09:00', { dayName:'CrossFit saint Basile competition- WOD 2', workoutType:'hiit', duration:600 });
  const wod2 = at('11:00', { dayName:'CrossFit saint Basile competition- WOD 3', workoutType:'hiit', duration:720 });
  const unnamed = at('14:00', { dayName:'Final', workoutType:'hiit', duration:480 });
  const run = at('17:00', { dayName:'Cooldown jog', stravaType:'Run', distance:3000, duration:1200 });
  let { events } = collect([wod1, wod2, unnamed, run], {});
  assert.equal(events.length, 1);
  assert.equal(events[0].name, 'CrossFit saint Basile competition');
  assert.equal(collect([run], withMark({}, run, 'race')).events[0].name, 'Cooldown jog'); // One workout keeps its own name.
  assert.equal(events[0].kind, 'competition');
  const joined = events[0].members.find(m => m.workout === unnamed);
  assert.equal(joined.joined, true);
  assert.match(joined.reason, /Same day as CrossFit saint Basile competition/);
  assert.equal(events[0].members.some(m => m.workout === run), false); // A run is not part of a CrossFit competition.
  assert.equal(events[0].time, 600 + 720 + 480);
  ({ events } = collect([wod1, wod2, unnamed], withMark({}, unnamed, 'not_race')));
  assert.equal(events[0].members.length, 2);
  // Confirming one workout confirms the event; the others stay suggestions until you add them.
  ({ events } = collect([wod1, wod2, unnamed], withMark({}, wod1, 'race')));
  assert.equal(events[0].status, 'confirmed');
  assert.equal(events[0].pending, 2);
});

test('event names drop leg and WOD labels and prefer the shared name', () => {
  const rows = names => names.map(dayName => ({ workout:{ dayName } }));
  assert.equal(eventName(rows(['Competition CrossFit WOD 3', 'CrossFit competition WOD #1', 'CrossFit competition WOD #2'])), 'CrossFit competition');
  assert.equal(eventName(rows(['Duathlon Boucherville- bike', 'Duathlon sprint Boucherville- run part 1'])), 'Duathlon Boucherville');
  assert.equal(eventName(rows(['First HYROX ✅ 1:03 🚀'])), 'First HYROX');
});

const wod = (time, extra) => ({ source:'strava', _sourceId:String(++id), date:new Date(`2026-05-17T${time}:00`), timePrecision:'instant', workoutType:'hiit',
  stravaType:'HighIntensityIntervalTraining', dayName:'HIIT', duration:900, ...extra });

test('every title of a combined workout is read: Garmin "Indoor Running" can be Strava "First HYROX"', () => {
  const hyrox = run('Indoor Running', { stravaType:'Run', distance:8000, duration:3800,
    _records:[{ key:'garmin:1', title:'Indoor Running' }, { key:'strava:1', title:'First HYROX ✅ 1:03' }] });
  assert.match(suggest(hyrox).reason, /hyrox/);
  assert.equal(raceTitle(hyrox), 'First HYROX ✅ 1:03');
  assert.equal(sportOf(hyrox), 'HYROX'); // A HYROX race recorded as a run is still HYROX.
  assert.equal(collect([hyrox], {}).events[0].name, 'First HYROX');
  // A training title on one recording does not hide nor create a race.
  assert.equal(suggest(run('HIIT', { _records:[{ title:'HIIT' }, { title:'HYROX simulation before the big event' }] })), null);
  // Device names are not chosen as names when you wrote one.
  assert.equal(raceTitle(run('Huntsville Multisport', { _records:[{ title:'Huntsville Multisport' }, { title:'Long brick with Sam' }] })), 'Long brick with Sam');
});

test('CrossFit Open workouts are competitions during the Open only', () => {
  const at = (name, date) => ({ dayName:name, workoutType:'hiit', date:new Date(date) });
  assert.ok(suggest(at('26.1', '2026-02-28T10:00:00Z')));
  assert.ok(suggest(at('Open 24.2 rx', '2024-03-08T10:00:00Z')));
  assert.equal(suggest(at('Open 17.1', '2026-01-06T10:00:00Z')), null); // A gym redo of an old Open workout.
  assert.equal(suggest(at('23.1 redo', '2025-12-30T10:00:00Z')), null);
  assert.equal(suggest(at('CrossFit Open 21.1', '2025-12-16T10:00:00Z')), null);
  assert.equal(suggest(run('Easy 21.1 km', { date:new Date('2021-03-01T10:00:00Z') })), null);
});

test('three or more separate CrossFit/HIIT sessions in one day are suggested as a competition', () => {
  const day = [wod('09:00'), wod('11:30', { duration:600 }), wod('15:00', { duration:1200 })];
  let { events } = collect(day, {}, { hiitLabel:'CrossFit' });
  assert.equal(events.length, 1);
  assert.equal(events[0].kind, 'competition');
  assert.equal(events[0].status, 'suggested');
  assert.equal(events[0].members.length, 3);
  assert.equal(events[0].name, 'CrossFit competition'); // Only device names: named for what it is.
  assert.equal(events[0].reason, '3 separate CrossFit workouts on one day');
  // Two sessions is a training day; the same session on two devices counts once.
  assert.equal(collect(day.slice(0, 2), {}).events.length, 0);
  assert.equal(collect([...day.slice(0, 2), wod('09:02', { source:'garmin' })], {}).events.length, 0);
  // Named WODs give the event its name; a dismissed session is left out.
  const named = [wod('09:00', { _records:[{ title:'HIIT' }, { title:'Winter Palooza WOD 1' }] }), wod('12:00', { _records:[{ title:'Winter Palooza WOD 2 🚀' }] }), wod('16:00')];
  ({ events } = collect(named, {}));
  assert.equal(events[0].name, 'Winter Palooza');
  assert.equal(collect(day, withMark({}, day[2], 'not_race')).events.length, 0);
  // Lifting and runs on the day do not count towards the three.
  assert.equal(collect([...day.slice(0, 2), lift('Squat day', { date:new Date('2026-05-17T18:00:00') })], {}).events.length, 0);
});

test('an activity recorded around the event (Garmin multisport) is kept aside, not counted twice', () => {
  const start = '2021-08-29T08:';
  const leg = (min, extra) => ({ source:'strava', _sourceId:String(++id), date:new Date(`${start}${min}:00`), timePrecision:'instant', workoutType:'cardio', ...extra });
  const swim = leg('00', { dayName:'Ironman 70.3 Muskoka- Swim', stravaType:'Swim', distance:1950, duration:2795 });
  const bike = leg('52', { dayName:'Ironman 70.3 Muskoka - Bike', stravaType:'Ride', distance:90000, duration:11064 });
  const runLeg = { ...leg('00', { dayName:'Ironman 70.3 Muskoka - run', stravaType:'Run', distance:20930, duration:10138 }), date:new Date(+new Date(`${start}52:00`) + (11064 + 150) * 1000) };
  const garmin = { source:'garmin', _sourceId:'7392882020', garminId:7392882020, date:new Date(`${start}00:00`), timePrecision:'instant', workoutType:'cardio',
    dayName:'Huntsville Multisport', stravaType:'Cardio', distance:113589, calories:4494, duration:(+runLeg.date - +swim.date) / 1000 + 10138 };
  const marks = Object.assign({}, ...[swim, bike, runLeg, garmin].map(w => withMark({}, w, 'race')));
  const { events } = collect([garmin, swim, bike, runLeg], marks);
  assert.equal(events.length, 1);
  const [event] = events;
  assert.deepEqual([...event.members].map(m => m.workout), [swim, bike, runLeg]);
  assert.deepEqual([...event.combined].map(m => m.workout), [garmin]);
  assert.equal(event.name, 'Ironman 70.3 Muskoka');
  assert.equal(event.sport, 'Triathlon');
  assert.equal(Math.round(event.distance), Math.round(1950 + 90000 + 20930)); // Not 227 km.
  assert.equal(event.time, garmin.duration);
  assert.equal(event.calories, 4494); // The legs recorded none: taken from the combined recording.
  assert.equal(event.status, 'confirmed');
  // Marked only on the Garmin activity: the event is still confirmed, the legs are to review.
  const only = collect([garmin, swim, bike, runLeg], withMark({}, garmin, 'race')).events[0];
  assert.equal(only.status, 'confirmed');
  assert.equal(only.members.length, 3);
  assert.equal(only.pending, 3);
  // One workout overlapping another is not a recording around the event.
  const two = collect([garmin, swim], marks).events[0];
  assert.equal(two.members.length, 2);
  assert.equal(two.combined.length, 0);
});
