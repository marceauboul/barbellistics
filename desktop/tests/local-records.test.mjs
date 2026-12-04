import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const window = {};
runInNewContext(readFileSync(new URL('../../js/local-records.js', import.meta.url), 'utf8'), { window });
const { collect, bestForReps, bestAtWeight, loads, weightIn } = window.BarbellisticsLocalRecords;
const now = Date.parse('2026-12-03T12:00:00Z');
const workout = (date, sets, equipment = 'Barbell') => ({ date, exercises:[{ name:'Squat', equipment, sets }] });
const set = (weight, reps, unit='kg') => ({ weight, reps, unit });

test('actual rep records compare physical load, separate equipment and retain exact workout evidence', () => {
  const first = workout('2026-10-01', [set(100,5),set(110,1),set(90,10)]);
  const second = workout('2026-11-01', [set(225,5,'lb'),set(100,7),set(100,7)]);
  const dumbbell = workout('2026-11-02', [set(150,5)], 'Dumbbell');
  const records = collect([second,dumbbell,first], { now }).filter(r => r.key === 'Squat, Barbell');
  assert.equal(bestForReps(records,5).workout, second);
  assert.equal(bestForReps(records,1).weight,110);
  assert.equal(bestForReps(records,2),null); // No guessed rep max.
  assert.equal(bestAtWeight(records,100).reps,7);
  assert.equal(bestAtWeight(records,100).workout,second);
  assert.equal(weightIn(bestForReps(records,5),'lb'),225);
  assert.equal(first.exercises[0].sets[0].weight,100); // Input unchanged.
});
test('equivalent kg/lb sets share one load; ties keep first achievement', () => {
  const first = workout('2026-10-01',[set(100,5)]);
  const repeat = workout('2026-11-01',[set(220.462,5,'lb')]);
  const records=collect([repeat,first],{now});
  assert.equal(loads(records).length,1);
  assert.equal(bestForReps(records,5).workout,first);
  assert.equal(bestAtWeight(records,100).workout,first);
});
test('recent scope excludes older sets, future dates and invalid evidence without inventing records', () => {
  const records=collect([
    workout('2026-01-01',[set(200,5)]),
    workout('2026-12-04',[set(300,5)]),
    workout('invalid',[set(400,5)]),
    workout('2026-11-01',[set(100,5),set(0,20),set(200,0),set(200,2.5),set(Infinity,5),set(500,5,'unknown'),
      {...set(400,5),isCompleted:false},{...set(400,5),type:'warmup'},{...set(400,5),set_type:'warmup'}]),
  ],{now,days:90});
  assert.equal(records.length,1);
  assert.equal(bestForReps(records,5).weight,100);
  assert.equal(collect([],{now}).length,0);
  assert.equal(bestAtWeight([],100),null);
});
test('very close but distinct recorded loads are not merged by rounded display values', () => {
  const records=collect([workout('2026-11-01',[set(100,5),set(100.01,6)])],{now});
  assert.equal(loads(records).length,2);
  assert.equal(bestAtWeight(records,100).reps,5);
});
test('assisted exercises are not presented as weighted strength records', () => {
  const row=workout('2026-11-01',[set(100,5)]); row.exercises[0].exerciseType='bodyweight_assisted';
  assert.equal(collect([row],{now}).length,0);
});
