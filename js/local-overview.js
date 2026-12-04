// Desktop-only, read-only view over the canonical (already deduplicated) library.
(() => {
  const positive = n => typeof n === 'number' && Number.isFinite(n) && n > 0;
  function dayOf(workout) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(workout._calendarDay || '')) return workout._calendarDay;
    const d = new Date(workout.date);
    if (!Number.isFinite(+d)) return null;
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  }
  function offset(day, amount) {
    const d = new Date(`${day}T12:00:00`);
    d.setDate(d.getDate() + amount);
    return dayOf({date:d});
  }
  function summarize(rows) {
    const timed = rows.filter(w => positive(w.duration) || positive(w.movingTime));
    const types = { weightlifting:0, cardio:0, hiit:0, other:0 };
    for (const w of rows) types[Object.hasOwn(types,w.workoutType) ? w.workoutType : 'other']++;
    let loadKg = 0, loadedSets = 0, loggedSets = 0;
    for (const w of rows) for (const ex of w.exercises || []) for (const set of ex.sets || []) {
      if (set.isCompleted === false || set.type === 'warmup' || set.set_type === 'warmup') continue;
      if (!positive(set.reps)) continue;
      loggedSets++;
      const unit = String(set.unit || '').toLowerCase().replace(/s$/, '');
      if (!positive(set.weight) || !['lb','kg'].includes(unit) || /assisted/i.test(ex.exerciseType || ex.type || ex.name || '')) continue;
      loadKg += (unit === 'lb' ? set.weight / 2.20462 : set.weight) * set.reps;
      loadedSets++;
    }
    return { count:rows.length, days:new Set(rows.map(dayOf)).size, dayKeys:[...new Set(rows.map(dayOf))],
      minutes:timed.reduce((sum,w) => sum + (positive(w.duration) ? w.duration : w.movingTime)/60,0),
      timed:timed.length, types, loadKg, loadedSets, loggedSets };
  }
  // Same exercise, equipment and rep count only; no cross-sport or estimated PR.
  function bestSets(rows) {
    const result = new Map();
    for (const w of rows) for (const ex of w.exercises || []) for (const set of ex.sets || []) {
      if (!ex.name || !Number.isInteger(set.reps) || set.reps < 1 || set.reps > 12 || !positive(set.weight) || set.isCompleted === false || set.type === 'warmup' || set.set_type === 'warmup') continue;
      if (/assisted/i.test(ex.exerciseType || ex.type || ex.name)) continue;
      const unit = String(set.unit || '').toLowerCase().replace('lbs','lb').replace('kgs','kg');
      if (!['kg','lb'].includes(unit)) continue;
      const kg = unit === 'kg' ? set.weight : set.weight / 2.20462;
      const key = JSON.stringify([ex.name.trim().toLowerCase(), ex.equipment || '', ex.exerciseType || ex.type || '', set.reps]);
      if (!result.has(key) || result.get(key).kg < kg) result.set(key,{name:ex.name,reps:set.reps,kg,day:dayOf(w),workout:w});
    }
    return result;
  }
  function build(workouts, {days = 28, now = new Date()} = {}) {
    if (![7,28,84].includes(days)) days = 28;
    const today = dayOf({date:now});
    const start = offset(today,1-days), previousStart = offset(start,-days), previousEnd = offset(start,-1);
    const valid = workouts.filter(w => dayOf(w) && dayOf(w) <= today);
    const current = valid.filter(w => dayOf(w) >= start);
    const previous = valid.filter(w => dayOf(w) >= previousStart && dayOf(w) < start);
    const priorSets = bestSets(previous), improvements = [];
    for (const [key, value] of bestSets(current)) {
      const prior = priorSets.get(key);
      // Ignore floating-point differences caused only by unit conversion.
      if (prior && value.kg > prior.kg + .05) improvements.push({...value,previousKg:prior.kg,previousWorkout:prior.workout,change:(value.kg/prior.kg-1)*100});
    }
    improvements.sort((a,b) => b.change-a.change);
    const latest = valid.reduce((last,w) => !last || dayOf(w)>dayOf(last) ? w : last,null);
    return {days,start,end:today,previousStart,previousEnd,current:summarize(current),previous:summarize(previous),
      improvements:improvements.slice(0,3), latest,
      hasOlderHistory:valid.some(w=>dayOf(w)<start),
      missingDuration:current.filter(w=>!positive(w.duration)&&!positive(w.movingTime)).length,
      missingSets:current.filter(w=>w.workoutType==='weightlifting' && !(w.exercises||[]).some(ex=>(ex.sets||[]).length)).length,
      reviewCategories:current.filter(w=>w._classification?.review).length };
  }
  // Everyday comparisons are illustrative examples, not universal measurements.
  // Titanic: Paramount+ (194 min); ISS orbit: NASA (~90 min); water: USGS (~1 kg/L).
  const timeComparisons = [
    ['watching Titanic','🎬',194], ['an ISS orbit around Earth','🛰️',90], ['a coffee break','☕',15],
    ['a very long coffee break','☕',45], ['a power nap','😴',20], ['a full movie night','🍿',120],
    ['a microwave popcorn mission','🍿',3], ['a dramatic tea steep','🫖',5], ['a pizza in the oven','🍕',15],
    ['a slow Sunday brunch','🥞',90], ['a very ambitious shower concert','🚿',12], ['a karaoke song','🎤',4],
    ['a whole karaoke set','🎤',30], ['a playlist of workout bangers','🎵',45], ['a three-minute dance party','🪩',3],
    ['a full dance class','💃',60], ['a game of hide and seek','🙈',20], ['a board-game night','🎲',120],
    ['a suspiciously long board-game debate','🎲',30], ['a video-game session','🎮',60], ['a game loading screen','🎮',2],
    ['an epic boss fight','🐉',15], ['a puzzle-solving session','🧩',45], ['a nap interrupted by a cat','🐈',10],
    ['a dog walk around the block','🐕',15], ['a dog sniffing every tree','🐕',30], ['a leisurely park stroll','🌳',40],
    ['a garden watering session','🌱',20], ['a window-shopping expedition','🛍️',45], ['a grocery run','🛒',35],
    ['a heroic search for your keys','🔑',5], ['a fridge-door decision','🧀',2], ['a baking session','🍪',60],
    ['a batch of cookies baking','🍪',12], ['a loaf of bread baking','🍞',40], ['a homemade-pasta adventure','🍝',90],
    ['a dinner date','🍽️',90], ['a dishwashing session','🧽',15], ['a living-room tidy','🧹',20],
    ['a laundry cycle','🧺',50], ['a laundry-folding marathon','🧺',25], ['a bus ride','🚌',30],
    ['a pretend road-trip leg','🚗',120], ['a short flight','✈️',90], ['a reading chapter','📖',20],
    ['a bedtime story','📚',10], ['a podcast episode','🎧',45], ['a video-call catch-up','📱',30],
    ['a no-meetings focus session','🧠',50], ['a ridiculously long team meeting','💼',75],
  ].map(([name,icon,minutes]) => ({name,icon,base:minutes,assumption:`${minutes} min each`}));
  const weightComparisons = [
    ['a standard barbell','🏋️',20], ['an adult male African elephant','🐘',6000], ['a very patient house cat','🐈',4],
    ['a small dog who wants a carry','🐕',8], ['a big dog who thinks they are small','🐕',30], ['a sleeping panda plush','🧸',1],
    ['a backpack full of books','🎒',8], ['a school backpack','🎒',5], ['a suitcase packed for a weekend','🧳',12],
    ['an overpacked holiday suitcase','🧳',23], ['a carry-on suitcase','🧳',10], ['a full grocery bag','🛍️',7],
    ['a heroic bag of potatoes','🥔',5], ['a mountain of potatoes','🥔',25], ['a watermelon','🍉',5],
    ['a pumpkin ready for Halloween','🎃',8], ['a giant pumpkin contender','🎃',100], ['a bowling ball','🎳',7],
    ['a basketball','🏀',0.6], ['a soccer ball','⚽',0.45], ['a kettlebell','🏋️',16],
    ['a small dumbbell','💪',5], ['a pair of 10 kg dumbbells','💪',20], ['a 20 kg plate','🏋️',20],
    ['a stack of five 20 kg plates','🏋️',100], ['a full 1 L water bottle','💧',1], ['a 2 L bottle of water','💧',2],
    ['a 500 mL bottle of water','💧',0.5], ['a 250 mL glass of water','💧',0.25], ['a 10 L bucket of water','🪣',10],
    ['a 20 L water jug','🪣',20], ['a bathtub with 150 L of water','🛁',150], ['a 1,000 L tank of water','💦',1000],
    ['a 50 L aquarium of water','🐠',50], ['a 5 L watering can of water','🌱',5], ['a tiny 100 mL espresso cup of water','☕',0.1],
    ['a bicycle','🚲',12], ['an e-bike','🚲',25], ['a comfy armchair','🪑',30],
    ['a dining chair','🪑',6], ['a sofa','🛋️',80], ['a small fridge','🧊',40],
    ['a washing machine','🧺',70], ['a grand piano','🎹',300], ['a guitar','🎸',3],
    ['a stack of ten books','📚',5], ['a laptop','💻',2], ['a tiny toy car','🚗',0.1],
    ['a compact car','🚙',1400], ['a pickup truck','🛻',2200],
  ].map(([name,icon,kg]) => ({name,icon,base:kg,assumption:`~${kg.toLocaleString()} kg each${/water/i.test(name) ? ' · water only' : ''}`}));
  window.BarbellisticsLocalOverview = {build, timeComparisons, weightComparisons};
  if (!window.barbellisticsLocal) return;
  _validTabs.add('highlights');
  const tabButton = document.createElement('button');
  tabButton.className = 'tab'; tabButton.hidden = true;
  tabButton.setAttribute('onclick', "switchTab('highlights')");
  document.querySelector('.tabs').append(tabButton);
  const tabPanel = document.createElement('section');
  tabPanel.id = 'tab-highlights'; tabPanel.className = 'tab-content';
  document.getElementById('tab-overview').after(tabPanel);
  let days = 28;
  let evidenceWorkouts = [];
  let dayWorkouts = [];
  let timeComparisonIndex = Math.floor(Math.random() * timeComparisons.length);
  let weightComparisonIndex = Math.floor(Math.random() * weightComparisons.length);
  const nextComparison = (index, size) => (index + 1 + Math.floor(Math.random() * (size - 1))) % size;
  let previousWorkoutList = null;
  const closeDetail = closeWorkoutDetail;
  closeWorkoutDetail = function(...args) {
    const result = closeDetail.apply(this, args);
    if (previousWorkoutList) { _wlFiltered = previousWorkoutList; previousWorkoutList = null; }
    return result;
  };
  const escape = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const format = n => n.toLocaleString(undefined,{maximumFractionDigits:1});
  const date = day => new Date(`${day}T12:00:00`).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'});
  const change = (a,b) => b ? `${a-b>0?'+':''}${format(a-b)} vs previous ${days} days` : 'No previous-period baseline';
  function render() {
    const tab = document.getElementById('tab-highlights');
    if (!tab) return;
    let panel = document.getElementById('athlete-overview');
    if (!panel) {
      panel = document.createElement('section'); panel.id = 'athlete-overview'; panel.setAttribute('aria-label','Athlete overview');
      tab.append(panel);
      panel.addEventListener('change',e=>{if(e.target.id==='athlete-overview-period'){
        days=Number(e.target.value);
        timeComparisonIndex=nextComparison(timeComparisonIndex,timeComparisons.length);
        weightComparisonIndex=nextComparison(weightComparisonIndex,weightComparisons.length);
        render();
      }});
      panel.addEventListener('click',e=>{
        const day = e.target.closest('[data-overview-day]');
        if (day) {
          dayWorkouts = allWorkouts.filter(w => dayOf(w) === day.dataset.overviewDay);
          if (dayWorkouts.length === 1) {
            if (!previousWorkoutList) previousWorkoutList = _wlFiltered;
            _wlFiltered = dayWorkouts; openWorkoutDetail(0);
          } else if (dayWorkouts.length > 1) {
            const picker = panel.querySelector('.glance-day-picker');
            picker.hidden = false;
            picker.innerHTML = `<p>Workouts on ${date(day.dataset.overviewDay)}</p>${dayWorkouts.map((w,i)=>`<button type="button" data-day-workout="${i}">${escape(w.dayName || w.name || 'Workout')}</button>`).join('')}`;
            picker.querySelector('button')?.focus();
          }
          return;
        }
        const selected = e.target.closest('[data-day-workout]');
        if (selected) {
          const index = Number(selected.dataset.dayWorkout);
          if (!dayWorkouts[index] || !allWorkouts.includes(dayWorkouts[index])) return;
          if (!previousWorkoutList) previousWorkoutList = _wlFiltered;
          _wlFiltered = dayWorkouts; openWorkoutDetail(index); return;
        }
        const evidence = e.target.closest('[data-overview-evidence]');
        if (evidence) {
          const workout = evidenceWorkouts[Number(evidence.dataset.overviewEvidence)];
          if (!workout || !allWorkouts.includes(workout)) return;
          if (!previousWorkoutList) previousWorkoutList = _wlFiltered;
          _wlFiltered = [workout];
          openWorkoutDetail(0);
          return;
        }
        const button=e.target.closest('[data-overview-tab]');if(button)switchTab(button.dataset.overviewTab);
      });
    }
    const model = build(allWorkouts,{days});
    const current = model.current, previous = model.previous;
    evidenceWorkouts = model.improvements.flatMap(item=>[item.previousWorkout,item.workout]);
    const weight = kg => `${format(dispUnit()==='kg'?kg:kg*2.20462)} ${dispUnit()}`;
    const timeExample = timeComparisons[timeComparisonIndex];
    const weightExample = weightComparisons[weightComparisonIndex];
    const ratio = value => value < 0.01 ? 'less than 0.01' : `~${value < 0.1 ? value.toLocaleString(undefined,{maximumFractionDigits:2}) : format(value)}`;
    const attention = [];
    if (!current.count) attention.push('No workouts recorded in this window. Import history or log a workout to fill it.');
    if (!previous.count) attention.push('No workouts in the previous window. A change cannot be calculated; missing history is not zero training.');
    if (model.missingDuration) attention.push(`${model.missingDuration} of ${current.count} sessions have no recorded duration. Time totals are incomplete.`);
    if (model.missingSets) attention.push(`${model.missingSets} lifting sessions have no individual sets. They count as sessions, but cannot support set comparisons.`);
    if (model.reviewCategories) attention.push(`${model.reviewCategories} session categories need review in All Workouts → Sources.`);
    if (!attention.length) attention.push('No missing durations or unclassified sessions in this window. This is a data check, not a recovery assessment.');
    const mix = Object.entries(current.types).filter(([,n])=>n).map(([t,n])=>`<div class="glance-mix-item" data-kind="${t}"><span class="glance-mix-icon" aria-hidden="true">${{weightlifting:'◆',cardio:'●',hiit:'✦',other:'•'}[t]}</span><span>${{weightlifting:'Lifting',cardio:'Cardio',hiit:'HIIT',other:'Other'}[t]}</span><strong>${n}</strong></div>`).join('');
    const active = new Set(current.dayKeys);
    const dots = Array.from({length:days},(_,i)=>{const day=offset(model.start,i), recorded=active.has(day);return recorded ? `<button type="button" class="glance-day is-recorded" data-overview-day="${day}" title="Open workouts from ${date(day)}" aria-label="Open workouts from ${date(day)}"></button>` : `<span class="glance-day" title="${date(day)}: no workout recorded" aria-hidden="true"></span>`;}).join('');
    const tiles = Object.entries(current.types).filter(([,n])=>n).map(([t,n])=>`<i data-kind="${t}" style="width:${(100*n/current.count).toFixed(2)}%"></i>`).join('');
    panel.innerHTML = `<div class="athlete-overview-heading"><div><p class="athlete-overview-eyebrow">${_usingSampleData?'SAMPLE LIBRARY · ':''}YOUR TRAINING AT A GLANCE</p><h2>Your training story</h2><p>${date(model.start)} – ${date(model.end)}</p></div><label>Summary window<select class="local-unit" id="athlete-overview-period"><option value="7" ${days===7?'selected':''}>Last 7 days</option><option value="28" ${days===28?'selected':''}>Last 28 days</option><option value="84" ${days===84?'selected':''}>Last 84 days</option></select></label></div>
      <section class="glance-hero" aria-label="Training summary"><div class="glance-hero-copy"><p class="glance-kicker">YOUR LAST ${days} DAYS</p><h3>Every session<br><span>adds to your story.</span></h3><p>A look at what you recorded, how you trained, and the progress your data can show.</p><p class="glance-hero-compare">Compared with ${date(model.previousStart)} – ${date(model.previousEnd)}. Includes today; more training is not always better.</p><button type="button" class="glance-hero-link" data-overview-tab="workouts">View all workouts <span aria-hidden="true">→</span></button></div><div class="glance-orbit" role="img" style="--glance-progress:${(100*current.days/days).toFixed(2)}%" aria-label="${current.days} ${current.days===1?'day':'days'} with training out of ${days}"><div class="glance-orbit-inner"><strong>${current.days}</strong><span>ACTIVE DAYS</span><small>of ${days} days</small></div></div></section>
      <div class="athlete-overview-metrics"><article><span>Sessions recorded</span><strong>${current.count}</strong><small>${change(current.count,previous.count)}</small></article><article><span>Days with training</span><strong>${current.days}<em> / ${days}</em></strong><small>${change(current.days,previous.days)}</small></article><article><span>Approx. minutes</span><strong>${current.timed?`~${format(Math.round(current.minutes))}`:'—'}</strong><small>${current.timed} of ${current.count} sessions have duration${current.timed < current.count ? ' · incomplete' : ''}</small></article><article><span>Recorded weight × reps</span><strong>${current.loadedSets?`~${weight(current.loadKg)}`:'—'}</strong><small>${current.loadedSets} weighted ${current.loadedSets===1?'set':'sets'} · cumulative, not a single lift</small></article><article><span>Logged working sets</span><strong>${current.loggedSets || '—'}</strong><small>Completed sets with reps, excluding marked warm-ups</small></article></div>
      <div class="glance-fun" aria-label="Fun comparisons"><article class="glance-fun-card" data-comparison-index="${timeComparisonIndex}"><span class="glance-fun-icon" aria-hidden="true">${timeExample.icon}</span><div class="glance-fun-content"><span class="glance-fun-label">TIME, REIMAGINED</span><strong>${current.timed ? `${ratio(current.minutes/timeExample.base)} × ${timeExample.name}` : 'No recorded minutes yet'}</strong><small>${current.timed ? `Example: ${timeExample.assumption}${current.timed < current.count ? ' · recorded time is incomplete' : ''}.` : 'Add workout duration to see a comparison.'}</small></div></article><article class="glance-fun-card" data-comparison-index="${weightComparisonIndex}"><span class="glance-fun-icon" aria-hidden="true">${weightExample.icon}</span><div class="glance-fun-content"><span class="glance-fun-label">WEIGHT, REIMAGINED</span><strong>${current.loadedSets ? `${ratio(current.loadKg/weightExample.base)} × ${weightExample.name}` : 'No weighted sets recorded yet'}</strong><small>${current.loadedSets ? `Example: ${weightExample.assumption}. Cumulative load × reps; not one lift.` : 'Log weighted sets with units to see a comparison.'}</small></div></article></div>
      <div class="glance-activity"><section class="athlete-overview-card glance-calendar"><div class="glance-section-title"><div><p class="athlete-overview-eyebrow">YOUR RHYTHM</p><h3>Days you showed up</h3></div><strong>${current.days} <small>/ ${days} days</small></strong></div><div class="glance-days" role="group" aria-label="${current.days} ${current.days===1?'day':'days'} with training recorded out of ${days} days">${dots}</div><div class="glance-day-picker" hidden></div><p>Choose a highlighted day to open its workout. Empty dots mean no workout was recorded.</p></section><section class="athlete-overview-card glance-split"><p class="athlete-overview-eyebrow">YOUR MIX</p><h3>How you trained</h3><p>${current.count} recorded ${current.count===1?'session':'sessions'} in this window</p><div class="glance-split-bar" aria-hidden="true">${tiles}</div><div class="athlete-overview-mix">${mix || '<span>No sessions in this window</span>'}</div></section></div>
      <div class="athlete-overview-details"><article class="athlete-overview-card"><p class="athlete-overview-eyebrow">YOUR WINS</p><h3>Heavier sets, same reps</h3><p>Best recorded load for the same exercise, equipment and rep count (1–12 reps) in each window. These are observed set results, not a strength or recovery diagnosis.</p>${model.improvements.length?`<ul class="athlete-overview-results">${model.improvements.map((item,index)=>`<li><div class="glance-win-medal" aria-hidden="true">✦</div><div class="glance-win-content"><div class="glance-win-heading"><strong>${escape(item.name)}</strong><span class="glance-win-badge">+${format(item.change)}%</span></div><span class="glance-win-lift">${weight(item.previousKg)} <i>→</i> <b>${weight(item.kg)}</b> <small>× ${item.reps} reps</small></span><small>${date(item.day)} · same exercise and reps</small><div class="athlete-overview-evidence"><button type="button" class="btn btn-secondary" data-overview-evidence="${index*2}">Previous workout</button><button type="button" class="btn btn-secondary" data-overview-evidence="${index*2+1}">Current workout</button></div></div></li>`).join('')}</ul>`:`<div class="athlete-overview-empty">${previous.count?'No higher comparable loaded sets recorded. Different exercises, missing sets or a different rep count may explain this.':'A previous window with matching loaded sets is needed to show improvements.'}</div>`}<button type="button" class="btn btn-secondary" data-overview-tab="progress">Explore strength progress</button></article>
      <article class="athlete-overview-card"><p class="athlete-overview-eyebrow">THE FULL PICTURE</p><h3>Know the limits of your data</h3><div class="glance-coverage"><div><span>Sessions with duration</span><strong>${current.timed} / ${current.count}</strong></div><div><span>Lifting sessions with sets</span><strong>${current.types.weightlifting-model.missingSets} / ${current.types.weightlifting}</strong></div><div><span>Sessions needing category review</span><strong>${model.reviewCategories}</strong></div></div><ul class="athlete-overview-attention">${attention.map(line=>`<li>${escape(line)}</li>`).join('')}</ul><p>Recovery, pain, sleep and readiness are not measured here. Session counts and time cannot establish their cause or tell you whether to train.</p><div class="glance-latest"><span>LATEST RECORDED SESSION</span><strong>${model.latest?escape(model.latest.dayName || model.latest.name || 'Workout'):'No workouts yet'}</strong><small>${model.latest?date(dayOf(model.latest)):'Import or log a workout to get started.'}</small></div><button type="button" class="btn btn-secondary" data-overview-tab="workouts">Review workouts</button></article></div>`;
  }
  // Narrow desktop hooks: preserve the shared renderers and every existing chart.
  const renderTab = _renderForTab;
  _renderForTab = function(name,fw) {const result=renderTab(name,fw);if(name==='highlights')render();return result;};
  const invalidate = invalidateRenderCache;
  invalidateRenderCache = function() { invalidate(); _tabDirty.highlights = true; };
  _tabDirty.highlights = true;
  const refresh = refreshAllCharts;
  refreshAllCharts = function(...args) {const result=refresh.apply(this,args);if(_getActiveTab()==='highlights' && !getFilteredWorkouts().length)render();return result;};
})();
