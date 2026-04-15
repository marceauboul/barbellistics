/* ═══════════════════════════════════════════
   WOD DATA
   ═══════════════════════════════════════════ */
var WODS = {
  fran: {
    name: 'Fran',
    slug: 'fran',
    category: 'girl',
    format: 'for_time',
    rx: '21-15-9 reps of:\nThrusters (95/65 lb)\nPull-Ups',
    subtitle: 'A brutal couplet of Thrusters and Pull-Ups that tests pressing power and grip endurance in a fast descending ladder.',
    about: '<p><strong>Fran is the most iconic CrossFit benchmark WOD.</strong> Created in the early days of CrossFit, it has become the universal measuring stick for fitness. The 21-15-9 rep scheme creates a descending ladder that feels deceptively manageable until the combination of barbell cycling and pull-up volume crushes your grip and lungs simultaneously.</p><p><strong>Strategy:</strong> Elite athletes go unbroken on all sets. For most, the key is managing the round of 21 -break thrusters into 12/9 or 15/6, then try to go unbroken on 15s and sprint the 9s. Pull-ups should stay unbroken as long as possible; once you break, the clock penalty adds up fast.</p><p><strong>Scaling:</strong> Reduce thruster weight to 75/55 lb or 65/45 lb. Substitute ring rows or banded pull-ups. The goal is to finish in under 10 minutes regardless of scale.</p>',
    story: null,
    difficulty: 3,
    equipment: ['Barbell', 'Pull-Up Bar'],
    estDuration: '2-8 min',
    modality: ['W', 'G'],
    energy: { Phosphagen: 15, Glycolytic: 60, Oxidative: 25 },
    profile: { Strength: 7, Skill: 5, Endurance: 4, Power: 6, Volume: 5, Complexity: 3 },
    rounds: [
      { label: 'Round 1 (21)', segments: [{ name: 'Thruster', pct: 50, category: 'Weightlifting' }, { name: 'Pull-Up', pct: 50, category: 'Gymnastics' }] },
      { label: 'Round 2 (15)', segments: [{ name: 'Thruster', pct: 50, category: 'Weightlifting' }, { name: 'Pull-Up', pct: 50, category: 'Gymnastics' }] },
      { label: 'Round 3 (9)',  segments: [{ name: 'Thruster', pct: 50, category: 'Weightlifting' }, { name: 'Pull-Up', pct: 50, category: 'Gymnastics' }] }
    ],
    benchmarks: {
      men:   { Beginner: '10:00+', Intermediate: '6:00-10:00', Advanced: '3:30-6:00', Elite: 'Sub 3:30' },
      women: { Beginner: '12:00+', Intermediate: '7:00-12:00', Advanced: '4:30-7:00', Elite: 'Sub 4:30' }
    },
    similar: ['grace', 'helen', 'elizabeth'],
    exercises: [
      { name: 'Thruster', reps: 45, weight: 95, bwMult: 0, muscles: { Shoulders: 30, Legs: 35, Arms: 15, Core: 20 }, category: 'Weightlifting', ppl: 'Push' },
      { name: 'Pull-Up', reps: 45, weight: 0, bwMult: 1.0, muscles: { Back: 50, Arms: 35, Core: 15 }, category: 'Gymnastics', ppl: 'Pull' }
    ]
  },

  grace: {
    name: 'Grace',
    slug: 'grace',
    category: 'girl',
    format: 'for_time',
    rx: '30 Clean & Jerks (135/95 lb)',
    subtitle: 'A pure barbell sprint — 30 Clean & Jerks for time that rewards power, cycling speed, and mental grit.',
    about: '<p><strong>Grace is one of the original CrossFit Girl WODs</strong> and the ultimate test of barbell cycling under fatigue. Thirty reps sounds manageable until the lactic acid floods your shoulders and legs by rep 15. The workout rewards athletes who can maintain technique as fatigue mounts.</p><p><strong>Strategy:</strong> Elite athletes go unbroken or take one short break around rep 18-20. For most, breaking into sets of 5 or 6 is optimal — short rest, consistent pace. Touch-and-go reps save time but demand grip endurance. Singles with a fast reset work well for heavier athletes.</p><p><strong>Scaling:</strong> Reduce to 95/65 lb or 75/55 lb. Power clean + push jerk is acceptable. The goal is to finish in under 5 minutes at scaled weight.</p>',
    story: null,
    difficulty: 3,
    equipment: ['Barbell'],
    estDuration: '1-6 min',
    modality: ['W'],
    energy: { Phosphagen: 20, Glycolytic: 55, Oxidative: 25 },
    profile: { Strength: 8, Skill: 5, Endurance: 3, Power: 8, Volume: 4, Complexity: 2 },
    rounds: [
      { label: '30 Clean & Jerks', segments: [{ name: 'Clean & Jerk', pct: 100, category: 'Weightlifting' }] }
    ],
    benchmarks: {
      men:   { Beginner: '8:00+', Intermediate: '4:00-8:00', Advanced: '2:00-4:00', Elite: 'Sub 2:00' },
      women: { Beginner: '10:00+', Intermediate: '5:00-10:00', Advanced: '3:00-5:00', Elite: 'Sub 3:00' }
    },
    similar: ['fran', 'elizabeth', 'diane'],
    exercises: [
      { name: 'Clean & Jerk', reps: 30, weight: 135, bwMult: 0, muscles: { Legs: 30, Shoulders: 25, Back: 20, Arms: 10, Core: 15 }, category: 'Weightlifting', ppl: 'Push' }
    ]
  },

  helen: {
    name: 'Helen',
    slug: 'helen',
    category: 'girl',
    format: 'for_time',
    rx: '3 Rounds:\n400m Run\n21 Kettlebell Swings (53/35 lb)\n12 Pull-Ups',
    subtitle: 'A classic triplet that blends running, hip hinge power, and gymnastics grip endurance across three grueling rounds.',
    about: '<p><strong>Helen is one of the most well-rounded Girl WODs.</strong> It tests all three CrossFit modalities — monostructural (run), weightlifting (KB swings), and gymnastics (pull-ups) — making it an excellent overall fitness benchmark. The 400m run keeps your heart rate elevated, while swings and pull-ups tax your posterior chain and grip.</p><p><strong>Strategy:</strong> The run sets the pace. Push the 400m but don\'t redline — you need to transition smoothly into swings. Unbroken KB swings are essential; if you break, do 12/9. Pull-ups should be unbroken or in two quick sets. The transition time between movements is where most people lose.</p><p><strong>Scaling:</strong> Reduce KB to 35/26 lb. Sub ring rows or banded pull-ups. Shorten run to 200m if needed. Target sub-15 minutes at any scale.</p>',
    story: null,
    difficulty: 3,
    equipment: ['Kettlebell', 'Pull-Up Bar'],
    estDuration: '8-15 min',
    modality: ['W', 'G', 'M'],
    energy: { Phosphagen: 5, Glycolytic: 40, Oxidative: 55 },
    profile: { Strength: 4, Skill: 4, Endurance: 7, Power: 5, Volume: 6, Complexity: 4 },
    rounds: [
      { label: 'Round 1', segments: [{ name: '400m Run', pct: 40, category: 'Monostructural' }, { name: 'KB Swing', pct: 35, category: 'Weightlifting' }, { name: 'Pull-Up', pct: 25, category: 'Gymnastics' }] },
      { label: 'Round 2', segments: [{ name: '400m Run', pct: 40, category: 'Monostructural' }, { name: 'KB Swing', pct: 35, category: 'Weightlifting' }, { name: 'Pull-Up', pct: 25, category: 'Gymnastics' }] },
      { label: 'Round 3', segments: [{ name: '400m Run', pct: 40, category: 'Monostructural' }, { name: 'KB Swing', pct: 35, category: 'Weightlifting' }, { name: 'Pull-Up', pct: 25, category: 'Gymnastics' }] }
    ],
    benchmarks: {
      men:   { Beginner: '15:00+', Intermediate: '10:00-15:00', Advanced: '7:30-10:00', Elite: 'Sub 7:30' },
      women: { Beginner: '18:00+', Intermediate: '12:00-18:00', Advanced: '9:00-12:00', Elite: 'Sub 9:00' }
    },
    similar: ['fran', 'grace', 'elizabeth'],
    exercises: [
      { name: '400m Run', reps: 3, weight: 0, bwMult: 0, muscles: { Legs: 70, Core: 20, Back: 10 }, category: 'Monostructural', ppl: 'Legs' },
      { name: 'KB Swing', reps: 63, weight: 53, bwMult: 0, muscles: { Legs: 35, Back: 30, Shoulders: 15, Core: 20 }, category: 'Weightlifting', ppl: 'Pull' },
      { name: 'Pull-Up', reps: 36, weight: 0, bwMult: 1.0, muscles: { Back: 50, Arms: 35, Core: 15 }, category: 'Gymnastics', ppl: 'Pull' }
    ]
  },

  elizabeth: {
    name: 'Elizabeth',
    slug: 'elizabeth',
    category: 'girl',
    format: 'for_time',
    rx: '21-15-9 reps of:\nCleans (135/95 lb)\nRing Dips',
    subtitle: 'A heavy couplet of Cleans and Ring Dips that punishes pressing strength and demands fast barbell cycling.',
    about: '<p><strong>Elizabeth is one of the heavier Girl WODs</strong> and a brutal test of upper body pressing endurance combined with hip power. The 135 lb clean is a significant load to cycle for 45 reps, and ring dips under fatigue demand strong shoulders, triceps, and stable rings technique.</p><p><strong>Strategy:</strong> The cleans are the bottleneck. Touch-and-go sets of 3-5 in the round of 21 keep the pace without burning out. Ring dips should be unbroken in each round if possible — once you break on dips, the rest intervals compound quickly. Stay tight on the rings; sloppy dips waste energy.</p><p><strong>Scaling:</strong> Reduce clean weight to 95/65 lb. Sub box dips or banded ring dips. Bar dips are acceptable. Target sub-12 minutes at any scale.</p>',
    story: null,
    difficulty: 4,
    equipment: ['Barbell', 'Rings'],
    estDuration: '3-10 min',
    modality: ['W', 'G'],
    energy: { Phosphagen: 15, Glycolytic: 60, Oxidative: 25 },
    profile: { Strength: 8, Skill: 6, Endurance: 4, Power: 7, Volume: 5, Complexity: 4 },
    rounds: [
      { label: 'Round 1 (21)', segments: [{ name: 'Clean', pct: 55, category: 'Weightlifting' }, { name: 'Ring Dip', pct: 45, category: 'Gymnastics' }] },
      { label: 'Round 2 (15)', segments: [{ name: 'Clean', pct: 55, category: 'Weightlifting' }, { name: 'Ring Dip', pct: 45, category: 'Gymnastics' }] },
      { label: 'Round 3 (9)',  segments: [{ name: 'Clean', pct: 55, category: 'Weightlifting' }, { name: 'Ring Dip', pct: 45, category: 'Gymnastics' }] }
    ],
    benchmarks: {
      men:   { Beginner: '12:00+', Intermediate: '7:00-12:00', Advanced: '4:00-7:00', Elite: 'Sub 4:00' },
      women: { Beginner: '14:00+', Intermediate: '9:00-14:00', Advanced: '5:30-9:00', Elite: 'Sub 5:30' }
    },
    similar: ['fran', 'grace', 'diane'],
    exercises: [
      { name: 'Clean', reps: 45, weight: 135, bwMult: 0, muscles: { Legs: 35, Back: 25, Shoulders: 15, Arms: 10, Core: 15 }, category: 'Weightlifting', ppl: 'Pull' },
      { name: 'Ring Dip', reps: 45, weight: 0, bwMult: 1.0, muscles: { Chest: 35, Shoulders: 25, Arms: 30, Core: 10 }, category: 'Gymnastics', ppl: 'Push' }
    ]
  },

  diane: {
    name: 'Diane',
    slug: 'diane',
    category: 'girl',
    format: 'for_time',
    rx: '21-15-9 reps of:\nDeadlifts (225/155 lb)\nHandstand Push-Ups',
    subtitle: 'A heavy hinge-to-press couplet that demands raw pulling strength off the floor and inverted pressing endurance.',
    about: '<p><strong>Diane pairs two of CrossFit\'s most demanding movements</strong> — heavy deadlifts and handstand push-ups — in the classic 21-15-9 descending ladder. The 225 lb deadlift is among the heaviest loads in any benchmark WOD, and handstand push-ups under fatigue test shoulder stamina and blood pressure tolerance in an inverted position.</p><p><strong>Strategy:</strong> Deadlifts at 225 lb should be touch-and-go if possible in the 21s (sets of 7 or 11/10). The key limiter is usually HSPU — kipping HSPU saves energy but demands good wall positioning. Break HSPU into manageable sets (7/7/7 or 11/10) and keep rest under 10 seconds between sets.</p><p><strong>Scaling:</strong> Reduce deadlift to 185/125 lb or 155/105 lb. Sub pike push-ups on a box or DB push press. Target sub-10 minutes at scaled weight.</p>',
    story: null,
    difficulty: 4,
    equipment: ['Barbell', 'Wall Space'],
    estDuration: '3-12 min',
    modality: ['W', 'G'],
    energy: { Phosphagen: 20, Glycolytic: 55, Oxidative: 25 },
    profile: { Strength: 9, Skill: 7, Endurance: 3, Power: 6, Volume: 5, Complexity: 4 },
    rounds: [
      { label: 'Round 1 (21)', segments: [{ name: 'Deadlift', pct: 50, category: 'Weightlifting' }, { name: 'HSPU', pct: 50, category: 'Gymnastics' }] },
      { label: 'Round 2 (15)', segments: [{ name: 'Deadlift', pct: 50, category: 'Weightlifting' }, { name: 'HSPU', pct: 50, category: 'Gymnastics' }] },
      { label: 'Round 3 (9)',  segments: [{ name: 'Deadlift', pct: 50, category: 'Weightlifting' }, { name: 'HSPU', pct: 50, category: 'Gymnastics' }] }
    ],
    benchmarks: {
      men:   { Beginner: '12:00+', Intermediate: '7:00-12:00', Advanced: '4:00-7:00', Elite: 'Sub 4:00' },
      women: { Beginner: '15:00+', Intermediate: '9:00-15:00', Advanced: '5:30-9:00', Elite: 'Sub 5:30' }
    },
    similar: ['fran', 'grace', 'elizabeth'],
    exercises: [
      { name: 'Deadlift', reps: 45, weight: 225, bwMult: 0, muscles: { Legs: 35, Back: 35, Core: 20, Arms: 10 }, category: 'Weightlifting', ppl: 'Pull' },
      { name: 'Handstand Push-Up', reps: 45, weight: 0, bwMult: 1.0, muscles: { Shoulders: 45, Arms: 25, Core: 20, Chest: 10 }, category: 'Gymnastics', ppl: 'Push' }
    ]
  },

  annie: {
    name: 'Annie',
    slug: 'annie',
    category: 'girl',
    format: 'for_time',
    rx: '50-40-30-20-10 reps of:\nDouble-Unders\nSit-Ups',
    subtitle: 'A deceptively simple couplet of Double-Unders and Sit-Ups that torches your core and tests jump rope coordination under fatigue.',
    about: '<p><strong>Annie is one of the most accessible Girl WODs</strong> — no barbell, no pull-up bar, just a jump rope and an AbMat. But don\'t let the simplicity fool you. The descending ladder from 50 down to 10 accumulates 150 reps of each movement, and double-unders under fatigue become a mental battle as much as a physical one.</p><p><strong>Strategy:</strong> Unbroken double-unders are the key. If you trip, reset quickly — don\'t let frustration compound. Sit-ups should be fast and rhythmic; butterfly sit-ups save time. The round of 50 sets the tone — survive it, and each subsequent round gets shorter and more manageable.</p><p><strong>Scaling:</strong> Sub single-unders (2:1 ratio) if double-unders aren\'t consistent. Target sub-12 minutes at any scale.</p>',
    story: null,
    difficulty: 2,
    equipment: ['Jump Rope', 'AbMat'],
    estDuration: '5-12 min',
    modality: ['M', 'G'],
    energy: { Phosphagen: 5, Glycolytic: 45, Oxidative: 50 },
    profile: { Strength: 2, Skill: 5, Endurance: 6, Power: 3, Volume: 7, Complexity: 3 },
    rounds: [
      { label: 'Round 1 (50)', segments: [{ name: 'Double-Under', pct: 50, category: 'Monostructural' }, { name: 'Sit-Up', pct: 50, category: 'Gymnastics' }] },
      { label: 'Round 2 (40)', segments: [{ name: 'Double-Under', pct: 50, category: 'Monostructural' }, { name: 'Sit-Up', pct: 50, category: 'Gymnastics' }] },
      { label: 'Round 3 (30)', segments: [{ name: 'Double-Under', pct: 50, category: 'Monostructural' }, { name: 'Sit-Up', pct: 50, category: 'Gymnastics' }] },
      { label: 'Round 4 (20)', segments: [{ name: 'Double-Under', pct: 50, category: 'Monostructural' }, { name: 'Sit-Up', pct: 50, category: 'Gymnastics' }] },
      { label: 'Round 5 (10)', segments: [{ name: 'Double-Under', pct: 50, category: 'Monostructural' }, { name: 'Sit-Up', pct: 50, category: 'Gymnastics' }] }
    ],
    benchmarks: {
      men:   { Beginner: '12:00+', Intermediate: '7:00-12:00', Advanced: '4:00-7:00', Elite: 'Sub 4:00' },
      women: { Beginner: '14:00+', Intermediate: '8:00-14:00', Advanced: '5:00-8:00', Elite: 'Sub 5:00' }
    },
    similar: ['cindy', 'karen', 'helen'],
    exercises: [
      { name: 'Double-Under', reps: 150, weight: 0, bwMult: 0, muscles: { Legs: 50, Core: 30, Arms: 20 }, category: 'Monostructural', ppl: 'Legs' },
      { name: 'Sit-Up', reps: 150, weight: 0, bwMult: 0, muscles: { Core: 85, Legs: 15 }, category: 'Gymnastics', ppl: 'Push' }
    ]
  },

  cindy: {
    name: 'Cindy',
    slug: 'cindy',
    category: 'girl',
    format: 'amrap',
    rx: 'AMRAP 20 minutes:\n5 Pull-Ups\n10 Push-Ups\n15 Squats',
    subtitle: 'A bodyweight endurance test — simple movements, relentless pace, and a 20-minute clock that separates fit from truly conditioned.',
    about: '<p><strong>Cindy is the quintessential bodyweight benchmark.</strong> No equipment needed beyond a pull-up bar. The movements are basic, but 20 minutes of continuous cycling exposes weaknesses in muscular endurance, pacing, and mental toughness. Elite athletes hit 25+ rounds; most land between 15-20.</p><p><strong>Strategy:</strong> Start at a sustainable pace — if you go out at 2 rounds/min, you\'ll crash by minute 8. Aim for a round every 45-60 seconds. Kipping pull-ups are standard. Push-ups should be unbroken for at least the first 10 rounds. Air squats are your rest — don\'t rush them.</p><p><strong>Scaling:</strong> Sub ring rows or banded pull-ups. Knee push-ups are acceptable. Reduce to 15 minutes if needed.</p>',
    story: null,
    difficulty: 2,
    equipment: ['Pull-Up Bar'],
    estDuration: '20 min',
    modality: ['G'],
    energy: { Phosphagen: 5, Glycolytic: 30, Oxidative: 65 },
    profile: { Strength: 3, Skill: 3, Endurance: 9, Power: 2, Volume: 8, Complexity: 2 },
    rounds: [
      { label: 'Each Round', segments: [{ name: 'Pull-Up', pct: 30, category: 'Gymnastics' }, { name: 'Push-Up', pct: 35, category: 'Gymnastics' }, { name: 'Squat', pct: 35, category: 'Gymnastics' }] }
    ],
    benchmarks: {
      men:   { Beginner: '< 13 rds', Intermediate: '13-18 rds', Advanced: '18-24 rds', Elite: '25+ rds' },
      women: { Beginner: '< 10 rds', Intermediate: '10-15 rds', Advanced: '15-20 rds', Elite: '21+ rds' }
    },
    similar: ['annie', 'mary', 'chelsea'],
    exercises: [
      { name: 'Pull-Up', reps: 100, weight: 0, bwMult: 1.0, muscles: { Back: 50, Arms: 35, Core: 15 }, category: 'Gymnastics', ppl: 'Pull' },
      { name: 'Push-Up', reps: 200, weight: 0, bwMult: 0.64, muscles: { Chest: 40, Arms: 30, Shoulders: 20, Core: 10 }, category: 'Gymnastics', ppl: 'Push' },
      { name: 'Air Squat', reps: 300, weight: 0, bwMult: 0, muscles: { Legs: 80, Core: 20 }, category: 'Gymnastics', ppl: 'Legs' }
    ]
  },

  isabel: {
    name: 'Isabel',
    slug: 'isabel',
    category: 'girl',
    format: 'for_time',
    rx: '30 Snatches (135/95 lb)',
    subtitle: 'Grace\'s explosive sister — 30 Snatches for time demand hip speed, overhead stability, and fearless barbell cycling.',
    about: '<p><strong>Isabel is the snatch counterpart to Grace.</strong> Where Grace tests clean & jerk cycling, Isabel demands explosive hip extension, overhead stability, and the confidence to receive a heavy barbell overhead 30 times. It rewards athletes with strong Olympic lifting technique and punishes those who muscle-snatch their way through.</p><p><strong>Strategy:</strong> Power snatches are standard for most athletes. Touch-and-go sets of 3-5 reps work well early; switch to quick singles when grip or positioning fails. Keep the bar close and use the hips — arm pulling leads to missed reps and wasted energy.</p><p><strong>Scaling:</strong> Reduce to 95/65 lb or 75/55 lb. The goal is to finish in under 5 minutes at scaled weight.</p>',
    story: null,
    difficulty: 4,
    equipment: ['Barbell'],
    estDuration: '1-7 min',
    modality: ['W'],
    energy: { Phosphagen: 25, Glycolytic: 50, Oxidative: 25 },
    profile: { Strength: 8, Skill: 7, Endurance: 3, Power: 9, Volume: 4, Complexity: 3 },
    rounds: [
      { label: '30 Snatches', segments: [{ name: 'Snatch', pct: 100, category: 'Weightlifting' }] }
    ],
    benchmarks: {
      men:   { Beginner: '10:00+', Intermediate: '5:00-10:00', Advanced: '2:30-5:00', Elite: 'Sub 2:30' },
      women: { Beginner: '12:00+', Intermediate: '6:00-12:00', Advanced: '3:30-6:00', Elite: 'Sub 3:30' }
    },
    similar: ['grace', 'amanda', 'randy'],
    exercises: [
      { name: 'Snatch', reps: 30, weight: 135, bwMult: 0, muscles: { Legs: 30, Shoulders: 25, Back: 20, Core: 15, Arms: 10 }, category: 'Weightlifting', ppl: 'Pull' }
    ]
  },

  jackie: {
    name: 'Jackie',
    slug: 'jackie',
    category: 'girl',
    format: 'for_time',
    rx: '1,000m Row\n50 Thrusters (45/35 lb)\n30 Pull-Ups',
    subtitle: 'A three-stage sprint that tests aerobic capacity, lightweight barbell endurance, and grip stamina in rapid succession.',
    about: '<p><strong>Jackie is a fast, three-movement chipper</strong> that flows from rower to barbell to pull-up bar. The light thruster weight (45 lb) is deceptive — after a hard 1,000m row, your legs and lungs are already taxed, making 50 thrusters feel far heavier than the bar suggests. The 30 pull-ups at the end are a grip-and-go sprint.</p><p><strong>Strategy:</strong> Row at a sustainable pace — aim for 3:30-4:00. Don\'t empty the tank; you need legs for thrusters. Thrusters should be unbroken or in two sets (30/20). Pull-ups: go unbroken if possible, or 15/15 with a quick shake-out.</p><p><strong>Scaling:</strong> Reduce row to 750m. Use an empty bar or 35 lb bar. Sub ring rows or banded pull-ups. Target sub-15 minutes.</p>',
    story: null,
    difficulty: 2,
    equipment: ['Rower', 'Barbell', 'Pull-Up Bar'],
    estDuration: '7-15 min',
    modality: ['M', 'W', 'G'],
    energy: { Phosphagen: 5, Glycolytic: 40, Oxidative: 55 },
    profile: { Strength: 3, Skill: 3, Endurance: 7, Power: 4, Volume: 6, Complexity: 4 },
    rounds: [
      { label: 'Chipper', segments: [{ name: '1,000m Row', pct: 35, category: 'Monostructural' }, { name: 'Thruster', pct: 40, category: 'Weightlifting' }, { name: 'Pull-Up', pct: 25, category: 'Gymnastics' }] }
    ],
    benchmarks: {
      men:   { Beginner: '15:00+', Intermediate: '10:00-15:00', Advanced: '7:00-10:00', Elite: 'Sub 7:00' },
      women: { Beginner: '18:00+', Intermediate: '12:00-18:00', Advanced: '8:30-12:00', Elite: 'Sub 8:30' }
    },
    similar: ['fran', 'helen', 'nancy'],
    exercises: [
      { name: '1,000m Row', reps: 1, weight: 0, bwMult: 0, muscles: { Legs: 40, Back: 30, Arms: 15, Core: 15 }, category: 'Monostructural', ppl: 'Pull' },
      { name: 'Thruster', reps: 50, weight: 45, bwMult: 0, muscles: { Shoulders: 30, Legs: 35, Arms: 15, Core: 20 }, category: 'Weightlifting', ppl: 'Push' },
      { name: 'Pull-Up', reps: 30, weight: 0, bwMult: 1.0, muscles: { Back: 50, Arms: 35, Core: 15 }, category: 'Gymnastics', ppl: 'Pull' }
    ]
  },

  karen: {
    name: 'Karen',
    slug: 'karen',
    category: 'girl',
    format: 'for_time',
    rx: '150 Wall Balls (20/14 lb)',
    subtitle: 'Simple but savage — 150 Wall Balls test leg endurance, pressing stamina, and the mental will to keep throwing.',
    about: '<p><strong>Karen is the single-movement Girl WOD</strong> that proves you don\'t need complexity to create suffering. 150 wall balls to a 10-foot target with a 20 lb medicine ball is a relentless test of quad endurance, shoulder stamina, and cardiovascular capacity. The squat-to-press cycle never lets your heart rate drop.</p><p><strong>Strategy:</strong> Break early and break smart. Sets of 25 or 30 with 5-10 second rests beat going unbroken to 50 and then dying. Keep the ball close to the wall, catch it in the squat, and use the bounce rhythm. Don\'t look up at the target — trust the trajectory.</p><p><strong>Scaling:</strong> Use 14/10 lb ball. Lower target to 9 feet. Target sub-15 minutes at any scale.</p>',
    story: null,
    difficulty: 3,
    equipment: ['Wall Ball'],
    estDuration: '6-15 min',
    modality: ['W'],
    energy: { Phosphagen: 5, Glycolytic: 45, Oxidative: 50 },
    profile: { Strength: 4, Skill: 2, Endurance: 8, Power: 5, Volume: 9, Complexity: 1 },
    rounds: [
      { label: '150 Wall Balls', segments: [{ name: 'Wall Ball', pct: 100, category: 'Weightlifting' }] }
    ],
    benchmarks: {
      men:   { Beginner: '15:00+', Intermediate: '10:00-15:00', Advanced: '7:00-10:00', Elite: 'Sub 7:00' },
      women: { Beginner: '18:00+', Intermediate: '12:00-18:00', Advanced: '8:00-12:00', Elite: 'Sub 8:00' }
    },
    similar: ['annie', 'fran', 'nancy'],
    exercises: [
      { name: 'Wall Ball', reps: 150, weight: 20, bwMult: 0, muscles: { Legs: 40, Shoulders: 25, Core: 20, Arms: 15 }, category: 'Weightlifting', ppl: 'Push' }
    ]
  },

  /* ── HERO WODs ── */

  murph: {
    name: 'Murph',
    slug: 'murph',
    category: 'hero',
    format: 'for_time',
    rx: 'For Time (with a 20/14 lb vest):\n1 mile Run\n100 Pull-Ups\n200 Push-Ups\n300 Air Squats\n1 mile Run',
    subtitle: 'The ultimate hero WOD — a grueling full-body test of endurance, grit, and mental fortitude honoring Lt. Michael Murphy.',
    about: '<p><strong>Murph is the most famous hero WOD in CrossFit</strong> and is performed worldwide every Memorial Day. Named after Navy Lieutenant Michael Murphy, who was killed in Afghanistan on June 28, 2005, and posthumously awarded the Medal of Honor. The workout demands raw endurance across every modality — running, pulling, pushing, and squatting — all while wearing a weight vest.</p><p><strong>Strategy:</strong> Most athletes partition the middle work into 20 rounds of 5 pull-ups, 10 push-ups, and 15 squats ("Cindy rounds"). This prevents grip burnout and keeps movement quality high. Pace the first mile conservatively — you need legs for 300 squats and a second mile. The vest makes everything harder; don\'t underestimate its cumulative toll on your shoulders during push-ups.</p><p><strong>Scaling:</strong> Remove the vest. Partition the reps however you like. Sub ring rows or banded pull-ups. Knee push-ups are fine. Shorten runs to 800m. The goal is to finish, period.</p>',
    story: 'Named after Navy Lt. Michael P. Murphy, 29, of Patchogue, NY, who was killed in Afghanistan June 28, 2005. He received the Medal of Honor for his actions during Operation Red Wings.',
    difficulty: 5,
    equipment: ['Weight Vest', 'Pull-Up Bar'],
    estDuration: '30-60+ min',
    modality: ['M', 'G'],
    energy: { Phosphagen: 5, Glycolytic: 20, Oxidative: 75 },
    profile: { Strength: 4, Skill: 3, Endurance: 10, Power: 2, Volume: 10, Complexity: 3 },
    rounds: [
      { label: '1 mile Run', segments: [{ name: '1 mile Run', pct: 100, category: 'Monostructural' }] },
      { label: 'Bodyweight Work', segments: [{ name: 'Pull-Up', pct: 25, category: 'Gymnastics' }, { name: 'Push-Up', pct: 35, category: 'Gymnastics' }, { name: 'Air Squat', pct: 40, category: 'Gymnastics' }] },
      { label: '1 mile Run', segments: [{ name: '1 mile Run', pct: 100, category: 'Monostructural' }] }
    ],
    benchmarks: {
      men:   { Beginner: '60:00+', Intermediate: '45:00-60:00', Advanced: '35:00-45:00', Elite: 'Sub 35:00' },
      women: { Beginner: '70:00+', Intermediate: '50:00-70:00', Advanced: '40:00-50:00', Elite: 'Sub 40:00' }
    },
    similar: ['michael', 'badger', 'nate'],
    exercises: [
      { name: '1 mile Run', reps: 2, weight: 0, bwMult: 0, muscles: { Legs: 70, Core: 20, Back: 10 }, category: 'Monostructural', ppl: 'Legs' },
      { name: 'Pull-Up', reps: 100, weight: 0, bwMult: 1.0, muscles: { Back: 50, Arms: 35, Core: 15 }, category: 'Gymnastics', ppl: 'Pull' },
      { name: 'Push-Up', reps: 200, weight: 0, bwMult: 0.64, muscles: { Chest: 40, Arms: 30, Shoulders: 20, Core: 10 }, category: 'Gymnastics', ppl: 'Push' },
      { name: 'Air Squat', reps: 300, weight: 0, bwMult: 0, muscles: { Legs: 80, Core: 20 }, category: 'Gymnastics', ppl: 'Legs' }
    ]
  },

  dt: {
    name: 'DT',
    slug: 'dt',
    category: 'hero',
    format: 'for_time',
    rx: '5 Rounds For Time:\n12 Deadlifts (155/105 lb)\n9 Hang Power Cleans (155/105 lb)\n6 Push Jerks (155/105 lb)',
    subtitle: 'A barbell-only hero WOD — five rounds of deadlifts, hang cleans, and push jerks at a punishing weight that tests grip and power endurance.',
    about: '<p><strong>DT is the quintessential barbell hero WOD.</strong> Named after USAF Staff Sergeant Timothy P. Davis, who was killed on February 20, 2009, by an IED while on a combat logistics patrol in Afghanistan. The workout uses a single barbell at a single weight for three movements that flow together — deadlift into hang power clean into push jerk — creating a brutal cycling challenge.</p><p><strong>Strategy:</strong> The key is managing grip fatigue. Touch-and-go deadlifts save time but tax the forearms. Many athletes break the 12 deadlifts into 6/6 and hang cleans into 5/4. Push jerks should stay unbroken if possible — they\'re the lightest relative movement. Transition between movements without putting the bar down if you can manage it.</p><p><strong>Scaling:</strong> Reduce to 115/75 lb or 95/65 lb. Power cleans from the floor are acceptable. Target sub-15 minutes at scaled weight.</p>',
    story: 'Named after USAF Staff Sgt. Timothy P. Davis, 28, of Aberdeen, WA, who was killed on February 20, 2009, supporting operations in OEF.',
    difficulty: 4,
    equipment: ['Barbell'],
    estDuration: '7-18 min',
    modality: ['W'],
    energy: { Phosphagen: 15, Glycolytic: 55, Oxidative: 30 },
    profile: { Strength: 8, Skill: 5, Endurance: 6, Power: 7, Volume: 7, Complexity: 4 },
    rounds: [
      { label: 'Round 1', segments: [{ name: 'Deadlift', pct: 40, category: 'Weightlifting' }, { name: 'Hang Power Clean', pct: 35, category: 'Weightlifting' }, { name: 'Push Jerk', pct: 25, category: 'Weightlifting' }] },
      { label: 'Round 2', segments: [{ name: 'Deadlift', pct: 40, category: 'Weightlifting' }, { name: 'Hang Power Clean', pct: 35, category: 'Weightlifting' }, { name: 'Push Jerk', pct: 25, category: 'Weightlifting' }] },
      { label: 'Round 3', segments: [{ name: 'Deadlift', pct: 40, category: 'Weightlifting' }, { name: 'Hang Power Clean', pct: 35, category: 'Weightlifting' }, { name: 'Push Jerk', pct: 25, category: 'Weightlifting' }] },
      { label: 'Round 4', segments: [{ name: 'Deadlift', pct: 40, category: 'Weightlifting' }, { name: 'Hang Power Clean', pct: 35, category: 'Weightlifting' }, { name: 'Push Jerk', pct: 25, category: 'Weightlifting' }] },
      { label: 'Round 5', segments: [{ name: 'Deadlift', pct: 40, category: 'Weightlifting' }, { name: 'Hang Power Clean', pct: 35, category: 'Weightlifting' }, { name: 'Push Jerk', pct: 25, category: 'Weightlifting' }] }
    ],
    benchmarks: {
      men:   { Beginner: '18:00+', Intermediate: '12:00-18:00', Advanced: '7:30-12:00', Elite: 'Sub 7:30' },
      women: { Beginner: '20:00+', Intermediate: '14:00-20:00', Advanced: '9:00-14:00', Elite: 'Sub 9:00' }
    },
    similar: ['grace', 'murph', 'badger'],
    exercises: [
      { name: 'Deadlift', reps: 60, weight: 155, bwMult: 0, muscles: { Legs: 35, Back: 35, Core: 20, Arms: 10 }, category: 'Weightlifting', ppl: 'Pull' },
      { name: 'Hang Power Clean', reps: 45, weight: 155, bwMult: 0, muscles: { Legs: 30, Back: 25, Shoulders: 15, Arms: 15, Core: 15 }, category: 'Weightlifting', ppl: 'Pull' },
      { name: 'Push Jerk', reps: 30, weight: 155, bwMult: 0, muscles: { Shoulders: 35, Legs: 25, Arms: 20, Core: 20 }, category: 'Weightlifting', ppl: 'Push' }
    ]
  },

  nate: {
    name: 'Nate',
    slug: 'nate',
    category: 'hero',
    format: 'amrap',
    rx: 'AMRAP 20 minutes:\n2 Muscle-Ups\n4 Handstand Push-Ups\n8 Kettlebell Swings (70/53 lb)',
    subtitle: 'A skill-heavy hero WOD — muscle-ups, handstand push-ups, and heavy KB swings in a relentless 20-minute grind.',
    about: '<p><strong>Nate is one of the most technically demanding hero WODs.</strong> Named after Chief Petty Officer Nate Hardy, who was killed in Iraq on February 4, 2008, during a combat operation. The workout combines two high-skill gymnastics movements with heavy kettlebell swings, creating a 20-minute test that rewards efficient movement and smart pacing over raw fitness.</p><p><strong>Strategy:</strong> Muscle-ups are the limiter for most athletes. Keep sets unbroken (only 2 per round) and focus on a smooth kip. HSPU should be quick — kipping is standard. KB swings are your "rest" — use Russian-style hip drive and don\'t overgrip. Aim for a round every 90 seconds to hit 13+ rounds.</p><p><strong>Scaling:</strong> Sub 4 chest-to-bar pull-ups + 4 ring dips for the muscle-ups. Pike push-ups on a box for HSPU. Reduce KB to 53/35 lb. Target 10+ rounds at any scale.</p>',
    story: 'Named after Chief Petty Officer Nate Hardy, 29, of Durham, NH, who was killed in Iraq on February 4, 2008.',
    difficulty: 4,
    equipment: ['Rings', 'Wall Space', 'Kettlebell'],
    estDuration: '20 min',
    modality: ['G', 'W'],
    energy: { Phosphagen: 10, Glycolytic: 40, Oxidative: 50 },
    profile: { Strength: 6, Skill: 9, Endurance: 7, Power: 5, Volume: 6, Complexity: 5 },
    rounds: [
      { label: 'Each Round', segments: [{ name: 'Muscle-Up', pct: 30, category: 'Gymnastics' }, { name: 'HSPU', pct: 35, category: 'Gymnastics' }, { name: 'KB Swing', pct: 35, category: 'Weightlifting' }] }
    ],
    benchmarks: {
      men:   { Beginner: '< 8 rds', Intermediate: '8-12 rds', Advanced: '12-16 rds', Elite: '17+ rds' },
      women: { Beginner: '< 6 rds', Intermediate: '6-10 rds', Advanced: '10-14 rds', Elite: '15+ rds' }
    },
    similar: ['murph', 'dt', 'michael'],
    exercises: [
      { name: 'Muscle-Up', reps: 26, weight: 0, bwMult: 1.0, muscles: { Back: 30, Chest: 20, Arms: 25, Shoulders: 15, Core: 10 }, category: 'Gymnastics', ppl: 'Pull' },
      { name: 'Handstand Push-Up', reps: 52, weight: 0, bwMult: 1.0, muscles: { Shoulders: 45, Arms: 25, Core: 20, Chest: 10 }, category: 'Gymnastics', ppl: 'Push' },
      { name: 'KB Swing', reps: 104, weight: 70, bwMult: 0, muscles: { Legs: 35, Back: 30, Shoulders: 15, Core: 20 }, category: 'Weightlifting', ppl: 'Pull' }
    ]
  },

  michael: {
    name: 'Michael',
    slug: 'michael',
    category: 'hero',
    format: 'for_time',
    rx: '3 Rounds For Time:\n800m Run\n50 Back Extensions\n50 Sit-Ups',
    subtitle: 'A high-volume endurance grind — three rounds of running and 300 reps of posterior chain and core work.',
    about: '<p><strong>Michael is a deceptively brutal hero WOD.</strong> Named after Navy Lieutenant Michael McGreevy, who was killed in Afghanistan on June 28, 2005, during Operation Red Wings (the same operation that claimed Lt. Murphy). The movements are simple, but the volume is enormous — 150 back extensions and 150 sit-ups sandwiched between 2.4 km of running create a sustained assault on your core and posterior chain.</p><p><strong>Strategy:</strong> Pace the runs — these aren\'t sprints. Aim for 3:30-4:00 per 800m. Back extensions should be broken into sets of 15-25 to avoid lower back pump. Sit-ups are relatively easy but become grinding by round 3. The key is consistent transitions and not resting between movements.</p><p><strong>Scaling:</strong> Reduce to 2 rounds. Shorten runs to 400m. Sub good mornings or Superman holds for back extensions. Target sub-30 minutes at any scale.</p>',
    story: 'Named after Navy Lt. Michael McGreevy Jr., 30, of Portville, NY, who was killed in Afghanistan on June 28, 2005, during Operation Red Wings.',
    difficulty: 3,
    equipment: ['GHD Machine'],
    estDuration: '20-40 min',
    modality: ['M', 'G'],
    energy: { Phosphagen: 5, Glycolytic: 25, Oxidative: 70 },
    profile: { Strength: 3, Skill: 2, Endurance: 9, Power: 2, Volume: 9, Complexity: 2 },
    rounds: [
      { label: 'Round 1', segments: [{ name: '800m Run', pct: 35, category: 'Monostructural' }, { name: 'Back Extension', pct: 35, category: 'Gymnastics' }, { name: 'Sit-Up', pct: 30, category: 'Gymnastics' }] },
      { label: 'Round 2', segments: [{ name: '800m Run', pct: 35, category: 'Monostructural' }, { name: 'Back Extension', pct: 35, category: 'Gymnastics' }, { name: 'Sit-Up', pct: 30, category: 'Gymnastics' }] },
      { label: 'Round 3', segments: [{ name: '800m Run', pct: 35, category: 'Monostructural' }, { name: 'Back Extension', pct: 35, category: 'Gymnastics' }, { name: 'Sit-Up', pct: 30, category: 'Gymnastics' }] }
    ],
    benchmarks: {
      men:   { Beginner: '40:00+', Intermediate: '30:00-40:00', Advanced: '23:00-30:00', Elite: 'Sub 23:00' },
      women: { Beginner: '45:00+', Intermediate: '35:00-45:00', Advanced: '27:00-35:00', Elite: 'Sub 27:00' }
    },
    similar: ['murph', 'badger', 'nate'],
    exercises: [
      { name: '800m Run', reps: 3, weight: 0, bwMult: 0, muscles: { Legs: 70, Core: 20, Back: 10 }, category: 'Monostructural', ppl: 'Legs' },
      { name: 'Back Extension', reps: 150, weight: 0, bwMult: 0, muscles: { Back: 50, Legs: 30, Core: 20 }, category: 'Gymnastics', ppl: 'Pull' },
      { name: 'Sit-Up', reps: 150, weight: 0, bwMult: 0, muscles: { Core: 85, Legs: 15 }, category: 'Gymnastics', ppl: 'Push' }
    ]
  },

  badger: {
    name: 'Badger',
    slug: 'badger',
    category: 'hero',
    format: 'for_time',
    rx: '3 Rounds For Time:\n30 Squat Cleans (95/65 lb)\n30 Pull-Ups\n800m Run',
    subtitle: 'A devastating triplet — squat cleans, pull-ups, and running across three rounds that test every energy system.',
    about: '<p><strong>Badger is one of the most demanding hero WODs.</strong> Named after Navy Chief Petty Officer Mark Carter, who was killed in Iraq on December 11, 2007. The combination of 90 squat cleans, 90 pull-ups, and 2.4 km of running creates a workout that attacks your legs, grip, lungs, and mental resolve from every angle. The squat clean weight is moderate, but cycling 30 reps per round under fatigue makes it feel much heavier.</p><p><strong>Strategy:</strong> Break the squat cleans early — sets of 5-6 from the start. Going out too hot on round 1 will destroy rounds 2 and 3. Pull-ups should be managed in sets of 10-15 (kipping). The 800m run is your recovery — don\'t sprint it. Consistent pacing across all three rounds beats a fast first round and a crawling third.</p><p><strong>Scaling:</strong> Reduce clean weight to 75/55 lb or 65/45 lb. Power cleans are acceptable. Sub ring rows or banded pull-ups. Shorten runs to 400m. Target sub-40 minutes.</p>',
    story: 'Named after Navy Chief Petty Officer Mark Carter, 27, of Fallbrook, CA, who was killed in Iraq on December 11, 2007.',
    difficulty: 5,
    equipment: ['Barbell', 'Pull-Up Bar'],
    estDuration: '25-50 min',
    modality: ['W', 'G', 'M'],
    energy: { Phosphagen: 10, Glycolytic: 35, Oxidative: 55 },
    profile: { Strength: 6, Skill: 4, Endurance: 9, Power: 6, Volume: 9, Complexity: 4 },
    rounds: [
      { label: 'Round 1', segments: [{ name: 'Squat Clean', pct: 40, category: 'Weightlifting' }, { name: 'Pull-Up', pct: 30, category: 'Gymnastics' }, { name: '800m Run', pct: 30, category: 'Monostructural' }] },
      { label: 'Round 2', segments: [{ name: 'Squat Clean', pct: 40, category: 'Weightlifting' }, { name: 'Pull-Up', pct: 30, category: 'Gymnastics' }, { name: '800m Run', pct: 30, category: 'Monostructural' }] },
      { label: 'Round 3', segments: [{ name: 'Squat Clean', pct: 40, category: 'Weightlifting' }, { name: 'Pull-Up', pct: 30, category: 'Gymnastics' }, { name: '800m Run', pct: 30, category: 'Monostructural' }] }
    ],
    benchmarks: {
      men:   { Beginner: '50:00+', Intermediate: '35:00-50:00', Advanced: '25:00-35:00', Elite: 'Sub 25:00' },
      women: { Beginner: '55:00+', Intermediate: '40:00-55:00', Advanced: '30:00-40:00', Elite: 'Sub 30:00' }
    },
    similar: ['murph', 'dt', 'michael'],
    exercises: [
      { name: 'Squat Clean', reps: 90, weight: 95, bwMult: 0, muscles: { Legs: 35, Back: 25, Shoulders: 15, Arms: 10, Core: 15 }, category: 'Weightlifting', ppl: 'Pull' },
      { name: 'Pull-Up', reps: 90, weight: 0, bwMult: 1.0, muscles: { Back: 50, Arms: 35, Core: 15 }, category: 'Gymnastics', ppl: 'Pull' },
      { name: '800m Run', reps: 3, weight: 0, bwMult: 0, muscles: { Legs: 70, Core: 20, Back: 10 }, category: 'Monostructural', ppl: 'Legs' }
    ]
  }
};

/* ═══════════════════════════════════════════
   COLORS & DESCRIPTIONS
   ═══════════════════════════════════════════ */
var MUSCLE_COLORS = { Chest: '#dd6b20', Back: '#2196f3', Legs: '#4caf50', Shoulders: '#9c27b0', Arms: '#f59e0b', Core: '#00bcd4' };
var MOVE_COLORS = { Weightlifting: '#dd6b20', Gymnastics: '#9c27b0', Monostructural: '#2196f3' };
var PPL_COLORS = { Push: '#dd6b20', Pull: '#2196f3', Legs: '#4caf50' };
var ENERGY_COLORS = { Phosphagen: '#f59e0b', Glycolytic: '#ef4444', Oxidative: '#2196f3' };

var CHART_DESCRIPTIONS = {
  radar: 'A fingerprint of the WOD across six dimensions. Strength = how heavy the loads are relative to maxes. Skill = gymnastics or technical demand. Endurance = sustained effort duration. Power = explosive output required. Volume = total rep count. Complexity = how many different movement patterns you need to manage.',
  gauge: 'Overall difficulty rated 1\u20135 based on load intensity, total volume, movement complexity, and typical completion times.',
  timeline: 'Visualizes the flow of each round \u2014 what movements happen and in what proportion. Wider segments mean more time under that movement.',
  muscle: 'Percentage breakdown of training volume by muscle group, weighted by load.',
  modality: 'How the WOD splits across CrossFit\u2019s three modalities: Weightlifting, Gymnastics, and Monostructural.',
  volume: 'Total training volume (reps \u00D7 load) for each exercise. The longest bar is your volume driver.',
  ppl: 'Splits volume into Push, Pull, and Legs. Chronic imbalance leads to injury.',
  energy: 'Which metabolic energy system the WOD primarily taxes. Phosphagen (<10s), Glycolytic (30s\u20132min), Oxidative (5min+).'
};

/* ═══════════════════════════════════════════
   ANALYTICS
   ═══════════════════════════════════════════ */
function computeAnalytics(w, bw) {
  var totalReps = 0, totalVolume = 0;
  var muscleTotals = {}, moveTotals = {}, pplTotals = { Push: 0, Pull: 0, Legs: 0 };
  w.exercises.forEach(function(ex) {
    totalReps += ex.reps;
    var load = ex.weight + (ex.bwMult * bw);
    var vol = ex.reps * load;
    totalVolume += vol;
    Object.keys(ex.muscles).forEach(function(m) { muscleTotals[m] = (muscleTotals[m] || 0) + vol * (ex.muscles[m] / 100); });
    moveTotals[ex.category] = (moveTotals[ex.category] || 0) + vol;
    pplTotals[ex.ppl] = (pplTotals[ex.ppl] || 0) + vol;
  });
  function toPct(obj) {
    var sum = Object.values(obj).reduce(function(a, b) { return a + b; }, 0) || 1;
    var out = {};
    Object.keys(obj).forEach(function(k) { out[k] = Math.round(obj[k] / sum * 100); });
    return out;
  }
  return { totalReps: totalReps, totalVolume: Math.round(totalVolume), muscleDistribution: toPct(muscleTotals), movementCategory: toPct(moveTotals), pplBalance: toPct(pplTotals) };
}

function getExerciseVolume(ex, bw) { return ex.reps * (ex.weight + ex.bwMult * bw); }

function escapeHtml(s) { var d = document.createElement('div'); d.appendChild(document.createTextNode(s)); return d.innerHTML; }

/* ═══════════════════════════════════════════
   GAUGE
   ═══════════════════════════════════════════ */
function renderGauge(container, difficulty) {
  var pct = difficulty / 5, r = 70, circ = Math.PI * r, offset = circ * (1 - pct);
  var gc; if (difficulty <= 2) gc = '#16a34a'; else if (difficulty <= 3) gc = '#f59e0b'; else if (difficulty <= 4) gc = '#dd6b20'; else gc = '#ef4444';
  var lvs = [{s:1,l:'Easy',c:'#16a34a'},{s:2,l:'Moderate',c:'#16a34a'},{s:3,l:'Hard',c:'#f59e0b'},{s:4,l:'Very Hard',c:'#dd6b20'},{s:5,l:'Brutal',c:'#ef4444'}];
  var cl = (lvs[difficulty-1]||lvs[2]).l;
  var leg = '<div class="gauge-legend">';
  lvs.forEach(function(lv){var a=lv.s===difficulty?' active':'';leg+='<div class="gauge-legend-item'+a+'"><span class="gauge-legend-dot" style="background:'+lv.c+(lv.s!==difficulty?';opacity:0.3':'')+'""></span>'+lv.l+'</div>';});
  leg += '</div>';
  container.innerHTML = '<svg class="gauge-svg" viewBox="0 0 200 130"><path d="M 20,110 A 70,70 0 0,1 180,110" class="gauge-track"/><path d="M 20,110 A 70,70 0 0,1 180,110" class="gauge-fill" stroke="'+gc+'" stroke-dasharray="'+circ+'" stroke-dashoffset="'+offset+'"/><text x="100" y="100" class="gauge-label">'+difficulty+'/5</text><text x="100" y="120" class="gauge-sub">'+cl+'</text></svg>'+leg;
}

/* ═══════════════════════════════════════════
   TIMELINE
   ═══════════════════════════════════════════ */
function renderTimeline(container, rounds) {
  var catColors = {Weightlifting:'#dd6b20',Gymnastics:'#9c27b0',Monostructural:'#2196f3'};
  var html = '';
  rounds.forEach(function(round) {
    html += '<div class="timeline-round-label">' + escapeHtml(round.label) + '</div><div class="timeline-round">';
    round.segments.forEach(function(seg) {
      html += '<div class="timeline-segment" style="flex-grow:'+seg.pct+';background:'+(catColors[seg.category]||'#6b7590')+'" title="'+escapeHtml(seg.name)+'">'+escapeHtml(seg.name)+'</div>';
    });
    html += '</div>';
  });
  container.innerHTML = html;
}

/* ═══════════════════════════════════════════
   RENDER ALL CHARTS
   ═══════════════════════════════════════════ */
var _charts = {};

function renderAllCharts(w, bw) {
  Object.keys(_charts).forEach(function(k) { _charts[k].destroy(); delete _charts[k]; });
  var a = computeAnalytics(w, bw);
  var gc = 'rgba(0,0,0,.06)', tc = '#6b7590';
  var D = CHART_DESCRIPTIONS;

  renderGauge(document.getElementById('gaugeContainer'), w.difficulty);
  if (w.rounds) renderTimeline(document.getElementById('timelineContainer'), w.rounds);

  // Radar
  if (w.profile) {
    var rl = Object.keys(w.profile), rd = rl.map(function(k){return w.profile[k];});
    _charts.radar = new Chart(document.getElementById('radarChart'), {
      type:'radar', data:{labels:rl,datasets:[{data:rd,backgroundColor:'rgba(221,107,32,0.15)',borderColor:'#dd6b20',borderWidth:2.5,pointBackgroundColor:'#dd6b20',pointRadius:4}]},
      options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},scales:{r:{min:0,max:10,ticks:{stepSize:2,color:tc,backdropColor:'transparent',font:{size:10}},grid:{color:gc},angleLines:{color:gc},pointLabels:{color:tc,font:{size:12,weight:600}}}}}
    });
  }

  // Muscle doughnut
  var ml = Object.keys(a.muscleDistribution), md = ml.map(function(k){return a.muscleDistribution[k];}), mc = ml.map(function(k){return MUSCLE_COLORS[k]||'#999';});
  _charts.muscle = new Chart(document.getElementById('muscleChart'), {type:'doughnut',data:{labels:ml,datasets:[{data:md,backgroundColor:mc,borderWidth:0}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{position:'bottom',labels:{usePointStyle:true,pointStyle:'circle',font:{size:11},color:tc,padding:16}}}}});

  // Movement bar
  var mvl = Object.keys(a.movementCategory).filter(function(k){return a.movementCategory[k]>0;}), mvd = mvl.map(function(k){return a.movementCategory[k];}), mvc = mvl.map(function(k){return MOVE_COLORS[k]||'#999';});
  _charts.move = new Chart(document.getElementById('moveChart'), {type:'bar',data:{labels:mvl,datasets:[{data:mvd,backgroundColor:mvc,borderRadius:6,barThickness:28}]},options:{indexAxis:'y',responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},scales:{x:{grid:{color:gc},ticks:{color:tc,callback:function(v){return v+'%';}}},y:{grid:{display:false},ticks:{color:tc,font:{weight:600}}}}}});

  // Volume bar
  var el = w.exercises.map(function(e){return e.name;}), ed = w.exercises.map(function(e){return Math.round(getExerciseVolume(e,bw));}), ec = w.exercises.map(function(e){var t=Object.keys(e.muscles).sort(function(a,b){return e.muscles[b]-e.muscles[a];})[0];return MUSCLE_COLORS[t]||'#999';});
  _charts.vol = new Chart(document.getElementById('volChart'), {type:'bar',data:{labels:el,datasets:[{data:ed,backgroundColor:ec,borderRadius:6,barThickness:28}]},options:{indexAxis:'y',responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},scales:{x:{grid:{color:gc},ticks:{color:tc}},y:{grid:{display:false},ticks:{color:tc,font:{weight:600}}}}}});

  // PPL doughnut
  var pl = Object.keys(a.pplBalance), pd = pl.map(function(k){return a.pplBalance[k];}), pc = pl.map(function(k){return PPL_COLORS[k]||'#999';});
  _charts.ppl = new Chart(document.getElementById('pplChart'), {type:'doughnut',data:{labels:pl,datasets:[{data:pd,backgroundColor:pc,borderWidth:0}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{position:'bottom',labels:{usePointStyle:true,pointStyle:'circle',font:{size:11},color:tc,padding:16}}}}});

  // Energy doughnut
  var el2 = Object.keys(w.energy).filter(function(k){return w.energy[k]>0;}), ed2 = el2.map(function(k){return w.energy[k];}), ec2 = el2.map(function(k){return ENERGY_COLORS[k]||'#999';});
  _charts.energy = new Chart(document.getElementById('energyChart'), {type:'doughnut',data:{labels:el2,datasets:[{data:ed2,backgroundColor:ec2,borderWidth:0}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{position:'bottom',labels:{usePointStyle:true,pointStyle:'circle',font:{size:11},color:tc,padding:16}}}}});
}

/* ═══════════════════════════════════════════
   INIT
   ═══════════════════════════════════════════ */
function initWodPage(slug) {
  var w = WODS[slug];
  if (!w) return;
  var bwInput = document.getElementById('bwInput');
  function update() {
    var bw = parseFloat(bwInput.value) || 185;
    var a = computeAnalytics(w, bw);
    var ve = document.getElementById('statVolume');
    if (ve) ve.textContent = a.totalVolume.toLocaleString() + ' lb';
    renderAllCharts(w, bw);
  }
  bwInput.addEventListener('input', update);
  update();
}
