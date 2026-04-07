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
    about: '<p><strong>Fran is the most iconic CrossFit benchmark WOD.</strong> Created in the early days of CrossFit, it has become the universal measuring stick for fitness. The 21-15-9 rep scheme creates a descending ladder that feels deceptively manageable until the combination of barbell cycling and pull-up volume crushes your grip and lungs simultaneously.</p><p><strong>Strategy:</strong> Elite athletes go unbroken on all sets. For most, the key is managing the round of 21 — break thrusters into 12/9 or 15/6, then try to go unbroken on 15s and sprint the 9s. Pull-ups should stay unbroken as long as possible; once you break, the clock penalty adds up fast.</p><p><strong>Scaling:</strong> Reduce thruster weight to 75/55 lb or 65/45 lb. Substitute ring rows or banded pull-ups. The goal is to finish in under 10 minutes regardless of scale.</p>',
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
