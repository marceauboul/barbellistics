// Desktop-only exercise names for analytics. Source workouts keep their original labels.
(() => {
  const bridge = window.barbellisticsLocal;
  if (!bridge) return;

  const identity = exercise => [exercise.name, String(exercise.equipment || '')];
  const id = exercise => JSON.stringify(identity(exercise));
  const label = exercise => exercise.equipment ? `${exercise.name}, ${exercise.equipment}` : exercise.name;
  const fromIdentity = ([name, equipment]) => ({ name, equipment: equipment || null });
  const spelling = value => value.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  let links = [];
  let linkedNames = new Map();
  let card;
  let busy = false;

  function load(saved) {
    links = saved || [];
    linkedNames = new Map(links.map(([alias, name]) => [JSON.stringify(alias), fromIdentity(name)]));
  }

  function linkedName(exercise) {
    return !_usingSampleData && linkedNames.size ? linkedNames.get(id(exercise)) : undefined;
  }

  function resolve(exercise) {
    const name = linkedName(exercise);
    if (!name) return exercise;
    const muscle = getMuscleGroup(name.name, name.equipment);
    return { ...name, muscleGroup: muscle.primary, secondaryMuscleGroups: muscle.secondaryGroups };
  }

  function exerciseChoices() {
    const choices = new Map();
    for (const workout of allWorkouts) {
      for (const exercise of workout.exercises || []) {
        if (exercise.name?.trim()) choices.set(id(exercise), exercise);
      }
    }
    return [...choices.entries()].sort(([, a], [, b]) => label(a).localeCompare(label(b)));
  }

  function suggestions(choices, canMerge) {
    const buckets = new Map();
    const pairs = [];
    for (const [key, exercise] of choices) {
      const variant = spelling(exercise.name);
      if (!variant) continue;
      const bucket = JSON.stringify([variant, String(exercise.equipment || '').trim().toLowerCase()]);
      if (!buckets.has(bucket)) buckets.set(bucket, []);
      buckets.get(bucket).push(key);
    }
    for (const keys of buckets.values()) {
      const name = keys.find(key => !linkedNames.has(key));
      for (const alias of keys) {
        if (canMerge(alias, name)) pairs.push([alias, name]);
        if (pairs.length === 8) return pairs;
      }
    }
    return pairs;
  }

  function setup() {
    const section = 'exercise-aliases';
    _validSettingsSections.add(section);
    const tab = document.createElement('button');
    tab.className = 'settings-sidebar-item';
    tab.type = 'button';
    tab.dataset.section = section;
    tab.setAttribute('aria-controls', 'settings-exercise-aliases');
    tab.innerHTML = '<span class="settings-nav-copy"><span>Exercises</span><small>Match names</small></span>';
    tab.addEventListener('click', () => switchSettingsTab(section));
    document.querySelector('.settings-sidebar [data-section="data"]').before(tab);
    const panel = document.createElement('div');
    panel.id = 'settings-exercise-aliases';
    panel.className = 'settings-tab-content';
    panel.innerHTML = `<div class="settings-section-heading">
      <h2>Exercise names</h2>
      <p>Link equivalent names to see one strength history across apps. You can undo each link anytime.</p>
      </div><section class="settings-section" aria-label="Exercise links"></section>`;
    card = panel.querySelector('section');
    document.querySelector('.settings-content').append(panel);
  }

  function render(message = '') {
    if (!card) return;
    if (_usingSampleData) {
      card.textContent = 'Return to your data to manage exercise names.';
      return;
    }
    const choices = exerciseChoices();
    const names = new Map(choices);
    const canonical = new Set(links.map(([, name]) => JSON.stringify(name)));
    const canMerge = (alias, name) => !!alias && !!name && alias !== name && !canonical.has(alias)
      && !linkedNames.has(alias) && !linkedNames.has(name);
    const option = ([key, exercise]) => `<option value="${escapeHtml(key)}">${escapeHtml(label(exercise))}</option>`;
    const proposed = suggestions(choices, canMerge);
    const suggestedRows = proposed.map(([alias, name], index) => `<li>
      ${escapeHtml(label(names.get(alias)))} and ${escapeHtml(label(names.get(name)))}
      <button type="button" class="btn btn-secondary" data-suggest-link="${index}" aria-label="Review ${escapeHtml(label(names.get(alias)))} and ${escapeHtml(label(names.get(name)))}">Review</button>
    </li>`).join('');
    const savedRows = links.map(([alias, name], index) => `<li>
      ${escapeHtml(label(fromIdentity(alias)))} → ${escapeHtml(label(fromIdentity(name)))}
      <button type="button" class="btn btn-secondary" data-undo-link="${index}" aria-label="Undo link for ${escapeHtml(label(fromIdentity(alias)))}">Undo</button>
    </li>`).join('');
    card.innerHTML = `<h3>Link two exercise names</h3>
      <p class="local-note">For example, “Pull Up” and “Pull-Up” with the same equipment can share a history. Keep variants such as assisted and weighted pull-ups separate.</p>
      ${proposed.length ? `<h4>Similar names to review</h4><ul class="local-alias-list">${suggestedRows}</ul>` : ''}
      <div class="local-alias-controls">
        <label>Name to link<select id="local-alias-from" class="local-unit">
          <option value="">Choose an exercise</option>${choices.filter(([key]) => !canonical.has(key) && !linkedNames.has(key)).map(option).join('')}
        </select></label>
        <label>Name to keep<select id="local-alias-to" class="local-unit">
          <option value="">Choose an exercise</option>${choices.filter(([key]) => !linkedNames.has(key)).map(option).join('')}
        </select></label>
      </div>
      ${choices.length < 2 ? '<p class="local-note">Log or import at least two exercise names to link them.</p>' : ''}
      <div class="local-tools"><button type="button" class="btn btn-primary" id="local-alias-review" disabled>Review link</button></div>
      <div id="local-alias-confirmation" hidden>
        <p class="local-note"></p>
        <div class="local-tools"><button type="button" class="btn btn-primary" id="local-alias-save">Confirm link</button>
          <button type="button" class="btn btn-secondary" id="local-alias-cancel">Cancel</button></div>
      </div>
      <p id="local-alias-status" role="status">${escapeHtml(message)}</p>
      <h3>Saved links</h3>
      ${savedRows ? `<ul class="local-alias-list">${savedRows}</ul>` : '<p class="local-note">No exercise names linked yet.</p>'}`;
    const from = card.querySelector('#local-alias-from');
    const to = card.querySelector('#local-alias-to');
    const review = card.querySelector('#local-alias-review');
    const confirmation = card.querySelector('#local-alias-confirmation');
    const save = card.querySelector('#local-alias-save');
    const showReview = () => {
      if (!canMerge(from.value, to.value)) return;
      confirmation.querySelector('p').textContent =
        `Use “${label(names.get(to.value))}” for both names in strength analytics? Original workout entries stay as logged.`;
      confirmation.hidden = false;
      save.focus();
    };
    function updateChoices() {
      review.disabled = !canMerge(from.value, to.value);
      confirmation.hidden = true;
    }
    from.addEventListener('change', updateChoices);
    to.addEventListener('change', updateChoices);
    review.addEventListener('click', showReview);
    card.querySelector('#local-alias-cancel').addEventListener('click', () => {
      confirmation.hidden = true;
      review.focus();
    });
    for (const button of card.querySelectorAll('[data-suggest-link]')) button.addEventListener('click', () => {
      [from.value, to.value] = proposed[Number(button.dataset.suggestLink)];
      updateChoices();
      showReview();
    });
    save.addEventListener('click', () => {
      if (!canMerge(from.value, to.value)) return;
      persist([...links, [JSON.parse(from.value), JSON.parse(to.value)]], 'Exercise names linked.', analyticsExerciseKey(names.get(from.value)));
    });
    for (const button of card.querySelectorAll('[data-undo-link]')) button.addEventListener('click', () => {
      persist(links.filter((_, index) => index !== Number(button.dataset.undoLink)), 'Exercise link undone.');
    });
  }

  async function persist(next, message, previousKey) {
    if (busy || _usingSampleData) return;
    busy = true;
    card.inert = true;
    try {
      await bridge.savePreferences({ exercise_aliases: next });
      load(next);
      if (previousKey && _selectedExercise === previousKey) {
        _selectedExercise = analyticsExerciseKey(fromIdentity(next.at(-1)[1]));
      }
      invalidateRenderCache();
      populateProgressSelect();
      render(message);
      card.querySelector('#local-alias-from')?.focus();
    } catch (error) {
      card.querySelector('#local-alias-status').textContent = error.message || 'Could not save the exercise link.';
    } finally {
      busy = false;
      card.inert = false;
    }
  }

  window.BarbellisticsExerciseAliases = {
    load, setup, render, resolve,
    keyFor: exercise => label(linkedName(exercise) || exercise),
  };
})();
