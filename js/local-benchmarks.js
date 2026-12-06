// CrossFit benchmark and HYROX reference data plus pure helpers (desktop only).
// No DOM, storage or network I/O, so the tests run it directly in Node.
// Prescriptions follow CrossFit's official documents; see docs/local-sports.md for sources.
(() => {
  // [id, name, group, scoreType, prescription, options]
  // scoreType: time (lower wins) | rounds (rounds + reps, higher wins) | reps | load (kg, higher wins)
  // options.distinct: the name is unusual enough to match a title without CrossFit context.
  // options.vest: the Rx version is done with a weight vest.
  const D = { distinct: true };
  const GIRLS = [
    ['angie', 'Angie', 'time', 'For time: 100 pull-ups, 100 push-ups, 100 sit-ups, 100 air squats.'],
    ['barbara', 'Barbara', 'time', '5 rounds, each for time: 20 pull-ups, 30 push-ups, 40 sit-ups, 50 air squats. Rest 3 min between rounds.'],
    ['chelsea', 'Chelsea', 'rounds', 'Every minute on the minute for 30 min: 5 pull-ups, 10 push-ups, 15 air squats. Score: rounds completed.'],
    ['diane', 'Diane', 'time', '21-15-9 reps for time: deadlift 225/155 lb, handstand push-ups.'],
    ['elizabeth', 'Elizabeth', 'time', '21-15-9 reps for time: clean 135/95 lb, ring dips.'],
    ['fran', 'Fran', 'time', '21-15-9 reps for time: thruster 95/65 lb, pull-ups.', D],
    ['grace', 'Grace', 'time', 'For time: 30 clean and jerks, 135/95 lb.'],
    ['helen', 'Helen', 'time', '3 rounds for time: 400 m run, 21 kettlebell swings 53/35 lb, 12 pull-ups.'],
    ['isabel', 'Isabel', 'time', 'For time: 30 snatches, 135/95 lb.'],
    ['jackie', 'Jackie', 'time', 'For time: 1,000 m row, 50 thrusters 45/35 lb, 30 pull-ups.'],
    ['karen', 'Karen', 'time', 'For time: 150 wall-ball shots, 20/14 lb.'],
    ['linda', 'Linda', 'time', '10-9-8-7-6-5-4-3-2-1 reps for time: deadlift 1.5 × bodyweight, bench press 1 × bodyweight, clean 0.75 × bodyweight.'],
    ['mary', 'Mary', 'rounds', 'AMRAP in 20 min: 5 handstand push-ups, 10 alternating pistols, 15 pull-ups.'],
    ['nancy', 'Nancy', 'time', '5 rounds for time: 400 m run, 15 overhead squats 95/65 lb.'],
    ['annie', 'Annie', 'time', '50-40-30-20-10 reps for time: double-unders, sit-ups.'],
    ['cindy', 'Cindy', 'rounds', 'AMRAP in 20 min: 5 pull-ups, 10 push-ups, 15 air squats.'],
    ['eva', 'Eva', 'time', '5 rounds for time: 800 m run, 30 kettlebell swings 70/53 lb, 30 pull-ups.'],
    ['kelly', 'Kelly', 'time', '5 rounds for time: 400 m run, 30 box jumps 24/20 in, 30 wall-ball shots 20/14 lb.'],
    ['lynne', 'Lynne', 'reps', '5 rounds for max reps: bodyweight bench press, pull-ups. Score: total reps.'],
    ['nicole', 'Nicole', 'reps', 'AMRAP in 20 min: 400 m run, max pull-ups. Score: total pull-ups.'],
    ['amanda', 'Amanda', 'time', '9-7-5 reps for time: muscle-ups, squat snatch 135/95 lb.'],
    ['gwen', 'Gwen', 'load', '15-12-9 touch-and-go clean and jerks, the same load for every set. Score: load.'],
    ['candy', 'Candy', 'time', '5 rounds for time: 20 pull-ups, 40 push-ups, 60 air squats.'],
    ['maggie', 'Maggie', 'time', '5 rounds for time: 20 handstand push-ups, 40 pull-ups, 60 alternating pistols.'],
    ['hope', 'Hope', 'reps', '3 rounds, 1 min at each station: burpees, power snatch 75 lb, box jump 24 in, thruster 75 lb, chest-to-bar pull-ups. Score: total reps.'],
    ['marguerita', 'Marguerita', 'time', 'For time: 50 reps of 1 burpee, 1 push-up, 1 jumping jack, 1 sit-up and 1 handstand.', D],
    ['grettel', 'Grettel', 'time', '10 rounds for time: 3 clean and jerks 135/95 lb, 3 bar-facing burpees.', D],
    ['ingrid', 'Ingrid', 'time', '10 rounds for time: 3 snatches 135/95 lb, 3 bar-facing burpees.'],
    ['barbara-ann', 'Barbara Ann', 'time', '5 rounds, each for time: 20 handstand push-ups, 30 deadlifts 135/95 lb, 40 sit-ups, 50 double-unders. Rest 3 min between rounds.', D],
    ['lyla', 'Lyla', 'time', '10-9-8-7-6-5-4-3-2-1 reps for time: muscle-ups, bodyweight clean and jerks.'],
    ['ellen', 'Ellen', 'time', '3 rounds for time: 20 burpees, 21 single-dumbbell snatches, 12 dumbbell thrusters, dumbbells 50/35 lb.'],
    ['andi', 'Andi', 'time', 'For time, 65/45 lb: 100 hang power snatches, 100 push presses, 100 sumo deadlift high pulls, 100 front squats.'],
    ['lane', 'Lane', 'reps', '5 rounds for max reps: unbroken hang power snatches at ¾ bodyweight, handstand push-ups.'],
  ];
  const HEROES = [
    ['murph', 'Murph', 'time', 'For time: 1 mile run, 100 pull-ups, 200 push-ups, 300 air squats, 1 mile run. Partition the pull-ups, push-ups and squats as needed. Rx with a 20/14 lb vest.', { distinct: true, vest: true }],
    ['dt', 'DT', 'time', '5 rounds for time: 12 deadlifts, 9 hang power cleans, 6 push jerks, 155/105 lb.'],
    ['nate', 'Nate', 'rounds', 'AMRAP in 20 min: 2 muscle-ups, 4 handstand push-ups, 8 kettlebell swings 70/53 lb.'],
    ['randy', 'Randy', 'time', 'For time: 75 power snatches, 75/55 lb.'],
    ['jt', 'JT', 'time', '21-15-9 reps for time: handstand push-ups, ring dips, push-ups.'],
    ['michael', 'Michael', 'time', '3 rounds for time: 800 m run, 50 back extensions, 50 sit-ups.'],
    ['daniel', 'Daniel', 'time', 'For time: 50 pull-ups, 400 m run, 21 thrusters 95/65 lb, 800 m run, 21 thrusters, 400 m run, 50 pull-ups.'],
    ['josh', 'Josh', 'time', 'For time: 21 overhead squats 95/65 lb, 42 pull-ups, 15 overhead squats, 30 pull-ups, 9 overhead squats, 18 pull-ups.'],
    ['jason', 'Jason', 'time', 'For time: 100 squats, 5 muscle-ups, 75 squats, 10 muscle-ups, 50 squats, 15 muscle-ups, 25 squats, 20 muscle-ups.'],
    ['badger', 'Badger', 'time', '3 rounds for time: 30 squat cleans 95/65 lb, 30 pull-ups, 800 m run.'],
    ['joshie', 'Joshie', 'time', '3 rounds for time: 21 dumbbell snatches right arm 40/25 lb, 21 L pull-ups, 21 dumbbell snatches left arm, 21 L pull-ups.', D],
    ['griff', 'Griff', 'time', 'For time: 800 m run, 400 m run backward, 800 m run, 400 m run backward.'],
    ['ryan', 'Ryan', 'time', '5 rounds for time: 7 muscle-ups, 21 burpees.'],
    ['erin', 'Erin', 'time', '5 rounds for time: 15 dumbbell split cleans 40/30 lb, 21 pull-ups.'],
    ['mr-joshua', 'Mr. Joshua', 'time', '5 rounds for time: 400 m run, 30 GHD sit-ups, 15 deadlifts 250/175 lb.', D],
    ['danny', 'Danny', 'rounds', 'AMRAP in 20 min: 30 box jumps 24/20 in, 20 push presses 115/75 lb, 30 pull-ups.'],
    ['hansen', 'Hansen', 'time', '5 rounds for time: 30 kettlebell swings 70/53 lb, 30 burpees, 30 GHD sit-ups.'],
    ['tommy-v', 'Tommy V', 'time', 'For time: 21 thrusters 115/75 lb, 12 rope climbs (15 ft), 15 thrusters, 9 rope climbs, 9 thrusters, 6 rope climbs.', D],
    ['holbrook', 'Holbrook', 'time', '10 rounds, each for time: 5 thrusters 115/75 lb, 10 pull-ups, 100 m sprint. Rest 1 min between rounds. Score: total time.'],
    ['jerry', 'Jerry', 'time', 'For time: 1 mile run, 2 km row, 1 mile run.'],
    ['luce', 'Luce', 'time', '3 rounds for time: 1 km run, 10 muscle-ups, 100 air squats. Rx with a 20/14 lb vest.', { vest: true }],
    ['wittman', 'Wittman', 'time', '7 rounds for time: 15 kettlebell swings 53/35 lb, 15 power cleans 95/65 lb, 15 box jumps 24/20 in.', D],
    ['mcghee', 'McGhee', 'rounds', 'AMRAP in 30 min: 5 deadlifts 275/185 lb, 13 push-ups, 9 box jumps 24/20 in.', D],
    ['paul', 'Paul', 'time', '5 rounds for time: 50 double-unders, 35 knees-to-elbows, 20 yd overhead walk 185/125 lb.'],
    ['jack', 'Jack', 'rounds', 'AMRAP in 20 min: 10 push presses 115/75 lb, 10 kettlebell swings 53/35 lb, 10 box jumps 24/20 in.'],
    ['roy', 'Roy', 'time', '5 rounds for time: 15 deadlifts 225/155 lb, 20 box jumps 24/20 in, 25 pull-ups.'],
    ['adambrown', 'Adambrown', 'time', '2 rounds for time: 24 deadlifts 295 lb, 24 box jumps, 24 wall-ball shots, 24 bench presses 195/135 lb, 24 box jumps, 24 wall-ball shots, 24 cleans 145/95 lb.', D],
    ['coe', 'Coe', 'time', '10 rounds for time: 10 thrusters 95/65 lb, 10 ring push-ups.'],
    ['severin', 'Severin', 'time', 'For time: 50 strict pull-ups, 100 hand-release push-ups, 5 km run. Rx with a 20/14 lb vest.', { distinct: true, vest: true }],
    ['helton', 'Helton', 'time', '3 rounds for time: 800 m run, 30 dumbbell squat cleans 50/35 lb, 30 burpees.'],
    ['jared', 'Jared', 'time', '4 rounds for time: 800 m run, 40 pull-ups, 70 push-ups.'],
    ['lumberjack-20', 'Lumberjack 20', 'time', 'For time, with a 400 m run after each movement: 20 deadlifts 275/185 lb, 20 kettlebell swings 70/53 lb, 20 overhead squats 115/75 lb, 20 burpees, 20 chest-to-bar pull-ups, 20 box jumps 24/20 in, 20 dumbbell squat cleans 45/30 lb.', D],
    ['the-seven', 'The Seven', 'time', '7 rounds for time of 7 each: handstand push-ups, thrusters 135/95 lb, knees-to-elbows, deadlifts 245/165 lb, burpees, kettlebell swings 70/53 lb, pull-ups.'],
    ['glen', 'Glen', 'time', 'For time: 30 clean and jerks 135/95 lb, 1 mile run, 10 rope climbs (15 ft), 1 mile run, 100 burpees.'],
    ['bulger', 'Bulger', 'time', '10 rounds for time: 150 m run, 7 chest-to-bar pull-ups, 7 front squats 135/95 lb, 7 handstand push-ups.', D],
    ['klepto', 'Klepto', 'time', '4 rounds for time: 27 box jumps 24/20 in, 20 burpees, 11 squat cleans 145/95 lb.', D],
    ['del', 'Del', 'time', 'For time: 25 burpees, 400 m run with a 20/14 lb medicine ball, 25 weighted pull-ups (20/15 lb dumbbell), 400 m run, 25 handstand push-ups, 400 m run, 25 chest-to-bar pull-ups, 400 m run, 25 burpees.'],
    ['whitten', 'Whitten', 'time', '5 rounds for time: 22 kettlebell swings, 22 box jumps, 400 m run, 22 burpees, 22 wall-ball shots.'],
    ['zimmerman', 'Zimmerman', 'rounds', 'AMRAP in 25 min: 11 chest-to-bar pull-ups, 2 deadlifts 315/205 lb, 10 handstand push-ups.', D],
    ['abbate', 'Abbate', 'time', 'For time: 1 mile run, 21 clean and jerks 155/105 lb, 800 m run, 21 clean and jerks, 1 mile run.', D],
    ['ricky', 'Ricky', 'rounds', 'AMRAP in 20 min: 10 pull-ups, 5 dumbbell deadlifts 75/50 lb, 8 push presses 135/95 lb.'],
    ['bradshaw', 'Bradshaw', 'time', '10 rounds for time: 3 handstand push-ups, 6 deadlifts 225/155 lb, 12 pull-ups, 24 double-unders.', D],
    ['small', 'Small', 'time', '3 rounds for time: 1,000 m row, 50 burpees, 50 box jumps 24/20 in, 800 m run.'],
    ['chad1000x', 'CHAD1000x', 'time', 'For time: 1,000 box step-ups, 20 in box, wearing a 45/35 lb ruck.', D],
  ];
  const entry = group => ([id, name, scoreType, prescription, options = {}]) =>
    Object.freeze({ id, name, group, scoreType, prescription, distinct: !!options.distinct, vest: !!options.vest });
  const CATALOG = Object.freeze([...GIRLS.map(entry('girl')), ...HEROES.map(entry('hero'))]);
  const BY_ID = new Map(CATALOG.map(b => [b.id, b]));

  // Published level bands (WODprep; one scale for everyone). Times in seconds, rounds in full rounds.
  // Only Rx attempts are rated. Missing levels are not invented.
  const TIERS = {
    fran: { elite: 180, advanced: 360, intermediate: 420, beginner: 540 },
    grace: { elite: 120, advanced: 240, intermediate: 300, beginner: 420 },
    helen: { elite: 480, advanced: 600, intermediate: 840, beginner: 1020 },
    diane: { elite: 240, advanced: 360, intermediate: 540 },
    karen: { elite: 300, advanced: 420, intermediate: 660, beginner: 900 },
    jackie: { elite: 360, advanced: 420, intermediate: 600, beginner: 720 },
    nancy: { elite: 540, advanced: 720, intermediate: 960, beginner: 1200 },
    cindy: { elite: 24, advanced: 19, intermediate: 13, beginner: 11 },
    mary: { elite: 17, advanced: 13, intermediate: 9 },
  };
  const LEVELS = ['elite', 'advanced', 'intermediate', 'beginner'];
  const LEVEL_NAMES = { elite: 'Elite', advanced: 'Advanced', intermediate: 'Intermediate', beginner: 'Beginner' };

  const DIVISIONS = Object.freeze([
    ['open_men', 'Open · Men'], ['open_women', 'Open · Women'], ['pro_men', 'Pro · Men'], ['pro_women', 'Pro · Women'],
    ['doubles_men', 'Doubles · Men'], ['doubles_women', 'Doubles · Women'], ['doubles_mixed', 'Doubles · Mixed'], ['relay', 'Relay'],
  ]);
  const DIVISION_NAMES = Object.fromEntries(DIVISIONS);
  // Median finish times from about 700,000 results (Boxlife Magazine analysis).
  const HYROX_MEDIANS = { open_men: 5276, open_women: 5780, pro_men: 4854, pro_women: 5213, doubles_men: 4573, doubles_women: 5293, doubles_mixed: 4985 };
  // Open-division levels (Rox Lyfe). Upper bound of each band in seconds; slower is "Finisher".
  const HYROX_TIERS = {
    open_men: [['Elite', 3600], ['Competitive', 4500], ['Intermediate', 5400]],
    open_women: [['Elite', 4200], ['Competitive', 5100], ['Intermediate', 6000]],
  };

  // Open-division finish times by age group and sex: fastest 10% cut, typical time and slowest
  // 10% cut, with the number of finishers. RoxHype's analysis of 277,545 Open finishes in the
  // 2025/26 season; its "typical" times match Kracey's published medians for the same season.
  const AGE_BANDS = ['16–24', '25–29', '30–34', '35–39', '40–44', '45–49', '50–54', '55–59', '60–64', '65–69', '70–74', '75–79'];
  const HYROX_AGE_RAW = {
    men: [['1:08:33', '1:26:01', '1:55:40', 16946], ['1:08:26', '1:25:19', '1:55:14', 32960], ['1:09:00', '1:25:50', '1:55:19', 41242],
      ['1:10:29', '1:27:23', '1:56:11', 35217], ['1:12:13', '1:29:17', '1:58:11', 23897], ['1:13:54', '1:31:06', '2:00:32', 13543],
      ['1:16:38', '1:34:28', '2:04:13', 7268], ['1:19:54', '1:38:35', '2:08:38', 3643], ['1:21:06', '1:40:52', '2:15:09', 1793],
      ['1:26:20', '1:50:36', '2:28:06', 556], ['1:36:02', '1:59:24', '2:40:54', 129], [null, '2:19:12', null, 16]],
    women: [['1:17:48', '1:35:55', '2:06:08', 13597], ['1:17:07', '1:34:26', '2:04:17', 22300], ['1:17:13', '1:34:55', '2:06:22', 21762],
      ['1:18:06', '1:36:08', '2:06:58', 17342], ['1:18:59', '1:36:53', '2:07:46', 11950], ['1:20:04', '1:38:29', '2:12:27', 7105],
      ['1:22:00', '1:40:30', '2:13:21', 3590], ['1:25:40', '1:45:26', '2:21:57', 1589], ['1:23:08', '1:45:47', '2:17:08', 763],
      ['1:34:54', '1:57:23', '2:37:14', 193], ['1:36:43', '2:10:30', '2:46:34', 55], [null, '2:17:48', null, 6]],
  };
  const hms = text => text ? text.split(':').reduce((total, part) => total * 60 + Number(part), 0) : null;
  const HYROX_AGE = Object.freeze(Object.fromEntries(Object.entries(HYROX_AGE_RAW).map(([sex, rows]) =>
    [sex, Object.freeze(rows.map(([top10, typical, slowest10, finishers], i) => Object.freeze({ band: AGE_BANDS[i], top10: hms(top10), typical: hms(typical), slowest10: hms(slowest10), finishers })))])));
  const hyroxAgeBand = age => {
    const years = Number(age);
    if (!Number.isFinite(years) || years < 16 || years > 120) return null;
    return years < 25 ? AGE_BANDS[0] : AGE_BANDS[Math.min(AGE_BANDS.length - 1, Math.floor((years - 20) / 5))];
  };
  const sexOfDivision = division => division === 'open_men' ? 'men' : division === 'open_women' ? 'women' : null;
  // The age-group row for an Open race (the division gives the sex), or null.
  function hyroxAgeReference(division, age) {
    const sex = sexOfDivision(division), band = hyroxAgeBand(age);
    if (!sex || !band) return null;
    return { sex, ...HYROX_AGE[sex].find(row => row.band === band) };
  }
  function hyroxPosition(seconds, ref) {
    if (!ref || !(seconds > 0) || !ref.typical) return null;
    if (ref.top10 && seconds <= ref.top10) return 'Top 10%';
    if (seconds <= ref.typical) return 'Faster than typical';
    if (!ref.slowest10 || seconds < ref.slowest10) return 'Slower than typical';
    return 'Slowest 10%';
  }

  // ── Scores ──────────────────────────────────────────────────────
  const int = value => Number.isInteger(value) && value >= 0;
  function validScore(scoreType, score) {
    if (!score || typeof score !== 'object') return false;
    if (scoreType === 'time') return int(score.seconds) && score.seconds > 0 && score.seconds <= 86400;
    if (scoreType === 'rounds') return int(score.rounds) && int(score.reps) && score.rounds <= 1000 && score.reps <= 10000 && score.rounds + score.reps > 0;
    if (scoreType === 'reps') return int(score.reps) && score.reps > 0 && score.reps <= 100000;
    if (scoreType === 'load') return typeof score.value === 'number' && Number.isFinite(score.value) && score.value > 0
      && ['kg', 'lb'].includes(score.unit) && (score.unit === 'kg' ? score.value : score.value / 2.20462) <= 1000;
    return false;
  }
  // Positive when a is better than b.
  function compare(scoreType, a, b) {
    if (scoreType === 'time') return b.seconds - a.seconds;
    if (scoreType === 'rounds') return (a.rounds - b.rounds) || (a.reps - b.reps);
    if (scoreType === 'reps') return a.reps - b.reps;
    if (scoreType === 'load') return kgOf(a) - kgOf(b);
    return 0;
  }
  function clock(seconds) {
    const s = Math.round(seconds), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), r = s % 60;
    const pad = n => String(n).padStart(2, '0');
    return h ? `${h}:${pad(m)}:${pad(r)}` : `${m}:${pad(r)}`;
  }
  // Loads keep the value and unit as entered; they are only converted for display and comparison.
  const kgOf = score => score.unit === 'lb' ? score.value / 2.20462 : score.value;
  const kgToUnit = (kg, unit) => unit === 'lb' ? kg * 2.20462 : kg;
  const loadIn = (score, unit) => score.unit === unit ? score.value : kgToUnit(kgOf(score), unit);
  const roundLoad = value => Math.round(value * 10) / 10;
  function formatScore(scoreType, score, unit = 'kg') {
    if (!validScore(scoreType, score)) return '—';
    if (scoreType === 'time') return clock(score.seconds);
    if (scoreType === 'rounds') return score.reps ? `${score.rounds} + ${score.reps}` : `${score.rounds} rounds`;
    if (scoreType === 'reps') return `${score.reps} reps`;
    return `${roundLoad(loadIn(score, unit))} ${unit}`;
  }
  // The difference between two equivalent scores, phrased so "better" reads naturally.
  function formatChange(scoreType, current, previous, unit = 'kg') {
    const diff = compare(scoreType, current, previous);
    if (!diff) return { better: false, worse: false, text: 'Same as before' };
    const better = diff > 0;
    let amount;
    if (scoreType === 'time') amount = clock(Math.abs(current.seconds - previous.seconds));
    else if (scoreType === 'rounds') {
      const roundDiff = current.rounds - previous.rounds, repDiff = current.reps - previous.reps;
      amount = roundDiff ? `${Math.abs(roundDiff)} round${Math.abs(roundDiff) === 1 ? '' : 's'}` : `${Math.abs(repDiff)} rep${Math.abs(repDiff) === 1 ? '' : 's'}`;
    }
    else if (scoreType === 'reps') amount = `${Math.abs(current.reps - previous.reps)} reps`;
    else amount = `${roundLoad(Math.abs(loadIn(current, unit) - loadIn(previous, unit)))} ${unit}`;
    const word = scoreType === 'time' ? (better ? 'faster' : 'slower') : (better ? 'more' : 'less');
    return { better, worse: !better, text: `${amount} ${word}` };
  }
  function level(benchmarkId, score) {
    const tiers = TIERS[benchmarkId];
    const benchmark = BY_ID.get(benchmarkId);
    if (!tiers || !benchmark || !validScore(benchmark.scoreType, score)) return null;
    for (const name of LEVELS) {
      if (tiers[name] == null) continue;
      const ok = benchmark.scoreType === 'time'
        ? (name === 'elite' ? score.seconds < tiers[name] : score.seconds <= tiers[name])
        : score.rounds >= tiers[name];
      if (ok) return name;
    }
    return null;
  }
  function hyroxLevel(division, seconds) {
    const bands = HYROX_TIERS[division];
    if (!bands || !(seconds > 0)) return null;
    for (const [name, limit] of bands) if (name === 'Elite' ? seconds < limit : seconds <= limit) return name;
    return 'Finisher';
  }

  // Equivalent attempts share the same standard: Rx vs scaled, and the vest where it is prescribed.
  const standardKey = (benchmark, result) => `${result.rx}|${benchmark?.vest ? (result.vest ? 'vest' : 'novest') : '-'}`;
  function standardLabel(benchmark, result) {
    const parts = [result.rx === 'rx' ? 'Rx' : 'Scaled'];
    if (benchmark?.vest) parts.push(result.vest ? 'vest' : 'no vest');
    return parts.join(' · ');
  }

  // Summary per benchmark: attempts newest first, best per standard, change vs the previous equivalent attempt.
  function summarize(results) {
    const byWorkout = new Map();
    for (const result of results || []) {
      if (result.kind !== 'crossfit') continue;
      const benchmark = BY_ID.get(result.workout);
      if (!benchmark || !validScore(benchmark.scoreType, result.score)) continue;
      if (!byWorkout.has(benchmark.id)) byWorkout.set(benchmark.id, []);
      byWorkout.get(benchmark.id).push(result);
    }
    const summaries = new Map();
    for (const [id, attempts] of byWorkout) {
      const benchmark = BY_ID.get(id);
      attempts.sort((a, b) => b.date.localeCompare(a.date) || String(b.id).localeCompare(String(a.id)));
      const bestByStandard = new Map();
      for (const attempt of [...attempts].reverse()) {
        const key = standardKey(benchmark, attempt);
        const best = bestByStandard.get(key);
        // Ties keep the first achievement.
        if (!best || compare(benchmark.scoreType, attempt.score, best.score) > 0) bestByStandard.set(key, attempt);
      }
      // Headline best: Rx (with vest where prescribed) first, then other standards.
      const rank = attempt => attempt.rx === 'rx' ? (benchmark.vest && !attempt.vest ? 1 : 0) : 2;
      const best = [...bestByStandard.values()].sort((a, b) => rank(a) - rank(b) || compare(benchmark.scoreType, b.score, a.score))[0];
      const last = attempts[0];
      const previous = attempts.slice(1).find(a => standardKey(benchmark, a) === standardKey(benchmark, last));
      summaries.set(id, { benchmark, attempts, best, last, previous, bestByStandard,
        isPR: attempts.length > 1 && bestByStandard.get(standardKey(benchmark, last)) === last && !!previous,
        level: best.rx === 'rx' && (!benchmark.vest || best.vest) ? level(id, best.score) : null });
    }
    return summaries;
  }

  // ── Loads in the athlete's unit ─────────────────────────────────
  const lbToKg = lb => Math.round(lb / 2.20462 * 2) / 2; // Nearest 0.5 kg, like gym plates.
  function prescriptionIn(text, unit) {
    if (unit !== 'kg') return text;
    return text.replace(/(\d+(?:\.\d+)?)(?:\/(\d+(?:\.\d+)?))? lb\b/g, (_, men, women) =>
      women ? `${lbToKg(Number(men))}/${lbToKg(Number(women))} kg` : `${lbToKg(Number(men))} kg`);
  }

  // ── Reading session titles ──────────────────────────────────────
  const escapeRegExp = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const MAX_TITLE = 200; // Titles come from other apps; only the start is read.
  const fold = text => String(text || '').slice(0, MAX_TITLE).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  // Times of day ("@6:30", "6:30 pm") are never scores.
  const withoutClockTimes = text => text.replace(/@\s*\d{1,2}[:h]\d{2}|\b\d{1,2}[:h]\d{2}\s*(?:am|pm|a\.m\.|p\.m\.)(?![a-z])/g, ' ');
  // Longest names first so "Barbara Ann" wins over "Barbara".
  const PATTERNS = [...CATALOG].sort((a, b) => b.name.length - a.name.length).map(b => {
    const words = fold(b.name).replace(/\./g, '').split(/[\s-]+/).map(escapeRegExp).join('[\\s.-]*');
    return [b, new RegExp(`(^|[^a-z0-9])${words}(?![a-z0-9])`)];
  });
  const CONTEXT = /\b(wod|benchmark|hero|crossfit|cross fit|rx|for time|amrap|metcon|emom)\b/;
  const VARIANT = /\b(half|mini|partner|team|modified|baby|demi|moitie|relay)\b|1\/2|½/;

  // Most benchmark names are also first names ("HIIT with Josh"), so they need a CrossFit word
  // in the title, or a HIIT session whose title also holds a score. Distinct names match alone.
  function findBenchmark(title, workoutType) {
    const text = fold(title);
    if (!text || VARIANT.test(text)) return null;
    // The first benchmark named in the title wins; at the same position, the longer name ("Barbara Ann").
    let first = null;
    for (const [benchmark, pattern] of PATTERNS) {
      const match = pattern.exec(text);
      if (!match) continue;
      const at = match.index + match[1].length;
      if (!first || at < first.at) first = { benchmark, at };
    }
    if (!first) return null;
    const { benchmark } = first;
    if (benchmark.distinct || CONTEXT.test(text)) return benchmark;
    return workoutType === 'hiit' && parseScore(title, benchmark.scoreType) ? benchmark : null;
  }

  // A time written in a title. kind 'hyrox' reads "1:03" as hours:minutes.
  function parseTime(title, kind = 'crossfit') {
    const text = withoutClockTimes(fold(title));
    let m = text.match(/(?:^|[^\d:])(\d{1,2}):(\d{2}):(\d{2})(?![\d:])/);
    if (m && +m[2] < 60 && +m[3] < 60) return +m[1] * 3600 + +m[2] * 60 + +m[3];
    m = text.match(/(?:^|[^\d])(\d{1,2})\s*h\s*(\d{2})(?:\s*m(?:in)?)?(?![\d])/);
    if (m && +m[2] < 60) return +m[1] * 3600 + +m[2] * 60;
    m = text.match(/(?:^|[^\d:])(\d{1,3}):(\d{2})(?![\d:])/);
    if (m && +m[2] < 60) return kind === 'hyrox' && +m[1] <= 4 ? +m[1] * 3600 + +m[2] * 60 : +m[1] * 60 + +m[2];
    m = text.match(/(?:^|[^\d])(\d{1,3})\s*(?:min(?:ute)?s?|mn|m|')\s*(\d{1,2})\s*(?:s|sec(?:ond)?s?|''|")?(?![a-z\d])/);
    if (m && +m[2] < 60) return +m[1] * 60 + +m[2];
    m = text.match(/(?:^|[^\d])(\d{1,3})\s*(?:min(?:ute)?s?|mn)(?![a-z])/);
    if (m) return +m[1] * 60;
    return null;
  }
  function parseRounds(title) {
    const text = withoutClockTimes(fold(title));
    let m = text.match(/(?:^|[^\d])(\d{1,3})\s*(?:rounds?|rds?|tours?)\s*(?:\+\s*(\d{1,3})(?:\s*reps?)?)?(?![a-z\d])/);
    if (m) return { rounds: +m[1], reps: m[2] ? +m[2] : 0 };
    m = text.match(/(?:^|[^\d])(\d{1,3})\s*\+\s*(\d{1,3})(?![\d])/);
    if (m) return { rounds: +m[1], reps: +m[2] };
    return null;
  }
  function parseScore(title, scoreType) {
    if (scoreType === 'time') {
      const seconds = parseTime(title);
      // A benchmark takes at least a minute (elite Grace is about 1:04) and at most a few hours.
      return seconds && seconds >= 60 && seconds <= 3 * 3600 ? { seconds } : null;
    }
    if (scoreType === 'rounds') return parseRounds(title);
    return null;
  }

  const HYROX = /\bhyrox\b/;
  const NOT_A_RACE = /\b(simulation|simu|sim|training|entrainement|practice|prep|class|cours|workout|session|style|inspired|post|pre|after|before|apres|avant|recovery|recup)\b/;
  function hyroxDivision(title, fallback) {
    const text = fold(title);
    const sex = /\b(women|woman|femmes?|female|ladies)\b/.test(text) ? 'women' : /\b(men|man|hommes?|male)\b/.test(text) ? 'men' : null;
    if (/\b(relay|relais)\b/.test(text)) return 'relay';
    if (/\bdoubles?\b/.test(text)) {
      if (/\b(mixed|mixte|mix)\b/.test(text)) return 'doubles_mixed';
      if (sex) return `doubles_${sex}`;
      return fallback?.startsWith('doubles_') ? fallback : null;
    }
    const fallbackSex = fallback?.match(/_(men|women)$/)?.[1] || null;
    if (/\bpro\b/.test(text)) return (sex || fallbackSex) ? `pro_${sex || fallbackSex}` : null;
    if (sex) return `open_${sex}`;
    return fallback && DIVISION_NAMES[fallback] ? fallback : null;
  }
  function findHyroxRace(title, fallbackDivision) {
    const text = fold(title);
    if (!HYROX.test(text) || NOT_A_RACE.test(text)) return null;
    const seconds = parseTime(title, 'hyrox');
    return { division: hyroxDivision(title, fallbackDivision), score: seconds && seconds >= 1800 && seconds <= 5 * 3600 ? { seconds } : null };
  }

  const recordKeys = workout => [...new Set([...(workout?._records || []).map(r => r.key), workout?._recordKey].filter(Boolean))];
  const titleOf = workout => String(workout?.name || workout?.dayName || workout?.title || workout?.stravaData?.name || '').trim();
  // The session's own name plus every merged recording's title (Strava's title can hold the score Garmin's lacks).
  const titlesOf = workout => [...new Set([titleOf(workout), ...(workout?._records || []).map(r => String(r.title || '').trim())].filter(Boolean))];
  function calendarDate(date) {
    const d = new Date(date);
    if (!Number.isFinite(+d)) return null;
    return new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }

  // Dismissals are per session and per thing found, so another benchmark in the same title can still be offered.
  const dismissKey = (session, kind, workoutId) => `${session}#${kind === 'hyrox' ? 'hyrox' : workoutId}`;
  // What a session's titles say: a HYROX race, or a benchmark with its score, vest and Rx.
  function readTitles(workout, fallbackDivision = null) {
    for (const title of titlesOf(workout)) {
      const race = findHyroxRace(title, fallbackDivision);
      if (race) return { kind: 'hyrox', title, division: race.division, score: race.score };
      const benchmark = findBenchmark(title, workout.workoutType);
      if (benchmark) {
        const text = fold(title);
        return { kind: 'crossfit', title, benchmark, score: parseScore(title, benchmark.scoreType),
          vest: benchmark.vest ? (/\b(no|without|sans) vest\b|\bno-vest\b/.test(text) ? false : /\bvest\b|\bgilet\b/.test(text) ? true : null) : null,
          rx: /\bscaled\b/.test(text) ? 'scaled' : /\brx\b/.test(text) ? 'rx' : null };
      }
    }
    return null;
  }

  // Results the athlete might want to save, newest first. Nothing is saved here.
  function suggestions(workouts, store = {}, { hyroxDivision: fallbackDivision = null } = {}) {
    const linked = new Set((store.results || []).map(r => r.session).filter(Boolean));
    const dismissed = new Set(store.dismissed || []);
    const hidden = (keys, kind, workoutId) => keys.some(k => linked.has(k) || dismissed.has(dismissKey(k, kind, workoutId)));
    const found = [];
    for (const workout of workouts || []) {
      const keys = recordKeys(workout);
      if (!keys.length) continue;
      const date = calendarDate(workout.date);
      if (!date) continue;
      const read = readTitles(workout, fallbackDivision);
      if (!read || hidden(keys, read.kind, read.benchmark?.id)) continue;
      found.push({ ...read, session: keys[0], keys, date, workout });
    }
    return found.sort((a, b) => b.date.localeCompare(a.date));
  }

  // One session seen from the CrossFit and Hyrox tabs: the results saved for it, and what its
  // titles name when nothing is saved for that yet. Used by the workout detail.
  function classify(workout, store = {}, { hyroxDivision: fallbackDivision = null } = {}) {
    const keys = recordKeys(workout);
    const saved = keys.length ? (store.results || []).filter(r => r.session && keys.includes(r.session)) : [];
    let found = readTitles(workout, fallbackDivision);
    if (found && saved.some(r => r.kind === found.kind && (found.kind === 'hyrox' || r.workout === found.benchmark.id))) found = null;
    return { keys, saved, found, date: calendarDate(workout.date) };
  }

  // Whether the athlete's library mentions a sport (used by the Auto tab setting).
  function detect(workouts, store = {}) {
    const results = store.results || [];
    let hiit = 0, crossfit = results.some(r => r.kind === 'crossfit'), hyrox = results.some(r => r.kind === 'hyrox');
    for (const workout of workouts || []) {
      if (crossfit && hyrox) break;
      const text = fold(titlesOf(workout).join(' | '));
      if (workout.workoutType === 'hiit' && ++hiit >= 10) crossfit = true;
      if (!crossfit && /\b(crossfit|cross fit|wod)\b/.test(text)) crossfit = true;
      if (!hyrox && HYROX.test(text)) hyrox = true;
      if (!hyrox && (workout.exercises || []).some(ex => /sled (push|pull)|ski ?erg|burpee broad jump|sandbag lunge/i.test(ex.name || ''))) hyrox = true;
    }
    return { crossfit, hyrox };
  }

  const api = { CATALOG, BY_ID, TIERS, LEVEL_NAMES, DIVISIONS, DIVISION_NAMES, HYROX_MEDIANS, HYROX_TIERS, HYROX_AGE, AGE_BANDS, hyroxAgeBand, hyroxAgeReference, hyroxPosition, sexOfDivision,
    validScore, compare, clock, formatScore, formatChange, level, hyroxLevel, standardKey, standardLabel, summarize,
    prescriptionIn, findBenchmark, parseTime, parseRounds, parseScore, findHyroxRace, hyroxDivision, readTitles, suggestions, classify, detect,
    recordKeys, titleOf, titlesOf, calendarDate, dismissKey, kgOf };
  (typeof window === 'undefined' ? globalThis : window).BarbellisticsBenchmarks = Object.freeze(api);
})();
