import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const window = {};
runInNewContext(readFileSync(new URL('../../js/local-effort.js', import.meta.url), 'utf8'), { window });
const { summarize, automaticFocus, estimate, noteSuggestion } = window.BarbellisticsLocalEffort;

test('missing measurements stay unknown and incomplete set RPE is disclosed', () => {
  const result = summarize({ exercises: [{ sets: [{ rpe: 8 }, {}, { rpe: null }] }] }, []);
  assert.equal(result.hr, null);
  assert.equal(result.median, null);
  assert.equal(result.rpe, 8);
  assert.equal(result.ratedSets, 1);
  assert.equal(result.totalSets, 3);
});

test('heart-rate baseline uses only same specific sport and requires five measurements', () => {
  const run = hr => ({ workoutType: 'cardio', stravaType: 'Run', avgHeartRate: hr, exercises: [] });
  const selected = run(150);
  const history = [selected, run(130), run(140), run(160), { ...run(200), stravaType: 'Ride' }, run(null)];
  assert.equal(summarize(selected, history).median, null);
  history.push(run(170));
  const result = summarize(selected, history);
  assert.equal(result.peerCount, 5);
  assert.equal(result.median, 150);
  assert.equal(summarize({ ...selected, stravaType: 'Cardio' }, history).median, null);
});

test('invalid heart rates and set ratings are not turned into measurements', () => {
  const result = summarize({ avgHeartRate: 0, exercises: [{ sets: [{ rpe: 0 }, { rpe: 11 }, { rpe: 7 }] }] }, []);
  assert.equal(result.hr, null);
  assert.equal(result.rpe, 7);
  assert.equal(result.ratedSets, 1);
});

test('focus defaults to the workout category but skill and other remain available', () => {
  assert.equal(automaticFocus({ workoutType:'hiit' }), 'mixed');
  assert.equal(automaticFocus({ workoutType:'cardio', stravaType:'Yoga' }), 'skill');
  assert.equal(automaticFocus({}), 'other');
});

test('estimation needs comparable rated workouts and passes a leave-one-out check', () => {
  const make = (id, hr, sport = 'Run') => ({ source:'strava', _sourceId:id, workoutType:'cardio', stravaType:sport, avgHeartRate:hr, exercises:[] });
  const target = make('target', 140);
  const peers = Array.from({ length:8 }, (_, i) => make(`p${i}`, 138 + i % 4));
  const annotations = Object.fromEntries(peers.map((p, i) => [`strava:${p._sourceId}`, { focus:'auto', rating:i % 2 ? 5 : 6 }]));
  assert.equal(estimate(target, peers.slice(0,7), annotations).source, 'insufficient');
  assert.equal(estimate(target, peers, annotations).source, 'estimated');
  assert.equal(estimate(make('ride', 140, 'Ride'), peers, annotations).source, 'insufficient');
  assert.equal(estimate(make('far', 190), peers, annotations).source, 'insufficient');
  for (let i=0; i<8; i++) annotations[`strava:p${i}`].rating = i % 2 ? 0 : 10;
  assert.equal(estimate(target, peers, annotations).source, 'insufficient');
  annotations['strava:target'] = { focus:'strength', rating:8 };
  const reported = estimate(target, peers, annotations);
  assert.equal(reported.value, 8);
  assert.equal(reported.focus, 'strength');
  assert.equal(reported.source, 'reported');
});

test('explicit whole-session note ratings are suggested only when unambiguous', () => {
  assert.equal(noteSuggestion({ note:'RPE séance 4, sRPE 200.' }), 4);
  assert.equal(noteSuggestion({ note:'Squat RPE 8, sRPE 200.' }), null);
  assert.equal(noteSuggestion({ note:'session RPE 4.5' }), null);
  assert.equal(noteSuggestion({ note:'RPE session 4, session RPE 6' }), null);
});
