import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../js/workout-model.js';
const model = globalThis.BarbellisticsWorkoutModel;
const stamp = '2026-01-12T10:00:00Z';
const resistance = (name='Bench Press',weight=100) => ({name,sets:[{weight,reps:5,unit:'kg'}],warmupSets:[]});
const aerobic = (name='Running') => ({name,sets:[{weight:0,reps:0,duration:1800,distance:5000,unit:'kg'}]});
const lifting = (id='h1',patch={}) => ({_sourceId:id,date:stamp,dayName:'Training',duration:1800,exercises:[resistance()],...patch});
const run = (id=1,patch={}) => ({id,start_date:stamp,name:'A run',type:'Run',sport_type:'Run',elapsed_time:1800,moving_time:1790,distance:5000,average_heartrate:140,...patch});
const hevyRun = patch => lifting('h1',{exercises:[aerobic()],...patch});

test('cardio-only Hevy sessions are cardio, preserve distance/time and add no resistance sets',()=>{
 const [w]=model.build({hevy:[hevyRun()]});
 assert.equal(w.workoutType,'cardio');assert.equal(w.stravaType,'Run');assert.equal(w.distance,5000);assert.equal(w.movingTime,1800);assert.equal(w.exercises.length,0);assert.equal(w.cardioExercises.length,1);
});
test('previously imported Running and Cycling still classify correctly when the old parser lost set duration',()=>{
 for(const name of ['Running','Cycling','Rowing Machine','Treadmill','Elliptical Machine']) {
  const [w]=model.build({hevy:[hevyRun({exercises:[{name,sets:[{reps:0,weight:0}]}]})]});assert.equal(w.workoutType,'cardio',name);
 }
});
test('timed holds, assisted/bodyweight sets, weighted carries and barbell rows remain strength',()=>{
 for(const ex of [resistance('Barbell Row'),resistance('Pull Up',0),{name:'Plank',sets:[{reps:0,weight:0,duration:60}]},{name:'Farmers Carry',sets:[{weight:25,distance:30,reps:0}]}]) {
  assert.equal(model.build({hevy:[lifting('h1',{exercises:[ex]})]})[0].workoutType,'weightlifting',ex.name);
 }
});
test('a cardio warm-up does not turn a resistance session into cardio or add cardio sets to lifting totals',()=>{
 const [w]=model.build({hevy:[lifting('h1',{exercises:[aerobic(),resistance()]})]});assert.equal(w.workoutType,'weightlifting');assert.deepEqual(w.exercises.map(ex=>ex.name),['Bench Press']);assert.equal(w.cardioExercises.length,1);
});
test('explicit CrossFit/HIIT signals survive the merge; a generic Workout does not imply HIIT',()=>{
 const [w]=model.build({hevy:[lifting()],garmin:[run(1,{type:'WeightTraining',sport_type:'WeightTraining',distance:0})],strava:[run(2,{type:'Workout',sport_type:'HighIntensityIntervalTraining',distance:0})]});
 assert.equal(w.workoutType,'hiit');assert.equal(w.exercises.length,1);assert.equal(w._records.length,3);
 const [generic]=model.build({strava:[run(3,{type:'Workout',sport_type:'Workout'})]});assert.equal(generic.workoutType,'cardio');assert.equal(generic._classification.review,true);
});
test('same-session Hevy, Garmin and Strava cardio count once in the list and activity projection',()=>{
 const list=model.build({hevy:[hevyRun()],garmin:[run(7)],strava:[run(17,{start_date:'2026-01-12T10:00:10Z',elapsed_time:1805})]});
 assert.equal(list.length,1);assert.equal(list.map(model.toActivity).length,1);assert.equal(list[0]._records.length,3);assert.equal(list[0]._fieldSources.avgHeartRate,'garmin');
 assert.deepEqual(new Set(list[0]._sources),new Set(['hevy','garmin','strava']));
});
test('different sessions on the same day remain separate, including multiple sessions from the same source',()=>{
 const list=model.build({hevy:[lifting('am'),lifting('pm',{date:'2026-01-12T18:00:00Z'})],liftosaur:[lifting('lunchtime',{date:'2026-01-12T13:00:00Z'})],strava:[run(8,{start_date:'2026-01-12T07:00:00Z'})]});assert.equal(list.length,4);
});
test('a run cannot attach to a strength workout solely because their starts or durations match',()=>{
 const list=model.build({hevy:[lifting()],garmin:[run(7)],strava:[run(17)]});assert.equal(list.length,2);assert.equal(list.find(w=>w.workoutType==='weightlifting')._records.length,1);
});
test('different sports, distant starts, missing durations and incompatible distance never merge',()=>{
 for(const patch of [{type:'Ride',sport_type:'Ride'},{start_date:'2026-01-12T11:00:00Z'},{elapsed_time:null},{distance:12000},{elapsed_time:3000}]) assert.equal(model.build({garmin:[run(7)],strava:[run(17,patch)]}).length,2,JSON.stringify(patch));
});
test('date-only recordings and unknown-time imports do not merge',()=>{
 assert.equal(model.build({hevy:[lifting('h1',{timePrecision:'day'})],liftosaur:[lifting('l1')]}).length,2);
 assert.equal(model.build({hevy:[lifting('h1',{date:'2026-01-12T00:00:00Z'})],liftosaur:[lifting('l1',{date:'2026-01-12T00:00:00Z'})]}).length,2);
});
test('ambiguous matches stay separate rather than arbitrarily selecting a copy',()=>{
 const list=model.build({hevy:[hevyRun({_sourceId:'h1'}),hevyRun({_sourceId:'h2'})],garmin:[run(7)]});assert.equal(list.length,3);assert.ok(list.every(w=>w._records.length===1));
});
test('one provider never contributes two recordings to the same merged session',()=>{
 const list=model.build({garmin:[run(7),run(8)],strava:[run(17)]});assert.equal(list.length,3);
});
test('exercise priority selects one complete set list without summing duplicate lifting volume',()=>{
 const input={hevy:[lifting('h1')],liftosaur:[lifting('l1',{exercises:[resistance('Bench Press',90)]})]};
 const [defaultWorkout]=model.build(input);assert.equal(defaultWorkout.exercises[0].sets[0].weight,90);assert.equal(defaultWorkout.exercises.length,1);
 const [chosen]=model.build(input,{exercisePriority:['hevy']});assert.equal(chosen.source,'hevy');assert.equal(chosen.exercises[0].sets[0].weight,100);assert.equal(chosen._records.length,2);
});
test('field priorities are independent and absent measurements fall back without adding duplicate metrics',()=>{
 const input={hevy:[hevyRun()],garmin:[run(7,{average_heartrate:null,calories:300,total_elevation_gain:0})],strava:[run(17,{average_heartrate:151,calories:320,total_elevation_gain:10})]};
 const [w]=model.build(input);assert.equal(w.avgHeartRate,151);assert.equal(w.calories,300);assert.equal(w.elevationGain,0);assert.equal(w.distance,5000);
 const [changed]=model.build(input,{metricPriority:['strava']});assert.equal(changed.calories,320);assert.equal(changed._fieldSources.calories,'strava');
});
test('category overrides follow a source record across resync and priority changes',()=>{
 const input={hevy:[lifting()],strava:[run(17,{type:'WeightTraining',sport_type:'WeightTraining',distance:0})]};
 const options={typeOverrides:{'hevy:h1':'hiit'}};const [w]=model.build(input,options);assert.equal(w.workoutType,'hiit');assert.equal(w._classification.overridden,true);
 assert.equal(model.build(input,{...options,exercisePriority:['strava','hevy']})[0].workoutType,'hiit');
});
test('keep-separate decisions and disabled auto-matching preserve all input recordings',()=>{
 const input={hevy:[hevyRun()],garmin:[run(7)],strava:[run(17)]};
 const separate=model.build(input,{keepSeparate:['hevy:h1']});assert.equal(separate.length,2);assert.equal(separate.find(w=>w.source==='hevy')._records.length,1);
 assert.equal(model.build(input,{deduplicate:false}).length,3);
});
test('all source identities survive merging, including Strong for deletion and source filters',()=>{
 const [w]=model.build({hevy:[lifting()],strong:[lifting('s1')],liftosaur:[lifting('l1')]});assert.equal(w._records.length,3);assert.ok(w._records.some(r=>r.source==='strong'&&r.sourceId==='s1'));
});
test('source records, exercise arrays and API payloads are not mutated',()=>{
 const input={hevy:[hevyRun()],garmin:[run(7)],strava:[run(17)]};const before=JSON.stringify(input);const result=model.build(input);assert.equal(JSON.stringify(input),before);assert.notEqual(result[0],input.hevy[0]);
});
test('provider IDs deduplicate resync copies, while IDs from different providers remain distinct',()=>{
 assert.equal(model.build({hevy:[lifting(),lifting()]}).length,1);
 assert.equal(model.build({hevy:[lifting('same')],strong:[lifting('same',{date:'2026-01-12T18:00:00Z'})]}).length,2);
});
test('preferences normalize invalid or partial priorities without losing any supported source',()=>{
 const p=model.preferences({exercisePriority:['hevy','hevy','fake'],typeOverrides:{'hevy:h1':'cardio','fake:x':'cardio','hevy:h2':'arbitrary'},keepSeparate:['fake:x','hevy:h1','hevy:h1']});
 assert.equal(p.exercisePriority[0],'hevy');assert.equal(p.exercisePriority.length,6);assert.deepEqual(p.typeOverrides,{'hevy:h1':'cardio'});assert.deepEqual(p.keepSeparate,['hevy:h1']);
});
test('invalid dates are ignored and chronological results are deterministic across source input order',()=>{
 const list=model.build({hevy:[lifting('bad',{date:'invalid'}),lifting('later',{date:'2026-01-13T10:00:00Z'}),lifting('earlier')]});assert.equal(list.length,2);assert.equal(list[0]._sourceId,'earlier');
});

test('explicit user links combine uncertain or date-only recordings without rewriting originals',()=>{
 const input={hevy:[hevyRun({timePrecision:'day',date:'2026-01-12T00:00:00Z'})],garmin:[run(7)]};
 assert.equal(model.build(input).length,2);
 const [linked]=model.build(input,{links:[['hevy:h1','garmin:7']]});assert.equal(linked._records.length,2);assert.equal(linked._matchMethod,'user');assert.equal(linked.avgHeartRate,140);
 assert.equal(model.build(input,{links:[['hevy:h1','garmin:7']],keepSeparate:['hevy:h1']}).length,2);
});
test('manual links cannot discard two same-source sessions and are ignored when combining is off',()=>{
 const input={hevy:[hevyRun({_sourceId:'h1'}),hevyRun({_sourceId:'h2'})],garmin:[run(7)]};
 const links=[['hevy:h1','garmin:7'],['hevy:h2','garmin:7']];const list=model.build(input,{links});assert.equal(list.length,2);assert.equal(list.flatMap(w=>w._records).length,3);
 assert.equal(model.build(input,{links,deduplicate:false}).length,3);
});

test('walking lunges and bicycle crunches remain resistance work rather than matching cardio words',()=>{
 for(const name of ['Walking Lunge','Bicycle Crunch','Banded Walk'])assert.equal(model.build({hevy:[lifting('h1',{exercises:[resistance(name)]})]})[0].workoutType,'weightlifting');
});
test('precise provider timestamps at midnight can match, including different timezone representations',()=>{
 const [w]=model.build({garmin:[run(7,{start_date:'2026-01-12T00:00:00Z'})],strava:[run(17,{start_date:'2026-01-11T19:00:00-05:00'})]});assert.equal(w._records.length,2);
});

test('unidentified duration-only exercises are marked for review rather than assumed to be lifting',()=>{
 const [w]=model.build({hevy:[lifting('h1',{exercises:[{name:'Custom aerobic block',sets:[{duration:1800,reps:0,weight:0}]}]})]});assert.equal(w.workoutType,'cardio');assert.equal(w._classification.review,true);
});
test('different specific cardio sports stay separate even when both have zero distance',()=>{
 const list=model.build({garmin:[run(1,{type:'Yoga',sport_type:'Yoga',distance:0})],strava:[run(2,{type:'Pilates',sport_type:'Pilates',distance:0})]});assert.equal(list.length,2);
});

test('canonical metrics win while Strava-specific splits and detail fields are preserved',()=>{
 const input={garmin:[run(7,{average_heartrate:145})],strava:[run(17,{average_heartrate:151,splits_metric:[{distance:1000,moving_time:360}],suffer_score:42})]};
 const [w]=model.build(input);assert.equal(w.stravaData.average_heartrate,145);assert.equal(w.stravaData.id,17);assert.deepEqual(w.stravaData.splits_metric,input.strava[0].splits_metric);assert.equal(w.stravaData.suffer_score,42);
});

test('cardio warm-ups do not block matching duplicate strength records',()=>{
 const [w]=model.build({hevy:[lifting('h1',{exercises:[aerobic(),resistance()]})],liftosaur:[lifting('l1')]});assert.equal(w._records.length,2);assert.equal(w.workoutType,'weightlifting');
});

test('activity priority selects a precise canonical start time and its provenance',()=>{
 const input={hevy:[hevyRun()],garmin:[run(7,{start_date:'2026-01-12T10:00:10Z'})],strava:[run(17,{start_date:'2026-01-12T10:00:20Z'})]};
 const [w]=model.build(input);assert.equal(w.date.toISOString(),'2026-01-12T10:00:10.000Z');assert.equal(w._fieldSources.date,'garmin');
 assert.equal(model.build(input,{metricPriority:['strava']})[0].date.toISOString(),'2026-01-12T10:00:20.000Z');
});

test('a compatible explicit sport resolves a generic label from another source',()=>{
 const [w]=model.build({garmin:[run(7,{type:'Workout',sport_type:'Workout'})],strava:[run(17)]});
 assert.equal(w._records.length,2);assert.equal(w.workoutType,'cardio');assert.equal(w.stravaType,'Run');assert.equal(w._classification.review,false);assert.match(w._classification.reason,/Run/);
});

test('the stricter cardio start window applies regardless of which source starts later',()=>{
 for(const [cardioStart,hiitStart] of [[stamp,'2026-01-12T10:03:00Z'],['2026-01-12T10:03:00Z',stamp]]) {
  const list=model.build({garmin:[run(7,{start_date:cardioStart,type:'Workout',sport_type:'Workout'})],strava:[run(17,{start_date:hiitStart,type:'HIIT',sport_type:'HIIT'})]});
  assert.equal(list.length,2);
 }
});
