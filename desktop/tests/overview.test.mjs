import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const context = {window:{}};
vm.runInNewContext(readFileSync(new URL('../../js/local-overview.js',import.meta.url),'utf8'), context);
const {build} = context.window.BarbellisticsLocalOverview;
const {timeComparisons, weightComparisons} = context.window.BarbellisticsLocalOverview;
const now = new Date('2026-12-03T12:00:00');
const workout = (day,extra={}) => ({date:new Date(`${day}T12:00:00`),_calendarDay:day,workoutType:'weightlifting',exercises:[],...extra});
const exercise = (weight,reps=5,unit='kg') => [{name:'Squat',equipment:'Barbell',sets:[{weight,reps,unit}]}];

test('100 comparison examples have distinct labels and positive, explicit assumptions',()=>{
  assert.equal(timeComparisons.length,50);
  assert.equal(weightComparisons.length,50);
  const examples=[...timeComparisons,...weightComparisons];
  assert.equal(new Set(examples.map(x=>x.name)).size,100);
  assert.ok(examples.every(x=>x.base>0 && x.assumption && x.icon));
  assert.equal(timeComparisons[0].base,194);
  assert.equal(weightComparisons[1].base,6000);
});

test('windows use calendar days, include today and exclude future records',()=>{
  const result=build([workout('2026-12-03'),workout('2026-11-27'),workout('2026-11-26'),workout('2026-11-20'),workout('2026-12-04')],{days:7,now});
  assert.equal(result.start,'2026-11-27');assert.equal(result.previousStart,'2026-11-20');
  assert.equal(result.current.count,2);assert.equal(result.previous.count,2);
});
test('counts canonical sessions, tracks incomplete time and never infers missing minutes',()=>{
  const result=build([workout('2026-12-03',{duration:3600}),workout('2026-12-03'),workout('2026-12-02',{movingTime:600,workoutType:'cardio'})],{now});
  assert.equal(result.current.count,3);assert.equal(result.current.days,2);
  assert.equal(result.current.minutes,70);assert.equal(result.current.timed,2);assert.equal(result.missingDuration,1);
  assert.equal(result.missingSets,2);
});
test('improvement requires same exercise, equipment and reps; unit conversion is comparable',()=>{
  const input=[workout('2026-11-01',{exercises:exercise(100)}),workout('2026-12-02',{exercises:exercise(242.5082,5,'lb')})];
  const result=build(input,{now});assert.equal(result.improvements.length,1);
  assert.ok(Math.abs(result.improvements[0].change-10)<.01);
  input[1].exercises=exercise(110,6);assert.equal(build(input,{now}).improvements.length,0);
  input[1].exercises=exercise(110);input[1].exercises[0].equipment='Machine';
  assert.equal(build(input,{now}).improvements.length,0);
});
test('equal converted loads, assisted sets and first-time sets are not improvements',()=>{
  const rows=[workout('2026-11-01',{exercises:exercise(100)}),workout('2026-12-02',{exercises:exercise(220.462,5,'lb')})];
  assert.equal(build(rows,{now}).improvements.length,0);
  for (const row of rows) row.exercises[0].exerciseType='bodyweight_assisted';
  rows[1].exercises[0].sets[0].weight=300;assert.equal(build(rows,{now}).improvements.length,0);
  assert.equal(build([rows[1]],{now}).improvements.length,0);
});
test('empty and invalid history is honest and does not mutate input',()=>{
  const rows=[{date:'invalid'},workout('2026-12-04')];const snapshot=JSON.stringify(rows);
  const result=build(rows,{now});assert.equal(result.current.count,0);assert.equal(result.latest,null);
  assert.equal(result.current.minutes,0);assert.equal(JSON.stringify(rows),snapshot);
});
test('unknown units, warm-ups and unfinished sets cannot create improvements',()=>{
  const rows=[workout('2026-11-01',{exercises:exercise(100)}),workout('2026-12-02',{exercises:exercise(200)})];
  for (const set of [{weight:200,reps:5},{weight:200,reps:5,unit:'kg',isCompleted:false},{weight:200,reps:5,unit:'kg',type:'warmup'},{weight:200,reps:5,unit:'kg',set_type:'warmup'}]) {
    rows[1].exercises[0].sets=[set]; assert.equal(build(rows,{now}).improvements.length,0);
  }
});
test('cumulative load converts units and ignores unknown units, warm-ups and assisted sets',()=>{
  const result=build([workout('2026-12-03',{exercises:[
    {name:'Squat',sets:[{weight:100,unit:'kg',reps:10},{weight:220.462,unit:'lb',reps:2},{weight:500,reps:3},{weight:400,unit:'kg',reps:3,type:'warmup'}]},
    {name:'Assisted pull-up',sets:[{weight:10,unit:'kg',reps:5}]},
  ]})],{now});
  assert.ok(Math.abs(result.current.loadKg-1200)<.01);
  assert.equal(result.current.loadedSets,2);
  assert.equal(result.current.loggedSets,4);
});

test('rhythm buckets cover the selected days and distinguish missing durations',()=>{
  const result = build([workout('2026-11-13'), workout('2026-12-03',{duration:1800})],{now});
  assert.equal(result.timeline.unit,'week');
  assert.equal(result.timeline.buckets.length,4);
  const [first,,,last] = result.timeline.buckets;
  assert.equal(first.start,'2026-11-06');
  assert.equal(first.end,'2026-11-12');
  assert.equal(result.timeline.buckets[1].count,1);
  assert.equal(result.timeline.buckets[1].timed,0);
  assert.equal(last.end,'2026-12-03');
  assert.equal(last.minutes,30);
});

test('bodyweight and endurance highlights compare like-for-like recorded evidence',()=>{
  const reps = (day, count, weight=0) => workout(day,{exercises:[{name:'Push-ups',equipment:'Bodyweight',sets:[{reps:count,weight}]}]});
  const cardio = (day, stravaType, distance) => workout(day,{workoutType:'cardio', stravaType, distance});
  const rows = [
    reps('2026-11-01',10), reps('2026-12-02',16),
    cardio('2026-11-02','Run',5000), cardio('2026-12-02','Run',6000), cardio('2026-12-02','Ride',25000),
  ];
  const result = build(rows,{now});
  assert.equal(result.reps.value,16);
  assert.equal(result.reps.previousValue,10);
  assert.equal(result.distance.name,'Run');
  assert.equal(result.distance.value,6000);
  assert.equal(result.distance.previousValue,5000);
  assert.equal(build([...rows,reps('2026-12-03',12,10)],{now}).reps,null);
});
