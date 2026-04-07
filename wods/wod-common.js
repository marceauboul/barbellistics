/* ── WOD Data & Chart Rendering ── */

var WODS = {
  fran: {
    name: 'Fran',
    slug: 'fran',
    category: 'girl',
    format: 'for_time',
    rx: '21-15-9 Reps For Time:\nThrusters (95/65 lb)\nPull-Ups',
    subtitle: 'The most famous CrossFit benchmark and a brutal test of metabolic conditioning.',
    difficulty: 3,
    equipment: ['Barbell', 'Pull-Up Bar'],
    estDuration: '2-8 min',
    modality: ['W', 'G'],
    energy: { Phosphagen: 15, Glycolytic: 60, Oxidative: 25 },
    profile: { Strength: 7, Skill: 5, Endurance: 4, Power: 6, Volume: 5, Complexity: 3 },
    rounds: [
      { label: 'Round of 21', segments: [{ name: 'Thruster', pct: 50, category: 'Weightlifting' }, { name: 'Pull-Up', pct: 50, category: 'Gymnastics' }] },
      { label: 'Round of 15', segments: [{ name: 'Thruster', pct: 50, category: 'Weightlifting' }, { name: 'Pull-Up', pct: 50, category: 'Gymnastics' }] },
      { label: 'Round of 9', segments: [{ name: 'Thruster', pct: 50, category: 'Weightlifting' }, { name: 'Pull-Up', pct: 50, category: 'Gymnastics' }] }
    ],
    benchmarks: {
      men: { Beginner: '10:00+', Intermediate: '5:00-10:00', Advanced: '3:00-5:00', Elite: 'Sub 3:00' },
      women: { Beginner: '12:00+', Intermediate: '6:00-12:00', Advanced: '4:00-6:00', Elite: 'Sub 4:00' }
    },
    similar: ['grace', 'helen'],
    story: null,
    about: '<p><strong>Fran</strong> is the most iconic CrossFit benchmark workout. Created in the early days of CrossFit, it has become the standard by which athletes measure their fitness. The combination of thrusters and pull-ups creates a devastating metabolic demand that tests both strength and cardiovascular capacity.</p><p><strong>Strategy:</strong> Go unbroken on the round of 21 if possible. Break the 15s into manageable sets (8/7 or 9/6). Sprint the final round of 9 unbroken. The key is managing grip fatigue from pull-ups while keeping your breathing under control during thrusters.</p><p><strong>Scaling:</strong> Reduce barbell weight to 65/45 lb. Substitute ring rows or banded pull-ups. The goal is to finish in under 7 minutes regardless of scaling.</p>',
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
    rx: '30 Clean & Jerks For Time\n(135/95 lb)',
    subtitle: 'A pure barbell cycling sprint that rewards power and efficiency.',
    difficulty: 3,
    equipment: ['Barbell'],
    estDuration: '1-10 min',
    modality: ['W'],
    energy: { Phosphagen: 25, Glycolytic: 55, Oxidative: 20 },
    profile: { Strength: 8, Skill: 4, Endurance: 3, Power: 8, Volume: 4, Complexity: 2 },
    rounds: [
      { label: '30 Clean & Jerks', segments: [{ name: 'Clean & Jerk', pct: 100, category: 'Weightlifting' }] }
    ],
    benchmarks: {
      men: { Beginner: '10:00+', Intermediate: '5:00-10:00', Advanced: '2:30-5:00', Elite: 'Sub 2:30' },
      women: { Beginner: '12:00+', Intermediate: '6:00-12:00', Advanced: '3:30-6:00', Elite: 'Sub 3:30' }
    },
    similar: ['fran', 'dt'],
    story: null,
    about: '<p><strong>Grace</strong> is a pure test of barbell cycling speed and power. With just one movement repeated 30 times, it strips away complexity and exposes raw work capacity. The clean and jerk demands both lower-body explosiveness and overhead stability.</p><p><strong>Strategy:</strong> Your approach depends on your level. Beginners should do controlled singles with a brief pause between reps. Intermediate athletes can do touch-and-go sets of 3-5. Elite athletes will cycle all 30 unbroken or in two sets. Pacing is critical since going out too fast leads to failed reps.</p><p><strong>Scaling:</strong> Reduce the load to 95/65 lb. Power cleans and push jerks are acceptable. Focus on maintaining a consistent cycle time across all 30 reps.</p>',
    exercises: [
      { name: 'Clean & Jerk', reps: 30, weight: 135, bwMult: 0, muscles: { Legs: 30, Back: 20, Shoulders: 25, Arms: 15, Core: 10 }, category: 'Weightlifting', ppl: 'Push' }
    ]
  },

  murph: {
    name: 'Murph',
    slug: 'murph',
    category: 'hero',
    format: 'for_time',
    rx: 'For Time (with 20/14 lb Vest):\n1 Mile Run\n100 Pull-Ups\n200 Push-Ups\n300 Air Squats\n1 Mile Run',
    subtitle: 'The ultimate hero WOD and a grueling test of endurance, grit, and mental toughness.',
    difficulty: 5,
    equipment: ['Pull-Up Bar', 'Weight Vest'],
    estDuration: '30-60 min',
    modality: ['W', 'G', 'M'],
    energy: { Phosphagen: 5, Glycolytic: 20, Oxidative: 75 },
    profile: { Strength: 3, Skill: 4, Endurance: 10, Power: 2, Volume: 10, Complexity: 4 },
    rounds: [
      { label: 'Mile Run', segments: [{ name: 'Run', pct: 100, category: 'Monostructural' }] },
      { label: '100 Pull-Ups', segments: [{ name: 'Pull-Up', pct: 100, category: 'Gymnastics' }] },
      { label: '200 Push-Ups', segments: [{ name: 'Push-Up', pct: 100, category: 'Gymnastics' }] },
      { label: '300 Air Squats', segments: [{ name: 'Air Squat', pct: 100, category: 'Gymnastics' }] },
      { label: 'Mile Run', segments: [{ name: 'Run', pct: 100, category: 'Monostructural' }] }
    ],
    benchmarks: {
      men: { Beginner: '60:00+', Intermediate: '45:00-60:00', Advanced: '35:00-45:00', Elite: 'Sub 35:00' },
      women: { Beginner: '70:00+', Intermediate: '50:00-70:00', Advanced: '40:00-50:00', Elite: 'Sub 40:00' }
    },
    similar: ['helen', 'dt'],
    story: 'Named after Navy Lieutenant Michael Murphy, who was killed in Afghanistan on June 28, 2005. He was awarded the Medal of Honor for his courageous actions during Operation Red Wings.',
    about: '<p><strong>Murph</strong> is one of the most revered Hero WODs in CrossFit. Performed every Memorial Day by thousands of athletes worldwide, it is both a physical challenge and an act of remembrance. The prescribed version includes a 20 lb weight vest, making it even more demanding.</p><p><strong>Strategy:</strong> The most common partition for the middle chipper is 20 rounds of 5 pull-ups, 10 push-ups, and 15 air squats (the "Cindy" partition). This prevents early muscle failure. Pace the first mile conservatively. Your push-ups will be the limiting factor for most athletes.</p><p><strong>Scaling:</strong> Remove the weight vest. Reduce reps to 50 pull-ups, 100 push-ups, 150 air squats ("Half Murph"). Use ring rows and knee push-ups as needed. The goal is to honor the workout by finishing it, regardless of modifications.</p>',
    exercises: [
      { name: 'Run', reps: 400, weight: 0, bwMult: 0, muscles: { Legs: 70, Core: 30 }, category: 'Monostructural', ppl: 'Legs' },
      { name: 'Pull-Up', reps: 100, weight: 0, bwMult: 1.0, muscles: { Back: 50, Arms: 35, Core: 15 }, category: 'Gymnastics', ppl: 'Pull' },
      { name: 'Push-Up', reps: 200, weight: 0, bwMult: 0.64, muscles: { Chest: 45, Arms: 30, Shoulders: 15, Core: 10 }, category: 'Gymnastics', ppl: 'Push' },
      { name: 'Air Squat', reps: 300, weight: 0, bwMult: 0.5, muscles: { Legs: 75, Core: 25 }, category: 'Gymnastics', ppl: 'Legs' }
    ]
  },

  dt: {
    name: 'DT',
    slug: 'dt',
    category: 'hero',
    format: 'for_time',
    rx: '5 Rounds For Time:\n12 Deadlifts (155/105 lb)\n9 Hang Power Cleans (155/105 lb)\n6 Push Jerks (155/105 lb)',
    subtitle: 'A barbell complex hero WOD that tests grip strength and sustained power output.',
    difficulty: 4,
    equipment: ['Barbell'],
    estDuration: '5-15 min',
    modality: ['W'],
    energy: { Phosphagen: 15, Glycolytic: 55, Oxidative: 30 },
    profile: { Strength: 8, Skill: 5, Endurance: 6, Power: 7, Volume: 7, Complexity: 5 },
    rounds: [
      { label: 'Round 1', segments: [{ name: 'Deadlift', pct: 44, category: 'Weightlifting' }, { name: 'Hang Power Clean', pct: 33, category: 'Weightlifting' }, { name: 'Push Jerk', pct: 23, category: 'Weightlifting' }] },
      { label: 'Round 2', segments: [{ name: 'Deadlift', pct: 44, category: 'Weightlifting' }, { name: 'Hang Power Clean', pct: 33, category: 'Weightlifting' }, { name: 'Push Jerk', pct: 23, category: 'Weightlifting' }] },
      { label: 'Round 3', segments: [{ name: 'Deadlift', pct: 44, category: 'Weightlifting' }, { name: 'Hang Power Clean', pct: 33, category: 'Weightlifting' }, { name: 'Push Jerk', pct: 23, category: 'Weightlifting' }] },
      { label: 'Round 4', segments: [{ name: 'Deadlift', pct: 44, category: 'Weightlifting' }, { name: 'Hang Power Clean', pct: 33, category: 'Weightlifting' }, { name: 'Push Jerk', pct: 23, category: 'Weightlifting' }] },
      { label: 'Round 5', segments: [{ name: 'Deadlift', pct: 44, category: 'Weightlifting' }, { name: 'Hang Power Clean', pct: 33, category: 'Weightlifting' }, { name: 'Push Jerk', pct: 23, category: 'Weightlifting' }] }
    ],
    benchmarks: {
      men: { Beginner: '20:00+', Intermediate: '12:00-20:00', Advanced: '7:00-12:00', Elite: 'Sub 7:00' },
      women: { Beginner: '25:00+', Intermediate: '15:00-25:00', Advanced: '9:00-15:00', Elite: 'Sub 9:00' }
    },
    similar: ['grace', 'fran'],
    story: 'Named after USAF Staff Sergeant Timothy P. Davis, 28, who was killed on February 20, 2009, supporting operations in OEF.',
    about: '<p><strong>DT</strong> is a hero WOD honoring USAF SSgt Timothy P. Davis. It features a barbell complex that never leaves your hands across three movements, creating immense grip and midline demand. The 155 lb load is moderate individually but devastating over 135 total reps.</p><p><strong>Strategy:</strong> The deadlifts are the easiest movement so use them to recover. Touch-and-go hang power cleans in sets of 3 work well. Push jerks should be quick singles or doubles in later rounds. Chalk your hands between rounds. The key is managing grip fatigue since your forearms will be on fire by round 3.</p><p><strong>Scaling:</strong> Reduce to 115/75 lb. The weight should allow unbroken deadlifts in every round. If your hang power cleans break down technically, the weight is too heavy.</p>',
    exercises: [
      { name: 'Deadlift', reps: 60, weight: 155, bwMult: 0, muscles: { Back: 35, Legs: 40, Core: 25 }, category: 'Weightlifting', ppl: 'Pull' },
      { name: 'Hang Power Clean', reps: 45, weight: 155, bwMult: 0, muscles: { Legs: 30, Back: 25, Shoulders: 20, Arms: 15, Core: 10 }, category: 'Weightlifting', ppl: 'Pull' },
      { name: 'Push Jerk', reps: 30, weight: 155, bwMult: 0, muscles: { Shoulders: 35, Legs: 25, Arms: 25, Core: 15 }, category: 'Weightlifting', ppl: 'Push' }
    ]
  },

  helen: {
    name: 'Helen',
    slug: 'helen',
    category: 'girl',
    format: 'for_time',
    rx: '3 Rounds For Time:\n400m Run\n21 Kettlebell Swings (53/35 lb)\n12 Pull-Ups',
    subtitle: 'A classic triplet that blends running, hip power, and gymnastics pulling.',
    difficulty: 3,
    equipment: ['Kettlebell', 'Pull-Up Bar'],
    estDuration: '8-15 min',
    modality: ['W', 'G', 'M'],
    energy: { Phosphagen: 10, Glycolytic: 40, Oxidative: 50 },
    profile: { Strength: 5, Skill: 4, Endurance: 7, Power: 5, Volume: 6, Complexity: 4 },
    rounds: [
      { label: 'Round 1', segments: [{ name: 'Run', pct: 35, category: 'Monostructural' }, { name: 'KB Swing', pct: 40, category: 'Weightlifting' }, { name: 'Pull-Up', pct: 25, category: 'Gymnastics' }] },
      { label: 'Round 2', segments: [{ name: 'Run', pct: 35, category: 'Monostructural' }, { name: 'KB Swing', pct: 40, category: 'Weightlifting' }, { name: 'Pull-Up', pct: 25, category: 'Gymnastics' }] },
      { label: 'Round 3', segments: [{ name: 'Run', pct: 35, category: 'Monostructural' }, { name: 'KB Swing', pct: 40, category: 'Weightlifting' }, { name: 'Pull-Up', pct: 25, category: 'Gymnastics' }] }
    ],
    benchmarks: {
      men: { Beginner: '16:00+', Intermediate: '11:00-16:00', Advanced: '8:00-11:00', Elite: 'Sub 8:00' },
      women: { Beginner: '18:00+', Intermediate: '13:00-18:00', Advanced: '9:30-13:00', Elite: 'Sub 9:30' }
    },
    similar: ['fran', 'murph'],
    story: null,
    about: '<p><strong>Helen</strong> is a classic CrossFit Girl WOD that tests three distinct fitness domains in a single workout. The 400m run elevates heart rate, kettlebell swings demand hip extension power, and pull-ups require upper-body pulling endurance. Together they create a well-rounded benchmark.</p><p><strong>Strategy:</strong> Run at 85% effort to preserve grip for swings and pull-ups. Go unbroken on kettlebell swings every round. Pull-ups should be unbroken or broken into two quick sets (7/5). Transition quickly between movements since rest between exercises is where most time is lost.</p><p><strong>Scaling:</strong> Reduce kettlebell to 35/26 lb. Use ring rows or banded pull-ups. Shorten the run to 200m if needed. Target finishing under 12 minutes with any scaling option.</p>',
    exercises: [
      { name: 'Run', reps: 3, weight: 0, bwMult: 0, muscles: { Legs: 70, Core: 30 }, category: 'Monostructural', ppl: 'Legs' },
      { name: 'KB Swing', reps: 63, weight: 53, bwMult: 0, muscles: { Back: 30, Legs: 30, Shoulders: 15, Core: 25 }, category: 'Weightlifting', ppl: 'Pull' },
      { name: 'Pull-Up', reps: 36, weight: 0, bwMult: 1.0, muscles: { Back: 50, Arms: 35, Core: 15 }, category: 'Gymnastics', ppl: 'Pull' }
    ]
  }
};

/* ── Color Maps ── */
var MUSCLE_COLORS = { Chest: '#dd6b20', Back: '#2196f3', Legs: '#4caf50', Shoulders: '#9c27b0', Arms: '#f59e0b', Core: '#00bcd4' };
var MOVE_COLORS = { Weightlifting: '#dd6b20', Gymnastics: '#9c27b0', Monostructural: '#2196f3' };
var PPL_COLORS = { Push: '#dd6b20', Pull: '#2196f3', Legs: '#4caf50' };
var ENERGY_COLORS = { Phosphagen: '#f59e0b', Glycolytic: '#ef4444', Oxidative: '#2196f3' };

var CHART_DESCRIPTIONS = {
  radar: 'A fingerprint of the WOD across six dimensions. Strength = how heavy the loads are relative to maxes. Skill = gymnastics or technical demand. Endurance = sustained effort duration. Power = explosive output required. Volume = total rep count. Complexity = how many different movement patterns you need to manage.',
  gauge: 'Overall difficulty rated 1\u20135 based on load intensity, total volume, movement complexity, and typical completion times.',
  timeline: 'Visualizes the flow of each round \u2014 what movements happen and in what proportion. Wider segments mean more time under that movement.',
  muscle: 'Percentage breakdown of training volume by muscle group, weighted by load. Look for a balanced distribution or intentional bias toward your goals.',
  modality: 'How the WOD splits across CrossFit\u2019s three modalities: Weightlifting, Gymnastics, and Monostructural.',
  volume: 'Total training volume (reps \u00D7 load) for each exercise. The longest bar is your volume driver.',
  ppl: 'Splits volume into Push, Pull, and Legs. Chronic imbalance leads to injury.',
  energy: 'Which metabolic energy system the WOD primarily taxes. Phosphagen (<10s), Glycolytic (30s\u20132min), Oxidative (5min+).'
};

/* ── Chart instance tracker ── */
var _charts = {};

function _destroyChart(id) {
  if (_charts[id]) {
    _charts[id].destroy();
    delete _charts[id];
  }
}

/* ── Utility ── */
function escapeHtml(s) {
  if (typeof s !== 'string') return '';
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/* ── Analytics ── */
function getExerciseVolume(ex, bw) {
  var load = ex.weight > 0 ? ex.weight : (ex.bwMult > 0 ? bw * ex.bwMult : 0);
  return ex.reps * load;
}

function computeAnalytics(w, bw) {
  var totalVolume = 0;
  var totalReps = 0;
  var muscleVol = {};
  var moveVol = {};
  var pplVol = {};
  var exVols = [];

  for (var i = 0; i < w.exercises.length; i++) {
    var ex = w.exercises[i];
    var vol = getExerciseVolume(ex, bw);
    totalVolume += vol;
    totalReps += ex.reps;
    exVols.push({ name: ex.name, volume: vol });

    // Muscle volume
    var keys = Object.keys(ex.muscles);
    for (var j = 0; j < keys.length; j++) {
      var m = keys[j];
      if (!muscleVol[m]) muscleVol[m] = 0;
      muscleVol[m] += vol * (ex.muscles[m] / 100);
    }

    // Modality volume
    if (!moveVol[ex.category]) moveVol[ex.category] = 0;
    moveVol[ex.category] += vol;

    // PPL volume
    if (!pplVol[ex.ppl]) pplVol[ex.ppl] = 0;
    pplVol[ex.ppl] += vol;
  }

  return {
    totalVolume: totalVolume,
    totalReps: totalReps,
    muscleVol: muscleVol,
    moveVol: moveVol,
    pplVol: pplVol,
    exVols: exVols,
    exerciseCount: w.exercises.length
  };
}

/* ── Gauge Renderer ── */
function renderGauge(container, difficulty) {
  var levels = [
    { label: 'Easy', color: '#4caf50' },
    { label: 'Moderate', color: '#f59e0b' },
    { label: 'Hard', color: '#ef4444' },
    { label: 'Very Hard', color: '#dc2626' },
    { label: 'Brutal', color: '#7f1d1d' }
  ];
  var level = levels[difficulty - 1] || levels[2];
  var pct = difficulty / 5;
  var radius = 80;
  var circumference = Math.PI * radius;
  var dashOffset = circumference * (1 - pct);

  var html = '<svg class="gauge-svg" viewBox="0 0 200 130">';
  html += '<path class="gauge-track" d="M 20 110 A 80 80 0 0 1 180 110" />';
  html += '<path class="gauge-fill" d="M 20 110 A 80 80 0 0 1 180 110" stroke="' + level.color + '" stroke-dasharray="' + circumference + '" stroke-dashoffset="' + dashOffset + '" />';
  html += '<text class="gauge-label" x="100" y="95">' + difficulty + '/5</text>';
  html += '<text class="gauge-sub" x="100" y="115">' + escapeHtml(level.label) + '</text>';
  html += '</svg>';

  html += '<div class="gauge-legend">';
  for (var i = 0; i < levels.length; i++) {
    var active = i === difficulty - 1 ? ' active' : '';
    html += '<span class="gauge-legend-item' + active + '">';
    html += '<span class="gauge-legend-dot" style="background:' + levels[i].color + '"></span>';
    html += escapeHtml(levels[i].label);
    html += '</span>';
  }
  html += '</div>';

  container.innerHTML = html;
}

/* ── Timeline Renderer ── */
function renderTimeline(container, rounds) {
  var html = '<div class="timeline-container">';
  for (var i = 0; i < rounds.length; i++) {
    var r = rounds[i];
    html += '<div class="timeline-round-label">' + escapeHtml(r.label) + '</div>';
    html += '<div class="timeline-round">';
    for (var j = 0; j < r.segments.length; j++) {
      var seg = r.segments[j];
      var color = MOVE_COLORS[seg.category] || '#888';
      html += '<div class="timeline-segment" style="flex-grow:' + seg.pct + ';background:' + color + '" title="' + escapeHtml(seg.name) + ' (' + seg.pct + '%)">';
      html += escapeHtml(seg.name);
      html += '</div>';
    }
    html += '</div>';
  }
  html += '</div>';
  container.innerHTML = html;
}

/* ── Render All Charts ── */
function renderAllCharts(w, bw) {
  var a = computeAnalytics(w, bw);

  // Update stat volume display
  var statVol = document.getElementById('statVolume');
  if (statVol) statVol.textContent = a.totalVolume.toLocaleString() + ' lb';

  // 1) Radar Chart
  (function() {
    var id = 'radarChart';
    _destroyChart(id);
    var ctx = document.getElementById(id);
    if (!ctx) return;
    var labels = Object.keys(w.profile);
    var data = labels.map(function(k) { return w.profile[k]; });
    _charts[id] = new Chart(ctx, {
      type: 'radar',
      data: {
        labels: labels,
        datasets: [{
          label: w.name,
          data: data,
          backgroundColor: 'rgba(221,107,32,.15)',
          borderColor: '#dd6b20',
          borderWidth: 2,
          pointBackgroundColor: '#dd6b20',
          pointRadius: 4
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          r: {
            min: 0,
            max: 10,
            ticks: { stepSize: 2, display: false },
            grid: { color: 'rgba(0,0,0,.08)' },
            pointLabels: { font: { size: 12, weight: '600' } }
          }
        },
        plugins: {
          legend: { display: false }
        }
      }
    });
  })();

  // 2) Gauge
  (function() {
    var el = document.getElementById('gaugeContainer');
    if (el) renderGauge(el, w.difficulty);
  })();

  // 3) Timeline
  (function() {
    var el = document.getElementById('timelineContainer');
    if (el) renderTimeline(el, w.rounds);
  })();

  // 4) Muscle Chart (doughnut)
  (function() {
    var id = 'muscleChart';
    _destroyChart(id);
    var ctx = document.getElementById(id);
    if (!ctx) return;
    var labels = Object.keys(a.muscleVol);
    var data = labels.map(function(k) { return Math.round(a.muscleVol[k]); });
    var colors = labels.map(function(k) { return MUSCLE_COLORS[k] || '#888'; });
    _charts[id] = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: labels,
        datasets: [{ data: data, backgroundColor: colors, borderWidth: 0 }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: true,
        cutout: '55%',
        plugins: {
          legend: { position: 'bottom', labels: { usePointStyle: true, pointStyle: 'circle', font: { size: 11 }, padding: 16 } }
        }
      }
    });
  })();

  // 5) Modality Chart (doughnut)
  (function() {
    var id = 'moveChart';
    _destroyChart(id);
    var ctx = document.getElementById(id);
    if (!ctx) return;
    var labels = Object.keys(a.moveVol);
    var data = labels.map(function(k) { return Math.round(a.moveVol[k]); });
    var colors = labels.map(function(k) { return MOVE_COLORS[k] || '#888'; });
    _charts[id] = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: labels,
        datasets: [{ data: data, backgroundColor: colors, borderWidth: 0 }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: true,
        cutout: '55%',
        plugins: {
          legend: { position: 'bottom', labels: { usePointStyle: true, pointStyle: 'circle', font: { size: 11 }, padding: 16 } }
        }
      }
    });
  })();

  // 6) Volume Chart (horizontal bar)
  (function() {
    var id = 'volChart';
    _destroyChart(id);
    var ctx = document.getElementById(id);
    if (!ctx) return;
    var labels = a.exVols.map(function(e) { return e.name; });
    var data = a.exVols.map(function(e) { return Math.round(e.volume); });
    _charts[id] = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: labels,
        datasets: [{
          data: data,
          backgroundColor: '#dd6b20',
          borderRadius: 6,
          barThickness: 28
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        indexAxis: 'y',
        scales: {
          x: { grid: { color: 'rgba(0,0,0,.06)' }, ticks: { callback: function(v) { return v.toLocaleString() + ' lb'; } } },
          y: { grid: { display: false }, ticks: { font: { weight: '600' } } }
        },
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: function(ctx) { return ctx.parsed.x.toLocaleString() + ' lb'; } } }
        }
      }
    });
  })();

  // 7) PPL Chart (doughnut)
  (function() {
    var id = 'pplChart';
    _destroyChart(id);
    var ctx = document.getElementById(id);
    if (!ctx) return;
    var labels = Object.keys(a.pplVol);
    var data = labels.map(function(k) { return Math.round(a.pplVol[k]); });
    var colors = labels.map(function(k) { return PPL_COLORS[k] || '#888'; });
    _charts[id] = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: labels,
        datasets: [{ data: data, backgroundColor: colors, borderWidth: 0 }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: true,
        cutout: '55%',
        plugins: {
          legend: { position: 'bottom', labels: { usePointStyle: true, pointStyle: 'circle', font: { size: 11 }, padding: 16 } }
        }
      }
    });
  })();

  // 8) Energy System Chart (doughnut)
  (function() {
    var id = 'energyChart';
    _destroyChart(id);
    var ctx = document.getElementById(id);
    if (!ctx) return;
    var labels = Object.keys(w.energy);
    var data = labels.map(function(k) { return w.energy[k]; });
    var colors = labels.map(function(k) { return ENERGY_COLORS[k] || '#888'; });
    _charts[id] = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: labels,
        datasets: [{ data: data, backgroundColor: colors, borderWidth: 0 }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: true,
        cutout: '55%',
        plugins: {
          legend: { position: 'bottom', labels: { usePointStyle: true, pointStyle: 'circle', font: { size: 11 }, padding: 16 } }
        }
      }
    });
  })();
}

/* ── Page Init ── */
function initWodPage(slug) {
  var w = WODS[slug];
  if (!w) { console.error('WOD not found: ' + slug); return; }

  var bwInput = document.getElementById('bwInput');
  var bw = bwInput ? parseInt(bwInput.value, 10) || 185 : 185;

  renderAllCharts(w, bw);

  if (bwInput) {
    bwInput.addEventListener('input', function() {
      var val = parseInt(this.value, 10);
      if (val > 0 && val < 1000) {
        renderAllCharts(w, val);
      }
    });
  }
}
