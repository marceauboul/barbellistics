// Optional desktop AI. Credentials and provider requests stay behind the bridge.
(() => {
  'use strict';
  const bridge = window.barbellisticsLocal;
  if (!bridge) return;
  let configuration = { configured: false, providers: [] };
  let current = null;
  const listeners = new Set();
  const isMac = bridge.platform === 'darwin';
  const DICTATION = isMac ? 'press Fn (🌐) twice in this box to dictate with macOS' : 'press Windows + H in this box to dictate';
  const message = error => String(error?.message || error).replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '');
  const button = (label, action, primary = false) => {
    const node = document.createElement('button'); node.type = 'button';
    node.className = `btn btn-${primary ? 'primary' : 'secondary'}`;
    node.textContent = label; node.addEventListener('click', action); return node;
  };
  const PROVIDERS = {
    claude: { name: 'Claude', billing: 'API key · billed by Anthropic', key: 'Anthropic API key', placeholder: 'sk-ant-…', prefix: 'local-ai',
      keys: 'keys', billingPage: 'billing', keysLabel: 'Get an API key', billingLabel: 'API billing and limits' },
    openai: { name: 'OpenAI', billing: 'API key · billed by OpenAI', key: 'OpenAI API key', placeholder: 'sk-…', prefix: 'local-ai-openai',
      keys: 'openai-keys', billingPage: 'openai-billing', keysLabel: 'Get an API key', billingLabel: 'API billing and limits', tag: 'Also enables voice' },
    chatgpt: { name: 'ChatGPT', billing: 'Your Plus or Pro plan · no API key', prefix: 'local-ai-chatgpt' },
  };
  const info = id => (configuration.providers || []).find(item => item.id === id) || { id, configured: false };
  const activeName = () => configuration.provider || 'AI';

  async function refresh() {
    configuration = await bridge.getAIStatus();
    if (!Array.isArray(configuration.providers)) configuration.providers = [];
    renderSettings();
    for (const listener of listeners) { try { listener(configuration); } catch (error) { console.error('AI status listener failed:', error); } }
    return configuration;
  }

  // ── Settings → AI ─────────────────────────────────────────────
  function providerCard(id) {
    const meta = PROVIDERS[id];
    const card = document.createElement('article'); card.className = 'local-ai-provider'; card.id = `local-ai-card-${id}`;
    const head = `<div class="local-ai-provider-row"><label class="local-ai-provider-head"><input type="radio" name="local-ai-active" value="${id}" aria-describedby="${meta.prefix}-status">
      <span class="local-ai-provider-text"><span class="local-ai-provider-name"><strong>${meta.name}</strong>${meta.tag ? `<span class="local-ai-tag">${meta.tag}</span>` : ''}</span><small>${meta.billing}</small></span></label>
      <span class="local-ai-pill" id="${meta.prefix}-pill"></span></div>
      <p class="local-ai-provider-status" id="${meta.prefix}-status" role="status"></p>`;
    if (id === 'chatgpt') {
      card.innerHTML = `${head}<div class="local-ai-provider-body">
        <p class="local-ai-provider-hint">Sign in on chatgpt.com in your browser. Requests count toward your plan’s shared limit. Voice needs an OpenAI key. Work and school workspaces may not allow other apps.</p>
        <div class="local-ai-actions"><button type="button" id="local-ai-chatgpt-connect" class="btn btn-primary local-ai-chatgpt-button">Continue with ChatGPT</button>
          <button type="button" id="local-ai-chatgpt-cancel" class="btn btn-secondary" hidden>Cancel sign-in</button>
          <button type="button" id="local-ai-chatgpt-test" class="btn btn-secondary">Test sign-in</button>
          <button type="button" id="local-ai-chatgpt-usage" class="btn btn-secondary">Manage usage ↗</button>
          <button type="button" id="local-ai-chatgpt-remove" class="btn btn-secondary local-ai-danger">Sign out</button></div></div>`;
    } else {
      card.innerHTML = `${head}<div class="local-ai-provider-body">
        <div class="local-ai-actions local-ai-saved-actions"><button id="${meta.prefix}-test" class="btn btn-secondary" type="button">Test saved key</button>
          <button id="${meta.prefix}-replace" class="btn btn-secondary" type="button" aria-expanded="false" aria-controls="${meta.prefix}-key-form">Replace key</button>
          <button id="${meta.prefix}-remove" class="btn btn-secondary local-ai-danger" type="button">Remove key</button></div>
        <form id="${meta.prefix}-key-form" class="local-ai-key-form">
          <label for="${meta.prefix}-key">${meta.key}</label>
          <div class="local-ai-key-row"><input id="${meta.prefix}-key" class="local-ai-key-field" type="password" autocomplete="off" spellcheck="false" maxlength="512" placeholder="${meta.placeholder}">
            <button id="${meta.prefix}-connect" class="btn btn-primary" type="submit">Save and test key</button></div>
          <p class="local-ai-help"></p></form></div>`;
    }
    return card;
  }

  function renderSettings() {
    const root = document.getElementById('settings-ai');
    if (!root) return;
    const label = document.getElementById('local-ai-connection');
    if (label) {
      label.textContent = configuration.configured
        ? `${configuration.provider} · ${configuration.modelLabel} handles your workouts${configuration.transcribe ? ' · voice on' : ''}`
        : 'Not connected · AI is optional';
      label.classList.toggle('is-on', !!configuration.configured);
    }
    for (const id of Object.keys(PROVIDERS)) {
      const meta = PROVIDERS[id]; const state = info(id);
      const card = document.getElementById(`local-ai-card-${id}`);
      if (!card) continue;
      const active = configuration.active === id;
      card.classList.toggle('is-connected', !!state.configured);
      card.classList.toggle('is-active', active);
      if (!state.configured) card.classList.remove('is-editing');
      const radio = card.querySelector('input[type="radio"]');
      radio.checked = active; radio.disabled = !state.configured;
      const pill = document.getElementById(`${meta.prefix}-pill`);
      pill.textContent = active ? 'In use' : state.configured ? 'Connected' : id === 'chatgpt' ? 'Not signed in' : 'No key';
      pill.dataset.state = active ? 'active' : state.configured ? 'connected' : 'off';
      const status = card.querySelector('.local-ai-provider-status');
      if (id === 'chatgpt') {
        status.textContent = state.configured ? `Using ChatGPT plan${state.account ? ` · ${state.account}` : ''} · ${state.modelLabel}` : 'Not signed in';
        for (const control of ['test', 'remove', 'usage']) document.getElementById(`local-ai-chatgpt-${control}`).hidden = !state.configured;
        document.getElementById('local-ai-chatgpt-connect').hidden = !!state.configured;
      } else {
        status.textContent = state.configured ? `${state.modelLabel} · Key saved on this computer` : 'No key saved';
        const editing = card.classList.contains('is-editing');
        document.getElementById(`${meta.prefix}-key-form`).hidden = !!state.configured && !editing;
        card.querySelector('.local-ai-saved-actions').hidden = !state.configured;
        const replace = document.getElementById(`${meta.prefix}-replace`);
        replace.textContent = editing ? 'Keep current key' : 'Replace key'; replace.setAttribute('aria-expanded', String(editing));
        document.getElementById(`${meta.prefix}-connect`).textContent = state.configured ? 'Save new key' : 'Save and test key';
      }
    }
    const notes = document.getElementById('local-ai-notes-toggle');
    if (notes) {
      notes.classList.toggle('on', !!configuration.notes);
      notes.setAttribute('aria-checked', String(!!configuration.notes));
      notes.disabled = !configuration.configured;
      document.getElementById('local-ai-notes-provider').textContent = configuration.configured ? configuration.provider : 'your AI provider';
    }
    renderUsage();
  }

  function setup() {
    _validSettingsSections.add('ai');
    const tab = button('AI', () => {}); tab.className = 'settings-sidebar-item';
    tab.setAttribute('onclick', "switchSettingsTab('ai')");
    tab.dataset.section = 'ai';
    tab.setAttribute('aria-controls', 'settings-ai');
    document.querySelector('.settings-sidebar').append(tab);
    const content = document.createElement('div'); content.id = 'settings-ai'; content.className = 'settings-tab-content';
    content.innerHTML = `<section class="settings-section local-ai-settings"><h3>AI provider</h3>
      <p class="local-note">Turn a spoken, typed or photographed workout into exercises you can review and edit, and add short notes to your stats. Manual logging and analytics work without AI.</p>
      <p id="local-ai-connection" class="local-ai-connection" role="status">Checking connection…</p>
      <fieldset class="local-ai-providers"><legend>Choose who handles your workouts</legend></fieldset>
      <p id="local-ai-settings-message" class="local-note" role="status" aria-live="polite"></p>
      <p class="local-note">Keys and sign-ins are encrypted using this computer’s protected storage. They are never included in workout backups.</p></section>
      <section class="settings-section"><h3>Voice</h3>
        <p class="local-note">With an OpenAI key, the microphone button in New workout records what you say and turns it into text you can edit before anything is parsed. Audio goes to OpenAI for transcription and is not stored by Barbellistics.</p>
        <p class="local-note">Without an OpenAI key you can still talk: ${DICTATION.replace('in this box ', 'in the workout description ')}.</p></section>
      <section class="settings-section"><h3>AI notes</h3>
        <label class="toggle-row"><span class="toggle-label-group"><span class="toggle-label">AI notes</span>
          <span class="toggle-label-sub">One or two sentences on Overview, Training Load, Strength Progress and the other analysis tabs, and a detailed analysis of a workout when you ask. Sends training numbers (sets, reps, loads, RPE, durations, exercise and sport names, months) to <span id="local-ai-notes-provider">your AI provider</span>. Never titles, notes, photos, dates of single workouts, bodyweight or age.</span></span>
          <button type="button" class="toggle-switch" id="local-ai-notes-toggle" role="switch" aria-checked="false" aria-label="AI notes"></button></label>
        <div class="local-ai-usage-row"><label for="local-ai-note-limit">Daily limit</label>
          <select id="local-ai-note-limit"><option value="10">10 notes</option><option value="30">30 notes</option><option value="60">60 notes</option><option value="100">100 notes</option></select>
          <p id="local-ai-usage-line" class="local-ai-usage-line" role="status"></p></div>
        <p id="local-ai-cost-note" class="local-note"></p>
        <p class="local-note">A note or analysis is written once and kept until the numbers it describes change. Each one is a request billed by your provider; the daily limit counts both and is a safety net.</p>
        <details class="local-ai-preview"><summary>See what a note sends</summary>
          <p class="local-note">Your long-term summary as it is sent with Overview notes and workout analyses. Training Load notes send part of it. A workout analysis also sends that workout set by set and each exercise’s last five sessions.</p>
          <pre id="local-ai-context-preview"></pre></details></section>
      <section class="settings-section"><h3>Your choice, each time</h3>
        <p class="local-note">Workout photos, text and recordings are sent only when you click a button in New workout. AI notes send summaries only while AI notes are on. Your workout library stays on this computer.</p>
        <p class="local-note">You pay your provider directly: Anthropic or OpenAI API credits, or your ChatGPT plan’s usage. Set spending limits in your provider’s dashboard. Connection tests check access without sending a workout.</p></section>`;
    document.querySelector('.settings-content').append(content);
    const fieldset = content.querySelector('.local-ai-providers');
    for (const id of Object.keys(PROVIDERS)) fieldset.append(providerCard(id));
    const feedback = document.getElementById('local-ai-settings-message');
    let busy = false;
    async function action(operation, success) {
      if (busy) return; busy = true;
      const controls = [...content.querySelectorAll('button, input')].filter(el => el.id !== 'local-ai-chatgpt-cancel');
      for (const el of controls) el.disabled = true;
      feedback.classList.remove('local-error'); feedback.textContent = 'Working…';
      try { const result = await operation(); feedback.textContent = typeof success === 'function' ? success(result) : success; }
      catch (error) { feedback.classList.add('local-error'); feedback.textContent = message(error); }
      finally {
        busy = false;
        for (const el of controls) el.disabled = false;
        try { await refresh(); } catch (error) { feedback.textContent = message(error); }
      }
    }
    for (const id of ['claude', 'openai']) {
      const meta = PROVIDERS[id];
      document.getElementById(`${meta.prefix}-key-form`).addEventListener('submit', event => {
        event.preventDefault();
        const field = document.getElementById(`${meta.prefix}-key`);
        const key = field.value; field.value = ''; // Never render a saved secret back into the page.
        action(async () => { await bridge.connectAI(id, key); document.getElementById(`local-ai-card-${id}`).classList.remove('is-editing'); },
          `${meta.name} key saved and connection verified.`);
      });
      document.getElementById(`${meta.prefix}-test`).onclick = () => action(() => bridge.testAI(id), `${meta.name} connection verified. Parsing uses your API credits.`);
      document.getElementById(`${meta.prefix}-remove`).onclick = () => action(() => bridge.removeAI(id), `${meta.name} key removed. Your saved workouts are unchanged.`);
      const link = (label, page) => { const node = button(`${label} ↗`, () => bridge.openAIPage(page).catch(error => { feedback.textContent = message(error); })); node.className = 'local-ai-link'; return node; };
      content.querySelector(`#${meta.prefix}-key-form .local-ai-help`).append(link(meta.keysLabel, meta.keys), link(meta.billingLabel, meta.billingPage));
      document.getElementById(`${meta.prefix}-replace`).onclick = () => {
        const card = document.getElementById(`local-ai-card-${id}`);
        card.classList.toggle('is-editing'); renderSettings();
        if (card.classList.contains('is-editing')) document.getElementById(`${meta.prefix}-key`).focus();
        else document.getElementById(`${meta.prefix}-key`).value = '';
      };
    }
    const cancelSignIn = document.getElementById('local-ai-chatgpt-cancel');
    document.getElementById('local-ai-chatgpt-connect').onclick = () => {
      cancelSignIn.hidden = false;
      action(() => bridge.connectAI('chatgpt', null).finally(() => { cancelSignIn.hidden = true; }),
        'Signed in. ChatGPT now uses your plan for workouts. Manage usage any time on chatgpt.com.');
      feedback.textContent = 'Finish signing in on chatgpt.com in your browser. The first time, ChatGPT may ask you to pick your account twice…';
    };
    cancelSignIn.onclick = () => bridge.cancelAI().catch(error => { feedback.textContent = message(error); });
    document.getElementById('local-ai-chatgpt-test').onclick = () => action(() => bridge.testAI('chatgpt'), 'ChatGPT sign-in verified.');
    document.getElementById('local-ai-chatgpt-usage').onclick = () => bridge.openAIPage('chatgpt-usage').catch(error => { feedback.textContent = message(error); });
    document.getElementById('local-ai-chatgpt-remove').onclick = () => action(() => bridge.removeAI('chatgpt'),
      result => result?.revoked === false ? 'Signed out on this computer. ChatGPT could not be reached to revoke access; remove Barbellistics in ChatGPT settings if needed.' : 'Signed out of ChatGPT. Your saved workouts are unchanged.');
    fieldset.addEventListener('change', event => {
      if (event.target.name !== 'local-ai-active') return;
      action(() => bridge.selectAI(event.target.value), `${PROVIDERS[event.target.value].name} now handles your workouts.`);
    });
    const limit = document.getElementById('local-ai-note-limit');
    limit.addEventListener('change', () => action(() => bridge.setAINoteLimit(Number(limit.value)), `Daily limit set to ${limit.value} notes.`));
    content.querySelector('.local-ai-preview').addEventListener('toggle', event => {
      if (!event.target.open) return;
      const context = athleteContext();
      document.getElementById('local-ai-context-preview').textContent = context ? JSON.stringify(context, null, 2) : 'Nothing yet: log or import some workouts first.';
    });
    document.getElementById('local-ai-notes-toggle').onclick = () => {
      const next = !configuration.notes;
      action(() => bridge.setAINotes(next), next ? 'AI notes on. Notes appear on Overview and Training Load, and on a workout when you ask.' : 'AI notes off. Nothing is sent for notes.');
    };
    refresh().catch(error => { feedback.textContent = message(error); });
  }

  // ── New workout: voice, text and photos ───────────────────────
  function cancel() {
    if (current) {
      current.dead = true;
      current.stopRecording?.(true);
      if (current.parsing || current.transcribing) bridge.cancelAI().catch(error => console.error('AI cancel failed:', message(error)));
      current = null;
    }
  }

  async function photo(file) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) {
      throw new Error('Choose a JPG, PNG or WebP photo smaller than 10 MB. Export HEIC photos as JPG first.');
    }
    let bitmap;
    try { bitmap = await createImageBitmap(file); }
    catch { throw new Error('This photo could not be opened. Try a different image.'); }
    try {
      const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d'); context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      // Re-encoding removes original file metadata; filenames are not sent.
      const data = canvas.toDataURL('image/jpeg', .85).split(',')[1];
      if (data.length > 7 * 1024 * 1024) throw new Error('This photo is too large. Try a smaller image.');
      return { data, media_type: 'image/jpeg' };
    } finally { bitmap.close(); }
  }

  function rowsFor(exercises) {
    const rows = [];
    for (const exercise of exercises) {
      let previous = null, previousKey = null;
      for (const set of exercise.sets) {
        const key = JSON.stringify([set.reps, set.weight, set.unit, set.rpe]);
        if (key === previousKey) previous.sets++;
        else {
          previous = { name: exercise.name, equipment: exercise.equipment, ...set, sets: 1 };
          rows.push(previous); previousKey = key;
        }
      }
    }
    return rows;
  }

  const MAX_RECORDING = 180, WARN_AT = 165;
  const clock = seconds => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

  function mountWorkout(form, addExercise) {
    const capture = document.createElement('details'); capture.className = 'local-ai-capture';
    capture.innerHTML = `<summary>Fill exercises with AI: speak, type or add a photo</summary><div class="local-ai-capture-body">
      <p id="local-ai-workout-connection" class="local-note">Checking AI setup…</p>
      <fieldset id="local-ai-inputs"><label for="local-ai-description">Describe your workout</label>
        <div class="local-ai-describe"><textarea id="local-ai-description" rows="3" maxlength="10000" placeholder="e.g. 3 × 5 back squat at 100 kg, then 3 × 8 pull ups"></textarea>
          <button type="button" id="local-ai-mic" class="local-ai-mic" aria-label="Speak your workout" title="Speak your workout"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button></div>
        <div id="local-ai-voice" class="local-ai-voice" role="status" aria-live="polite" hidden></div>
        <label for="local-ai-photos">Workout photos (optional)<input id="local-ai-photos" type="file" accept="image/jpeg,image/png,image/webp" multiple></label>
        <div id="local-ai-photo-list" class="local-ai-photo-list"></div>
        <p class="local-note">Up to 4 photos. Photos are resized and original file metadata is removed before sending.</p></fieldset>
      <p class="local-ai-disclosure" id="local-ai-disclosure"></p>
      <div class="local-tools"><button type="button" id="local-ai-parse" class="btn btn-primary" disabled>Send to AI</button>
        <button type="button" id="local-ai-cancel" class="btn btn-secondary" hidden>Cancel request</button>
        <button type="button" id="local-ai-configure" class="btn btn-secondary">AI settings</button></div>
      <p id="local-ai-parse-message" class="local-note" role="status" aria-live="polite"></p>
      <div id="local-ai-review" hidden><h3>Review before using</h3><p id="local-ai-summary"></p>
        <p id="local-ai-confidence"></p><ul id="local-ai-review-list"></ul><p id="local-ai-usage" class="local-note"></p>
        <button type="button" id="local-ai-use" class="btn btn-secondary">Use these exercises</button>
        <p class="local-note">Exercises are added to the editable cards below. Check weights, units, reps and workout type, then click Save workout. Nothing is saved yet.</p></div>
      </div>`;
    form.querySelector('#local-exercises').before(capture);
    const view = { form, images: [], parsing: false, transcribing: false, recording: null, audio: null, loadingPhotos: false, dead: false, result: null, canceled: false }; current = view;
    const $ = selector => capture.querySelector(selector);
    const feedback = $('#local-ai-parse-message'), parse = $('#local-ai-parse'), fields = $('fieldset');
    const cancelButton = $('#local-ai-cancel'), configure = $('#local-ai-configure'), description = $('#local-ai-description');
    const input = $('#local-ai-photos'), review = $('#local-ai-review'), use = $('#local-ai-use');
    const mic = $('#local-ai-mic'), voice = $('#local-ai-voice');
    function sync() {
      const busy = view.parsing || view.transcribing || view.loadingPhotos;
      parse.disabled = !configuration.configured || busy || !!view.recording || (!description.value.trim() && !view.images.length);
      parse.textContent = configuration.configured ? `Send to ${activeName()}` : 'Send to AI';
      fields.disabled = view.parsing || view.loadingPhotos;
      description.readOnly = view.transcribing || !!view.recording;
      mic.disabled = view.parsing || view.transcribing || view.loadingPhotos;
      cancelButton.hidden = !(view.parsing || view.transcribing); configure.disabled = view.parsing;
      form.querySelector('[type="submit"]').disabled = busy || !!view.recording;
      $('#local-ai-disclosure').textContent = configuration.configured
        ? `“Send to ${activeName()}” shares this text and these photos with ${configuration.provider === 'Claude' ? 'Anthropic' : 'OpenAI'}${configuration.provider === 'ChatGPT' ? ' using your ChatGPT plan' : ' and uses your API credits'}. Your saved workout library is not sent.`
        : 'Connect an AI provider in AI settings to fill exercises from text, voice or photos.';
    }
    function voiceStatus(html, tone = '') {
      voice.hidden = !html; voice.className = `local-ai-voice${tone ? ` is-${tone}` : ''}`;
      voice.innerHTML = html || '';
    }
    async function addPhotos(files) {
      if (view.parsing || view.loadingPhotos) return;
      view.loadingPhotos = true; sync();
      try {
        if (view.images.length + files.length > 4) throw new Error('You can add up to four workout photos.');
        const additions = [];
        for (const file of files) additions.push(await photo(file));
        if (view.dead) return;
        view.images.push(...additions); renderPhotos(); feedback.textContent = '';
      } catch (error) { if (!view.dead) feedback.textContent = message(error); }
      finally { view.loadingPhotos = false; if (!view.dead) sync(); }
    }
    function renderPhotos() {
      const list = $('#local-ai-photo-list'); list.replaceChildren();
      view.images.forEach((image, index) => {
        const item = document.createElement('div'); const preview = document.createElement('img');
        preview.src = `data:image/jpeg;base64,${image.data}`; preview.alt = `Workout photo ${index + 1}`;
        item.append(preview, button(`Remove photo ${index + 1}`, () => { view.images.splice(index, 1); renderPhotos(); sync(); })); list.append(item);
      });
    }
    function insertTranscript(text) {
      const start = description.selectionStart ?? description.value.length, end = description.selectionEnd ?? start;
      const before = description.value.slice(0, start), after = description.value.slice(end);
      const piece = `${before && !/\s$/.test(before) ? ' ' : ''}${text}${after && !/^\s/.test(after) ? ' ' : ''}`;
      description.setRangeText(piece, start, end, 'end');
      description.dispatchEvent(new Event('input'));
    }
    async function transcribe() {
      if (!view.audio || view.dead) return;
      view.transcribing = true; sync();
      voiceStatus('<span class="local-ai-spinner" aria-hidden="true"></span> Transcribing…');
      try {
        const result = await bridge.transcribeAudio(view.audio);
        if (view.dead) return;
        view.audio = null;
        insertTranscript(result.text);
        voiceStatus('');
        feedback.classList.remove('local-error');
        feedback.textContent = configuration.configured ? `Check the transcript, then press ${isMac ? '⌘' : 'Ctrl'}+Enter or “Send to ${activeName()}”.` : 'Transcript added. Connect an AI provider to turn it into exercises.';
        if (!parse.disabled) parse.focus(); else description.focus();
      } catch (error) {
        if (view.dead) return;
        voiceStatus('');
        const line = document.createElement('span'); line.textContent = `Couldn’t transcribe — ${message(error)} `;
        voiceStatus(' ', 'error'); voice.replaceChildren(line, button('Retry', () => transcribe()), button('Discard recording', () => { view.audio = null; voiceStatus(''); }));
      } finally { view.transcribing = false; if (!view.dead) sync(); }
    }
    function dictationHint() {
      voice.hidden = false; voice.className = 'local-ai-voice is-hint';
      const text = document.createElement('span');
      text.textContent = `Voice recording needs an OpenAI key. Or ${DICTATION}.`;
      voice.replaceChildren(text, button('AI settings', () => configure.click()), button('Close', () => { voiceStatus(''); description.focus(); }));
    }
    async function startRecording() {
      if (!configuration.transcribe) { dictationHint(); return; }
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { feedback.textContent = 'Recording is not available on this computer.'; return; }
      let stream;
      try {
        const access = await bridge.allowMicrophone();
        if (!access.granted) {
          const line = document.createElement('span');
          line.textContent = isMac ? 'Microphone access is off for Barbellistics. Turn it on in System Settings → Privacy & Security → Microphone.' : 'Microphone access is off. Turn it on in Windows privacy settings.';
          voiceStatus(' ', 'error'); voice.replaceChildren(line, button('Open settings', () => bridge.openAIPage('microphone').catch(error => { feedback.textContent = message(error); })));
          return;
        }
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
      } catch (error) {
        voiceStatus(' ', 'error'); voice.replaceChildren(Object.assign(document.createElement('span'), { textContent: `Couldn’t start the microphone: ${message(error)}` }));
        return;
      }
      if (view.dead) { stream.getTracks().forEach(track => track.stop()); return; }
      const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(item => MediaRecorder.isTypeSupported(item)) || '';
      const recorder = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 32000 } : undefined);
      const chunks = []; const started = performance.now();
      let audioContext = null, frame = 0, discard = false;
      const recording = { recorder, stream }; view.recording = recording;
      recorder.ondataavailable = event => { if (event.data?.size) chunks.push(event.data); };
      recorder.onstop = async () => {
        cancelAnimationFrame(frame); clearInterval(recording.timer);
        stream.getTracks().forEach(track => track.stop());
        audioContext?.close().catch(() => {});
        view.recording = null; mic.classList.remove('is-recording'); mic.setAttribute('aria-label', 'Speak your workout');
        if (view.dead || discard) { voiceStatus(''); if (!view.dead) sync(); return; }
        const seconds = (performance.now() - started) / 1000;
        if (seconds < 1 || !chunks.length) { voiceStatus(''); feedback.textContent = 'That recording was too short. Hold on a moment longer.'; sync(); return; }
        view.audio = new Uint8Array(await new Blob(chunks, { type: recorder.mimeType || type }).arrayBuffer());
        transcribe();
      };
      view.stopRecording = (silent = false) => { discard = silent; if (recorder.state !== 'inactive') recorder.stop(); };
      recorder.start(1000);
      mic.classList.add('is-recording'); mic.setAttribute('aria-label', 'Stop recording');
      voiceStatus('<span class="local-ai-rec-dot" aria-hidden="true"></span><span class="local-ai-rec-time">0:00</span><span class="local-ai-level" aria-hidden="true"><i></i></span><span class="local-ai-rec-hint">Listening… click the microphone or Stop when you’re done.</span>');
      voice.append(button('Stop', () => view.stopRecording()));
      try {
        audioContext = new AudioContext();
        const analyser = audioContext.createAnalyser(); analyser.fftSize = 256;
        audioContext.createMediaStreamSource(stream).connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        const meter = voice.querySelector('.local-ai-level i');
        const draw = () => {
          analyser.getByteTimeDomainData(data);
          let peak = 0; for (const value of data) peak = Math.max(peak, Math.abs(value - 128));
          if (meter) meter.style.transform = `scaleX(${Math.min(1, peak / 64).toFixed(2)})`;
          frame = requestAnimationFrame(draw);
        };
        draw();
      } catch (error) { console.error('Level meter unavailable:', message(error)); }
      recording.timer = setInterval(() => {
        const seconds = (performance.now() - started) / 1000;
        const time = voice.querySelector('.local-ai-rec-time'); if (time) time.textContent = clock(seconds);
        const hint = voice.querySelector('.local-ai-rec-hint');
        if (hint && seconds >= WARN_AT) hint.textContent = `Recording stops at ${clock(MAX_RECORDING)}.`;
        if (seconds >= MAX_RECORDING) view.stopRecording();
      }, 250);
      sync();
    }
    mic.addEventListener('click', () => { if (view.recording) view.stopRecording(); else startRecording(); });
    description.addEventListener('input', sync);
    description.addEventListener('keydown', event => {
      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); if (!parse.disabled) parse.click(); }
    });
    description.addEventListener('paste', event => {
      const files = [...(event.clipboardData?.items || [])].filter(item => item.kind === 'file').map(item => item.getAsFile()).filter(Boolean);
      if (files.length) { event.preventDefault(); addPhotos(files); }
    });
    input.addEventListener('change', () => { const files = [...input.files]; input.value = ''; addPhotos(files); });
    configure.onclick = () => { closeLogWorkout(); document.getElementById('import-section').style.display = 'none';
      document.getElementById('dashboard').style.display = 'block'; switchTab('settings'); switchSettingsTab('ai'); };
    cancelButton.onclick = () => { view.canceled = true; cancelButton.disabled = true; feedback.textContent = 'Canceling…'; bridge.cancelAI().catch(error => console.error('AI cancel failed:', message(error))); };
    parse.onclick = async () => {
      view.parsing = true; view.canceled = false; view.result = null;
      cancelButton.disabled = false; review.hidden = true;
      feedback.classList.remove('local-error'); feedback.textContent = `${activeName()} is reading your workout…`; sync();
      cancelButton.focus(); // Disabling the focused Send button would move focus outside the sheet.
      try {
        const result = await bridge.parseWorkout({ text: description.value, images: view.images.map(image => ({ ...image })), unit: dispUnit() });
        if (view.dead || view.canceled) return;
        view.result = result;
        $('#local-ai-summary').textContent = result.rawText;
        $('#local-ai-confidence').textContent = `${result.confidence === 'low' ? 'Low confidence — check every exercise carefully.' : 'Check the draft against your workout.'} Nothing has been saved.`;
        const list = $('#local-ai-review-list'); list.replaceChildren();
        for (const row of rowsFor(result.exercises)) {
          const item = document.createElement('li'); item.textContent = `${row.name}: ${row.sets} × ${row.reps} at ${row.weight} ${row.unit}${row.rpe == null ? '' : ` · RPE ${row.rpe}`}`; list.append(item);
        }
        const billedBy = result.provider === 'Claude' ? 'Billed by Anthropic.' : result.provider === 'ChatGPT' ? 'Counted toward your ChatGPT plan.' : 'Billed by OpenAI.';
        const spent = result.provider === 'Claude' && Number.isFinite(result.cost) ? ` · ≈ ${money(result.cost)}` : '';
        $('#local-ai-usage').textContent = `${result.provider} · ${result.modelLabel}${result.usage?.input_tokens == null ? '' : ` · ${result.usage.input_tokens} input / ${result.usage.output_tokens ?? 0} output tokens`}${spent}. ${billedBy}`;
        if (result.budget) { configuration.usage = result.budget; renderUsage(); }
        review.hidden = false; use.disabled = !result.exercises.length;
        feedback.textContent = result.exercises.length ? 'Draft ready. Review it before using the exercises.' : 'No exercises were found. Try more detail, a clearer photo, or manual entry.';
      } catch (error) { if (!view.dead) { feedback.classList.add('local-error'); feedback.textContent = message(error); } }
      finally {
        view.parsing = false;
        if (!view.dead) {
          if (view.canceled) feedback.textContent = 'Request canceled. A request already submitted may still count toward your provider usage.';
          sync();
          if (view.result?.exercises.length && !view.canceled) use.focus();
          else parse.focus();
        }
      }
    };
    use.onclick = () => {
      if (!view.result || use.disabled) return;
      for (const row of form.querySelectorAll('.local-exercise')) if (!row.querySelector('[data-field="name"]').value.trim()) row.remove();
      // One editable card per exercise, keeping every parsed set (weights, reps, units, RPE).
      for (const exercise of view.result.exercises) addExercise(exercise);
      form.dataset.aiParsed = 'true'; use.disabled = true;
      feedback.textContent = 'Exercises added below. Review and edit them, then save your workout.';
      form.querySelector('#local-exercises input')?.focus();
    };
    bridge.getAIStatus().then(value => {
      if (view.dead) return;
      configuration = value;
      if (!Array.isArray(configuration.providers)) configuration.providers = [];
      $('#local-ai-workout-connection').textContent = value.configured
        ? `${value.provider} · ${value.modelLabel}${value.transcribe ? ' · voice on' : ''}`
        : 'Connect Claude, OpenAI or ChatGPT in AI settings to use this option.';
      mic.classList.toggle('is-dictation', !value.transcribe);
      mic.title = value.transcribe ? 'Speak your workout' : `Speak your workout (${isMac ? 'macOS dictation' : 'Windows dictation'} or an OpenAI key)`;
      sync();
    }).catch(error => { if (!view.dead) feedback.textContent = message(error); });
    sync();
  }

  // ── AI notes ─────────────────────────────────────────────────
  // A note is written once per (kind, provider, model, screen facts, week of the long-term summary)
  // and kept: re-renders, tab switches and restarts reuse it. Workout notes run only when asked.
  // The daily limit is enforced in the desktop process.
  const NOTE_CACHE_KEY = 'barbellistics-ai-notes-v2';
  const NOTE_CACHE_SIZE = 200;
  try { localStorage.removeItem('barbellistics-ai-notes-v1'); } catch (error) { console.error('Old AI note cache could not be removed:', error.message); }
  const hiddenKinds = new Set(JSON.parse(sessionStorage.getItem('barbellistics-ai-notes-hidden') || '[]'));
  let noteCache;
  try { noteCache = new Map(JSON.parse(localStorage.getItem(NOTE_CACHE_KEY) || '[]')); }
  catch (error) { console.error('AI note cache unreadable; starting fresh.', error.message); noteCache = new Map(); }
  const queue = [];
  let writing = false;
  function hash(text) { let h = 2166136261; for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
  function remember(key, value) {
    noteCache.delete(key); noteCache.set(key, value);
    while (noteCache.size > NOTE_CACHE_SIZE) noteCache.delete(noteCache.keys().next().value);
    try { localStorage.setItem(NOTE_CACHE_KEY, JSON.stringify([...noteCache])); }
    catch (error) { console.error('AI note cache could not be saved:', error.message); }
  }
  function noteEnabled() { return !!(configuration.configured && configuration.notes); }
  const sampleData = () => typeof _usingSampleData !== 'undefined' && _usingSampleData;
  const compact = value => value >= 10000 ? `${Math.round(value / 1000)}k` : value >= 1000 ? `${(value / 1000).toFixed(1)}k` : String(value);
  // Costs arrive in millionths of a dollar.
  const money = micro => { const dollars = (Number(micro) || 0) / 1e6; return dollars > 0 && dollars < 0.01 ? '<$0.01' : `$${dollars.toFixed(2)}`; };

  function renderUsage() {
    const line = document.getElementById('local-ai-usage-line');
    const usage = configuration.usage;
    if (!line || !usage) return;
    const select = document.getElementById('local-ai-note-limit');
    if (select && document.activeElement !== select) select.value = String(usage.limit);
    const spend = period => (period.cost || !period.unpriced) && (period.input || period.output) ? ` · ≈ ${money(period.cost)}` : '';
    line.textContent = `Today: ${usage.today.notes} of ${usage.limit} notes · ${compact(usage.today.input)} tokens in, ${compact(usage.today.output)} out${spend(usage.today)}`
      + ` · This month: ${usage.month.notes} notes · ${compact(usage.month.input)} in, ${compact(usage.month.output)} out${spend(usage.month)}`;
    const note = document.getElementById('local-ai-cost-note');
    if (note) note.textContent = 'Cost is an estimate from the tokens each request used, at Anthropic list prices (Claude Sonnet 5.5: $2 in / $10 out, Claude Opus 5.5: $4 / $20 per million tokens; thinking counts as output). It includes notes, workout analyses and workout reading. Your Anthropic bill is the final figure.'
      + (usage.month.unpriced ? ` ${usage.month.unpriced} OpenAI API ${usage.month.unpriced === 1 ? 'request this month is' : 'requests this month are'} counted in tokens only.` : '')
      + (configuration.active === 'chatgpt' ? ' ChatGPT requests use your plan and count as $0.' : '');
  }

  // ── Long-term summary ────────────────────────────────────────
  // Aggregates only: months (YYYY-MM), week starts, counts, estimated maxes, sets per muscle group,
  // distance per sport. Rebuilt when the library or a relevant preference changes, or a new week starts.
  let contextMemo = { signature: null, value: null };
  const round = (value, places = 1) => Math.round(value * 10 ** places) / 10 ** places;
  function dayKey(date) { return typeof localDateStr === 'function' ? localDateStr(date) : date.toISOString().slice(0, 10); }
  function bestEstimate(sets) {
    let best = 0;
    for (const set of sets || []) {
      const reps = Number(set?.reps) || 0; const weight = toDisplayWeight(Number(set?.weight) || 0, set?.unit);
      if (weight > 0 && reps >= 1 && reps <= 12) best = Math.max(best, calc1RM(weight, reps));
    }
    return best;
  }
  function sportOf(workout) {
    const type = String(workout.stravaType || workout.activityType || '').toLowerCase();
    if (/run/.test(type)) return 'Run'; if (/ride|cycl|bike/.test(type)) return 'Ride'; if (/swim/.test(type)) return 'Swim';
    if (/row/.test(type)) return 'Row'; if (/walk|hike/.test(type)) return 'Walk or hike'; if (/ski/.test(type)) return 'Ski';
    return 'Other cardio';
  }
  function athleteContext() {
    const list = (typeof allWorkouts !== 'undefined' ? allWorkouts : []).filter(Boolean);
    if (!list.length || sampleData()) return null;
    const asOf = getWeekKey(new Date());
    let latest = 0, sets = 0;
    for (const workout of list) { latest = Math.max(latest, workoutDisplayDate(workout).getTime() || 0); for (const exercise of workout.exercises || []) sets += exercise?.sets?.length || 0; }
    const signature = [list.length, latest, sets, asOf, dispUnit(), _prefs?.orm_formula, _prefs?.mev, _prefs?.mrv].join('|');
    if (contextMemo.signature === signature) return contextMemo.value;
    const week = 7 * 86400000;
    const asOfTime = new Date(`${asOf}T00:00:00`).getTime();
    const weekIndex = time => Math.floor((asOfTime - new Date(`${getWeekKey(new Date(time))}T00:00:00`).getTime()) / week + 0.5); // 0 = this week
    const dated = list.map(workout => ({ workout, time: workoutDisplayDate(workout).getTime() })).filter(item => Number.isFinite(item.time)).sort((a, b) => a.time - b.time);
    // Months: the last 12, oldest first.
    const now = new Date(); const months = [];
    for (let back = 11; back >= 0; back--) months.push(localMonthStr(new Date(now.getFullYear(), now.getMonth() - back, 1)));
    const monthStats = new Map(months.map(month => [month, { month, sessions: 0, lifting: 0, cardio: 0, hiit: 0, hours: 0 }]));
    const weekly = Array(12).fill(0); const activeWeeks = new Set();
    const lifts = new Map(); const muscle = new Map(); const cardio = new Map();
    for (const { workout, time } of dated) {
      const index = weekIndex(time); activeWeeks.add(index);
      if (index >= 0 && index < 12) weekly[11 - index]++;
      const entry = monthStats.get(localMonthStr(new Date(time)));
      if (entry) {
        entry.sessions++;
        const type = workout.workoutType === 'hiit' ? 'hiit' : workout.workoutType === 'cardio' ? 'cardio' : workout.exercises?.length ? 'lifting' : null;
        if (type) entry[type]++;
        if (Number(workout.duration) > 0) entry.hours += workout.duration / 3600;
      }
      for (const exercise of workout.exercises || []) {
        if (!exercise?.name || !Array.isArray(exercise.sets) || !exercise.sets.length) continue;
        const name = String(exercise.name); const key = name.toLowerCase();
        const estimate = bestEstimate(exercise.sets);
        const lift = lifts.get(key) || { exercise: name, sessions26w: 0, best: 0, bestTime: 0, recent: 0, earlier: 0, lastTime: 0 };
        if (index < 26) lift.sessions26w++;
        if (estimate > lift.best) { lift.best = estimate; lift.bestTime = time; }
        if (index < 4) lift.recent = Math.max(lift.recent, estimate);
        if (index >= 12 && index < 16) lift.earlier = Math.max(lift.earlier, estimate);
        lift.lastTime = time; lifts.set(key, lift);
        if (index < 4) {
          const add = (group, amount) => { if (group) muscle.set(group, (muscle.get(group) || 0) + amount); };
          add(exercise.muscleGroup, exercise.sets.length);
          for (const group of exercise.secondaryMuscleGroups || []) add(group, exercise.sets.length * (typeof SECONDARY_WEIGHT === 'number' ? SECONDARY_WEIGHT : 0.5));
        }
      }
      if (workout.workoutType === 'cardio' && index < 8) {
        const sport = sportOf(workout);
        const item = cardio.get(sport) || { sport, sessions4w: 0, km4w: 0, kmPrev4w: 0 };
        const km = Number(workout.distance) > 0 ? workout.distance / 1000 : 0;
        if (index < 4) { item.sessions4w++; item.km4w += km; } else item.kmPrev4w += km;
        cardio.set(sport, item);
      }
    }
    let streak = 0; for (let index = activeWeeks.has(0) ? 0 : 1; activeWeeks.has(index); index++) streak++;
    const unit = dispUnit();
    const topLifts = [...lifts.values()].filter(lift => lift.sessions26w > 0 && lift.best > 0).sort((a, b) => b.sessions26w - a.sessions26w).slice(0, 8)
      .map(lift => ({ exercise: lift.exercise, sessions26w: lift.sessions26w, bestE1rm: round(lift.best), bestMonth: localMonthStr(new Date(lift.bestTime)),
        recentE1rm: lift.recent ? round(lift.recent) : null, lastMonth: localMonthStr(new Date(lift.lastTime)),
        change12wPct: lift.recent && lift.earlier ? round((lift.recent / lift.earlier - 1) * 100) : null }));
    const value = {
      unit, asOfWeek: asOf, sessionsAllTime: dated.length, trainingSince: dated.length ? localMonthStr(new Date(dated[0].time)) : null,
      months: [...monthStats.values()].map(month => ({ ...month, hours: round(month.hours) })),
      weeks: { firstWeek: dayKey(new Date(asOfTime - 11 * week)), sessions: weekly }, streakWeeks: streak,
      lifts: topLifts,
      recentBests: [...lifts.values()].filter(lift => lift.best > 0 && weekIndex(lift.bestTime) < 4 && lift.sessions26w > 1).slice(0, 6).map(lift => lift.exercise),
      muscleSets: [...muscle.entries()].map(([group, total]) => ({ group, setsPerWeek: round(total / 4) })).sort((a, b) => b.setsPerWeek - a.setsPerWeek).slice(0, 12),
      mev: Number(_prefs?.mev ?? 10), mrv: Number(_prefs?.mrv ?? 20),
      cardio: [...cardio.values()].sort((a, b) => b.sessions4w - a.sessions4w).slice(0, 4).map(item => ({ ...item, km4w: round(item.km4w), kmPrev4w: round(item.kmPrev4w) })),
    };
    contextMemo = { signature, value };
    return value;
  }
  // Each screen sends only the part of the summary it can use.
  // Strength Standards gets no lifts: absolute loads next to its levels would hint at bodyweight.
  const CONTEXT_FIELDS = {
    trainingload: ['unit', 'asOfWeek', 'sessionsAllTime', 'months', 'weeks', 'streakWeeks', 'cardio'],
    progress: ['unit', 'asOfWeek', 'sessionsAllTime', 'weeks', 'streakWeeks', 'lifts', 'recentBests'],
    prs: ['unit', 'asOfWeek', 'sessionsAllTime', 'weeks', 'streakWeeks', 'lifts', 'recentBests'],
    volume: ['unit', 'asOfWeek', 'months', 'weeks', 'streakWeeks', 'muscleSets', 'mev', 'mrv'],
    musclemap: ['unit', 'asOfWeek', 'months', 'weeks', 'streakWeeks', 'muscleSets', 'mev', 'mrv'],
    standards: ['asOfWeek', 'sessionsAllTime', 'trainingSince', 'months', 'weeks', 'streakWeeks'],
    endurance: ['asOfWeek', 'months', 'weeks', 'streakWeeks', 'cardio'],
    comparison: ['unit', 'asOfWeek', 'months', 'weeks', 'streakWeeks', 'lifts', 'muscleSets', 'mev', 'mrv', 'cardio'],
    hiit: ['asOfWeek', 'months', 'weeks', 'streakWeeks', 'cardio'],
  };
  function contextFor(kind) {
    const context = athleteContext();
    if (!context) return null;
    if (kind === 'overview') return context;
    const fields = CONTEXT_FIELDS[kind];
    return fields ? Object.fromEntries(fields.map(field => [field, context[field]])) : null;
  }

  function written(at) {
    if (!at) return '';
    const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86400000);
    return days <= 0 ? 'Written today' : days === 1 ? 'Written yesterday' : `Written ${days} days ago`;
  }

  function paintNote(slot, state) {
    const { kind, footer } = slot.__aiNote;
    slot.hidden = false;
    slot.className = `local-ai-note is-${state.status}`;
    const head = document.createElement('div'); head.className = 'local-ai-note-head';
    const eyebrow = document.createElement('span'); eyebrow.className = 'local-ai-note-eyebrow';
    const by = state.modelLabel || state.provider;
    eyebrow.textContent = `${slot.__aiNote.analysis ? 'AI ANALYSIS' : 'AI NOTE'}${by ? ` · ${by}` : ''}`;
    const menuButton = document.createElement('button'); menuButton.type = 'button'; menuButton.className = 'local-ai-note-more';
    menuButton.setAttribute('aria-label', 'AI note options'); menuButton.setAttribute('aria-haspopup', 'menu'); menuButton.textContent = '⋯';
    const menu = document.createElement('div'); menu.className = 'local-ai-note-menu'; menu.setAttribute('role', 'menu'); menu.hidden = true;
    const item = (label, fn) => { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'menuitem'); b.textContent = label; b.onclick = () => { menu.hidden = true; fn(); }; return b; };
    const again = () => (slot.__aiNote.retry ? slot.__aiNote.retry() : request(slot, true));
    menu.append(item('Regenerate', again),
      item('Hide here', () => { hiddenKinds.add(kind); sessionStorage.setItem('barbellistics-ai-notes-hidden', JSON.stringify([...hiddenKinds])); slot.hidden = true; slot.replaceChildren(); }),
      item('Turn off AI notes', () => bridge.setAINotes(false).then(refresh).catch(error => console.error('AI notes could not be turned off:', message(error)))));
    menuButton.onclick = event => { event.stopPropagation(); menu.hidden = !menu.hidden; if (!menu.hidden) menu.querySelector('button').focus(); };
    menu.addEventListener('keydown', event => { if (event.key === 'Escape') { event.stopPropagation(); menu.hidden = true; menuButton.focus(); } });
    head.append(eyebrow, menuButton, menu);
    const body = document.createElement('p'); body.className = 'local-ai-note-text';
    if (state.status === 'loading') { body.innerHTML = '<span class="local-ai-shimmer"></span><span class="local-ai-shimmer is-short"></span>'; body.setAttribute('aria-label', 'Writing an AI note'); }
    else if (state.status === 'error') {
      body.textContent = state.error;
      if (!state.limited) { body.append(' ', item('Retry', again)); body.lastChild.className = 'local-ai-note-retry'; body.lastChild.removeAttribute('role'); }
    } else body.textContent = state.text;
    const foot = document.createElement('small'); foot.className = 'local-ai-note-foot';
    foot.textContent = [written(state.at), footer, state.history ? `${state.history.toLocaleString()} sessions of history` : ''].filter(Boolean).join(' · ');
    slot.replaceChildren(head, body, ...(state.status === 'ready' ? [foot] : []));
  }

  function pump() {
    if (writing) return;
    const slot = queue.shift();
    if (!slot) return;
    if (!slot.isConnected || slot.__aiNote?.key !== slot.dataset.factsKey) { pump(); return; }
    writing = true;
    const { kind, facts, context, key } = slot.__aiNote;
    bridge.writeAINote(kind, facts, context).then(result => {
      const at = Date.now(); const history = context?.sessionsAllTime || null;
      const state = result.text ? { status: 'ready', text: result.text, provider: result.provider, modelLabel: result.modelLabel, at, history } : { status: 'empty', provider: result.provider, at };
      remember(key, state);
      if (result.budget) { configuration.usage = result.budget; renderUsage(); }
      if (slot.isConnected && slot.dataset.factsKey === key) {
        if (state.status === 'empty') { slot.hidden = true; slot.replaceChildren(); }
        else paintNote(slot, state);
      }
    }).catch(error => {
      const text = message(error);
      const current = slot.isConnected && slot.dataset.factsKey === key;
      // The per-minute guard frees up within a minute: keep the note loading and ask again, a few times.
      if (current && /Too many AI notes this minute/.test(text) && (slot.__aiNote.waits || 0) < MINUTE_RETRIES) {
        slot.__aiNote.waits = (slot.__aiNote.waits || 0) + 1;
        clearTimeout(slot.__aiTimer);
        slot.__aiTimer = setTimeout(() => { if (slot.isConnected && slot.dataset.factsKey === key) { queue.push(slot); pump(); } }, MINUTE_RETRY_MS);
        return;
      }
      const limited = /Daily AI note limit reached|Too many AI notes this minute/.test(text);
      if (current) paintNote(slot, { status: 'error', error: limited ? text : `AI note unavailable · ${text}`, limited, provider: configuration.provider });
    }).finally(() => { writing = false; pump(); });
  }

  const MINUTE_RETRIES = 4, MINUTE_RETRY_MS = 15000;

  function request(slot, force = false) {
    if (force) slot.__aiNote.waits = 0;
    const cached = !force && noteCache.get(slot.__aiNote.key);
    if (cached) {
      if (cached.status === 'empty') { slot.hidden = true; slot.replaceChildren(); }
      else paintNote(slot, cached);
      return;
    }
    paintNote(slot, { status: 'loading', provider: configuration.provider, modelLabel: configuration.modelLabel });
    for (let index = queue.length - 1; index >= 0; index--) if (queue[index] === slot || !queue[index].isConnected) queue.splice(index, 1);
    queue.push(slot); pump();
  }

  /**
   * note(slot, kind, facts, { footer, onDemand }) fills an element with a short AI note.
   * Does nothing (and empties the slot) while AI notes are off, on sample data, or with no facts.
   * The cache key ignores day-to-day drift: the long-term summary only counts by its week.
   */
  function note(slot, kind, facts, options = {}) {
    if (!slot) return;
    const off = !noteEnabled() || hiddenKinds.has(kind) || !facts || sampleData();
    if (off) { slot.hidden = true; slot.replaceChildren(); delete slot.dataset.factsKey; return; }
    const context = contextFor(kind);
    const key = `${kind}:${configuration.active}:${configuration.model}:${hash(JSON.stringify(facts))}:${context?.asOfWeek || '-'}`;
    if (slot.dataset.factsKey === key && slot.childElementCount) return;
    slot.dataset.factsKey = key;
    slot.__aiNote = { kind, facts, context, key, footer: options.footer || '' };
    clearTimeout(slot.__aiTimer);
    if (noteCache.get(key)) { request(slot); return; }
    if (options.onDemand) { paintAsk(slot); return; }
    paintNote(slot, { status: 'loading', provider: configuration.provider, modelLabel: configuration.modelLabel });
    // A short pause lets quick filter changes settle before anything is sent.
    slot.__aiTimer = setTimeout(() => { if (slot.isConnected && slot.dataset.factsKey === key) request(slot); }, 700);
  }

  // ── Workout analysis ─────────────────────────────────────────
  // Asked for on one workout: every set, each exercise's last five sessions and its best, plus the
  // long-term summary. Uses the provider's analysis model (Claude Opus 5.5 with a Claude key).
  const ANALYSIS_CACHE_KEY = 'barbellistics-ai-analysis-v1';
  const ANALYSIS_CACHE_SIZE = 60;
  let analysisCache;
  try { analysisCache = new Map(JSON.parse(localStorage.getItem(ANALYSIS_CACHE_KEY) || '[]')); }
  catch (error) { console.error('AI analysis cache unreadable; starting fresh.', error.message); analysisCache = new Map(); }
  function rememberAnalysis(key, value) {
    analysisCache.delete(key); analysisCache.set(key, value);
    while (analysisCache.size > ANALYSIS_CACHE_SIZE) analysisCache.delete(analysisCache.keys().next().value);
    try { localStorage.setItem(ANALYSIS_CACHE_KEY, JSON.stringify([...analysisCache])); }
    catch (error) { console.error('AI analysis cache could not be saved:', error.message); }
  }

  function analysisFacts(workout) {
    const exercises = (workout.exercises || []).filter(exercise => exercise && Array.isArray(exercise.sets) && exercise.sets.length);
    if (!exercises.length) return null;
    const unit = dispUnit();
    const day = value => workoutDisplayDate(value).getTime();
    const when = day(workout);
    const history = (typeof allWorkouts !== 'undefined' ? allWorkouts : []).filter(item => item !== workout && day(item) < when)
      .sort((a, b) => day(b) - day(a));
    const describe = set => {
      const weight = toDisplayWeight(Number(set.weight) || 0, set.unit); const reps = Number(set.reps) || 0;
      const seconds = Number(set.duration ?? set.duration_seconds) || 0;
      const work = weight ? `${round(weight)} ${unit} × ${reps}` : reps ? `${reps} reps` : seconds ? `${Math.round(seconds)} s` : 'set';
      const rpe = Number(set.rpe);
      return Number.isFinite(rpe) && rpe > 0 ? `${work} RPE ${round(rpe)}` : work;
    };
    const volume = sets => round(sets.reduce((sum, set) => sum + toDisplayWeight(Number(set.weight) || 0, set.unit) * (Number(set.reps) || 0), 0), 0);
    let totalVolume = 0;
    const build = (sessionCount, historySets) => exercises.slice(0, 10).map(exercise => {
      const name = String(exercise.name).toLowerCase();
      const sessions = []; let best = 0, bestTime = 0, count = 0;
      for (const item of history) {
        const match = (item.exercises || []).find(other => String(other?.name).toLowerCase() === name && other.sets?.length);
        if (!match) continue;
        count++;
        const estimate = bestEstimate(match.sets);
        if (estimate > best) { best = estimate; bestTime = day(item); }
        if (sessions.length < sessionCount) sessions.push({ daysBefore: Math.round((when - day(item)) / 86400000),
          sets: match.sets.slice(0, historySets).map(describe), setCount: match.sets.length,
          estimatedMax: estimate ? round(estimate) : null, volume: volume(match.sets) });
      }
      const todayBest = bestEstimate(exercise.sets);
      return { exercise: exercise.name, equipment: exercise.equipment || null, muscleGroup: exercise.muscleGroup || null,
        sets: exercise.sets.slice(0, 30).map(describe), setCount: exercise.sets.length, volume: volume(exercise.sets),
        estimatedMax: todayBest ? round(todayBest) : null, sessionsBefore: count, previousSessions: sessions,
        bestBefore: best ? { estimatedMax: round(best), month: localMonthStr(new Date(bestTime)) } : null,
        vsBestPct: best && todayBest ? round((todayBest / best - 1) * 100) : null };
    });
    for (const exercise of exercises) totalVolume += volume(exercise.sets);
    const previous = history[0];
    const base = { unit, type: workout.workoutType || 'weightlifting',
      durationMinutes: Number(workout.duration) > 0 ? Math.round(workout.duration / 60) : null,
      exerciseCount: exercises.length, totalSets: exercises.reduce((sum, exercise) => sum + exercise.sets.length, 0), totalVolume: round(totalVolume, 0),
      daysSincePreviousWorkout: previous ? Math.round((when - day(previous)) / 86400000) : null };
    // Shrink the history until the request fits the desktop process's size limit.
    for (const [sessionCount, historySets] of [[5, 10], [4, 8], [3, 6], [2, 5]]) {
      const facts = { ...base, exercises: build(sessionCount, historySets) };
      if (JSON.stringify(facts).length < 14000) return facts;
    }
    return { ...base, exercises: build(1, 4).slice(0, 8) };
  }

  function analysisList(title, items, render) {
    if (!items.length) return null;
    const section = document.createElement('section'); section.className = 'local-ai-analysis-section';
    const heading = document.createElement('h4'); heading.textContent = title;
    const list = document.createElement('ul');
    for (const item of items) { const row = document.createElement('li'); render(row, item); list.append(row); }
    section.append(heading, list);
    return section;
  }

  function paintAnalysis(slot, state) {
    const info = slot.__aiNote;
    slot.hidden = false;
    slot.className = `local-ai-note local-ai-analysis is-${state.status}`;
    if (state.status === 'ask') {
      const ask = document.createElement('button'); ask.type = 'button'; ask.className = 'local-ai-ask';
      ask.innerHTML = '<span aria-hidden="true">✦</span> ';
      ask.append(`Analyse this workout with ${configuration.analysisLabel || configuration.provider || 'AI'}`);
      ask.onclick = () => requestAnalysis(slot);
      const hint = document.createElement('small'); hint.className = 'local-ai-note-foot';
      // Rough pre-estimate: about 3.5 characters per token in, ~2,500 tokens out with thinking, at Opus 5.5 prices.
      const estimate = configuration.active === 'claude' ? Math.round(((info.size + 6000) / 3.5) * 4 + 2500 * 20) : null;
      hint.textContent = [`Every set, ${info.exercises} ${info.exercises === 1 ? 'exercise' : 'exercises'} and their recent history`,
        estimate ? `about ${money(estimate)}` : configuration.active === 'chatgpt' ? 'uses your ChatGPT plan' : '', 'counts toward the daily AI limit'].filter(Boolean).join(' · ');
      slot.replaceChildren(ask, hint);
      return;
    }
    paintNote(slot, state.status === 'ready' ? { ...state, status: 'loading' } : state); // Header, menu and loading or error body.
    slot.className = `local-ai-note local-ai-analysis is-${state.status}`;
    if (state.status === 'loading') {
      const wait = document.createElement('small'); wait.className = 'local-ai-note-foot';
      wait.textContent = `${state.modelLabel || 'The AI'} is reading ${info.sets} sets and their history. This can take up to a minute. `;
      const stop = document.createElement('button'); stop.type = 'button'; stop.className = 'local-ai-note-retry'; stop.textContent = 'Cancel';
      stop.onclick = () => bridge.cancelAI('analysis').catch(error => console.error('AI analysis cancel failed:', message(error)));
      wait.append(stop); slot.append(wait);
      return;
    }
    if (state.status !== 'ready') return;
    const { analysis } = state;
    const head = slot.querySelector('.local-ai-note-head');
    const headline = document.createElement('p'); headline.className = 'local-ai-analysis-headline'; headline.textContent = analysis.headline;
    const sections = [
      analysisList('Session', analysis.takeaways, (row, text) => { row.textContent = text; }),
      analysisList('By exercise', analysis.exercises, (row, item) => {
        const name = document.createElement('strong'); name.textContent = item.exercise;
        row.append(name, ` ${item.note}`);
      }),
      analysisList('Next session', analysis.next, (row, text) => { row.textContent = text; }),
    ].filter(Boolean);
    const foot = document.createElement('small'); foot.className = 'local-ai-note-foot';
    foot.textContent = [written(state.at), 'Compared with each exercise’s recent sessions', state.history ? `${state.history.toLocaleString()} sessions of history` : '',
      Number.isFinite(state.cost) && state.cost > 0 ? `≈ ${money(state.cost)}` : ''].filter(Boolean).join(' · ');
    slot.replaceChildren(head, ...(analysis.headline ? [headline] : []), ...sections, foot);
  }

  function requestAnalysis(slot, force = false) {
    const { facts, context, key } = slot.__aiNote;
    const cached = !force && analysisCache.get(key);
    if (cached) { paintAnalysis(slot, cached); return; }
    paintAnalysis(slot, { status: 'loading', provider: configuration.provider, modelLabel: configuration.analysisLabel });
    bridge.analyzeWorkout(facts, context).then(result => {
      const state = { status: 'ready', analysis: result.analysis, provider: result.provider, modelLabel: result.modelLabel,
        cost: result.provider === 'Claude' ? result.cost : null, at: Date.now(), history: context?.sessionsAllTime || null };
      rememberAnalysis(key, state);
      if (result.budget) { configuration.usage = result.budget; renderUsage(); }
      if (slot.isConnected && slot.dataset.factsKey === key) paintAnalysis(slot, state);
    }).catch(error => {
      const text = message(error);
      const limited = /Daily AI note limit reached|Too many AI notes this minute/.test(text);
      const stopped = /canceled/i.test(text);
      if (!slot.isConnected || slot.dataset.factsKey !== key) return;
      if (stopped) { paintAnalysis(slot, { status: 'ask' }); return; }
      paintAnalysis(slot, { status: 'error', error: limited ? text : `Analysis unavailable · ${text}`, limited, provider: configuration.provider, modelLabel: configuration.analysisLabel });
    });
  }

  function workoutNote(workout, root) {
    // After the sets, so the workout's own numbers come first; the hero if there is no Set Breakdown.
    const anchor = root?.querySelector('.wd-set-breakdown') || root?.querySelector('.wd-hero');
    if (!anchor) return;
    const slot = document.createElement('div'); slot.id = 'local-ai-note-workout'; slot.className = 'local-ai-note'; slot.hidden = true;
    anchor.after(slot);
    const facts = noteEnabled() && !hiddenKinds.has('workout') && !sampleData() ? analysisFacts(workout) : null;
    if (!facts) return;
    const context = athleteContext();
    const key = `analysis:${configuration.active}:${configuration.analysisLabel}:${hash(JSON.stringify(facts))}:${context?.asOfWeek || '-'}`;
    slot.dataset.factsKey = key;
    slot.__aiNote = { kind: 'workout', analysis: true, facts, context, key, footer: '', size: JSON.stringify(facts).length + JSON.stringify(context || '').length,
      exercises: facts.exercises.length, sets: facts.totalSets, retry: () => requestAnalysis(slot, true) };
    const cached = analysisCache.get(key);
    paintAnalysis(slot, cached || { status: 'ask' });
  }

  document.addEventListener('click', event => {
    for (const menu of document.querySelectorAll('.local-ai-note-menu:not([hidden])')) if (!menu.parentElement.contains(event.target)) menu.hidden = true;
  });

  function onChange(listener) { listeners.add(listener); return () => listeners.delete(listener); }
  // Status arrives once at startup so notes can render without opening Settings.
  bridge.getAIStatus().then(value => { configuration = { ...value, providers: value.providers || [] }; for (const listener of listeners) listener(configuration); })
    .catch(error => console.error('AI status unavailable:', message(error)));

  window.BarbellisticsLocalAI = { setup, mountWorkout, cancel, note, workoutNote, onChange, athleteContext, status: () => configuration,
    // True when a tab note could be written now: notes on, a provider set, real data.
    enabled: kind => noteEnabled() && !sampleData() && !hiddenKinds.has(kind) };
})();
