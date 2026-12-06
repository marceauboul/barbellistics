// Races & Competitions (desktop only). A workout is a race when you mark it as one;
// the app also suggests likely races from Strava/Garmin race flags and activity names
// ("Paris Marathon", "10 km de Lille", "CrossFit Open 25.1"). Suggestions never count
// until you confirm them. Marks live in the race_annotations preference, keyed by
// recording, so they survive re-syncs and travel with backups.
// Pure detection/collection functions are exported for the tests; the page and the
// workout-detail control are set up by local-edition.js through setup().
(() => {
  const fold = value => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

  // Training sessions that mention a race ("race pace", "marathon prep", "pre-race shakeout").
  const TRAINING = /\b(pace|allure|prep|preparation|simulation|sim|shake ?out|warm[ -]?up|cool[ -]?down|recovery|recup|recuperation|footing|tempo|intervals?|fractionne|reconnaissance|recon|recce|training|entrainement|block|bloc|next|prochaine?|tomorrow|demain|before|taper|tapper|affutage|cant|can'?t|cannot|maybe|someday)\b|\b(pre|post|apres|avant)[ -]?(race|course|marathon|comp|competition|hyrox|ironman|triathlon|duathlon|meet|open)\b/;
  // "comp squat", "competition bench": exercise variations, not events.
  const COMP_LIFT = /\bcomp(etition)?\s+(squat|bench|deadlift|pause|grip|style|stance|lifts?)\b/;
  // French default Strava names: "Course à pied du matin", "Course du soir".
  const DEFAULT_RUN = /\bcourse\s+(a pied|(du|de|le|en)\s+(matin|midi|soir|soiree|nuit|l'?apres[ -]?midi|dimanche|lundi|mardi|mercredi|jeudi|vendredi|samedi|week[ -]?end)|matinale|nocturne du quartier)\b/;
  const EVERYDAY = /\b(easy|long|jog|jogging|run|running|steady|morning|evening|afternoon|lunch|night|treadmill|tapis|sortie|footing|endurance|progression|test|solo|track|piste|home|maison|brick|workout|after|apres|zone|back|range|relax|fond|wod)\b/;
  const RULES = [
    { re: /\b(semi[ -]?marathon|half[ -]?marathon|halfmarathon|ultra[ -]?marathon|ultramarathon|ultra[ -]?trail|marathon)\b/, kind: 'race' },
    { re: /\b(triathlon|duathlon|aquathlon|swimrun|ironman|70\.3|half[ -]?iron(man)?)\b/, kind: 'race' },
    { re: /\bhyrox\b/, kind: 'race' },
    { re: /\bparkrun\b/, kind: 'race' },
    { re: /\b(gran ?fondo|cyclosportive|sportive|criterium|cyclo[ -]?cross race)\b/, kind: 'race' },
    { re: /\b(spartan race|spartan sprint|spartan super|spartan beast|tough mudder|ocr)\b/, kind: 'race' },
    { re: /\b(race|races|racing)\b/, kind: 'race' },
    { re: /\b\d{1,3}(?:[.,]\d)? ?(?:k|km|kms|miles?|mi)\s+(?:(?:de|du|des)\s+[a-z][\w'-]*|d'[a-z][\w'-]*)/, kind: 'race' },
    { re: /\b(trail|cross|course|corrida|foulees|boucles|ronde|10 ?km|semi)\s+(?:(?:de|du|des)\s+[a-z][\w'-]*|d'[a-z][\w'-]*)/, kind: 'race', skip: DEFAULT_RUN },
    { re: /\b(competitions?|compet|comp|meet|championships?|championnats?|throwdown|qualifiers?|quarter ?finals?|semi ?finals?|nationals|regionals|worlds|games|crossfit open|the open)\b/, kind: 'competition', skip: COMP_LIFT },
    // "Paris 10K", "Lisbon Half": a race distance with a place name, not an everyday run.
    { re: /\b(5|8|10|15|20|21[.,]1|42[.,]2) ?k(m)?\b|\bhalf\b(?!\s+(the|of|a|an|murph|distance|marathon|iron|cindy|fran))/, kind: 'race', skip: EVERYDAY },
    { re: /\b(dossard|bib|finisher|podium|medaille|medal|chrono officiel|official time)\b|[\u{1F3C5}\u{1F947}\u{1F948}\u{1F949}\u{1F3C6}]/u, kind: null, skip: /\b(metcon|wod|core|abs?|arms?|leg|accessory)\b/ },
  ];
  const ENDURANCE_TITLE = /\b(marathon|semi|half|ultra|trail|triathlon|duathlon|aquathlon|swimrun|ironman|70\.3|hyrox|parkrun|fondo|sportive|criterium|corrida|course|cross|race|\d+ ?k(m)?)\b/;

  const titleOf = w => w?.dayName || w?.name || w?.program || '';
  // A combined workout shows one title, but each recording keeps its own: Garmin's "Indoor
  // Running" can be Strava's "First HYROX ✅ 1:03". Detection reads every one of them.
  const titlesOf = w => [...new Set([titleOf(w), ...(w?._records || []).map(r => String(r?.title || ''))].map(t => t.trim()).filter(Boolean))];
  // Names a device or app gives on its own: "Indoor Running", "HIIT", "Huntsville Multisport",
  // "Morning Run", "HIIT le matin". A name you wrote is a better event name.
  const DEVICE_NAME = /^(?:(?:[a-z][\w'.-]*\s+){0,3}(?:indoor |treadmill |virtual |trail |road |open water |pool |lap |gravel |mountain )?(?:running|cycling|biking|multisport|walking|hiking|swimming|swim|rowing|strength|hiit|cardio|yoga|pilates|breathwork|elliptical|stair stepper|ski(?:ing)?|other)|(?:morning|afternoon|evening|lunch|night)\s+[a-z ]+|[a-z ]+\s+(?:le matin|le midi|le soir|en soiree|la nuit|dans l'apres[ -]midi|du matin|du midi|du soir|de nuit)|workout|activity|run|ride|hiit)$/;
  const deviceName = title => DEVICE_NAME.test(fold(title).replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '').trim());
  const typeOf = w => w?.stravaType || w?.stravaData?.sport_type || w?.stravaData?.type || '';
  const isRun = t => ['Run', 'VirtualRun', 'TrailRun'].includes(t);
  const isRide = t => ['Ride', 'VirtualRide', 'EBikeRide', 'MountainBikeRide', 'GravelRide'].includes(t);
  const isSwim = t => t === 'Swim';

  // A provider race flag: Strava workout_type 1 (run race) / 11 (ride race); Garmin
  // "race" events are stored with the same value by the desktop sync.
  function providerFlag(w) {
    const value = Number(w?.stravaData?.workout_type ?? w?.workout_type);
    if (value !== 1 && value !== 11) return null;
    return w?.stravaId != null ? 'Strava' : w?.garminId != null ? 'Garmin' : 'your activity app';
  }

  // CrossFit Open workouts are named by year and number: "24.3", "Open 25.1". The Open runs
  // from late February to March; "Open 17.1" done in January 2026 is a gym redo, not the Open.
  const OPEN_WORKOUT = /(?:^|[^\d.,])((1[1-9]|2\d)\.[1-5])(?![\d.,]|\s*(?:k|km|kms|mi|miles?|m|kg|kgs|lbs?|min|mins|s|sec|%))/;
  function openWorkout(title, w) {
    const match = title.match(OPEN_WORKOUT);
    if (!match || !(w?.workoutType === 'hiit' || /\bopen\b/.test(title))) return null;
    const date = new Date(w?.date);
    const live = Number.isFinite(date.getTime()) && date.getFullYear() % 100 === Number(match[2]) && date.getMonth() >= 1 && date.getMonth() <= 3;
    return { name: match[1], live };
  }
  function titleSuggestion(raw, w) {
    const title = fold(raw);
    if (!title.trim() || TRAINING.test(title)) return null;
    const open = openWorkout(title, w);
    if (open && !open.live) return null;
    if (open) return { reason: `CrossFit Open workout “${open.name}” in the name`, evidence: 'title', title: raw };
    for (const rule of RULES) {
      const match = title.match(rule.re);
      if (!match || rule.skip?.test(title)) continue;
      const text = match[0].trim();
      return { reason: /^[\u{1F3C5}\u{1F947}\u{1F948}\u{1F949}\u{1F3C6}]$/u.test(text) ? 'A medal in the name' : `“${text}” in the name`, evidence: 'title', title: raw };
    }
    return null;
  }

  function suggest(w) {
    const provider = providerFlag(w);
    if (provider) return { reason: `Marked as a race on ${provider}`, evidence: 'provider' };
    for (const title of titlesOf(w)) {
      const found = titleSuggestion(title, w);
      if (found) return found;
    }
    return null;
  }

  // The name to show for a workout on this page: the title that made it a race, else the
  // first one you wrote, else the shown title.
  function raceTitle(w) {
    const titles = titlesOf(w);
    for (const title of titles) if (titleSuggestion(title, w)) return title;
    return titles.find(title => !deviceName(title)) || titles[0] || '';
  }

  function sportOf(w) {
    const type = typeOf(w), title = fold(titlesOf(w).join(' | '));
    // A triathlon leg keeps its own sport (Swim / Bike / Run); the event is the triathlon.
    if (isSwim(type)) return 'Swimming';
    if (isRide(type)) return 'Cycling';
    // A HYROX race recorded as an indoor run is still HYROX.
    if (/\bhyrox\b/.test(title) && !/\b(triathlon|duathlon|ironman|70\.3)\b/.test(title)) return 'HYROX';
    if (isRun(type)) return 'Running';
    if (/\b(triathlon|duathlon|aquathlon|swimrun|ironman|70\.3|half[ -]?iron)\b/.test(title)) return 'Triathlon';
    if (/\bhyrox\b/.test(title)) return 'HYROX';
    if (isRun(type) || (w?.workoutType === 'cardio' && /\b(marathon|semi|parkrun|corrida|trail|run|running|course)\b/.test(title))) return 'Running';
    if (isRide(type) || /\b(fondo|sportive|cyclosportive|criterium)\b/.test(title)) return 'Cycling';
    if (isSwim(type)) return 'Swimming';
    if (w?.workoutType === 'hiit') return 'CrossFit / HIIT';
    if (w?.workoutType === 'weightlifting') return 'Strength';
    if (w?.workoutType === 'cardio') return type && !['Workout', 'Other', 'Cardio'].includes(type) ? type.replace(/([a-z])([A-Z])/g, '$1 $2') : 'Endurance';
    return 'Other';
  }

  function kindOf(w) {
    const sport = sportOf(w);
    if (['Running', 'Cycling', 'Swimming', 'Triathlon', 'HYROX', 'Endurance'].includes(sport)) return 'race';
    if (w?.workoutType === 'cardio') return 'race';
    if (sport === 'CrossFit / HIIT' || sport === 'Strength') return 'competition';
    return ENDURANCE_TITLE.test(fold(titlesOf(w).join(' | '))) ? 'race' : 'competition';
  }

  const positive = value => typeof value === 'number' && Number.isFinite(value) && value > 0;
  const distanceOf = w => positive(w?.distance) ? w.distance : positive(w?.stravaData?.distance) ? w.stravaData.distance : null;
  // Race results are gun-to-finish: elapsed time first, moving time only when that is all there is.
  const timeOf = w => positive(w?.duration) ? w.duration : positive(w?.movingTime) ? w.movingTime : positive(w?.stravaData?.elapsed_time) ? w.stravaData.elapsed_time : null;
  const STANDARD = [['5K', 4900, 5300], ['10K', 9800, 10600], ['Half marathon', 20900, 21800], ['Marathon', 41800, 43500]];
  function standardDistance(w) {
    const title = fold(raceTitle(w)), meters = distanceOf(w);
    if (sportOf(w) !== 'Running' || /\b(triathlon|duathlon|aquathlon|swimrun|ironman|70\.3|half[ -]?iron)\b/.test(title)) return null;
    if (/\b(semi[ -]?marathon|half[ -]?marathon|halfmarathon)\b/.test(title)) return 'Half marathon';
    if (/\bmarathon\b/.test(title) && !/\bultra/.test(title) && (!meters || meters > 40000)) return 'Marathon';
    if (!meters) return null;
    return STANDARD.find(([, low, high]) => meters >= low && meters <= high)?.[0] || null;
  }

  function recordKeys(w) {
    const keys = (w?._records || []).map(record => record.key).filter(Boolean);
    const primary = w?.source && (w._sourceId ?? w.id) != null ? `${w.source}:${w._sourceId ?? w.id}` : null;
    return [...new Set([primary, ...keys].filter(Boolean))];
  }
  function markOf(w, marks) {
    for (const key of recordKeys(w)) if (marks?.[key]) return marks[key];
    return null;
  }
  // confirmed: you marked it; suggested: detected, not yet reviewed; dismissed: you said no.
  function stateOf(w, marks) {
    const mark = markOf(w, marks), suggestion = suggest(w);
    if (mark === 'race') return { status: 'confirmed', suggestion };
    if (mark === 'not_race') return { status: 'dismissed', suggestion };
    return suggestion ? { status: 'suggested', suggestion } : { status: null, suggestion: null };
  }
  // Marks are saved on the first recording key; other keys of the same workout are
  // cleared so a combined workout never carries two conflicting answers.
  function withMark(marks, w, value) {
    const keys = recordKeys(w);
    if (!keys.length) throw new Error('This workout has no stable recording ID.');
    const next = { ...(marks || {}) };
    for (const key of keys) delete next[key];
    if (value === 'race' || value === 'not_race') next[keys[0]] = value;
    return next;
  }

  const dayOf = w => w?._calendarDay || (() => { const d = new Date(w?.date); return new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); })();
  const startOf = w => new Date(w?.date).getTime();
  const workoutRow = (workout, status, reason, joined = false) => {
    const distance = distanceOf(workout), time = timeOf(workout);
    return { workout, date: new Date(workout.date), status, reason, joined, kind: kindOf(workout), sport: sportOf(workout), distance, time,
      standard: standardDistance(workout), speed: distance && time ? distance / time : null, pb: false };
  };

  // "Ironman 70.3 Muskoka - Bike", "Ironman 70.3 Muskoka - run" → "Ironman 70.3 Muskoka".
  function eventName(rows) {
    const trim = title => title.replace(/\p{Extended_Pictographic}|\uFE0F|\b\d{1,2}:\d{2}(:\d{2})?\b/gu, ' ')
      .replace(/[^\p{L}\p{N}.]+$/u, '').replace(/^[^\p{L}\p{N}]+/u, '').replace(/\s+/g, ' ').trim();
    if (rows.length === 1) {
      const title = raceTitle(rows[0].workout) || 'Race';
      const first = trim(title.split(/\s*[-–—|:]\s+|\s+[-–—|:]\s*|[!?]+/)[0]);
      return first.length >= 3 ? first : title;
    }
    const clean = title => title.split(/\s*[-–—|:]\s+|\s+[-–—|:]\s*|[!?]+/)[0]
      .replace(/\b(wod|workout|event|heat|part|leg|epreuve)\s*#?\s*\d+\b/gi, ' ')
      .replace(/\p{Extended_Pictographic}|\uFE0F|\b\d{1,2}:\d{2}(:\d{2})?\b/gu, ' ')
      .replace(/\b(swim(ming)?|natation|bike|ride|velo|run|course a pied|t1|t2|actual)\b/gi, ' ')
      .replace(/[^\p{L}\p{N}.]+$/u, '').replace(/^[^\p{L}\p{N}]+/u, '').replace(/\s+/g, ' ').trim();
    const named = rows.map(row => raceTitle(row.workout));
    const own = named.filter(title => !deviceName(title));
    const names = (own.length ? own : named).map(clean).filter(name => name.length >= 3);
    if (!names.length) return raceTitle(rows[0]?.workout) || 'Race';
    const counts = new Map();
    for (const name of names) counts.set(fold(name), (counts.get(fold(name)) || 0) + 1);
    return [...names].sort((a, b) => counts.get(fold(b)) - counts.get(fold(a)) || a.length - b.length)[0];
  }

  function eventSport(rows) {
    const titles = rows.map(row => fold(titlesOf(row.workout).join(' | '))).join(' ');
    if (/\bduathlon\b/.test(titles)) return 'Duathlon';
    if (/\b(triathlon|aquathlon|swimrun|ironman|70\.3|half[ -]?iron)\b/.test(titles)) return 'Triathlon';
    const sports = new Set(rows.map(row => row.sport));
    if (sports.has('Triathlon') || (sports.has('Swimming') && sports.has('Cycling') && sports.has('Running'))) return 'Triathlon';
    if (sports.has('Cycling') && sports.has('Running') && !sports.has('Swimming')) return 'Duathlon';
    if (sports.size > 1 && [...sports].every(s => ['Swimming', 'Cycling', 'Running'].includes(s))) return 'Multisport';
    const counts = new Map();
    for (const row of rows) counts.set(row.sport, (counts.get(row.sport) || 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1])[0][0];
  }

  // Race time: one workout → its elapsed time. Multisport legs recorded back to back
  // (gaps under an hour) → start of the first leg to the end of the last, transitions included.
  function eventTime(members, multisport) {
    const times = members.map(row => row.time);
    if (!times.every(Boolean)) return times.some(Boolean) ? times.filter(Boolean).reduce((a, b) => a + b, 0) : null;
    if (members.length > 1 && multisport) {
      const gaps = transitions(members);
      if (gaps.every(gap => gap.seconds != null && gap.seconds < 3600)) {
        const last = members[members.length - 1];
        return (startOf(last.workout) + last.time * 1000 - startOf(members[0].workout)) / 1000;
      }
    }
    return times.reduce((a, b) => a + b, 0);
  }
  function transitions(members) {
    const gaps = [];
    for (let i = 1; i < members.length; i++) {
      const previous = members[i - 1], end = previous.time ? startOf(previous.workout) + previous.time * 1000 : null;
      const seconds = end == null ? null : Math.max(0, (startOf(members[i].workout) - end) / 1000);
      gaps.push({ after: i - 1, seconds });
    }
    return gaps;
  }

  // Separate sessions in a day: recordings that overlap in time are one session
  // (the same WOD on two devices that were not combined).
  function sessionCount(rows) {
    let count = 0, end = -Infinity;
    for (const workout of [...rows].sort((a, b) => startOf(a) - startOf(b))) {
      const start = startOf(workout), length = timeOf(workout) || 0;
      if (start >= end - 60000) count++;
      end = Math.max(end, start + length * 1000);
    }
    return count;
  }
  const SAME_DAY_HIIT = 3;

  // One activity recorded around the others: a Garmin multisport activity that spans the
  // swim, bike and run Strava also has, or one long recording around a competition's WODs.
  // It covers at least two other workouts of the event from start to finish, so counting it
  // would count the event twice. The workouts it covers stay; it is kept aside.
  const timed = row => positive(row.time) && row.workout?.timePrecision !== 'day' && Number.isFinite(startOf(row.workout));
  function coveringRows(members) {
    const SLACK = 120000;
    return members.filter(outer => {
      if (!timed(outer)) return false;
      const start = startOf(outer.workout) - SLACK, end = startOf(outer.workout) + outer.time * 1000 + SLACK;
      return members.filter(inner => inner !== outer && timed(inner) && inner.time < outer.time &&
        startOf(inner.workout) >= start && startOf(inner.workout) + inner.time * 1000 <= end).length >= 2;
    });
  }

  function collect(workouts, marks, options = {}) {
    const all = [];
    const anchors = new Map(); // day:kind → own race rows
    const hiitDays = new Map(); // day → HIIT workouts not marked either way
    const add = (key, row) => { if (!anchors.has(key)) anchors.set(key, []); anchors.get(key).push(row); };
    for (const workout of workouts || []) {
      const date = new Date(workout?.date);
      if (!Number.isFinite(date.getTime())) continue;
      all.push(workout);
      const state = stateOf(workout, marks);
      if (state.status !== 'confirmed' && state.status !== 'suggested') {
        if (state.status === null && workout.workoutType === 'hiit' && kindOf(workout) === 'competition') {
          const day = dayOf(workout);
          if (!hiitDays.has(day)) hiitDays.set(day, []);
          hiitDays.get(day).push(workout);
        }
        continue;
      }
      const row = workoutRow(workout, state.status, state.suggestion?.reason || 'You marked this workout as a race');
      add(`${dayOf(workout)}:${row.kind}`, row);
    }
    // Three or more separate CrossFit/HIIT sessions in one day: a competition's WODs, even
    // when the workouts are named "HIIT". A day that already holds a competition gets them
    // as same-day workouts below instead.
    const label = options.hiitLabel || 'HIIT';
    for (const [day, list] of hiitDays) {
      const key = `${day}:competition`;
      if (anchors.has(key)) continue;
      const sessions = sessionCount(list);
      if (sessions < SAME_DAY_HIIT) continue;
      for (const workout of list) add(key, workoutRow(workout, 'suggested', `${sessions} separate ${label} workouts on one day`));
    }
    // Other workouts of the same kind on an event day are suggested as part of it,
    // unless you said they are not a race.
    const events = [];
    for (const [key, own] of anchors) {
      const [day, kind] = [key.slice(0, 10), key.slice(11)];
      const name = eventName(own);
      let members = [...own];
      for (const workout of all) {
        if (dayOf(workout) !== day || own.some(row => row.workout === workout) || kindOf(workout) !== kind) continue;
        if (stateOf(workout, marks).status === 'dismissed') continue;
        members.push(workoutRow(workout, 'suggested', `Same day as ${name}`, true));
      }
      members.sort((a, b) => startOf(a.workout) - startOf(b.workout));
      const covering = coveringRows(members);
      const combined = covering.map(row => ({ ...row, combined: true, reason: 'Recorded as one activity around the other workouts' }));
      if (covering.length) members = members.filter(row => !covering.includes(row));
      const sport = eventSport(members);
      const multisport = ['Triathlon', 'Duathlon', 'Multisport'].includes(sport);
      const time = eventTime(members, multisport);
      const distances = members.map(row => row.distance).filter(Boolean);
      const distance = distances.length ? distances.reduce((a, b) => a + b, 0) : null;
      const hrWeight = members.filter(row => positive(row.workout.avgHeartRate) && row.time);
      const weight = hrWeight.reduce((a, row) => a + row.time, 0);
      const single = members.length === 1 ? members[0] : null;
      const calories = members.map(row => row.workout.calories).filter(positive);
      const coverCalories = combined.map(row => row.workout.calories).filter(positive);
      let shown = covering.length ? eventName(members.filter(row => !row.joined).length ? members.filter(row => !row.joined) : members) : name;
      // Only device names ("HIIT", "HIIT le matin"): name the event for what it is.
      if (deviceName(shown) && members.length > 1) shown = kind === 'competition' ? `${label} competition` : `${eventSport(members)} race`;
      events.push({ id: key, day, kind, name: shown,
        sport, members, combined, multisport, time, distance, date: members[0].date,
        calories: calories.length ? calories.reduce((a, b) => a + b, 0) : coverCalories.length ? Math.max(...coverCalories) : null,
        status: [...members, ...combined].some(row => row.status === 'confirmed') ? 'confirmed' : 'suggested',
        pending: members.filter(row => row.status === 'suggested').length,
        reason: single ? single.reason : members.find(row => !row.joined)?.reason,
        avgHeartRate: weight ? hrWeight.reduce((a, row) => a + row.workout.avgHeartRate * row.time, 0) / weight : null,
        effort: members.reduce((best, row) => Number.isFinite(row.workout.effortScore) ? Math.max(best ?? 0, row.workout.effortScore) : best, null),
        standard: single && sport === 'Running' ? single.standard : null,
        speed: !multisport && distance && time ? distance / time : null, transitions: transitions(members), pb: false });
    }
    events.sort((a, b) => b.date - a.date || a.id.localeCompare(b.id));
    const rows = events.flatMap(event => event.members).sort((a, b) => b.date - a.date);
    // Personal bests come only from confirmed single-workout races, so a wrong suggestion
    // or a triathlon leg cannot beat a real result.
    const best = new Map();
    for (const event of events) {
      if (event.members.length !== 1 || event.status !== 'confirmed' || !event.standard || !event.time) continue;
      const current = best.get(event.standard);
      if (!current || event.time < current.time || (event.time === current.time && event.date < current.date)) best.set(event.standard, event);
    }
    for (const event of best.values()) { event.pb = true; event.members[0].pb = true; }
    const bests = STANDARD.map(([label]) => best.get(label)).filter(Boolean).map(event => ({ ...event.members[0], event }));
    return { rows, events, bests };
  }

  function fmtClock(seconds) {
    if (!positive(seconds)) return '—';
    const total = Math.round(seconds), h = Math.floor(total / 3600), m = Math.floor(total % 3600 / 60), s = total % 60;
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
  }
  function fmtKm(meters) {
    if (!positive(meters)) return '—';
    return meters >= 1000 ? `${(meters / 1000).toFixed(meters >= 100000 ? 0 : 2).replace(/\.?0+$/, '')} km` : `${Math.round(meters)} m`;
  }
  function fmtSpeedFor(row) {
    if (!positive(row.speed)) return '—';
    if (row.sport === 'Swimming') return `${fmtClock(100 / row.speed)} /100 m`;
    if (['Running', 'HYROX', 'Endurance'].includes(row.sport) || (row.sport !== 'Cycling' && row.speed < 6)) return `${fmtClock(1000 / row.speed)} /km`;
    return `${(row.speed * 3.6).toFixed(1)} km/h`;
  }

  const api = { suggest, raceTitle, titlesOf, sportOf, kindOf, standardDistance, recordKeys, markOf, stateOf, withMark, collect, eventName, fmtClock, fmtKm, fmtSpeedFor };
  window.BarbellisticsLocalRaces = api;
  if (typeof document === 'undefined') return;

  // ── Desktop UI ────────────────────────────────────────────────────────────
  let marks = {};
  let demoMarks = {}; // Sample mode only: never saved.
  let bridge = null;
  let shownEvents = [];
  let openEventId = null;
  let mapToken = 0;
  const FLAG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/></svg>';
  const currentMarks = () => (typeof _usingSampleData !== 'undefined' && _usingSampleData ? demoMarks : marks);
  const dateLabel = new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  const longDate = new Intl.DateTimeFormat(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  const timeLabel = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
  const kindLabel = w => kindOf(w) === 'race' ? 'race' : 'competition';
  const collectAll = () => collect(allWorkouts, currentMarks(), { hiitLabel: getHiitLabel() });
  // Confirming or dismissing an event also marks the activity recorded around it.
  const eventWorkouts = (event, rows = event.members) => [...rows, ...event.combined].map(row => row.workout);
  const sportLabel = sport => sport === 'CrossFit / HIIT' ? getHiitLabel() : sport;

  // One preference write for any number of workouts (an event's confirm/dismiss).
  async function save(workouts, value) {
    let next = currentMarks();
    for (const workout of [].concat(workouts)) next = withMark(next, workout, value);
    if (_usingSampleData) demoMarks = next;
    else { await bridge.savePreferences({ race_annotations: next }); marks = next; }
    _tabDirty.races = true;
  }

  function topLifts(w) {
    const best = new Map();
    for (const exercise of w.exercises || []) for (const set of exercise.sets || []) {
      const weight = Number(set.weight), reps = Number(set.reps), unit = String(set.unit || '').toLowerCase().replace(/s$/, '');
      if (!exercise.name || !(weight > 0) || !(reps > 0) || !['kg', 'lb'].includes(unit) || set.type === 'warmup') continue;
      const kg = unit === 'lb' ? weight / 2.20462 : weight;
      const current = best.get(exercise.name);
      if (!current || kg > current.kg) best.set(exercise.name, { kg, text: `${exercise.name} ${+weight.toFixed(2)} ${unit} × ${reps}` });
    }
    return [...best.values()].sort((a, b) => b.kg - a.kg).slice(0, 3).map(b => b.text);
  }
  const eventLifts = event => topLifts({ exercises: event.members.flatMap(row => row.workout.exercises || []) });

  const chip = (text, cls) => `<span class="local-race-status ${cls}">${escapeHtml(text)}</span>`;
  const ICON = { race: '<path d="m5 12 5 5 9-10"/>', not_race: '<path d="M6 6l12 12M18 6 6 18"/>' };
  const iconButton = (value, attrs, aria) => `<button type="button" class="local-race-icon is-${value}" ${attrs} aria-label="${escapeHtml(aria)}" title="${escapeHtml(aria)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[value]}</svg></button>`;
  const button = (label, attrs, cls = 'btn-secondary', aria = '') => `<button type="button" class="btn ${cls}" ${attrs}${aria ? ` aria-label="${escapeHtml(aria)}"` : ''}>${escapeHtml(label)}</button>`;
  function eventStatusCell(event, index) {
    const noun = event.kind === 'race' ? 'race' : 'competition';
    if (event.status === 'confirmed') return chip('Confirmed', 'is-confirmed') + (event.pending ? `<span class="local-race-pending">${event.pending} to review</span>` : '');
    return chip('Suggested', 'is-suggested') + `<span class="local-race-row-actions">${iconButton('race', `data-race-event-mark="${index}" data-race-value="race"`, `Confirm ${event.name} as a ${noun}`)}${iconButton('not_race', `data-race-event-mark="${index}" data-race-value="not_race"`, `${event.name} is not a ${noun}`)}</span>`;
  }
  function eventCell(event, index) {
    const count = event.members.length > 1 ? ` <span class="local-race-count">${event.members.length} workouts</span>` : '';
    const pb = event.pb ? ` <span class="local-race-pb" title="Fastest confirmed ${escapeHtml(event.standard)}">PB</span>` : '';
    const note = event.status === 'suggested' && event.reason ? `<span class="local-race-reason">${escapeHtml(event.reason)}</span>` : '';
    return `<td class="local-race-event"><button type="button" class="local-race-open" data-race-event="${index}">${escapeHtml(event.name)}</button>${count}${pb}${note}</td>`;
  }
  const num = value => `<td class="num">${value}</td>`;
  const hr = value => positive(value) ? `${Math.round(value)} bpm` : '—';
  const effort = value => Number.isFinite(value) ? String(value) : '—';

  function render() {
    const tab = document.getElementById('tab-races');
    if (!tab) return;
    const data = collectAll();
    const event = openEventId && data.events.find(e => e.id === openEventId);
    if (openEventId && !event) openEventId = null;
    tab.classList.toggle('local-race-event-open', !!event);
    if (event) { renderEvent(tab, event, data.events); return; }
    renderList(tab, data);
  }

  function renderList(tab, { events, bests }) {
    const sportFilter = tab.querySelector('#local-race-sport');
    const showFilter = tab.querySelector('#local-race-show');
    const sports = [...new Set(events.map(e => e.sport))].sort();
    const chosen = sports.includes(sportFilter.value) ? sportFilter.value : 'all';
    sportFilter.innerHTML = ['<option value="all">All sports</option>', ...sports.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(sportLabel(s))}</option>`)].join('');
    sportFilter.value = chosen;
    const visible = events.filter(e => (chosen === 'all' || e.sport === chosen) && (showFilter.value === 'all' || e.status === 'confirmed'));
    const confirmed = events.filter(e => e.status === 'confirmed');
    const toReview = events.reduce((n, e) => n + e.pending, 0);
    const year = new Date().getFullYear();
    const latest = confirmed[0];
    tab.querySelector('#local-race-stats').innerHTML = `<div class="stat-card accent"><div class="label">Races & competitions</div><div class="value">${confirmed.length}</div><div class="sub">Confirmed events, all history</div></div>
      <div class="stat-card"><div class="label">This year</div><div class="value">${confirmed.filter(e => e.date.getFullYear() === year).length}</div><div class="sub">${year}</div></div>
      <div class="stat-card"><div class="label">To review</div><div class="value">${toReview}</div><div class="sub">Suggested workouts</div></div>
      <div class="stat-card"><div class="label">Latest</div><div class="value local-race-latest">${latest ? escapeHtml(dateLabel.format(latest.date)) : '—'}</div><div class="sub">${latest ? escapeHtml(latest.name) : 'No confirmed race yet'}</div></div>`;
    shownEvents = visible;
    const pbCard = tab.querySelector('#local-race-bests');
    const showBests = bests.length && (chosen === 'all' || chosen === 'Running');
    pbCard.hidden = !showBests;
    if (showBests) pbCard.querySelector('.local-race-best-grid').innerHTML = bests.map(row => `<button type="button" class="local-race-best" data-race-best="${escapeHtml(row.standard)}">
      <span class="local-race-best-label">${escapeHtml(row.standard)}</span><span class="local-race-best-time">${fmtClock(row.time)}</span>
      <span class="local-race-best-sub">${fmtSpeedFor(row)} · ${escapeHtml(dateLabel.format(row.date))}</span><span class="local-race-best-sub">${escapeHtml(row.event.name)}</span></button>`).join('');
    const races = visible.filter(e => e.kind === 'race'), comps = visible.filter(e => e.kind === 'competition');
    const raceCard = tab.querySelector('#local-race-timed'), compCard = tab.querySelector('#local-race-comps');
    raceCard.hidden = !races.length; compCard.hidden = !comps.length;
    const rowClass = e => e.status === 'suggested' ? 'is-suggested' : '';
    raceCard.querySelector('tbody').innerHTML = races.map(e => { const i = visible.indexOf(e); return `<tr class="${rowClass(e)}">
      <td class="nowrap">${escapeHtml(dateLabel.format(e.date))}</td>${eventCell(e, i)}<td>${escapeHtml(sportLabel(e.sport))}</td>
      ${num(fmtKm(e.distance) + (e.standard ? `<span class="local-race-reason">${escapeHtml(e.standard)}</span>` : ''))}${num(fmtClock(e.time))}${num(fmtSpeedFor(e))}${num(hr(e.avgHeartRate))}${num(effort(e.effort))}<td class="local-race-status-cell"><div class="local-race-status-wrap">${eventStatusCell(e, i)}</div></td></tr>`; }).join('');
    compCard.querySelector('tbody').innerHTML = comps.map(e => { const i = visible.indexOf(e); const lifts = eventLifts(e); return `<tr class="${rowClass(e)}">
      <td class="nowrap">${escapeHtml(dateLabel.format(e.date))}</td>${eventCell(e, i)}<td>${escapeHtml(sportLabel(e.sport))}</td>
      ${num(fmtClock(e.time))}<td>${lifts.length ? lifts.map(escapeHtml).join('<br>') : '—'}</td>${num(hr(e.avgHeartRate))}${num(effort(e.effort))}<td class="local-race-status-cell"><div class="local-race-status-wrap">${eventStatusCell(e, i)}</div></td></tr>`; }).join('');
    const empty = tab.querySelector('#local-race-empty');
    empty.hidden = visible.length > 0;
    empty.querySelector('p').textContent = events.length
      ? 'No races match these filters.'
      : 'No races yet. Open a workout and choose Mark as race, or name your activities after the event (for example “Paris Marathon” or “CrossFit Open 25.1”) and they will be suggested here.';
  }

  // ── One event: its workouts, transitions, totals and course map ──
  function memberStatus(row, index) {
    if (row.status === 'confirmed') return chip('In this event', 'is-confirmed') + `<span class="local-race-row-actions">${iconButton('not_race', `data-race-member="${index}" data-race-value="not_race"`, `Remove ${raceTitle(row.workout)} from this event`)}</span>`;
    return chip(row.joined ? 'Same day' : 'Suggested', 'is-suggested') + `<span class="local-race-row-actions">${iconButton('race', `data-race-member="${index}" data-race-value="race"`, `Add ${raceTitle(row.workout)} to this event`)}${iconButton('not_race', `data-race-member="${index}" data-race-value="not_race"`, `${raceTitle(row.workout)} is not part of this event`)}</span>`;
  }
  const legName = row => ({ Swimming: 'Swim', Cycling: 'Bike', Running: 'Run' })[row.sport] || sportLabel(row.sport);

  function renderEvent(tab, event) {
    const view = tab.querySelector('#local-race-event');
    const competition = event.kind === 'competition';
    const noun = competition ? 'competition' : 'race';
    const multiTime = event.members.length > 1 && event.multisport && event.transitions.every(t => t.seconds != null && t.seconds < 3600);
    let actions;
    if (event.status === 'suggested') actions = button(`Confirm ${noun}`, 'data-race-event-all="race"', 'btn-primary') + button('Not a race', 'data-race-event-all="not_race"');
    else actions = (event.pending ? button(`Add ${event.pending} suggested workout${event.pending === 1 ? '' : 's'}`, 'data-race-event-all="race"', 'btn-primary') : '') + button(`Not a ${noun}`, 'data-race-event-all="not_race"');
    const tiles = [
      ['Total time', fmtClock(event.time), multiTime ? 'Start to finish, transitions included' : event.members.length > 1 ? 'Sum of the workouts' : 'Elapsed time'],
      event.distance ? ['Distance', fmtKm(event.distance), event.speed ? fmtSpeedFor(event) : `${event.members.filter(r => r.distance).length} legs with distance`] : null,
      ['Workouts', String(event.members.length), event.pending ? `${event.pending} to review` : 'All confirmed'],
      ['Avg heart rate', hr(event.avgHeartRate), 'Weighted by time'],
      ['Peak effort', effort(event.effort), 'Hardest workout, out of 100'],
      event.calories ? ['Calories', Math.round(event.calories).toLocaleString(), event.members.some(row => positive(row.workout.calories)) ? 'kcal, recorded' : 'kcal, from the combined recording'] : null,
    ].filter(Boolean);
    // Timeline: each workout in proportion to its time; transitions and breaks between them.
    const parts = [];
    event.members.forEach((row, i) => {
      if (i) {
        const gap = event.transitions[i - 1].seconds;
        if (gap != null && gap > 0) parts.push(`<span class="race-tl-gap" style="flex-grow:${Math.min(gap, row.time || gap, 5400)}" title="${event.multisport ? `T${i}` : 'Break'} · ${fmtClock(gap)}"></span>`);
      }
      const color = competition ? `color-mix(in srgb, var(--accent) ${100 - (i % 3) * 22}%, var(--surface))` : window.BarbellisticsWorkoutRoute?.trackColor(typeOf(row.workout)) || 'var(--accent)';
      parts.push(`<button type="button" class="race-tl-seg${row.status === 'suggested' ? ' is-suggested' : ''}" data-race-open-member="${i}" style="flex-grow:${row.time || 600};--seg:${color}" title="${escapeHtml(raceTitle(row.workout))} · ${fmtClock(row.time)}"><span>${escapeHtml(event.multisport ? legName(row) : `#${i + 1}`)}</span><small>${fmtClock(row.time)}</small></button>`);
    });
    const rows = [];
    event.members.forEach((row, i) => {
      if (i && event.multisport) {
        const gap = event.transitions[i - 1].seconds;
        rows.push(`<tr class="race-transition"><td></td><td colspan="${competition ? 8 : 9}">T${i} · ${gap == null ? '—' : fmtClock(gap)}</td></tr>`);
      }
      const lifts = topLifts(row.workout);
      rows.push(`<tr class="${row.status === 'suggested' ? 'is-suggested' : ''}"><td class="num">${i + 1}</td><td class="nowrap">${escapeHtml(timeLabel.format(row.date))}</td>
        <td class="local-race-event"><button type="button" class="local-race-open" data-race-open-member="${i}">${escapeHtml(raceTitle(row.workout) || 'Workout')}</button>${row.joined && row.status === 'suggested' ? `<span class="local-race-reason">${escapeHtml(row.reason)}</span>` : ''}</td>
        <td>${escapeHtml(sportLabel(row.sport))}</td>${competition ? '' : num(fmtKm(row.distance))}${num(fmtClock(row.time))}${competition ? `<td>${lifts.length ? lifts.map(escapeHtml).join('<br>') : '—'}</td>` : num(fmtSpeedFor(row))}${num(hr(row.workout.avgHeartRate))}${num(effort(row.workout.effortScore))}
        <td class="local-race-status-cell"><div class="local-race-status-wrap">${memberStatus(row, i)}</div></td></tr>`);
    });
    view.innerHTML = `<div class="race-event-top"><button type="button" class="btn btn-secondary" data-race-back>‹ All races</button></div>
      <section class="chart-card race-event-hero"><div class="race-event-heading">${FLAG}<div class="race-event-title"><span class="race-event-eyebrow">${escapeHtml(sportLabel(event.sport))} · ${escapeHtml(longDate.format(event.date))}</span><h3>${escapeHtml(event.name)}</h3>
        <span class="race-event-meta">${event.members.length} workout${event.members.length === 1 ? '' : 's'} · ${event.status === 'confirmed' ? 'Confirmed' : 'Suggested'}</span>
        ${event.combined.length ? `<span class="race-event-meta race-event-combined">Also recorded as one activity, not counted twice: ${event.combined.map(row => `<button type="button" class="local-race-open" data-race-open-combined="${event.combined.indexOf(row)}">${escapeHtml(raceTitle(row.workout) || 'Workout')}</button>`).join(', ')}</span>` : ''}</div><div class="race-event-actions">${actions}</div></div>
        <div class="stats-grid race-event-stats">${tiles.map(([label, value, sub], i) => `<div class="stat-card${i ? '' : ' accent'}"><div class="label">${escapeHtml(label)}</div><div class="value">${escapeHtml(value)}</div><div class="sub">${escapeHtml(sub)}</div></div>`).join('')}</div>
        ${event.members.length > 1 ? `<div class="race-tl" role="group" aria-label="Event timeline">${parts.join('')}</div>` : ''}</section>
      <section class="chart-card race-event-course" hidden><div class="chart-hdr"><h3>Course</h3></div><p class="chart-subtitle">Drawn from your own GPS recordings on this computer. A Strava leg gets its full route once you open it; a Garmin recording is read once from its original file.</p><div class="race-event-map"></div><div class="race-event-legend"></div><p class="wd-route-tip" aria-live="polite"></p></section>
      <section class="chart-card"><div class="chart-hdr"><h3>Workouts in this ${noun}</h3></div><div class="ex-table-wrap"><table class="ex-table local-race-table"><thead><tr><th scope="col" class="num">#</th><th scope="col">Start</th><th scope="col">Workout</th><th scope="col">Sport</th>${competition ? '' : '<th scope="col" class="num">Distance</th>'}<th scope="col" class="num">Time</th><th scope="col"${competition ? '' : ' class="num"'}>${competition ? 'Top lifts' : 'Pace / speed'}</th><th scope="col" class="num">Avg HR</th><th scope="col" class="num">Effort</th><th scope="col">Status</th></tr></thead><tbody>${rows.join('')}</tbody></table></div></section>`;
    drawCourse(view, event);
  }

  // Each leg's GPS: its own saved recording first, then any Garmin recording of the event
  // (the multisport activity around the legs, or the leg's own Garmin copy) cut to the leg's
  // start and end. A Garmin route is read from Garmin's original file once, then kept locally.
  const usable = points => Array.isArray(points) && points.filter(Boolean).length > 1 ? points : null;
  const legWindow = row => {
    const start = row.date.getTime() / 1000, w = row.workout;
    const elapsed = [w?.stravaData?.elapsed_time, w?.elapsedTime, row.time].find(positive) || 0;
    return [start - 1, start + elapsed + 1];
  };
  function sliceTimed(timed, row) {
    const [from, to] = legWindow(row), time = timed?.time?.data || [], points = timed?.latlng?.data || [];
    const picked = [];
    for (let i = 0; i < time.length; i++) if (time[i] >= from && time[i] <= to && points[i]) picked.push(points[i]);
    return usable(picked);
  }

  async function drawCourse(view, event) {
    const token = ++mapToken;
    const route = window.BarbellisticsWorkoutRoute, activity = window.BarbellisticsWorkoutActivity;
    if (!route || !activity?.savedRoute) return;
    const stale = () => token !== mapToken || !view.isConnected;
    const legs = event.members.map(row => ({ row, points: null, color: route.trackColor(typeOf(row.workout)), label: event.multisport ? legName(row) : raceTitle(row.workout) }));
    await Promise.all(legs.map(async leg => {
      leg.points = usable(await activity.savedRoute(leg.row.workout).catch(error => { console.warn('Could not read a saved route:', error.message); return null; }));
    }));
    const garmin = [...new Set([...event.combined, ...event.members].map(row => row.workout).filter(w => /^\d{1,20}$/.test(String(w?.garminId ?? ''))))];
    const state = { legs, note: '' };
    const missing = () => legs.filter(leg => !leg.points);
    const fill = async fetch => {
      for (const w of garmin) {
        if (!missing().length || stale()) return;
        try {
          const timed = await activity.garminRoute?.(w, { fetch });
          if (timed) for (const leg of missing()) leg.points = sliceTimed(timed, leg.row);
        } catch (error) {
          if (error.name === 'AbortError') return;
          console.warn('Could not load the Garmin route:', error.message);
          state.note = `Garmin route not loaded: ${error.message}`;
        }
      }
    };
    await fill(false);
    if (stale()) return;
    const card = view.querySelector('.race-event-course');
    if (!card) return;
    const canvas = card.querySelector('.race-event-map'), tip = card.querySelector('.wd-route-tip');
    const show = () => {
      if (stale() || !legs.some(leg => leg.points)) return;
      if (drawEventMap(route, state, event, canvas, tip)) card.hidden = false;
    };
    const download = garmin.length && missing().length && activity.garminRoute;
    if (download) state.note = 'Loading the route from your Garmin recording…';
    show();
    if (download) {
      await fill(true);
      if (stale()) return;
      if (state.note.startsWith('Loading')) state.note = '';
      show();
    }
    const stopListening = route.onStreetMap(() => { if (!canvas.isConnected) { stopListening(); return; } show(); });
  }

  function drawEventMap(route, state, event, canvas, tip) {
    const tracks = state.legs.filter(leg => leg.points);
    const map = route.svg(tracks, { width: 760, height: 400, label: `Course map of ${event.name}` });
    if (!map) return null;
    const card = canvas.closest('.race-event-course');
    canvas.innerHTML = map.html;
    // Every leg is listed; a leg without GPS says so instead of silently disappearing.
    card.querySelector('.race-event-legend').innerHTML = state.legs.map(leg => leg.points
      ? `<span><i style="background:${leg.color}"></i>${escapeHtml(leg.label)}</span>`
      : `<span class="is-missing"><i style="border-color:${leg.color}"></i>${escapeHtml(leg.label)} · no GPS</span>`).join('')
      + (state.note ? `<span class="race-event-legend-note" role="status">${escapeHtml(state.note)}</span>` : '');
    const svg = canvas.querySelector('svg'), cursor = svg.querySelector('.route-cursor');
    svg.addEventListener('pointermove', e => {
      const matrix = svg.getScreenCTM();
      if (!matrix) return;
      const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
      const near = route.nearest(map.kept, point.x, point.y);
      if (!near || near.distance > 28) { cursor.hidden = true; tip.textContent = ''; return; }
      cursor.setAttribute('cx', near.x.toFixed(1)); cursor.setAttribute('cy', near.y.toFixed(1)); cursor.hidden = false;
      tip.textContent = `${tracks[near.track].label} · ${raceTitle(tracks[near.track].row.workout)}`;
    });
    svg.addEventListener('pointerleave', () => { cursor.hidden = true; tip.textContent = ''; });
    return map;
  }

  function openEvent(id) {
    openEventId = id;
    render();
    document.scrollingElement.scrollTop = 0;
  }

  // What the open workout is, race-wise: its own mark/suggestion and the event it belongs to.
  function raceInfo(w) {
    const state = stateOf(w, currentMarks());
    const event = state.status === 'dismissed' ? null : collectAll().events.find(e => [...e.members, ...e.combined].some(row => row.workout === w));
    const member = event && [...event.members, ...event.combined].find(row => row.workout === w);
    const kind = event ? (event.kind === 'race' ? 'race' : 'competition') : kindLabel(w);
    return { state, event, member, kind, Kind: kind[0].toUpperCase() + kind.slice(1) };
  }

  // Slim banner at the top of the workout view, only when there is something to decide or an
  // event to open. Plain workouts get nothing here: the header toggle marks them.
  function raceBanner(w) {
    if (!w) return '';
    const { state, event, member, kind, Kind } = raceInfo(w);
    const action = (value, label, primary = false) => `<button type="button" class="btn ${primary ? 'btn-primary' : 'btn-secondary'}" data-race-action="${value}">${escapeHtml(label)}</button>`;
    const multi = event && event.members.length > 1;
    const viewEvent = multi ? action('event', 'View event') : '';
    let title, sub = '', actions, status;
    if (member?.combined) {
      status = event.status; title = `${Kind} · ${event.name}`; sub = `Recorded as one activity around the event's ${event.members.length} workouts, which are counted instead.`;
      actions = action('event', 'View event');
    } else if (member?.joined && member.status === 'suggested') {
      status = 'suggested'; title = `Part of ${event.name}?`; sub = `Same day as this ${kind}. Add it to the event or leave it out.`;
      actions = action('race', 'Add to event', true) + action('not_race', 'Not part of it') + viewEvent;
    } else if (state.status === 'suggested') {
      status = 'suggested'; title = `Looks like a ${kind}`; sub = state.suggestion.reason;
      actions = action('race', `Confirm ${kind}`, true) + action('not_race', `Not a ${kind}`) + viewEvent;
    } else if (state.status === 'confirmed' && multi) {
      const position = event.members.indexOf(member) + 1;
      status = 'confirmed'; title = `${Kind} · ${event.name}`; sub = `Workout ${position} of ${event.members.length}`;
      actions = viewEvent;
    } else return '';
    return `<div class="wd-race-banner is-${status}" id="local-race-panel" role="region" aria-label="${escapeHtml(Kind)}" data-race-event-id="${escapeHtml(event?.id || '')}">${FLAG}<div class="wd-race-text"><strong>${escapeHtml(title)}</strong>${sub ? `<span>${escapeHtml(sub)}</span>` : ''}</div><div class="wd-race-actions">${actions}</div></div>`;
  }

  // Header toggle next to Edit / Repeat: pressed when the workout is a confirmed race.
  function syncRaceToggle(w) {
    let toggle = document.getElementById('local-race-toggle');
    if (!toggle) {
      const anchor = document.getElementById('local-detail-actions') || document.getElementById('wd-save-btn');
      if (!anchor) return;
      toggle = document.createElement('button');
      toggle.type = 'button'; toggle.id = 'local-race-toggle'; toggle.className = 'local-detail-action local-race-toggle';
      if (anchor.id === 'local-detail-actions') anchor.append(toggle); else anchor.before(toggle);
    }
    if (!w || !recordKeys(w).length) { toggle.hidden = true; return; }
    const { state, kind, Kind } = raceInfo(w);
    const on = state.status === 'confirmed';
    toggle.hidden = false;
    toggle.disabled = false;
    toggle.classList.toggle('is-on', on);
    toggle.setAttribute('aria-pressed', String(on));
    toggle.setAttribute('aria-label', Kind);
    toggle.title = on ? `Marked as a ${kind}. Click to remove the mark.` : `Mark this workout as a ${kind}`;
    toggle.dataset.raceAction = on ? (state.suggestion ? 'not_race' : 'clear') : 'race';
    toggle.innerHTML = `${FLAG}<span>${on ? Kind : `Mark ${kind}`}</span>`;
  }

  function mountTab() {
    _validTabs.add('races');
    _tabDirty.races = true;
    const tabButton = document.createElement('button');
    tabButton.className = 'tab'; tabButton.hidden = true;
    tabButton.setAttribute('onclick', "switchTab('races')");
    document.querySelector('.tabs').append(tabButton);
    const tab = document.createElement('section');
    tab.id = 'tab-races'; tab.className = 'tab-content';
    tab.innerHTML = `<div class="local-race-list"><div class="local-load-heading"><div><p>Your official races and competitions across all history. Workouts on the same day are grouped into one event (a triathlon's legs, a competition's WODs). Likely races are suggested from activity names and Strava or Garmin race flags, and only count once you confirm them.</p></div>
      <div class="local-race-filters"><div class="local-load-filter"><label for="local-race-sport">Sport</label><select id="local-race-sport"><option value="all">All sports</option></select></div>
      <div class="local-load-filter"><label for="local-race-show">Show</label><select id="local-race-show"><option value="all">Confirmed and suggested</option><option value="confirmed">Confirmed only</option></select></div></div></div>
      <div class="stats-grid" id="local-race-stats"></div>
      <section class="chart-card local-race-card" id="local-race-bests" hidden><div class="chart-hdr"><h3>Running personal bests</h3></div><p class="chart-subtitle">Fastest confirmed single race at each standard distance, by elapsed time.</p><div class="local-race-best-grid"></div></section>
      <section class="chart-card local-race-card" id="local-race-timed" hidden><div class="chart-hdr"><h3>Timed races</h3></div><div class="ex-table-wrap"><table class="ex-table local-race-table"><thead><tr><th scope="col">Date</th><th scope="col">Event</th><th scope="col">Sport</th><th scope="col" class="num">Distance</th><th scope="col" class="num">Time</th><th scope="col" class="num">Pace / speed</th><th scope="col" class="num">Avg HR</th><th scope="col" class="num">Effort</th><th scope="col">Status</th></tr></thead><tbody></tbody></table></div></section>
      <section class="chart-card local-race-card" id="local-race-comps" hidden><div class="chart-hdr"><h3>Competitions</h3></div><div class="ex-table-wrap"><table class="ex-table local-race-table"><thead><tr><th scope="col">Date</th><th scope="col">Event</th><th scope="col">Type</th><th scope="col" class="num">Time</th><th scope="col">Top lifts</th><th scope="col" class="num">Avg HR</th><th scope="col" class="num">Effort</th><th scope="col">Status</th></tr></thead><tbody></tbody></table></div></section>
      <section class="chart-card local-race-card local-race-empty" id="local-race-empty" hidden><p></p></section></div>
      <div id="local-race-event" class="local-race-event-view"></div>`;
    document.getElementById('tab-workouts').after(tab);
    for (const id of ['local-race-sport', 'local-race-show']) tab.querySelector(`#${id}`).addEventListener('change', render);
    const ui = () => window.BarbellisticsLocalUI;
    const currentEvent = () => collectAll().events.find(e => e.id === openEventId);
    const act = (control, workouts, value, message) => {
      control.disabled = true;
      save(workouts, value).then(() => { render(); _tabDirty.races = false; ui().status(message); })
        .catch(error => { control.disabled = false; ui().showError(error); });
    };
    tab.addEventListener('click', event => {
      const target = event.target;
      const open = target.closest('[data-race-event]');
      if (open) {
        const chosen = shownEvents[Number(open.dataset.raceEvent)];
        if (!chosen) return;
        if (chosen.members.length > 1) { openEvent(chosen.id); return; }
        const singles = shownEvents.filter(e => e.members.length === 1).map(e => e.members[0].workout);
        ui().openEvidence(singles, singles.indexOf(chosen.members[0].workout));
        return;
      }
      if (target.closest('[data-race-back]')) { openEventId = null; render(); return; }
      const best = target.closest('[data-race-best]');
      if (best) {
        const row = collectAll().bests.find(r => r.standard === best.dataset.raceBest);
        if (row) ui().openEvidence([row.workout], 0);
        return;
      }
      const mark = target.closest('[data-race-event-mark]');
      if (mark) {
        const chosen = shownEvents[Number(mark.dataset.raceEventMark)];
        if (chosen) act(mark, eventWorkouts(chosen), mark.dataset.raceValue, mark.dataset.raceValue === 'race' ? `${chosen.name} confirmed.` : 'Suggestion dismissed.');
        return;
      }
      const all = target.closest('[data-race-event-all]');
      if (all) {
        const chosen = currentEvent();
        if (!chosen) return;
        const value = all.dataset.raceEventAll;
        const workouts = value === 'race' ? eventWorkouts(chosen, chosen.members.filter(r => r.status === 'suggested')) : eventWorkouts(chosen);
        if (value === 'not_race') openEventId = null;
        act(all, workouts, value, value === 'race' ? `${chosen.name} confirmed.` : `${chosen.name} removed from your races.`);
        return;
      }
      const member = target.closest('[data-race-member]');
      if (member) {
        const row = currentEvent()?.members[Number(member.dataset.raceMember)];
        if (row) act(member, row.workout, member.dataset.raceValue, member.dataset.raceValue === 'race' ? 'Workout added to the event.' : 'Workout left out of the event.');
        return;
      }
      const openCombined = target.closest('[data-race-open-combined]');
      if (openCombined) {
        const chosen = currentEvent();
        if (chosen) ui().openEvidence(chosen.combined.map(r => r.workout), Number(openCombined.dataset.raceOpenCombined));
        return;
      }
      const openMember = target.closest('[data-race-open-member]');
      if (openMember) {
        const chosen = currentEvent();
        if (chosen) ui().openEvidence(chosen.members.map(r => r.workout), Number(openMember.dataset.raceOpenMember));
      }
    });
  }

  function setup(localBridge) {
    bridge = localBridge;
    mountTab();
    // The page reads all history, so it re-renders whenever the library changes.
    const invalidate = invalidateRenderCache;
    invalidateRenderCache = function (...args) { invalidate.apply(this, args); _tabDirty.races = true; };
    const renderFor = _renderForTab;
    _renderForTab = function (name, fw) { if (name === 'races') { render(); return; } return renderFor.call(this, name, fw); };
    // The banner leads the workout view (before the category & sources panel).
    const sources = window.BarbellisticsWorkoutSources;
    if (sources?.detail) {
      const detail = sources.detail;
      sources.detail = function (workout, index) { return raceBanner(workout) + detail.call(this, workout, index); };
    } else {
      for (const name of ['_buildWDStrava', '_buildWDLifting']) {
        const build = window[name];
        if (typeof build === 'function') window[name] = function (workout, index) { return raceBanner(workout) + build.call(this, workout, index); };
      }
    }
    const openDetail = openWorkoutDetail;
    openWorkoutDetail = function (index, opts) {
      const result = openDetail.call(this, index, opts);
      syncRaceToggle(_wlFiltered[_wdCurrentIdx]);
      return result;
    };
    document.addEventListener('click', async event => {
      const buttonEl = event.target.closest('#local-race-panel [data-race-action], #local-race-toggle');
      if (!buttonEl) return;
      const workout = _wlFiltered[_wdCurrentIdx];
      if (!workout) return;
      const value = buttonEl.dataset.raceAction;
      if (value === 'event') {
        const id = buttonEl.closest('#local-race-panel').dataset.raceEventId;
        closeWorkoutDetail();
        switchTab('races');
        openEvent(id);
        return;
      }
      buttonEl.disabled = true;
      try {
        await save(workout, value === 'clear' ? null : value);
        const overlay = document.getElementById('wd-overlay');
        const scrollTop = overlay ? overlay.scrollTop : 0;
        openWorkoutDetail(_wdCurrentIdx, { skipHashUpdate: true });
        if (overlay) overlay.scrollTop = scrollTop;
        if (document.body.dataset.activeTab === 'races') { render(); _tabDirty.races = false; }
        window.BarbellisticsLocalUI.status(value === 'race' ? 'Saved as part of your races.' : value === 'not_race' ? 'Left out of your races.' : 'Race mark removed.');
      } catch (error) { buttonEl.disabled = false; window.BarbellisticsLocalUI.showError(error); }
    });
  }
  function load(saved) { marks = saved?.race_annotations || {}; _tabDirty.races = true; }
  function resetDemo() { demoMarks = {}; _tabDirty.races = true; }
  Object.assign(api, { setup, load, resetDemo, render, openEvent });
})();
