// One derived workout per confidently matched session. Imported records stay
// separate in storage; changing preferences only rebuilds this projection.
(() => {
  const SOURCES = ['manual', 'liftosaur', 'hevy', 'strong', 'garmin', 'strava'];
  const METRICS = ['garmin', 'strava', 'hevy', 'strong', 'liftosaur', 'manual'];
  const TYPES = ['weightlifting', 'cardio', 'hiit'];
  const HIIT = new Set(['CrossFit', 'HIIT', 'HighIntensityIntervalTraining', 'Boxing', 'Kickboxing', 'MartialArts']);
  const names = { manual:'Manual', liftosaur:'Liftosaur', hevy:'Hevy', strong:'Strong', garmin:'Garmin', strava:'Strava' };
  const positive = value => typeof value === 'number' && Number.isFinite(value) && value > 0;
  const finite = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
  const validKey = key => typeof key === 'string' && /^(manual|liftosaur|hevy|strong|garmin|strava):.{1,512}$/.test(key);
  const pairKey = (a,b) => JSON.stringify([a,b].sort());
  function pairs(input) {
    const unique = new Map();
    for (const pair of Array.isArray(input) ? input : []) {
      if (Array.isArray(pair) && pair.length===2 && pair[0]!==pair[1] && pair.every(validKey)) unique.set(pairKey(...pair),pair);
      if (unique.size===10000) break;
    }
    return [...unique.values()];
  }
  function order(input, fallback) {
    return [...new Set([...(Array.isArray(input) ? input.filter(s => fallback.includes(s)) : []), ...fallback])];
  }
  function preferences(input = {}) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) input = {};
    const typeOverrides = {};
    for (const [key, value] of Object.entries(input.typeOverrides || {}).slice(0,10000)) {
      if (/^(manual|liftosaur|hevy|strong|garmin|strava):.{1,512}$/.test(key) && TYPES.includes(value)) typeOverrides[key] = value;
    }
    const timingOverrides = {};
    for (const [key,value] of Object.entries(input.timingOverrides || {}).slice(0,10000)) {
      if (validKey(key) && ['recorded','approximate'].includes(value)) timingOverrides[key]=value;
    }
    return { version:1, exercisePriority:order(input.exercisePriority,SOURCES), metricPriority:order(input.metricPriority,METRICS),
      deduplicate:input.deduplicate !== false, typeOverrides, timingOverrides,
      approximateSources:[...new Set((Array.isArray(input.approximateSources) ? input.approximateSources : ['manual']).filter(s=>SOURCES.includes(s)))],
      links:pairs(input.links), separatePairs:pairs(input.separatePairs),
      keepSeparate:[...new Set((Array.isArray(input.keepSeparate) ? input.keepSeparate : []).filter(k => typeof k === 'string' && /^(manual|liftosaur|hevy|strong|garmin|strava):.{1,512}$/.test(k)))].slice(0,10000) };
  }
  function recordKey(w) {
    const id = w._sourceId ?? w.id ?? w.stravaId ?? w.garminId;
    return `${w.source}:${id ?? `${new Date(w.date || w.start_date).toISOString()}|${w.dayName || w.name || ''}`}`;
  }
  function activityType(type) {
    if (type === 'WeightTraining') return 'weightlifting';
    return HIIT.has(type) ? 'hiit' : 'cardio';
  }
  function sport(value = '') {
    const n = String(value).toLowerCase().replace(/[_-]/g,' ');
    if (/triathlon|duathlon|multisport/.test(n)) return 'multi:event';
    if (/\b(run|running|virtualrun|trailrun|treadmill|jogging)\b/.test(n)) return 'run';
    if (/\b(ride|virtualride|ebikeride|mountainbikeride|gravelride|cycling|bike|biking|spinning)\b/.test(n)) return 'ride';
    if (/\b(rowing|rower|ski ?erg|skiing)\b/.test(n)) return 'row';
    if (/\b(swim|swimming)\b/.test(n)) return 'swim';
    if (/\b(walk|walking|hike|hiking)\b/.test(n)) return 'walk';
    if (/elliptical/.test(n)) return 'elliptical';
    if (/stair ?(stepper|climber)|stairmaster/.test(n)) return 'stairs';
    if (/jump rope|skipping rope/.test(n)) return 'rope';
    if (/yoga/.test(n)) return 'yoga';
    if (/pilates/.test(n)) return 'pilates';
    if (/stretching/.test(n)) return 'stretching';
    return null;
  }
  function resistanceName(ex) {
    return /\b(lunges?|squats?|deadlifts?|press(?:es)?|curls?|raises?|crunch(?:es)?|planks?|carr(?:y|ies)|pulldowns?|banded|isometric)\b|wall\s?sit|dead\s?hang/i.test(ex.name || ex.title || '');
  }
  function cardioExercise(ex) {
    if (String(ex.muscleGroup || ex.primary_muscle_group || '').toLowerCase() === 'cardio') return true;
    if (['distance_duration','floors_duration','steps_duration'].includes(ex.exerciseType || ex.type)) return true;
    if (['weight_reps','reps_only','bodyweight_weighted','bodyweight_assisted','weight_duration','short_distance_weight'].includes(ex.exerciseType || ex.type)) return false;
    if (resistanceName(ex)) return false;
    if (sport(ex.name || ex.title)) return true;
    return (ex.sets || []).some(s => positive(s.distance ?? s.distance_meters ?? s.distanceValue)) &&
      !(ex.sets || []).some(s => positive(s.weight ?? s.weight_kg));
  }
  function strengthExercise(ex) {
    if (cardioExercise(ex)) return false;
    const sets = [...(ex.sets || []), ...(ex.warmupSets || [])];
    return sets.some(s => positive(s.reps) || positive(s.weight ?? s.weight_kg) || ((resistanceName(ex) || ex.exerciseType==='weight_duration') && (positive(s.duration ?? s.duration_seconds) || positive(s.distance ?? s.distance_meters ?? s.distanceValue))));
  }
  function classify(w) {
    const exercises = w.exercises || [];
    const strength = exercises.filter(strengthExercise), cardio = exercises.filter(cardioExercise);
    const recorded = w.stravaType || w.sport_type || w.type;
    const title = `${w.dayName || w.name || ''} ${w.program || ''}`;
    if (w.source === 'manual' && TYPES.includes(w.workoutType)) return { type:w.workoutType, reason:'Category chosen when this workout was logged.', strength, cardio };
    if (HIIT.has(recorded) || /\b(crossfit|hiit|amrap|emom|metcon)\b/i.test(title)) return { type:'hiit', reason:'An explicit HIIT or CrossFit activity type or workout title.', strength, cardio };
    if (strength.length) return { type:'weightlifting', reason:cardio.length ? 'Resistance sets with cardio segments; strength contributes to lifting totals.' : 'Recorded resistance or bodyweight sets.', strength, cardio };
    if (cardio.length) return { type:'cardio', reason:'Cardio exercises with no recorded resistance sets.', strength, cardio };
    if (recorded === 'WeightTraining') return { type:'weightlifting', reason:'Provider recorded strength training without individual sets.', strength, cardio };
    if (recorded && !['Workout','Other','Cardio'].includes(recorded)) return { type:activityType(recorded), reason:`Recorded activity type: ${recorded}.`, strength, cardio };
    return { type:'cardio', reason:'No clear strength or HIIT evidence. Review the category if needed.', review:true, strength, cardio };
  }
  function normalize(w, source, prefs) {
    const activity = source === 'strava' || source === 'garmin';
    const row = { ...w, source, date:new Date(w.date || w.start_date), exercises:w.exercises || [] };
    if (!Number.isFinite(row.date.getTime())) return null;
    if (activity) Object.assign(row, {
      _sourceId:String(w._sourceId ?? w.id), [source === 'strava' ? 'stravaId' : 'garminId']:w.id,
      name:w.name, dayName:w.name, stravaType:w.sport_type || w.type,
      duration:w.elapsed_time ?? null, movingTime:w.moving_time ?? null, distance:w.distance ?? null,
      avgHeartRate:w.average_heartrate ?? null, maxHeartRate:w.max_heartrate ?? null,
      calories:w.calories ?? null, averageWatts:w.average_watts ?? null, note:w.note ?? w.description ?? null, avgSpeed:w.average_speed ?? null, elevationGain:w.total_elevation_gain ?? null,
    });
    row.timePrecision = w.timePrecision || (activity && w.start_date ? 'instant' : source==='manual' || (row.date.getHours()===0 && row.date.getMinutes()===0 && row.date.getSeconds()===0) || (row.date.getUTCHours()===0 && row.date.getUTCMinutes()===0 && row.date.getUTCSeconds()===0) ? 'day' : 'instant');
    // Midnight UTC is a common date-only encoding, not the previous local day.
    row._calendarDay=row.timePrecision==='day' && row.date.getUTCHours()===0 && row.date.getUTCMinutes()===0 && row.date.getUTCSeconds()===0 ? row.date.toISOString().slice(0,10) : localDay(row.date);
    row._recordKey = recordKey(row);
    row._timing = prefs.timingOverrides[row._recordKey] || (prefs.approximateSources.includes(source) || row.timePrecision==='day' ? 'approximate' : 'recorded');
    row._classification = classify(row);
    const override = prefs.typeOverrides[row._recordKey];
    if (override) row._classification = { ...row._classification, type:override, reason:'Your saved category override.', overridden:true, review:false };
    row.workoutType = row._classification.type;
    const sports = [...new Set(row._classification.cardio.map(ex => sport(ex.name)).filter(Boolean))];
    const exerciseSport = !row._classification.strength.length || row.workoutType==='cardio' ? (sports.length===1 ? sports[0] : sports.length>1 ? `multi:${sports.sort().join('+')}` : null) : null;
    row._sport = sport(row.stravaType) || exerciseSport || (row.stravaType && !['Workout','Other','Cardio','WeightTraining',...HIIT].includes(row.stravaType) ? `other:${row.stravaType}` : null);
    if (!positive(row.distance) && row.workoutType === 'cardio') {
      const distances = row._classification.cardio.flatMap(ex => ex.sets || []).map(s => s.distance ?? s.distance_meters).filter(positive);
      if (distances.length) row.distance = distances.reduce((a,b) => a+b,0);
    }
    if (!positive(row.movingTime) && row.workoutType === 'cardio') {
      const durations = row._classification.cardio.flatMap(ex => ex.sets || []).map(s => s.duration ?? s.duration_seconds).filter(positive);
      if (durations.length) row.movingTime = durations.reduce((a,b) => a+b,0);
    }
    return row;
  }
  function compatible(a, b) {
    if (a.source === b.source) return false;
    if (a._sport && b._sport && a._sport !== b._sport) return false;
    if ((a._sport?.startsWith('multi:') || b._sport?.startsWith('multi:')) && a._sport!==b._sport) return false;
    if ((a.workoutType !== 'cardio' && a._classification.strength.length && b._sport) || (b.workoutType !== 'cardio' && b._classification.strength.length && a._sport)) return false;
    if (a.workoutType === 'cardio' && b.workoutType === 'weightlifting' || b.workoutType === 'cardio' && a.workoutType === 'weightlifting') return false;
    if (a._classification.strength.length && b._classification.strength.length) {
      const an = new Set(a._classification.strength.map(ex => String(ex.name || ex.title || '').toLowerCase().replace(/[^a-z0-9]/g,'')));
      const bn = b._classification.strength.map(ex => String(ex.name || ex.title || '').toLowerCase().replace(/[^a-z0-9]/g,''));
      if (!bn.some(n => an.has(n))) return false;
    }
    return true;
  }
  // Indoor distance is computed (treadmill calibration, virtual-world speed),
  // so two devices disagree on it for the same session. It is not evidence.
  function indoor(w) {
    return w.trainer === true || /^virtual/i.test(w.stravaType || '') || /indoor|treadmill|virtual/i.test(w.garminType || '');
  }
  // Older pool swims synced to Strava carry a start shifted by minutes while
  // elapsed time and pool distance are identical. That pair is one swim.
  const SWIM_CLOCK_WINDOW = 600;
  function shiftedSwim(a, b) {
    return a._sport==='swim' && b._sport==='swim' && positive(a.duration) && positive(b.duration) && Math.abs(a.duration-b.duration)<=5 &&
      positive(a.distance) && positive(b.distance) && Math.abs(a.distance-b.distance)<=Math.max(25,Math.max(a.distance,b.distance)*0.03) &&
      Math.abs(a.date-b.date)<=SWIM_CLOCK_WINDOW*1000;
  }
  function match(a, b) {
    if (!compatible(a,b)) return false;
    // A precise-looking, manually entered clock is not evidence of identity.
    if (a.timePrecision==='day' || b.timePrecision==='day' || a._timing==='approximate' || b._timing==='approximate') return false;
    if (shiftedSwim(a,b)) return true;
    const at=a.date.getTime(), bt=b.date.getTime(), delta=Math.abs(at-bt)/1000;
    if (delta>300 || !positive(a.duration) || !positive(b.duration)) return false;
    const longest=Math.max(a.duration,b.duration), shortest=Math.min(a.duration,b.duration);
    if (Math.abs(a.duration-b.duration)>Math.max(90,longest*0.15)) return false;
    const overlap=Math.max(0,Math.min(at+a.duration*1000,bt+b.duration*1000)-Math.max(at,bt))/1000;
    if (overlap/shortest<0.85) return false;
    if ((a.workoutType==='cardio' || b.workoutType==='cardio') && delta>120) return false;
    if (!indoor(a) && !indoor(b) && positive(a.distance) && positive(b.distance) && Math.abs(a.distance-b.distance)>Math.max(100,Math.max(a.distance,b.distance)*0.05)) return false;
    return true;
  }
  // The same session recorded twice in one provider: a re-sync or re-upload
  // with a new activity ID, or a watch and an indoor app both saving the ride.
  // One person cannot do two sessions of one sport at once, so device-timed
  // recordings of one sport where the shorter lies inside the longer (a watch
  // often starts a minute or two before the app) are one session. Logged
  // lifting sessions from one app stay separate.
  const DEVICE_SOURCES = new Set(['strava', 'garmin']);
  const COPY_START_WINDOW = 150;
  function sameRecording(a, b) {
    if (a.source !== b.source || !DEVICE_SOURCES.has(a.source)) return false;
    if (a._timing !== 'recorded' || b._timing !== 'recorded' || a.timePrecision !== 'instant' || b.timePrecision !== 'instant') return false;
    if (Math.abs(a.date - b.date) > COPY_START_WINDOW*1000 || !positive(a.duration) || !positive(b.duration)) return false;
    const at=a.date.getTime(), bt=b.date.getTime();
    const overlap=Math.max(0,Math.min(at+a.duration*1000,bt+b.duration*1000)-Math.max(at,bt))/1000;
    const longest=Math.max(a.duration,b.duration), shortest=Math.min(a.duration,b.duration);
    if (overlap < shortest*0.9 || longest-shortest > Math.max(300, longest*0.1)) return false;
    // The same sport or provider activity type is enough (a title can make one
    // copy HIIT); without either, the category must agree.
    const sameKind = a._sport || b._sport ? a._sport === b._sport : a.workoutType === b.workoutType || (!!a.stravaType && a.stravaType === b.stravaType);
    if (!sameKind) return false;
    // Computed distance (indoor) or an identical clock makes a distance mismatch processing, not a second session.
    if (indoor(a) || indoor(b) || (Math.abs(a.date - b.date) <= 2000 && Math.abs(a.duration - b.duration) <= 5)) return true;
    const ad = positive(a.distance) ? a.distance : 0, bd = positive(b.distance) ? b.distance : 0;
    return Math.abs(ad - bd) <= Math.max(10, Math.max(ad, bd) * 0.01);
  }
  const localDay = date => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
  // These wider rules only offer a comparison. They NEVER combine recordings.
  function reviewMatch(a,b) {
    if (!compatible(a,b) || a._calendarDay!==b._calendarDay || !positive(a.duration) || !positive(b.duration)) return null;
    if (Math.abs(a.duration-b.duration)>Math.max(300,Math.max(a.duration,b.duration)*0.35)) return null;
    if (positive(a.distance) && positive(b.distance) && Math.abs(a.distance-b.distance)>Math.max(200,Math.max(a.distance,b.distance)*0.15)) return null;
    const approximate=a._timing==='approximate' || b._timing==='approximate' || a.timePrecision==='day' || b.timePrecision==='day';
    const reasons=[];
    if (approximate) {
      const sportEvidence=a._sport && a._sport===b._sport;
      const strengthEvidence=a._classification.strength.length && b._classification.strength.length;
      const hiitEvidence=(a.workoutType==='hiit' && (b.workoutType==='hiit' || b._classification.strength.length)) || (b.workoutType==='hiit' && a._classification.strength.length);
      if (!sportEvidence && !strengthEvidence && !hiitEvidence) return null;
      reasons.push('Timing is marked approximate; compare the session details.');
    } else {
      const at=a.date.getTime(),bt=b.date.getTime();
      const overlap=Math.max(0,Math.min(at+a.duration*1000,bt+b.duration*1000)-Math.max(at,bt))/1000;
      if (Math.abs(at-bt)>20*60000 || overlap/Math.min(a.duration,b.duration)<0.5) return null;
      reasons.push(`Start times are ${Math.round(Math.abs(at-bt)/60000)} minutes apart and the recordings overlap.`);
    }
    if (Math.abs(a.duration-b.duration)>90) reasons.push('Durations differ; one recording may include extra time.');
    return reasons;
  }
  function canonical(members, prefs) {
    const rank = (row, list) => list.indexOf(row.source);
    const details = [...members].sort((a,b) => rank(a,prefs.exercisePriority)-rank(b,prefs.exercisePriority));
    const exerciseRecord = details.find(w => w._classification.strength.length) || details.find(w => w.exercises.length) || details[0];
    const metrics = [...members].sort((a,b) => rank(a,prefs.metricPriority)-rank(b,prefs.metricPriority));
    const primary = members.some(w => w.exercises.length) ? exerciseRecord : metrics[0];
    const overrides = details.filter(w => w._classification.overridden);
    const explicitHiit = members.find(w => w.workoutType === 'hiit');
    const categoryRecord = exerciseRecord._classification.review ? details.find(w => !w._classification.review) || exerciseRecord : exerciseRecord;
    const classification = overrides[0]?._classification || explicitHiit?._classification || categoryRecord._classification;
    const sources = [...new Set(members.map(w => w.source))];
    const timedMetrics=[...metrics.filter(w=>w._timing==='recorded' && w.timePrecision==='instant'),...metrics.filter(w=>w._timing!=='recorded' || w.timePrecision!=='instant')];
    const clock=timedMetrics.find(w=>w.timePrecision==='instant') || timedMetrics[0];
    const fields = {date:clock.date}, fieldSources = {date:clock.source};
    for (const key of ['duration','movingTime','distance','avgHeartRate','maxHeartRate','calories','averageWatts','avgSpeed','elevationGain']) {
      const ordered=['duration','movingTime'].includes(key) ? timedMetrics : metrics;
      const winner = ordered.find(w => finite(w[key]) && (w[key]>0 || ['distance','elevationGain'].includes(key)));
      fields[key] = winner ? winner[key] : null; if (winner) fieldSources[key] = winner.source;
    }
    let stravaType = metrics.find(w => sport(w.stravaType))?.stravaType || exerciseRecord._sport;
    stravaType = ({run:'Run',ride:'Ride',row:'Rowing',swim:'Swim',walk:'Walk',yoga:'Yoga',pilates:'Pilates',stretching:'Stretching',elliptical:'Elliptical',stairs:'StairStepper',rope:'Cardio',cardio:'Cardio'})[stravaType] || stravaType;
    if (classification.type === 'hiit') stravaType = 'HighIntensityIntervalTraining';
    else if (classification.type === 'weightlifting') stravaType = 'WeightTraining';
    else if (!stravaType || activityType(stravaType) !== 'cardio' || ['Workout','Other'].includes(stravaType)) stravaType = 'Cardio';
    const result = { ...primary, ...fields, workoutType:classification.type, stravaType,
      exercises:classification.type === 'cardio' ? [] : exerciseRecord._classification.strength,
      cardioExercises:exerciseRecord._classification.cardio,
      _sources:sources, isMerged:members.length>1,
      _matchMethod:members.userLinked ? 'user' : members.length>1 ? 'automatic' : 'single',
      _calendarDay:clock._calendarDay,
      // Each recording keeps its own title: a merged session shows one name, but another app's title can carry a score.
      _records:members.map(w => ({ source:w.source, sourceId:String(w._sourceId ?? w.id ?? ''), key:w._recordKey,
        date:w.date.toISOString(), calendarDay:w._calendarDay, duration:w.duration ?? null, timing:w._timing, timePrecision:w.timePrecision,
        title:String(w.dayName || w.name || '').slice(0,200), ...(w.note ? { note:String(w.note).slice(0,2000) } : {}) })),
      _classification:{ type:classification.type, reason:classification.reason, review:!!classification.review, overridden:!!classification.overridden },
      _fieldSources:{ exercises:exerciseRecord.source, ...fieldSources },
    };
    // With folded same-source copies, the earliest recording keeps the provider link.
    const first = source => members.find(w => w.source === source);
    if (first('strava')) result.stravaId = first('strava').stravaId;
    if (first('garmin')) result.garminId = first('garmin').garminId;
    if (first('hevy')) result.hevyId = first('hevy').hevyId || first('hevy')._sourceId;
    // Existing activity screens consume this shape. It is a projection of the
    // same canonical fields, never a second independently deduplicated list.
    const originalActivity=members.find(w=>w.source==='strava') || members.find(w=>w.source==='garmin');
    result.stravaData = { ...(originalActivity || {}), ...toActivity(result), id:result.stravaId ?? result.garminId ?? recordKey(result) };
    delete result.stravaData._classification;delete result.stravaData._sport;delete result.stravaData._recordKey;
    delete result._recordKey; delete result._sport; delete result._timing;
    return result;
  }
  function toActivity(w) {
    return { id:recordKey(w), name:w.dayName || w.name || 'Workout', start_date:w.date.toISOString(),
      type:w.stravaType || (w.workoutType === 'hiit' ? 'HighIntensityIntervalTraining' : w.workoutType === 'weightlifting' ? 'WeightTraining' : 'Cardio'),
      sport_type:w.stravaType || (w.workoutType === 'hiit' ? 'HighIntensityIntervalTraining' : w.workoutType === 'weightlifting' ? 'WeightTraining' : 'Cardio'),
      elapsed_time:w.duration ?? 0, moving_time:w.movingTime ?? w.duration ?? 0,
      ...(w.distance != null ? {distance:w.distance} : {}), ...(w.avgHeartRate != null ? {average_heartrate:w.avgHeartRate} : {}),
      ...(w.maxHeartRate != null ? {max_heartrate:w.maxHeartRate} : {}), ...(w.calories != null ? {calories:w.calories} : {}),
      ...(w.averageWatts != null ? {average_watts:w.averageWatts} : {}), ...(w.avgSpeed != null ? {average_speed:w.avgSpeed} : {}), ...(w.elevationGain != null ? {total_elevation_gain:w.elevationGain} : {}),
      _sources:w._sources, workoutType:w.workoutType };
  }
  function build(input, options) {
    const prefs = preferences(options), seen = new Map();
    for (const source of SOURCES) for (const raw of input[source] || []) {
      const row = normalize(raw,source,prefs); if (row) seen.set(row._recordKey,row);
    }
    const rows = [...seen.values()].sort((a,b) => a.date-b.date || a._recordKey.localeCompare(b._recordKey));
    const excluded = new Set(prefs.keepSeparate), separated=new Set(prefs.separatePairs.map(pair=>pairKey(...pair))), links = new Map(), windowRows = [];
    const blocked=(a,b)=>excluded.has(a._recordKey) || excluded.has(b._recordKey) || separated.has(pairKey(a._recordKey,b._recordKey));
    // Fold identical same-source copies into their earliest recording first, so
    // a copy cannot make the cross-source match ambiguous.
    const copies = new Map(); // representative key -> copy rows
    const copyKeys = new Set(), representatives = new Map(); // copy key -> representative row
    if (prefs.deduplicate) for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      for (let j = i - 1; j >= 0 && row.date - rows[j].date <= COPY_START_WINDOW*1000; j--) {
        const earlier = rows[j];
        if (copyKeys.has(earlier._recordKey) || blocked(row, earlier) || !sameRecording(row, earlier)) continue;
        if (!copies.has(earlier._recordKey)) copies.set(earlier._recordKey, []);
        copies.get(earlier._recordKey).push(row); copyKeys.add(row._recordKey); representatives.set(row._recordKey, earlier);
        break;
      }
    }
    // Any recording of a folded session is evidence for it, so a link always
    // points at the representative and counts once however many copies match.
    const rep = row => representatives.get(row._recordKey) || row;
    function addLink(a,b) {
      a=rep(a); b=rep(b);
      if (!links.has(a._recordKey)) links.set(a._recordKey,new Map());
      const map = links.get(a._recordKey); if (!map.has(b.source)) map.set(b.source,[]);
      const list = map.get(b.source); if (!list.includes(b._recordKey)) list.push(b._recordKey);
    }
    const matchRows = rows.filter(row => !copyKeys.has(row._recordKey));
    if (prefs.deduplicate) for (const row of rows) {
      while (windowRows.length && row.date-windowRows[0].date>SWIM_CLOCK_WINDOW*1000) windowRows.shift();
      if (excluded.has(row._recordKey) || row.timePrecision === 'day') continue;
      for (const other of windowRows) if (rep(row)!==rep(other) && !blocked(row,other) && !blocked(rep(row),rep(other)) && match(row,other)) { addLink(row,other);addLink(other,row); }
      windowRows.push(row);
    }
    function unambiguous(a,b) {
      const forward = links.get(a._recordKey)?.get(b.source), reverse = links.get(b._recordKey)?.get(a.source);
      return forward?.length === 1 && reverse?.length === 1 && forward[0] === b._recordKey && reverse[0] === a._recordKey;
    }
    const groups = [], active = [];
    for (const row of matchRows) {
      while (active.length && row.date-active[0][0].date>SWIM_CLOCK_WINDOW*1000) active.shift();
      const candidates = links.has(row._recordKey) ? active.filter(group => group.every(other => unambiguous(row,other))) : [];
      if (candidates.length === 1) candidates[0].push(row);
      else { const group=[row]; groups.push(group);active.push(group); }
    }
    for (const group of groups) for (const row of [...group]) if (copies.has(row._recordKey)) group.push(...copies.get(row._recordKey));
    const byKey = new Map(groups.flatMap(group => group.map(w => [w._recordKey,group])));
    if (prefs.deduplicate) for (const [left,right] of prefs.links) {
      const a=byKey.get(left), b=byKey.get(right);
      if (!a || !b) continue;
      if(a===b){a.userLinked=true;continue;}
      if (a.some(w=>b.some(other=>blocked(w,other) || other.source===w.source))) continue;
      a.userLinked=true;a.push(...b);groups.splice(groups.indexOf(b),1);for(const w of b)byKey.set(w._recordKey,a);
    }
    const result=groups.map(group=>canonical(group,prefs));
    result.forEach(w=>w._possibleDuplicates=[]);
    if (prefs.deduplicate) {
      const days=new Map();
      result.forEach((w,i)=>{const day=w._calendarDay;if(!days.has(day))days.set(day,[]);days.get(day).push(i);});
      for (const indices of days.values()) for(let left=0;left<indices.length;left++) for(let right=left+1;right<indices.length;right++) {
        const ai=indices[left],bi=indices[right],a=groups[ai],b=groups[bi];
        if (a.some(x=>b.some(y=>blocked(x,y) || x.source===y.source))) continue;
        const reasons=[];let plausible=true;
        for (const x of a) for (const y of b) {const evidence=reviewMatch(x,y);if(!evidence)plausible=false;else reasons.push(...evidence);}
        if (!plausible) continue;
        result[ai]._possibleDuplicates.push({key:recordKey(result[bi]),reasons:[...new Set(reasons)]});
        result[bi]._possibleDuplicates.push({key:recordKey(result[ai]),reasons:[...new Set(reasons)]});
      }
    }
    return result.sort((a,b) => a.date-b.date || recordKey(a).localeCompare(recordKey(b)));
  }
  function decide(options,workout,target,action) {
    const next=preferences(options), a=new Set(workout._records.map(r=>r.key)), b=new Set(target?._records.map(r=>r.key) || []);
    const across=pair=>a.has(pair[0]) && b.has(pair[1]) || a.has(pair[1]) && b.has(pair[0]);
    if (action==='combine') {
      if (!next.deduplicate || !target || workout._sources.some(s=>target._sources.includes(s))) throw new Error('Choose recordings from different sources.');
      if(next.links.length===10000 && !next.links.some(pair=>pairKey(...pair)===pairKey(recordKey(workout),recordKey(target))))throw new Error('Too many saved links. Undo an old combine first.');
      next.links=pairs([...next.links,[recordKey(workout),recordKey(target)]]);
      next.separatePairs=next.separatePairs.filter(pair=>!across(pair));
      next.keepSeparate=next.keepSeparate.filter(key=>!a.has(key) && !b.has(key));
    } else if (action==='separate') {
      const additions=[...a].flatMap(left=>[...b].map(right=>[left,right]));
      if(next.separatePairs.length+additions.length>10000)throw new Error('Too many saved decisions. Undo an old decision first.');
      next.separatePairs=pairs([...next.separatePairs,...additions]);
      next.links=next.links.filter(pair=>!across(pair));
    } else if (action==='undoSeparate') next.separatePairs=next.separatePairs.filter(pair=>!across(pair));
    else if (action==='undoCombine') next.links=next.links.filter(pair=>!pair.every(key=>a.has(key)));
    else throw new Error('Unknown duplicate decision.');
    return next;
  }
  const api = { SOURCES, METRICS, TYPES, HIIT_TYPES:[...HIIT], names, preferences, recordKey, activityType, cardioExercise, strengthExercise, classify, match, build, toActivity, decide };
  (typeof window === 'undefined' ? globalThis : window).BarbellisticsWorkoutModel = api;
})();
