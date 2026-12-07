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
  const span = (start, end) => (Date.parse(end) - Date.parse(start)) / 86400000 + 1;
  const duration = workout => positive(workout.duration) ? workout.duration
    : positive(workout.movingTime) ? workout.movingTime : 0;
  const workSet = set => set.isCompleted !== false && set.type !== 'warmup' && set.set_type !== 'warmup';
  function summarize(rows) {
    const timed = rows.filter(w => duration(w));
    const types = { weightlifting:0, cardio:0, hiit:0, other:0 };
    for (const w of rows) types[Object.hasOwn(types,w.workoutType) ? w.workoutType : 'other']++;
    let loadKg = 0, loadedSets = 0, loggedSets = 0;
    for (const w of rows) for (const ex of w.exercises || []) for (const set of ex.sets || []) {
      if (!workSet(set)) continue;
      if (!positive(set.reps)) continue;
      loggedSets++;
      const unit = String(set.unit || '').toLowerCase().replace(/s$/, '');
      if (!positive(set.weight) || !['lb','kg'].includes(unit) || /assisted/i.test(ex.exerciseType || ex.type || ex.name || '')) continue;
      loadKg += (unit === 'lb' ? set.weight / 2.20462 : set.weight) * set.reps;
      loadedSets++;
    }
    return { count:rows.length, days:new Set(rows.map(dayOf)).size, dayKeys:[...new Set(rows.map(dayOf))],
      minutes:timed.reduce((sum,w) => sum + duration(w)/60,0),
      timed:timed.length, types, loadKg, loadedSets, loggedSets };
  }
  // Same exercise, equipment and rep count only; no cross-sport or estimated PR.
  function bestSets(rows) {
    const result = new Map();
    for (const w of rows) for (const ex of w.exercises || []) for (const set of ex.sets || []) {
      if (!ex.name || !Number.isInteger(set.reps) || set.reps < 1 || set.reps > 12 || !positive(set.weight) || !workSet(set)) continue;
      if (/assisted/i.test(ex.exerciseType || ex.type || ex.name)) continue;
      const unit = String(set.unit || '').toLowerCase().replace('lbs','lb').replace('kgs','kg');
      if (!['kg','lb'].includes(unit)) continue;
      const kg = unit === 'kg' ? set.weight : set.weight / 2.20462;
      const key = JSON.stringify([ex.name.trim().toLowerCase(), ex.equipment || '', ex.exerciseType || ex.type || '', set.reps]);
      if (!result.has(key) || result.get(key).kg < kg) result.set(key,{name:ex.name,reps:set.reps,kg,day:dayOf(w),workout:w});
    }
    return result;
  }
  function bodyweightSets(rows) {
    const best = new Map(), externallyLoaded = new Set();
    for (const workout of rows) for (const exercise of workout.exercises || []) {
      const name = exercise.name?.trim();
      const equipment = (exercise.equipment || '').trim().toLowerCase();
      const type = (exercise.exerciseType || exercise.type || '').toLowerCase();
      if (!name || /assist|duration|distance/.test(`${type} ${name.toLowerCase()} ${equipment}`)) continue;
      const key = JSON.stringify([name.toLowerCase(), equipment]);
      const sets = (exercise.sets || []).filter(workSet);
      if (type === 'bodyweight_weighted' || sets.some(set => Number(set.weight) !== 0 && set.weight != null)) {
        externallyLoaded.add(key);
      }
      const knownBodyweight = ['reps_only','bodyweight'].includes(type) || /^body ?weight$/.test(equipment);
      if (!knownBodyweight && equipment) continue;
      for (const set of sets) {
        if (!Number.isInteger(set.reps) || set.reps <= 0 || (!knownBodyweight && set.weight !== 0)) continue;
        if (!best.has(key) || best.get(key).value < set.reps) best.set(key, {name, value:set.reps, workout});
      }
    }
    return {best, externallyLoaded};
  }
  // Compare the longest single recorded session within the same endurance sport.
  const enduranceSports = {
    Run:'Run', TrailRun:'Trail run', VirtualRun:'Virtual run', Ride:'Ride', VirtualRide:'Virtual ride',
    MountainBikeRide:'Mountain bike ride', GravelRide:'Gravel ride', Swim:'Swim', Rowing:'Row', Walk:'Walk', Hike:'Hike',
  };
  function longestDistances(rows) {
    const best = new Map();
    for (const workout of rows) {
      const sport = workout.stravaType;
      if (workout.workoutType !== 'cardio' || !Object.hasOwn(enduranceSports,sport) || !positive(workout.distance)) continue;
      if (!best.has(sport) || best.get(sport).value < workout.distance) {
        best.set(sport, {name:enduranceSports[sport], value:workout.distance, workout});
      }
    }
    return best;
  }
  function bestChange(current, previous, excluded = new Set()) {
    let winner = null;
    for (const [key, entry] of current) {
      const prior = previous.get(key);
      if (excluded.has(key) || !prior || entry.value <= prior.value) continue;
      const change = (entry.value/prior.value - 1)*100;
      if (!winner || change > winner.change) winner = {...entry, previousValue:prior.value, previousWorkout:prior.workout, change};
    }
    return winner;
  }
  function timeline(rows, start, end) {
    const days = span(start, end);
    const unit = days <= 84 ? 'week' : days <= 730 ? 'month' : 'year';
    const buckets = [];
    for (let first = start; first <= end;) {
      const [year, month] = first.split('-').map(Number);
      const next = unit === 'week' ? offset(first, 7) : unit === 'month'
        ? dayOf({date:new Date(year, month, 1)}) : `${year + 1}-01-01`;
      buckets.push({start:first, end:next > end ? end : offset(next, -1), count:0, timed:0, minutes:0});
      first = next;
    }
    for (const workout of rows) {
      const day = dayOf(workout);
      const bucket = buckets.find(({start, end}) => day >= start && day <= end);
      if (!bucket) continue;
      bucket.count++;
      const seconds = duration(workout);
      if (seconds) { bucket.timed++; bucket.minutes += seconds/60; }
    }
    return {unit, buckets};
  }
  function build(workouts, {days = 28, now = new Date(), range, previousRange} = {}) {
    const today = dayOf({date:now});
    const valid = workouts.filter(w => dayOf(w) && dayOf(w) <= today);
    const firstRecorded = valid.reduce((first, w) => dayOf(w) < first ? dayOf(w) : first, today);
    const start = range ? range.start || firstRecorded : offset(today, 1 - days);
    const end = range?.end || today;
    days = span(start, end);
    const comparison = range ? previousRange : { start:offset(start,-days), end:offset(start,-1) };
    const previousStart = comparison?.start, previousEnd = comparison?.end;
    const current = valid.filter(w => dayOf(w) >= start && dayOf(w) <= end);
    const previous = comparison ? valid.filter(w => dayOf(w) >= previousStart && dayOf(w) <= previousEnd) : [];
    const priorSets = bestSets(previous), improvements = [];
    for (const [key, value] of bestSets(current)) {
      const prior = priorSets.get(key);
      // Ignore floating-point differences caused only by unit conversion.
      if (prior && value.kg > prior.kg + .05) improvements.push({...value,previousKg:prior.kg,previousWorkout:prior.workout,change:(value.kg/prior.kg-1)*100});
    }
    improvements.sort((a,b) => b.change-a.change);
    const currentReps = bodyweightSets(current), previousReps = bodyweightSets(previous);
    const reps = bestChange(currentReps.best, previousReps.best,
      new Set([...currentReps.externallyLoaded, ...previousReps.externallyLoaded]));
    const distance = bestChange(longestDistances(current), longestDistances(previous));
    const recent = [...current].sort((a,b) => dayOf(b).localeCompare(dayOf(a)) || b.date-a.date).slice(0,10);
    return {days,start,end,previousStart,previousEnd,current:summarize(current),previous:summarize(previous),
      improvements:improvements.slice(0,3), reps, distance, recent, latest:recent[0] || null,
      timeline:timeline(current,start,end),
      missingDuration:current.filter(w=>!positive(w.duration)&&!positive(w.movingTime)).length,
      missingSets:current.filter(w=>w.workoutType==='weightlifting' && !(w.exercises||[]).some(ex=>(ex.sets||[]).length)).length,
      reviewCategories:current.filter(w=>w._classification?.review).length,
      reviewDuplicates:current.filter(w=>w._possibleDuplicates?.length).length };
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
  const tab = document.getElementById('tab-overview');
  const volumeStats = document.getElementById('volume-stats');
  const weeklyCharts = document.getElementById('weeklyVolumeChart').closest('.charts-row');
  const topExercises = document.getElementById('topExChart').closest('.chart-card');
  volumeStats.after(weeklyCharts, topExercises);
  topExercises.classList.add('desktop-volume-exercises');
  let evidenceWorkouts = [];
  let recentWorkouts = [];
  let dayWorkouts = [];
  // The Workout Calendar (type colours, effort shading, type filter) lives in the shared markup.
  // Overview hosts that one card, full width, instead of drawing a second calendar.
  const calendarCard = tab.querySelector(':scope > .cal-outer');
  calendarCard?.classList.add('glance-calendar');
  const dayPicker = Object.assign(document.createElement('div'), {className:'glance-day-picker', hidden:true});
  calendarCard?.append(dayPicker);
  let rhythmMetric = 'sessions';
  let comparisonWindow = '';
  let timeComparisonIndex = -1;
  let weightComparisonIndex = -1;
  function nextComparison(examples, total, previous, sameWindow) {
    const options = examples.map((_, index) => index);
    const fits = options.filter(index => {
      const ratio = total / examples[index].base;
      return ratio >= 0.5 && ratio <= 100;
    });
    if (sameWindow && (fits.includes(previous) || !fits.length)) return previous;
    const pool = (fits.length ? fits : options).filter(index => index !== previous);
    return pool.length ? pool[Math.floor(Math.random() * pool.length)] : previous;
  }
  const escape = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const format = n => n.toLocaleString(undefined,{maximumFractionDigits:1});
  const atNoon = day => new Date(`${day}T12:00:00`);
  const date = (day, weekday) => atNoon(day).toLocaleDateString(undefined,
    {weekday, month:'short', day:'numeric', year:'numeric'});
  const rhythmDate = new Intl.DateTimeFormat(undefined, {month:'short',day:'numeric'});
  const rhythmMonth = new Intl.DateTimeFormat(undefined, {month:'short',year:'2-digit'});
  function approximateTime(minutes) {
    if (minutes < 5) return 'Under 5 min';
    if (minutes < 60) return `~${Math.round(minutes / 5) * 5} min`;
    const hours = minutes / 60;
    const step = hours < 10 ? 0.5 : hours < 50 ? 1 : 5;
    return `~${format(Math.round(hours / step) * step)} hr`;
  }
  const roundWeight = new Intl.NumberFormat(undefined, {maximumSignificantDigits:2});
  function reimagine(total, example) {
    const ratio = total / example.base;
    if (ratio < 0.25) return `A small fraction of ${example.name}`;
    if (ratio < 0.75) return `About half of ${example.name}`;
    if (ratio < 1.5) return `About ${example.name}`;
    return `About ${roundWeight.format(Math.round(ratio))} × ${example.name}`;
  }
  function renderRhythm(model) {
    const {unit, buckets} = model.timeline;
    const title = unit === 'week' ? 'Week by week' : unit === 'month' ? 'Month by month' : 'Year by year';
    const isTime = rhythmMetric === 'time';
    const valueOf = bucket => isTime ? bucket.minutes : bucket.count;
    const max = Math.max(1, ...buckets.map(valueOf));
    const bars = buckets.map(bucket => {
      const start = atNoon(bucket.start), end = atNoon(bucket.end);
      const label = unit === 'year' ? start.getFullYear() : unit === 'month' ? rhythmMonth.format(start)
        : bucket.start === bucket.end ? rhythmDate.format(start) : rhythmDate.formatRange(start,end);
      const time = bucket.count ? bucket.timed ? approximateTime(bucket.minutes) : 'No time logged' : '0 min';
      return `<li><span>${label}</span><strong>${isTime ? time : bucket.count}</strong>
        <div class="glance-rhythm-track" aria-hidden="true"><span style="inline-size:${100*valueOf(bucket)/max}%"></span></div>
        ${isTime && bucket.timed > 0 && bucket.timed < bucket.count ? `<small>${bucket.timed} of ${bucket.count} timed</small>` : ''}</li>`;
    }).join('');
    return `<div class="glance-section-title"><h3>${title}</h3><div class="glance-rhythm-choice" role="group" aria-label="Training rhythm metric">
      <button type="button" class="mtog ${isTime ? '' : 'active'}" data-rhythm-metric="sessions" aria-pressed="${!isTime}">Sessions</button>
      <button type="button" class="mtog ${isTime ? 'active' : ''}" data-rhythm-metric="time" aria-pressed="${isTime}">Time</button>
      </div></div>${model.current.count ? `<ol class="glance-rhythm-bars">${bars}</ol>` : '<p>No workouts recorded in this period.</p>'}`;
  }
  // Recent workouts fills the height of Your Wins beside it, so neither card ends in a blank.
  function balanceRecent(panel) {
    const details = panel.querySelector('.athlete-overview-details');
    const wins = details?.querySelector('.glance-wins'), recent = details?.querySelector('.glance-recent-card');
    const list = recent?.querySelector('.glance-recent');
    if (!list) return;
    const items = [...list.children];
    const sideBySide = getComputedStyle(details).gridTemplateColumns.trim().split(/\s+/).length > 1;
    wins.style.alignSelf = recent.style.alignSelf = 'start';
    const target = wins.offsetHeight;
    if (!sideBySide || !target) items.splice(5).forEach(item => item.remove());
    else while (items.length > 3 && recent.offsetHeight > target) items.pop().remove();
    wins.style.alignSelf = recent.style.alignSelf = '';
  }
  // Long periods show more months than fit; arrows, a range label and edge fades say so.
  const calScroller = calendarCard?.querySelector('.cal-scroll');
  const calNav = Object.assign(document.createElement('div'), {className:'glance-cal-nav', hidden:true});
  calNav.innerHTML = `<span class="glance-cal-range" aria-live="polite"></span><button type="button" class="glance-cal-step" data-cal-step="-1" aria-label="Earlier months" title="Earlier months">‹</button><button type="button" class="glance-cal-step" data-cal-step="1" aria-label="Later months" title="Later months">›</button>`;
  if (calScroller) {
    calScroller.before(calNav);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    calNav.addEventListener('click', event => {
      const step = event.target.closest('[data-cal-step]');
      if (step) calScroller.scrollBy({left:Number(step.dataset.calStep) * calScroller.clientWidth, behavior:reduced.matches ? 'auto' : 'smooth'});
    });
    let queued = false;
    const queue = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; updateCalendarNav(); }); } };
    calScroller.addEventListener('scroll', queue, {passive:true});
    new ResizeObserver(queue).observe(calScroller);
    new MutationObserver(queue).observe(calScroller, {childList:true, subtree:true});
  }
  const shortMonth = name => { const [month, year] = name.split(' '); return {month:month.slice(0,3), year}; };
  function updateCalendarNav() {
    const max = calScroller.scrollWidth - calScroller.clientWidth;
    const months = [...calScroller.querySelectorAll('.cal-month')];
    const scrollable = max > 2 && months.length > 1;
    calNav.hidden = !scrollable;
    calScroller.classList.toggle('has-before', scrollable && calScroller.scrollLeft > 2);
    calScroller.classList.toggle('has-after', scrollable && calScroller.scrollLeft < max - 2);
    if (!scrollable) return;
    const left = calScroller.scrollLeft, right = left + calScroller.clientWidth;
    const origin = calScroller.getBoundingClientRect().left - left;
    const visible = months.filter(m => { const box = m.getBoundingClientRect(); return box.left - origin >= left - 4 && box.right - origin <= right + 4; });
    const first = visible[0] || months[0], last = visible.at(-1) || first;
    const earlier = months.indexOf(first), later = months.length - 1 - months.indexOf(last);
    const a = shortMonth(first.querySelector('.cal-month-name')?.textContent || ''), b = shortMonth(last.querySelector('.cal-month-name')?.textContent || '');
    const range = first === last ? `${a.month} ${a.year}` : a.year === b.year ? `${a.month} – ${b.month} ${b.year}` : `${a.month} ${a.year} – ${b.month} ${b.year}`;
    const months_ = n => `${n} ${n === 1 ? 'month' : 'months'}`;
    const more = [earlier ? `${months_(earlier)} earlier` : '', later ? `${months_(later)} later` : ''].filter(Boolean).join(' · ');
    calNav.querySelector('.glance-cal-range').textContent = more ? `${range} · ${more}` : range;
    calNav.querySelector('[data-cal-step="-1"]').disabled = !earlier;
    calNav.querySelector('[data-cal-step="1"]').disabled = !later;
  }
  let overviewModel;
  function render() {
    let panel = document.getElementById('athlete-overview');
    if (!panel) {
      panel = document.createElement('section'); panel.id = 'athlete-overview'; panel.setAttribute('aria-label','Athlete overview');
      tab.append(panel);
      panel.addEventListener('click',e=>{
        const metricButton = e.target.closest('[data-rhythm-metric]');
        if (metricButton) {
          rhythmMetric = metricButton.dataset.rhythmMetric;
          const rhythm = panel.querySelector('.glance-rhythm');
          rhythm.innerHTML = renderRhythm(overviewModel);
          rhythm.querySelector(`[data-rhythm-metric="${rhythmMetric}"]`).focus();
          return;
        }
        const day = e.target.closest('.glance-calendar [data-goto-date]');
        if (day) {
          // Stay on Overview: one workout opens directly, several offer a choice.
          e.stopPropagation();
          dayWorkouts = allWorkouts.filter(w => dayOf(w) === day.dataset.gotoDate);
          if (dayWorkouts.length === 1) {
            window.BarbellisticsLocalUI.openEvidence(dayWorkouts);
          } else if (dayWorkouts.length > 1) {
            const picker = panel.querySelector('.glance-day-picker');
            picker.hidden = false;
            picker.innerHTML = `<p>Workouts on ${date(day.dataset.gotoDate,'long')}</p>${dayWorkouts.map((w,i)=>`<button type="button" data-day-workout="${i}">${escape(w.dayName || w.name || 'Workout')}</button>`).join('')}`;
            picker.querySelector('button')?.focus();
          }
          return;
        }
        const selected = e.target.closest('[data-day-workout]');
        if (selected) {
          const index = Number(selected.dataset.dayWorkout);
          if (!dayWorkouts[index] || !allWorkouts.includes(dayWorkouts[index])) return;
          window.BarbellisticsLocalUI.openEvidence(dayWorkouts, index);
          return;
        }
        const evidence = e.target.closest('[data-overview-evidence]');
        if (evidence) {
          const workout = evidenceWorkouts[Number(evidence.dataset.overviewEvidence)];
          if (!workout || !allWorkouts.includes(workout)) return;
          window.BarbellisticsLocalUI.openEvidence([workout]);
          return;
        }
        const recent = e.target.closest('[data-overview-recent]');
        if (recent) {
          const index = Number(recent.dataset.overviewRecent);
          if (allWorkouts.includes(recentWorkouts[index])) window.BarbellisticsLocalUI.openEvidence(recentWorkouts, index);
          return;
        }
        const review = e.target.closest('[data-overview-review]');
        if (review) {
          switchTab('workouts');
          renderWorkoutsList(getFilteredWorkouts());
          document.getElementById('workout-review-filter').value = review.dataset.overviewReview;
          filterWorkoutsList();
          return;
        }
        const yearReview = e.target.closest('[data-year-review]');
        if (yearReview) { window.BarbellisticsYearReview?.open(Number(yearReview.dataset.yearReview)); return; }
        const button = e.target.closest('[data-overview-tab]');
        if (button) switchTab(button.dataset.overviewTab);
      });
    }
    const dayRange = ({start, end}) => ({start:start && dayOf({date:start}), end:end && dayOf({date:end})});
    const previousRange = getPreviousPeriodRange();
    const model = build(allWorkouts, {
      range: dayRange(getPeriodRange()),
      previousRange: previousRange && dayRange(previousRange),
    });
    overviewModel = model;
    const {days} = model;
    const current = model.current, previous = model.previous;
    const windowKey = `${activePeriod}|${model.start}|${model.end}`;
    const sameWindow = windowKey === comparisonWindow;
    timeComparisonIndex = nextComparison(timeComparisons, current.minutes, timeComparisonIndex, sameWindow);
    weightComparisonIndex = nextComparison(weightComparisons, current.loadKg, weightComparisonIndex, sameWindow);
    comparisonWindow = windowKey;
    recentWorkouts = model.recent;
    const displayWeight = kg => dispUnit() === 'kg' ? kg : kg * 2.20462;
    const weight = kg => `${format(displayWeight(kg))} ${dispUnit()}`;
    const timeExample = timeComparisons[timeComparisonIndex];
    const weightExample = weightComparisons[weightComparisonIndex];
    const periodLabel = document.getElementById('header-period-sel').selectedOptions[0]?.textContent || `Last ${days} days`;
    const change = (a,b) => !model.previousStart ? '' : previous.count
      ? `${a-b>0?'+':''}${format(a-b)} vs previous period` : 'No previous-period baseline';
    const compareLabel = model.previousStart ? `Previous period · ${date(model.previousStart)} – ${date(model.previousEnd)}` : '';
    const categories = { weightlifting:'Lifting', cardio:'Cardio', hiit:getHiitLabel(), other:'Other' };
    const mix = Object.entries(current.types).filter(([,count]) => count > 0)
      .sort((a,b) => b[1] - a[1]).map(([type,count]) => {
        const share = 100 * count / current.count;
        return `<li class="glance-mix-item" data-kind="${type}"><span>${escape(categories[type])}</span><strong>${count} <small>· ${share < 1 ? '&lt;1' : Math.round(share)}%</small></strong><div class="glance-mix-track" aria-hidden="true"><span style="inline-size:${share}%"></span></div></li>`;
      }).join('');
    const moreReps = model.reps && {...model.reps, detail:'Best reps in one set', before:`${model.reps.previousValue} reps`, after:`${model.reps.value} reps`};
    const farther = model.distance && {...model.distance, detail:'Longest recorded session in this sport', before:`${format(model.distance.previousValue/1000)} km`, after:`${format(model.distance.value/1000)} km`};
    const heavier = model.improvements.map(item => ({...item, detail:`Same exercise and reps · × ${item.reps}`,
      before:weight(item.previousKg), after:weight(item.kg)}));
    const highlights = [moreReps, farther, ...heavier].filter(Boolean).slice(0,3);
    evidenceWorkouts = highlights.flatMap(item => [item.previousWorkout,item.workout]);
    const wins = highlights.map((item,index) => `<li><div class="glance-win-medal" aria-hidden="true">✦</div>
      <div class="glance-win-content"><div class="glance-win-heading"><strong>${escape(item.name)}</strong><span class="glance-win-badge">+${format(item.change)}%</span></div>
      <span class="glance-win-lift">${item.before} <i>→</i> <b>${item.after}</b></span><small>${date(dayOf(item.workout))} · ${item.detail}</small>
      <div class="athlete-overview-evidence"><button type="button" class="btn btn-secondary" data-overview-evidence="${index*2}">Previous workout</button><button type="button" class="btn btn-secondary" data-overview-evidence="${index*2+1}">Current workout</button></div></div>
      </li>`).join('');
    const recent = recentWorkouts.map((workout,index) => {
      const type = categories[workout.workoutType] || categories.other;
      const seconds = duration(workout);
      const detail = positive(workout.distance) ? `${format(workout.distance/1000)} km` : seconds ? approximateTime(seconds/60) : '';
      const name = workout.dayName || workout.name || 'Workout';
      return `<li><button type="button" data-overview-recent="${index}"><span><strong>${escape(name)}</strong>
        <small>${date(dayOf(workout),'short')} · ${escape(type)}${detail ? ` · ${detail}` : ''}</small></span><span aria-hidden="true">›</span></button></li>`;
    }).join('');
    const noWins = model.previousStart
      ? previous.count ? 'No comparable improvements recorded in this period.' : 'Log workouts in both periods to compare your progress.'
      : 'Choose a dated period to compare your progress.';
    const reviewCount = count => count === 1 ? 'workout' : 'workouts';
    const reviewYear = window.BarbellisticsYearReview?.defaultYear(allWorkouts);
    // The toolbar already names the page, so the panel opens straight on the summary.
    // Keep the calendar card attached while the panel is rebuilt; it moves back into its slot below.
    if (calendarCard) tab.append(calendarCard);
    const syncStrip = document.getElementById('local-sync-strip');
    if (syncStrip) tab.prepend(syncStrip);
    panel.innerHTML = `<section class="glance-hero" aria-label="Training summary"><div class="glance-hero-top"><p class="glance-kicker">TRAINING SUMMARY</p></div><div class="glance-hero-body"><div class="glance-hero-copy"><h3>${escape(periodLabel)}</h3><p class="glance-hero-dates">${date(model.start)} – ${date(model.end)}</p>${compareLabel ? `<p class="glance-hero-compare">${compareLabel}</p>` : ''}<div id="local-ai-note-overview" class="local-ai-note" hidden></div><div class="glance-hero-actions"><button type="button" class="glance-hero-link" data-overview-tab="workouts">View workouts <span aria-hidden="true">→</span></button>${reviewYear ? `<button type="button" class="glance-hero-link is-year-review" data-year-review="${reviewYear}"><span aria-hidden="true">✦</span> Your ${reviewYear} in review</button>` : ''}</div></div><div class="glance-hero-side"><div class="glance-orbit" role="img" style="--glance-progress:${(100*current.days/days).toFixed(2)}%" aria-label="${current.days} ${current.days===1?'day':'days'} with training out of ${days}"><div class="glance-orbit-inner"><strong>${current.days}</strong><span>ACTIVE DAYS</span><small>of ${days} days</small></div></div><div id="glance-sync-slot"></div></div></div></section>
      <div class="athlete-overview-metrics">
        <article><span>Sessions recorded</span><strong>${current.count}</strong><small>${change(current.count,previous.count)}</small></article>
        <article><span>Days with training</span><strong>${current.days}<em> / ${days}</em></strong><small>${change(current.days,previous.days)}</small></article>
        <article><span>Time recorded</span><strong>${current.timed ? approximateTime(current.minutes) : '—'}</strong><small>${current.timed} of ${current.count} sessions have duration${model.missingDuration ? ' · incomplete' : ''}</small></article>
      </div>
      <section class="glance-story" aria-label="Fun comparisons">
        <h3>Training reimagined</h3>
        <div class="glance-fun">
          <article class="glance-fun-card" data-comparison-index="${timeComparisonIndex}"><span class="glance-fun-icon" aria-hidden="true">${timeExample.icon}</span><div class="glance-fun-content"><span class="glance-fun-label">TIME, REIMAGINED</span><strong>${current.timed ? reimagine(current.minutes,timeExample) : 'No recorded time yet'}</strong><small>${current.timed ? `Based on ${timeExample.assumption}${model.missingDuration ? ' · recorded time is incomplete' : ''}.` : 'Add workout duration to see a comparison.'}</small></div></article>
          <article class="glance-fun-card" data-comparison-index="${weightComparisonIndex}"><span class="glance-fun-icon" aria-hidden="true">${weightExample.icon}</span><div class="glance-fun-content"><span class="glance-fun-label">WEIGHT, REIMAGINED</span><strong>${current.loadedSets ? reimagine(current.loadKg,weightExample) : 'No weighted sets recorded yet'}</strong><small>${current.loadedSets ? `Based on ${weightExample.assumption}. ~${roundWeight.format(displayWeight(current.loadKg))} ${dispUnit()} across ${current.loadedSets} weighted ${current.loadedSets===1?'set':'sets'}.` : 'Log weighted sets with units to see a comparison.'}</small></div></article>
        </div>
      </section>
      <div class="glance-activity">
        <section class="athlete-overview-card glance-rhythm">${renderRhythm(model)}</section>
        <section class="athlete-overview-card glance-split"><h3>How you trained</h3><p>${current.count} recorded ${current.count===1?'session':'sessions'}</p>${mix ? `<ul class="athlete-overview-mix">${mix}</ul>` : '<p>No sessions in this period.</p>'}</section>
        <div id="glance-calendar-slot"></div>
      </div>
      <div class="athlete-overview-details">
        <section class="athlete-overview-card glance-wins"><p class="athlete-overview-eyebrow">YOUR WINS</p><h3>What changed</h3>
          ${wins ? `<ul class="athlete-overview-results">${wins}</ul>` : `<p class="athlete-overview-empty">${noWins}</p>`}
          ${model.missingSets ? `<p>${model.missingSets} lifting ${model.missingSets===1?'session lacks':'sessions lack'} logged sets.</p>` : ''}
          <button type="button" class="btn btn-secondary" data-overview-tab="progress">Explore strength progress</button>
        </section>
        <section class="athlete-overview-card glance-recent-card"><h3>Recent workouts</h3>
          ${recent ? `<ul class="glance-recent">${recent}</ul>` : '<p>No workouts recorded in this window.</p>'}
          ${model.reviewCategories ? `<p><button type="button" class="btn btn-secondary" data-overview-review="category">Review ${model.reviewCategories} ${reviewCount(model.reviewCategories)} with uncertain categories</button></p>` : ''}
          ${model.reviewDuplicates ? `<p><button type="button" class="btn btn-secondary" data-overview-review="duplicate">Review ${model.reviewDuplicates} ${reviewCount(model.reviewDuplicates)} for duplicates</button></p>` : ''}
          <button type="button" class="btn btn-secondary" data-overview-tab="workouts">View all workouts</button>
        </section>
      </div>`;
    aiNote(model, highlights, categories);
    const syncSlot = panel.querySelector('#glance-sync-slot');
    if (syncStrip && syncSlot) syncSlot.replaceWith(syncStrip);
    balanceRecent(panel);
    const slot = panel.querySelector('#glance-calendar-slot');
    if (calendarCard && slot) {
      slot.replaceWith(calendarCard);
      dayPicker.hidden = true;
      dayPicker.replaceChildren();
      renderCalendar(getFilteredWorkouts());
    }
  }

  // Numbers only, plus fixed category names and exercise names from the wins: no notes or workout titles.
  function aiNote(model, highlights, categories) {
    const slot = document.getElementById('local-ai-note-overview');
    if (!window.BarbellisticsLocalAI?.note || !slot) return;
    const {current, previous} = model;
    const unit = dispUnit();
    const toUnit = kg => Math.round((unit === 'kg' ? kg : kg * 2.20462) * 10) / 10;
    const period = data => ({sessions:data.count, activeDays:data.days, minutes:Math.round(data.minutes),
      sessionsWithDuration:data.timed, weightedSets:data.loadedSets, totalLoad:toUnit(data.loadKg),
      mix:Object.fromEntries(Object.entries(data.types).filter(([,count]) => count > 0).map(([type,count]) => [categories[type] || 'Other', count]))});
    const facts = current.count >= 3 ? {unit, days:model.days, current:period(current),
      previous:model.previousStart && previous.count ? period(previous) : null,
      improvements:highlights.map(item => ({exercise:item.name, change:`+${Math.round(item.change)}%`, before:item.before, after:item.after}))} : null;
    window.BarbellisticsLocalAI.note(slot, 'overview', facts,
      {footer:`Based on ${model.days} days · ${current.count} ${current.count === 1 ? 'session' : 'sessions'}`});
  }
  // Turning notes on or off, or switching provider, redraws the note the next time Overview shows.
  window.BarbellisticsLocalAI?.onChange?.(() => {
    _tabDirty.overview = true;
    if (document.getElementById('athlete-overview') && _getActiveTab() === 'overview') render();
  });

  const renderTab = _renderForTab;
  _renderForTab = function (name, filtered) {
    // Sample data and returning to real data both pass through here; keep sync status in step.
    if (window.BarbellisticsLocalSync) window.BarbellisticsLocalSyncStatus.render(window.BarbellisticsLocalSync.snapshot());
    if (name === 'overview') return render();
    renderTab(name, filtered);
    if (name === 'volume' && filtered.length) {
      renderWeeklyCharts(filtered);
      renderTopExercises(filtered);
    }
  };
})();
