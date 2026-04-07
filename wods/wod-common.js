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
