// Pure projections for local activity sources. Shared by the desktop UI and
// fixture tests; existing lifting state and hosted merging stay unchanged.
(() => {
  function sameActivity(a, b) {
    const at = new Date(a.start_date).getTime(), bt = new Date(b.start_date).getTime();
    if (!Number.isFinite(at) || !Number.isFinite(bt) || Math.abs(at - bt) > 2000) return false;
    if ((a.sport_type || a.type) !== (b.sport_type || b.type)) return false;
    const ad = a.elapsed_time, bd = b.elapsed_time;
    if (!(ad > 0 && bd > 0) || Math.abs(ad - bd) > 5) return false;
    const distanceA = a.distance || 0, distanceB = b.distance || 0;
    return Math.abs(distanceA - distanceB) <= Math.max(10, distanceA * 0.01);
  }
  function uniqueGarmin(garmin, strava) {
    const remaining = [...strava];
    return garmin.filter(row => {
      const index = remaining.findIndex(other => sameActivity(row, other));
      if (index < 0) return true;
      remaining.splice(index, 1); return false;
    });
  }
  function canonical(row, classify) {
    return { date:new Date(row.start_date), source:'garmin', _sourceId:String(row.id), garminId:row.id,
      _sources:['garmin'], name:row.name, dayName:row.name, workoutType:classify(row.sport_type || row.type),
      duration:row.elapsed_time ?? null, movingTime:row.moving_time ?? null, distance:row.distance ?? null,
      avgHeartRate:row.average_heartrate ?? null, maxHeartRate:row.max_heartrate ?? null, calories:row.calories ?? null,
      avgSpeed:row.average_speed ?? null, elevationGain:row.total_elevation_gain ?? null,
      stravaType:row.sport_type || row.type, stravaData:row, exercises:[] };
  }
  function mergeGarmin(workouts, garmin, classify) {
    const result = [...workouts];
    const used = new Set();
    for (const row of garmin) {
      // Only a close one-to-one match to a real Strava recording is deduplicated.
      // A shared day or workout name alone never removes a session.
      const index = result.findIndex((w, i) => !used.has(i) && w.stravaId != null && sameActivity(row, w.stravaData || {}));
      if (index < 0) result.push(canonical(row, classify));
      else {
        used.add(index);
        result[index] = { ...result[index], garminId:row.id,
          _sources:[...new Set([...(result[index]._sources || [result[index].source]), 'garmin'])] };
      }
    }
    return result;
  }
  window.BarbellisticsProviderData = { sameActivity, uniqueGarmin, canonical, mergeGarmin };
})();
