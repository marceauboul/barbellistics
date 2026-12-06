// Controls for the pure workout projection. No imported record is rewritten.
(() => {
  const model = window.BarbellisticsWorkoutModel;
  let busy = false;
  const typeNames = { weightlifting:'Strength', cardio:'Cardio', hiit:'HIIT / CrossFit' };
  const current = () => model.preferences(_prefs.workout_source_preferences);
  function report(message, error = false) {
    const el = document.getElementById('workout-source-status');
    if (el) { el.textContent = message; el.classList.toggle('source-error',error); }
    const detail = document.getElementById('workout-category-status');
    if (detail) { detail.textContent = message; detail.classList.toggle('source-error',error); }
    const review = document.getElementById('workout-review-status');
    if (review) { review.textContent = message; review.classList.toggle('source-error',error); }
  }
  async function save(next, reopenKey) {
    if (busy) return;
    busy = true;
    const controls=[...document.querySelectorAll('#workout-source-settings button, #workout-source-settings input, .wd-source-info select, .wd-source-info input, .wd-duplicate-review button')].filter(el=>!el.disabled);
    controls.forEach(el => el.disabled = true);
    try {
      const clean = model.preferences(next);
      const result = await savePreferencesToCloud({workout_source_preferences:clean});
      if (!result?.ok) throw new Error(result?.error || 'Could not save source preferences.');
      _prefs.workout_source_preferences = clean;
      if (document.getElementById('wd-overlay')?.classList.contains('open')) closeWorkoutDetail();
      buildAllWorkouts(); refreshAllCharts(); render();
      if (reopenKey) {
        const index = _wlFiltered.findIndex(w => w._records?.some(r => r.key === reopenKey));
        if (index >= 0) { openWorkoutDetail(index);document.getElementById('wd-source-details').open = true; }
      }
      report('Saved. Your imported recordings are unchanged.');
    } catch (error) { render(); report(`Could not save: ${error.message}`,true); }
    finally {
      busy = false;
      controls.forEach(el => {if(el.isConnected)el.disabled=false;});
    }
  }
  function priorityList(field, title, description, prefs) {
    return `<div class="source-priority"><h4>${title}</h4><p>${description}</p><ol>${prefs[field].map((source,index) => `<li><span>${model.names[source]}</span><div><button type="button" data-priority="${field}" data-source="${source}" data-direction="-1" aria-label="Move ${model.names[source]} up in ${title.toLowerCase()}" ${index===0?'disabled':''}>↑</button><button type="button" data-priority="${field}" data-source="${source}" data-direction="1" aria-label="Move ${model.names[source]} down in ${title.toLowerCase()}" ${index===prefs[field].length-1?'disabled':''}>↓</button></div></li>`).join('')}</ol></div>`;
  }
  function render() {
    const parent = document.getElementById('settings-preferences');if (!parent) return;
    let section = document.getElementById('workout-source-settings');
    if (!section) { section=document.createElement('section');section.id='workout-source-settings';section.className='settings-section';parent.append(section); }
    const prefs=current(), timingOpen=section.querySelector('.source-timing-defaults')?.open;
    const timingDefaults=`<details class="source-timing-defaults"><summary>Advanced: timing defaults</summary><p class="source-help">Mark a source when you usually enter its start time and duration approximately. These recordings need your confirmation before combining. Recorded timing takes precedence over approximate timing inside a combined workout. You can override each recording in Category &amp; sources. Date-only imports always need confirmation.</p><div class="source-timing-grid">${model.SOURCES.map(source=>`<label class="source-toggle"><input type="checkbox" data-approximate-source="${source}" ${prefs.approximateSources.includes(source)?'checked':''}> ${model.names[source]} timing is approximate</label>`).join('')}</div></details>`;
    section.innerHTML = `<h3>Workout categories &amp; duplicate recordings</h3><p class="source-help">A workout can have recordings in several apps. We count confidently matched recordings once, while keeping every imported record. A shared day or title is never enough to combine sessions.</p><label class="source-toggle"><input type="checkbox" id="workout-auto-match" ${prefs.deduplicate?'checked':''}> Combine confidently matched recordings</label><p class="source-help">Turning this off shows every recording separately and may count the same workout more than once. When enabled, less certain matches show Possible duplicate for you to review; they stay separate until you choose Combine.</p><div class="source-priority-grid">${priorityList('exercisePriority','Exercise details','When recordings match, use the highest source with exercise details. The other copies are kept.',prefs)}${priorityList('metricPriority','Activity measurements','Choose start time, duration, distance, heart rate and calories from the highest source that recorded each measurement. Recorded timing takes precedence over approximate timing.',prefs)}</div>${timingDefaults}<p class="source-help">Category follows the recorded exercises and activity type, not the app name. Open a workout’s Category &amp; sources panel to correct it or keep a recording separate. Unknown activities are marked for review.</p><button type="button" class="btn-outline" id="workout-source-reset">Restore source priorities</button><p id="workout-source-status" class="source-status" role="status" aria-live="polite"></p>`;
    section.querySelector('.source-timing-defaults').open=!!timingOpen;
    section.querySelectorAll('[data-priority]').forEach(button => button.onclick = () => {
      const next=current(), list=next[button.dataset.priority], from=list.indexOf(button.dataset.source), to=from+Number(button.dataset.direction);
      if (to<0||to>=list.length) return;[list[from],list[to]]=[list[to],list[from]];save(next);
    });
    section.querySelector('#workout-auto-match').onchange = event => save({...current(),deduplicate:event.target.checked});
    section.querySelectorAll('[data-approximate-source]').forEach(input=>input.onchange=()=>{
      const next=current(),source=input.dataset.approximateSource;
      next.approximateSources=next.approximateSources.filter(s=>s!==source);if(input.checked)next.approximateSources.push(source);save(next);
    });
    section.querySelector('#workout-source-reset').onclick = () => { const next=current(), defaults=model.preferences();save({...next,exercisePriority:defaults.exercisePriority,metricPriority:defaults.metricPriority}); };
  }
  function recordingSummary(w) {
    const clock=w._records.find(r=>r.source===w._fieldSources.date) || w._records[0];
    const sets=w.exercises.reduce((sum,ex)=>sum+(ex.sets||[]).length,0);
    return `<div class="duplicate-recording"><span class="duplicate-sources">${w._sources.map(s=>model.names[s]).join(' + ')}</span><strong>${escapeHtml(w.dayName||w.name||'Workout')}</strong><span>${escapeHtml(w.date.toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}))} · ${w.duration?fmtDuration(w.duration):'Duration unknown'}</span><span>${typeNames[w.workoutType]}${sets?` · ${sets} set${sets===1?'':'s'}`:''}${w.avgHeartRate?` · ${Math.round(w.avgHeartRate)} bpm`:''}</span><span class="duplicate-timing">${clock.timing==='approximate' || clock.timePrecision==='day'?'Approximate timing':'Recorded timing'}</span></div>`;
  }
  // Saved decisions for this workout: kept separate from another recording, or combined by the user.
  // compact: short text for the desktop detail's one-line bar; the long explanation moves to a tooltip.
  function decisionParts(w,index,prefs,compact) {
    const keys=new Set(w._records.map(r=>r.key));
    const separated=allWorkouts.filter(other=>other!==w && prefs.separatePairs.some(pair=>pair.some(key=>keys.has(key)) && pair.some(key=>other._records.some(r=>r.key===key))));
    const decisions=separated.map(other=>{
      const title=escapeHtml(other.dayName||other.name||'Workout');
      const text=compact ? `Kept separate from <strong>${title}</strong>` : `Kept separate from <strong>${title}</strong> · ${escapeHtml(other.date.toLocaleDateString())} · ${other._sources.map(s=>model.names[s]).join(' + ')}`;
      return `<div class="duplicate-decision${compact?' is-compact':''}"><span${compact?` title="${escapeHtml(other.date.toLocaleDateString())} · ${other._sources.map(s=>model.names[s]).join(' + ')}"`:''}>${text}</span><button type="button" class="btn-outline" onclick="BarbellisticsWorkoutSources.decide(${index},${allWorkouts.indexOf(other)},'undoSeparate')" aria-label="Undo keep separate from ${title}">Undo</button></div>`;
    }).join('');
    const explain='Undo removes the saved links; confident automatic matches can stay together.';
    const undoCombine=w._matchMethod!=='user' ? '' : compact
      ? `<div class="duplicate-decision is-compact"><span title="${explain}">Combined by you</span><button type="button" class="btn-outline" onclick="BarbellisticsWorkoutSources.decide(${index},null,'undoCombine')">Undo combine</button></div>`
      : `<div class="duplicate-decision"><span>These recordings were combined by you. ${explain}</span><button type="button" class="btn-outline" onclick="BarbellisticsWorkoutSources.decide(${index},null,'undoCombine')">Undo combine</button></div>`;
    return {decisions,undoCombine};
  }
  function candidateCards(w,index) {
    const matches=(w._possibleDuplicates||[]).map(match=>({match,target:allWorkouts.find(other=>model.recordKey(other)===match.key)})).filter(item=>item.target);
    const cards=matches.map(({match,target})=>`<article class="duplicate-candidate"><div class="duplicate-comparison">${recordingSummary(w)}${recordingSummary(target)}</div><p class="source-help">${match.reasons.map(escapeHtml).join(' ')} ${matches.length>1?'There are multiple candidates; choose only the recording you recognize.':''}</p><div class="duplicate-actions"><button type="button" class="btn btn-primary" onclick="BarbellisticsWorkoutSources.decide(${index},${allWorkouts.indexOf(target)},'combine')">Combine</button><button type="button" class="btn-outline" onclick="BarbellisticsWorkoutSources.decide(${index},${allWorkouts.indexOf(target)},'separate')">Keep separate</button></div></article>`).join('');
    return cards ? `<h3>Possible duplicate${matches.length>1?'s':''}</h3><p class="source-help">Same session? Compare the recordings before combining. Source priorities choose the details, and recorded timing takes precedence over approximate timing. Every original recording is kept.</p>${cards}` : '';
  }
  function review(w,index,prefs) {
    const cards=candidateCards(w,index),{decisions,undoCombine}=decisionParts(w,index,prefs,false);
    if(!cards && !decisions && !undoCombine)return '';
    return `<section class="wd-duplicate-review" aria-label="Duplicate recording review">${cards}${undoCombine}${decisions}<p id="workout-review-status" class="source-status" role="status" aria-live="polite"></p></section>`;
  }
  function detail(w,index) {
    if (!w._records?.length) return '';
    const prefs=current(), sources=sourcesDetails(w,index,prefs);
    return review(w,index,prefs)+sources;
  }
  // Desktop: the pieces of detail() for a compact bar. review holds only decisions to make (possible duplicates);
  // decisions holds saved choices as short items; sources is the Category & sources disclosure.
  function parts(w,index) {
    if (!w._records?.length) return {review:'',decisions:'',sources:''};
    const prefs=current(),cards=candidateCards(w,index),{decisions,undoCombine}=decisionParts(w,index,prefs,true);
    return {
      review: cards ? `<section class="wd-duplicate-review" aria-label="Duplicate recording review">${cards}<p id="workout-review-status" class="source-status" role="status" aria-live="polite"></p></section>` : '',
      decisions: undoCombine+decisions,
      sources: sourcesDetails(w,index,prefs),
    };
  }
  function sourcesDetails(w,index,prefs) {
    const key=model.recordKey(w), classification=w._classification || {};
    const override=w._records.some(r => prefs.typeOverrides[r.key]);
    const rows=w._records.map((record,recordIndex) => {
      const roles=[];
      if (w._fieldSources?.exercises===record.source && w.exercises.length) roles.push('exercise details');
      const fields=Object.entries(w._fieldSources||{}).filter(([field,source])=>field!=='exercises'&&source===record.source).map(([field])=>({date:'start time',duration:'duration',movingTime:'moving time',distance:'distance',avgHeartRate:'heart rate',maxHeartRate:'max heart rate',calories:'calories',averageWatts:'power',avgSpeed:'speed',elevationGain:'elevation'})[field]);
      if (fields.length) roles.push(fields.join(', '));
      const timing=prefs.timingOverrides[record.key] || 'default';
      return `<li><div class="recording-provenance"><strong>${model.names[record.source]}</strong><span>${roles.length?escapeHtml(roles.join(' · ')):'Matched recording kept in your library'}</span><span>${escapeHtml(new Date(record.date).toLocaleString())} · ${record.duration?fmtDuration(record.duration):'Duration unknown'}</span></div><label>${model.names[record.source]} timing<select data-recording-timing="${record.source}" onchange="BarbellisticsWorkoutSources.setTiming(${index},${recordIndex},this.value)"><option value="default" ${timing==='default'?'selected':''}>Use source default</option><option value="recorded" ${timing==='recorded'?'selected':''}>Recorded</option><option value="approximate" ${timing==='approximate'?'selected':''}>Approximate / entered manually</option></select></label></li>`;
    }).join('');
    const candidates=allWorkouts.map((other,i)=>({other,i})).filter(({other})=>other!==w && Math.abs(other.date-w.date)<=2*86400000 && !other._records?.some(r=>w._sources.includes(r.source))).sort((a,b)=>Math.abs(a.other.date-w.date)-Math.abs(b.other.date-w.date)).slice(0,20);
    const linkControl=candidates.length ? `<label>Same workout as<select id="workout-link-recording" onchange="BarbellisticsWorkoutSources.link(${index},this.value)" ${!prefs.deduplicate?'disabled':''}><option value="">Choose another recording…</option>${candidates.map(({other,i})=>`<option value="${i}">${escapeHtml(other.date.toLocaleString())} · ${escapeHtml(other.dayName||other.name||'Workout')} · ${other._sources.map(s=>model.names[s]).join(' + ')}</option>`).join('')}</select></label><p class="source-help">Only link recordings you know are the same session. Imported copies stay in your library. Linking is available when automatic combining is enabled.</p>` : '';
    const cardio=w.cardioExercises?.length ? `<p class="source-help">Cardio segments: ${w.cardioExercises.map(ex=>escapeHtml(ex.name)).join(', ')}. These do not add lifting sets or volume.</p>` : '';
    return `<details class="wd-source-info" id="wd-source-details"><summary>Category &amp; sources <span>${typeNames[w.workoutType]} · ${w._records.length} recording${w._records.length===1?'':'s'}${classification.review?' · Review category':''}</span></summary><div class="wd-source-body"><p>${escapeHtml(classification.reason||'')}</p><label>Category<select id="workout-category" onchange="BarbellisticsWorkoutSources.setCategory(${index},this.value)"><option value="auto" ${!override?'selected':''}>Automatic</option>${model.TYPES.map(type=>`<option value="${type}" ${override&&w.workoutType===type?'selected':''}>${typeNames[type]}</option>`).join('')}</select></label><label class="source-toggle"><input type="checkbox" id="workout-keep-separate" onchange="BarbellisticsWorkoutSources.setSeparate(${index},this.checked)" ${prefs.keepSeparate.includes(key)?'checked':''}> Keep this ${model.names[w.source]} recording separate</label><ul class="workout-provenance">${rows}</ul>${cardio}${linkControl}<p class="source-help">${w._matchMethod==='user'?'These recordings were linked by you.':'Automatic matching requires reliable close start times, overlapping duration and compatible activity or exercise details. Ambiguous matches stay separate.'} You can change source priorities in Settings → Preferences. Timing choices apply to that recording’s start and duration. Date-only recordings always require confirmation.</p><p id="workout-category-status" class="source-status" role="status" aria-live="polite"></p></div></details>`;
  }
  function setCategory(index,type) {
    if(_usingSampleData){report('Return to your data before saving workout decisions.',true);return;}
    const w=_wlFiltered[index];if (!w || !['auto',...model.TYPES].includes(type)) return;
    const next=current();for (const record of w._records) { delete next.typeOverrides[record.key];if(type!=='auto')next.typeOverrides[record.key]=type; }
    return save(next,model.recordKey(w));
  }
  function setSeparate(index,separate) {
    if(_usingSampleData){report('Return to your data before saving workout decisions.',true);return;}
    const w=_wlFiltered[index];if (!w) return;const key=model.recordKey(w),next=current();
    next.keepSeparate=next.keepSeparate.filter(k=>k!==key);if(separate)next.keepSeparate.push(key);if(separate)next.links=next.links.filter(pair=>!pair.includes(key));
    return save(next,key);
  }
  function link(index,targetIndex){
    if(_usingSampleData){report('Return to your data before saving workout decisions.',true);return;}
    if(targetIndex==='')return;
    return decide(index,Number(targetIndex),'combine');
  }
  function decide(index,targetIndex,action) {
    if(_usingSampleData){report('Return to your data before saving workout decisions.',true);return;}
    const w=_wlFiltered[index],target=targetIndex===null?null:allWorkouts[targetIndex];
    if(!w || (action!=='undoCombine' && (!target || target===w)))return;
    try{return save(model.decide(current(),w,target,action),model.recordKey(w));}
    catch(error){report(error.message,true);}
  }
  function setTiming(index,recordIndex,value) {
    if(_usingSampleData){report('Return to your data before saving workout decisions.',true);return;}
    const w=_wlFiltered[index],record=w?._records[recordIndex];
    if(!record || !['default','recorded','approximate'].includes(value))return;
    const next=current();delete next.timingOverrides[record.key];if(value!=='default')next.timingOverrides[record.key]=value;
    return save(next,record.key);
  }
  window.BarbellisticsWorkoutSources={render,detail,parts,setCategory,setSeparate,link,decide,setTiming};
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',render,{once:true});else render();
})();
