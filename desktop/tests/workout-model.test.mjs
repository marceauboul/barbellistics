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
test('one provider never contributes two different recordings to the same merged session',()=>{
 // Two overlapping Garmin runs whose distances disagree may be two recordings, so the Strava match is ambiguous.
 const list=model.build({garmin:[run(7),run(8,{start_date:'2026-01-12T10:01:40Z',elapsed_time:1560,distance:5150})],strava:[run(17)]});assert.equal(list.length,3);
 // An identical second upload is the same recording and folds in first.
 assert.equal(model.build({garmin:[run(7),run(8)],strava:[run(17)]}).length,1);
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

const reviewInput = () => ({hevy:[lifting('logged',{date:'2026-01-12T19:30:00Z',duration:3600,dayName:'Box training'})],
 garmin:[run(7,{start_date:'2026-01-12T19:36:08Z',elapsed_time:2837,type:'HIIT',sport_type:'HIIT',distance:0,average_heartrate:110})],
 strava:[run(17,{start_date:'2026-01-12T19:36:08Z',elapsed_time:2837,type:'HIIT',sport_type:'HIIT',distance:0})]});

test('a 60-minute manual log and overlapping 48-minute device recording are suggested, never automatically combined',()=>{
 const input=reviewInput(),before=JSON.stringify(input),list=model.build(input);
 assert.equal(list.length,2);assert.deepEqual(list.map(w=>w._possibleDuplicates.length),[1,1]);
 assert.match(list[0]._possibleDuplicates[0].reasons.join(' '),/6 minutes.*Durations differ/);
 const next=model.decide({},list[0],list[1],'combine'),[merged]=model.build(input,next);
 assert.equal(merged._records.length,3);assert.equal(merged.duration,2837);assert.equal(merged.avgHeartRate,110);assert.equal(merged.exercises.length,1);assert.equal(merged.workoutType,'hiit');assert.equal(merged._matchMethod,'user');
 assert.equal(merged._possibleDuplicates.length,0);assert.equal(JSON.stringify(input),before);
 const undone=model.decide(next,merged,null,'undoCombine');assert.equal(model.build(input,undone).length,2);
});
test('approximate timing opts out of automatic matching and yields to recorded timing despite source priority',()=>{
 const input={hevy:[hevyRun()],garmin:[run(7,{start_date:'2026-01-12T10:00:20Z',elapsed_time:1810})]};
 const prefs={approximateSources:['hevy'],metricPriority:['hevy']};
 const list=model.build(input,prefs);assert.equal(list.length,2);assert.equal(list[0]._possibleDuplicates.length,1);
 const [w]=model.build(input,model.decide(prefs,list[0],list[1],'combine'));
 assert.equal(w.date.toISOString(),'2026-01-12T10:00:20.000Z');assert.equal(w.duration,1810);assert.equal(w._fieldSources.duration,'garmin');
 assert.equal(model.build(input,{...prefs,timingOverrides:{'hevy:h1':'recorded'}}).length,1);
 assert.equal(model.build(input,{timingOverrides:{'garmin:7':'approximate'}}).length,2);
});
test('a date-only import with compatible sport can be reviewed but cannot become precise through an override',()=>{
 const input={hevy:[hevyRun({timePrecision:'day'})],garmin:[run(7)]};
 const list=model.build(input,{timingOverrides:{'hevy:h1':'recorded'}});assert.equal(list.length,2);assert.equal(list[0]._possibleDuplicates.length,1);
});
test('pair-specific keep-separate decisions survive resync, block automatic matches, and can be undone',()=>{
 const input=reviewInput(),list=model.build(input);
 const prefs=model.decide({},list[0],list[1],'separate');
 assert.equal(prefs.separatePairs.length,2);assert.deepEqual(model.build(input,prefs).map(w=>w._possibleDuplicates.length),[0,0]);
 const closer=reviewInput();closer.hevy[0].date='2026-01-12T19:36:08Z';closer.hevy[0].duration=2837;
 assert.equal(model.build(closer,prefs).length,2);
 const reversed=model.decide(prefs,list[0],list[1],'undoSeparate');assert.equal(model.build(closer,reversed).length,1);
 const combined=model.decide(prefs,list[0],list[1],'combine');assert.equal(combined.separatePairs.length,0);assert.equal(model.build(input,combined).length,1);
});
test('rejecting one candidate does not suppress a different plausible session or collapse ambiguous same-sport sessions',()=>{
 const input={hevy:[hevyRun({date:'2026-01-12T00:00:00Z',timePrecision:'day'})],garmin:[run(7),run(8,{start_date:'2026-01-12T18:00:00Z'})]};
 const list=model.build(input),logged=list.find(w=>w.source==='hevy');assert.equal(logged._possibleDuplicates.length,2);assert.equal(list.length,3);
 const prefs=model.decide({},logged,list.find(w=>w.garminId===7),'separate');
 const remaining=model.build(input,prefs).find(w=>w.source==='hevy');assert.equal(remaining._possibleDuplicates.length,1);assert.equal(remaining._possibleDuplicates[0].key,'garmin:8');
});
test('swim, ride and run legs, multisport parents, and sequential reliable sessions never become duplicate suggestions',()=>{
 for(const sport of ['Swim','Ride','Triathlon','Multisport']) {
  const list=model.build({garmin:[run(7)],strava:[run(17,{type:sport,sport_type:sport})]});
  assert.equal(list.length,2);assert.ok(list.every(w=>w._possibleDuplicates.length===0),sport);
 }
 const sequential=model.build({garmin:[run(7)],strava:[run(17,{start_date:'2026-01-12T10:31:00Z'})]});assert.ok(sequential.every(w=>w._possibleDuplicates.length===0));
 const parent=model.build({garmin:[run(7,{type:'Triathlon',sport_type:'Triathlon'})],strava:[run(17,{type:'Workout',sport_type:'Workout'})]});assert.equal(parent.length,2);assert.ok(parent.every(w=>!w._possibleDuplicates.length));
});
test('incompatible distance, exercises, types, sources and explicit separation are not suggested',()=>{
 for(const input of [
  {hevy:[hevyRun({duration:2400})],garmin:[run(7,{distance:15000})]},
  {hevy:[lifting('h1',{duration:2400})],strong:[lifting('s1',{exercises:[resistance('Squat')]})]},
  {hevy:[lifting('h1',{duration:2400})],garmin:[run(7)]},
  {garmin:[run(7),run(8)]}
 ])assert.ok(model.build(input).every(w=>!w._possibleDuplicates.length));
 assert.ok(model.build(reviewInput(),{keepSeparate:['hevy:logged']}).every(w=>!w._possibleDuplicates.length));
 assert.ok(model.build(reviewInput(),{deduplicate:false}).every(w=>!w._possibleDuplicates.length));
});
test('timing preferences normalize old settings and reject unsupported source/key/value combinations',()=>{
 const prefs=model.preferences({approximateSources:['hevy','fake','hevy'],timingOverrides:{'hevy:h1':'approximate','garmin:7':'recorded','fake:x':'recorded','hevy:h2':'yes'},separatePairs:[['hevy:h1','garmin:7'],['garmin:7','hevy:h1'],['fake:x','hevy:h1']]});
 assert.deepEqual(prefs.approximateSources,['hevy']);assert.deepEqual(prefs.timingOverrides,{'hevy:h1':'approximate','garmin:7':'recorded'});assert.equal(prefs.separatePairs.length,1);
 assert.deepEqual(model.preferences().approximateSources,['manual']);
});

test('a recording uploaded twice to one provider folds into one session and no longer blocks the cross-source match',()=>{
 const input={strava:[run(14216265308,{name:'St-Basile-le-Grand'}),run(14310234033,{name:"Course à pied dans l'après-midi"})],garmin:[run(18959056661,{name:'Saint-Basile-le-Grand'})]};
 const list=model.build(input);
 assert.equal(list.length,1);
 assert.equal(list[0]._records.length,3);
 assert.equal(list[0]._matchMethod,'automatic');
 assert.equal(list[0].stravaId,14216265308); // The original upload keeps the Strava link.
 assert.equal(list[0]._possibleDuplicates.length,0);
 // Without the Garmin copy the two Strava uploads still fold together.
 assert.equal(model.build({strava:input.strava}).length,1);
 // Turning combining off shows every recording.
 assert.equal(model.build(input,{deduplicate:false}).length,3);
});
test('same-source recordings fold only when one lies inside the other, durations are close and sport and distance agree',()=>{
 const base=run(1);
 for (const [label,patch] of [['start three minutes later',{start_date:'2026-01-12T10:03:00Z'}],['25% longer',{elapsed_time:2250}],['three minutes earlier and longer',{start_date:'2026-01-12T09:57:00Z',elapsed_time:1980}],['outdoor nested but 3% farther',{start_date:'2026-01-12T10:01:00Z',elapsed_time:1700,distance:5150}],['30 s later and 2% farther outdoors',{start_date:'2026-01-12T10:00:30Z',distance:5100}],['another sport',{type:'Ride',sport_type:'Ride'}]]) {
  assert.equal(model.build({strava:[base,run(2,patch)]}).length,2,label);
 }
 assert.equal(model.build({garmin:[run(1),run(2,{elapsed_time:1803,distance:5004})]}).length,1);
 // A Strava re-upload 42 s later with the same elapsed time and distance.
 assert.equal(model.build({strava:[run(1),run(2,{start_date:'2026-01-12T10:00:42Z',name:'St-Basile-le-Grand'})]}).length,1);
 // A retitled copy turns HIIT by its title but is still the same run.
 const retitled=model.build({strava:[run(1),run(2,{name:'CrossFit running evaluation 1 mile',elapsed_time:1799})]});
 assert.equal(retitled.length,1);
 // Two strength uploads, one titled for CrossFit, share the provider type WeightTraining.
 const strength=patch=>({type:'WeightTraining',sport_type:'WeightTraining',distance:0,elapsed_time:2639,...patch});
 assert.equal(model.build({strava:[run(1,strength({name:'Full body routine for CrossFit'})),run(2,strength({start_date:'2026-01-12T10:00:28Z',elapsed_time:2610,name:'Weight training'}))]}).length,1);
 // A generic Workout and a strength session are different kinds and stay apart.
 assert.equal(model.build({strava:[run(1,strength({})),run(2,{type:'Workout',sport_type:'Workout',distance:0,elapsed_time:2639})]}).length,2);
 // An identical clock folds two ski uploads whose processed distances differ by 5%.
 const ski=patch=>run(0,{type:'AlpineSki',sport_type:'AlpineSki',elapsed_time:19879,distance:31995,...patch});
 assert.equal(model.build({strava:[ski({id:1}),ski({id:2,start_date:'2026-01-12T10:00:01Z',distance:30431})]}).length,1);
});
test('a watch and an indoor app saving the same ride to one provider fold, despite computed distance',()=>{
 // The watch starts 147 s before the app and both stop together (real 2020 data). Strava matches
 // only the app's copy exactly, which is enough even though the watch copy is the earliest.
 const vride=(id,patch)=>run(id,{type:'VirtualRide',sport_type:'VirtualRide',garminType:'indoor_cycling',...patch});
 const nested=model.build({garmin:[vride(1,{name:'Power Workout',start_date:'2026-01-12T09:57:33Z',elapsed_time:3648,distance:36264}),vride(2,{name:'Indoor Cycling',elapsed_time:3493,distance:35095})],
  strava:[run(17,{type:'Ride',sport_type:'Ride',elapsed_time:3494,distance:35086})]});
 assert.equal(nested.length,1);assert.equal(nested[0]._records.length,3);
 // A watch workout that starts 111 s late and runs past the class still overlaps 93% of it.
 const late=model.build({garmin:[vride(1,{name:'Indoor Cycling',elapsed_time:1647,distance:12163}),vride(2,{name:'Slope Workout',start_date:'2026-01-12T10:01:51Z',elapsed_time:1792,distance:13202})],
  strava:[run(17,{type:'Ride',sport_type:'Ride',elapsed_time:1647,distance:12155})]});
 assert.equal(late.length,1);assert.equal(late[0]._records.length,3);
 const ride=(id,patch)=>run(id,{type:'VirtualRide',sport_type:'VirtualRide',garminType:'indoor_cycling',elapsed_time:2440,distance:19224,...patch});
 const list=model.build({garmin:[ride(1,{name:'Slope Workout'}),ride(2,{name:'Indoor Cycling',start_date:'2026-01-12T10:00:54Z',elapsed_time:2382,distance:18782})],
  strava:[run(17,{type:'Ride',sport_type:'Ride',start_date:'2026-01-12T10:00:54Z',elapsed_time:2382,distance:18782})]});
 assert.equal(list.length,1);assert.equal(list[0]._records.length,3);
});
test('indoor recordings with an identical clock combine across providers even when their distances disagree',()=>{
 const list=model.build({garmin:[run(7,{type:'VirtualRun',sport_type:'VirtualRun',garminType:'treadmill_running',distance:6770})],strava:[run(17,{distance:5920})]});
 assert.equal(list.length,1);assert.equal(list[0].distance,6770); // Garmin keeps metric priority.
 // Outdoors the same disagreement still keeps them apart.
 assert.equal(model.build({garmin:[run(7,{distance:6770})],strava:[run(17,{distance:5920})]}).length,2);
});
test('a pool swim with a shifted start but identical elapsed time and distance combines; other swims stay apart',()=>{
 const swim=(id,patch)=>run(id,{type:'Swim',sport_type:'Swim',elapsed_time:3481,distance:1440,...patch});
 assert.equal(model.build({garmin:[swim(7)],strava:[swim(17,{start_date:'2026-01-12T10:06:52Z',elapsed_time:3480})]}).length,1);
 for (const [label,patch] of [['11 min later',{start_date:'2026-01-12T10:11:00Z'}],['a minute shorter',{start_date:'2026-01-12T10:04:00Z',elapsed_time:3420}],['another distance',{start_date:'2026-01-12T10:04:00Z',distance:1600}]]) {
  assert.equal(model.build({garmin:[swim(7)],strava:[swim(17,patch)]}).length,2,label);
 }
 // Only swims get the shifted-clock allowance.
 assert.equal(model.build({garmin:[run(7)],strava:[run(17,{start_date:'2026-01-12T10:04:00Z'})]}).length,2);
});
test('keep separate and separate decisions split folded copies; logged sessions from one app never fold',()=>{
 const input={strava:[run(1),run(2)]};
 assert.equal(model.build(input,{keepSeparate:['strava:2']}).length,2);
 assert.equal(model.build(input,{separatePairs:[['strava:1','strava:2']]}).length,2);
 assert.equal(model.build({hevy:[hevyRun({_sourceId:'h1'}),hevyRun({_sourceId:'h2'})]}).length,2);
 assert.equal(model.build({strava:[run(1),run(2,{timePrecision:'day'})]}).length,2);
});
test('each recording of a combined workout keeps its own title and note, for search',()=>{
 const [w]=model.build({hevy:[lifting('h1',{dayName:'Upper body',note:'Felt strong after HYROX'})],garmin:[run(7,{name:'Strength',type:'WeightTraining',sport_type:'WeightTraining',distance:0})]},{links:[['hevy:h1','garmin:7']]});
 assert.equal(w._records.length,2);
 assert.deepEqual(w._records.map(r=>[r.title,r.note??null]).sort(),[['Strength',null],['Upper body','Felt strong after HYROX']]);
});
