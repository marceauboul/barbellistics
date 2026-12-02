// Optional desktop AI. Credentials and provider requests stay behind the bridge.
(() => {
  'use strict';
  const bridge = window.barbellisticsLocal;
  if (!bridge) return;
  let configuration = { configured: false };
  let current = null;
  const message = error => String(error?.message || error).replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '');
  const button = (label, action, primary = false) => {
    const node = document.createElement('button'); node.type = 'button';
    node.className = `btn btn-${primary ? 'primary' : 'secondary'}`;
    node.textContent = label; node.addEventListener('click', action); return node;
  };

  async function refresh() {
    configuration = await bridge.getAIStatus();
    const label = document.getElementById('local-ai-connection');
    if (label) label.textContent = configuration.configured ? `${configuration.modelLabel} · Key saved on this computer` : 'Not connected · AI is optional';
    const keyField = document.getElementById('local-ai-key');
    if (keyField) keyField.placeholder = configuration.configured ? '••••••••••••' : 'sk-ant-…';
    for (const id of ['local-ai-test', 'local-ai-remove']) document.getElementById(id).disabled = !configuration.configured;
    return configuration;
  }

  function setup() {
    _validSettingsSections.add('ai');
    const tab = button('AI', () => {}); tab.className = 'settings-sidebar-item';
    tab.setAttribute('onclick', "switchSettingsTab('ai')");
    tab.dataset.section = 'ai';
    tab.setAttribute('aria-controls', 'settings-ai');
    document.querySelector('.settings-sidebar').append(tab);
    const content = document.createElement('div'); content.id = 'settings-ai'; content.className = 'settings-tab-content';
    content.innerHTML = `<section class="settings-section local-ai-settings"><h3>Connect Claude</h3>
      <p class="local-note">Turn a workout photo or description into exercises you can review and edit. Manual logging and analytics work without AI.</p>
      <p id="local-ai-connection" class="local-ai-connection" role="status">Checking connection…</p>
      <form id="local-ai-key-form" class="local-form"><label for="local-ai-key">Anthropic API key
        <input id="local-ai-key" type="password" autocomplete="off" spellcheck="false" maxlength="512" placeholder="sk-ant-…"></label>
        <p class="local-note">Your key is encrypted using this computer’s protected storage. It is never included in workout backups.</p>
        <div class="local-tools"><button id="local-ai-connect" class="btn btn-primary" type="submit">Save and test key</button>
          <button id="local-ai-test" class="btn btn-secondary" type="button" disabled>Test saved key</button>
          <button id="local-ai-remove" class="btn btn-secondary" type="button" disabled>Remove key</button></div>
      </form><p id="local-ai-settings-message" class="local-note" role="status" aria-live="polite"></p>
      <div id="local-ai-help" class="local-tools"></div></section>
      <section class="settings-section"><h3>Your choice, each time</h3>
        <p class="local-note">Only clicking “Send to Claude” sends the selected photo and text to Anthropic over the internet. Your workout library stays on this computer. Nothing is uploaded automatically.</p>
        <p class="local-note">You pay Anthropic for API usage using your own account or API credits. Set spending limits in the Claude Console. Connection tests check key/model access without sending a workout or generating a paid response; parsing also needs available credits.</p>
        <p class="local-note">Local models are planned for a later milestone.</p></section>`;
    document.querySelector('.settings-content').append(content);
    const feedback = document.getElementById('local-ai-settings-message');
    let busy = false;
    async function action(operation, success) {
      if (busy) return; busy = true;
      for (const el of content.querySelectorAll('button, input')) el.disabled = true;
      feedback.classList.remove('local-error'); feedback.textContent = 'Working…';
      try { await operation(); feedback.textContent = success; }
      catch (error) { feedback.classList.add('local-error'); feedback.textContent = message(error); }
      finally {
        busy = false;
        for (const el of content.querySelectorAll('button, input')) el.disabled = false;
        try { await refresh(); } catch (error) { feedback.textContent = message(error); }
      }
    }
    document.getElementById('local-ai-key-form').addEventListener('submit', event => {
      event.preventDefault();
      const field = document.getElementById('local-ai-key');
      const key = field.value; field.value = ''; // Never render a saved secret back into the page.
      action(() => bridge.connectAI(key), 'Key saved and connection verified. You can now parse a workout.');
    });
    document.getElementById('local-ai-test').onclick = () => action(() => bridge.testAI(), 'Connection verified. Parsing uses your Anthropic API credits.');
    document.getElementById('local-ai-remove').onclick = () => action(() => bridge.removeAI(), 'API key removed. Your saved workouts are unchanged.');
    document.getElementById('local-ai-help').append(
      button('Get an API key', () => bridge.openAIPage('keys').catch(error => { feedback.textContent = message(error); })),
      button('API billing and limits', () => bridge.openAIPage('billing').catch(error => { feedback.textContent = message(error); })));
    refresh().catch(error => { feedback.textContent = message(error); });
  }

  function cancel() {
    if (current) {
      current.dead = true;
      if (current.parsing) bridge.cancelAI().catch(() => {});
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

  function mountWorkout(form, addExercise) {
    const capture = document.createElement('details'); capture.className = 'local-ai-capture';
    capture.innerHTML = `<summary>Fill exercises from a photo or text with AI</summary><div class="local-ai-capture-body">
      <p id="local-ai-workout-connection" class="local-note">Checking AI setup…</p>
      <fieldset id="local-ai-inputs"><label for="local-ai-description">Describe your workout<textarea id="local-ai-description" rows="3" maxlength="10000" placeholder="e.g. 3 × 5 back squat at 100 kg, then 3 × 8 pull ups"></textarea></label>
        <label for="local-ai-photos">Workout photos (optional)<input id="local-ai-photos" type="file" accept="image/jpeg,image/png,image/webp" multiple></label>
        <div id="local-ai-photo-list" class="local-ai-photo-list"></div>
        <p class="local-note">Up to 4 photos. Photos are resized and original file metadata is removed before sending.</p></fieldset>
      <p class="local-ai-disclosure">“Send to Claude” shares this text and these photos with Anthropic and uses your API credits. Your saved workout library is not sent.</p>
      <div class="local-tools"><button type="button" id="local-ai-parse" class="btn btn-primary" disabled>Send to Claude</button>
        <button type="button" id="local-ai-cancel" class="btn btn-secondary" hidden>Cancel request</button>
        <button type="button" id="local-ai-configure" class="btn btn-secondary">AI settings</button></div>
      <p id="local-ai-parse-message" class="local-note" role="status" aria-live="polite"></p>
      <div id="local-ai-review" hidden><h3>Review before using</h3><p id="local-ai-summary"></p>
        <p id="local-ai-confidence"></p><ul id="local-ai-review-list"></ul><p id="local-ai-usage" class="local-note"></p>
        <button type="button" id="local-ai-use" class="btn btn-secondary">Use these exercises</button>
        <p class="local-note">Exercises are added to the editable cards below. Check weights, units, reps and workout type, then click Save workout. Nothing is saved yet.</p></div>
      </div>`;
    form.querySelector('#local-exercises').before(capture);
    const view = { form, images: [], parsing: false, loadingPhotos: false, dead: false, result: null, canceled: false }; current = view;
    const feedback = capture.querySelector('#local-ai-parse-message');
    const parse = capture.querySelector('#local-ai-parse');
    const fields = capture.querySelector('fieldset');
    const cancelButton = capture.querySelector('#local-ai-cancel');
    const configure = capture.querySelector('#local-ai-configure');
    const description = capture.querySelector('#local-ai-description');
    const input = capture.querySelector('#local-ai-photos');
    const review = capture.querySelector('#local-ai-review');
    const use = capture.querySelector('#local-ai-use');
    function sync() {
      parse.disabled = !configuration.configured || view.parsing || view.loadingPhotos || (!description.value.trim() && !view.images.length);
      fields.disabled = view.parsing || view.loadingPhotos;
      cancelButton.hidden = !view.parsing; configure.disabled = view.parsing;
      form.querySelector('[type="submit"]').disabled = view.parsing || view.loadingPhotos;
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
      const list = capture.querySelector('#local-ai-photo-list'); list.replaceChildren();
      view.images.forEach((image, index) => {
        const item = document.createElement('div'); const preview = document.createElement('img');
        preview.src = `data:image/jpeg;base64,${image.data}`; preview.alt = `Workout photo ${index + 1}`;
        item.append(preview, button(`Remove photo ${index + 1}`, () => { view.images.splice(index, 1); renderPhotos(); sync(); })); list.append(item);
      });
    }
    description.addEventListener('input', sync);
    description.addEventListener('paste', event => {
      const files = [...(event.clipboardData?.items || [])].filter(item => item.kind === 'file').map(item => item.getAsFile()).filter(Boolean);
      if (files.length) { event.preventDefault(); addPhotos(files); }
    });
    input.addEventListener('change', () => { const files = [...input.files]; input.value = ''; addPhotos(files); });
    configure.onclick = () => { closeLogWorkout(); document.getElementById('import-section').style.display = 'none';
      document.getElementById('dashboard').style.display = 'block'; switchTab('settings'); switchSettingsTab('ai'); };
    cancelButton.onclick = () => { view.canceled = true; cancelButton.disabled = true; feedback.textContent = 'Canceling…'; bridge.cancelAI().catch(() => {}); };
    parse.onclick = async () => {
      view.parsing = true; view.canceled = false; view.result = null;
      cancelButton.disabled = false; review.hidden = true;
      feedback.classList.remove('local-error'); feedback.textContent = 'Claude is reading your workout…'; sync();
      cancelButton.focus(); // Disabling the focused Send button would move focus outside the sheet.
      try {
        const result = await bridge.parseWorkout({ text: description.value, images: view.images.map(image => ({ ...image })), unit: dispUnit() });
        if (view.dead || view.canceled) return;
        view.result = result;
        capture.querySelector('#local-ai-summary').textContent = result.rawText;
        capture.querySelector('#local-ai-confidence').textContent = `${result.confidence === 'low' ? 'Low confidence — check every exercise carefully.' : 'Check the draft against your workout.'} Nothing has been saved.`;
        const list = capture.querySelector('#local-ai-review-list'); list.replaceChildren();
        for (const row of rowsFor(result.exercises)) {
          const item = document.createElement('li'); item.textContent = `${row.name}: ${row.sets} × ${row.reps} at ${row.weight} ${row.unit}${row.rpe == null ? '' : ` · RPE ${row.rpe}`}`; list.append(item);
        }
        capture.querySelector('#local-ai-usage').textContent = `${result.modelLabel}${result.usage.input_tokens == null ? '' : ` · ${result.usage.input_tokens} input / ${result.usage.output_tokens ?? 0} output tokens`}. Billed by Anthropic.`;
        review.hidden = false; use.disabled = !result.exercises.length;
        feedback.textContent = result.exercises.length ? 'Draft ready. Review it before using the exercises.' : 'No exercises were found. Try more detail, a clearer photo, or manual entry.';
      } catch (error) { if (!view.dead) { feedback.classList.add('local-error'); feedback.textContent = message(error); } }
      finally {
        view.parsing = false;
        if (!view.dead) {
          if (view.canceled) feedback.textContent = 'Request canceled. Anthropic may still bill a request already submitted.';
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
      capture.querySelector('#local-ai-workout-connection').textContent = value.configured ? `${value.modelLabel} · Using your API key` : 'Connect your own Claude API key in AI settings to use this option.';
      sync();
    }).catch(error => { if (!view.dead) feedback.textContent = message(error); });
    sync();
  }
  window.BarbellisticsLocalAI = { setup, mountWorkout, cancel };
})();
