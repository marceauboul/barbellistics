// Loaded only by the Barbellistics Local desktop bundle.
window.BarbellisticsLocalPersonalization = (() => {
  const palettes = new Set(['orange', 'ocean', 'forest', 'plum']);
  const byId = id => document.getElementById(id);
  let appTour;
  let firstTime = false;
  let savedPalette = 'orange';
  let savingProfile = false;
  let paletteWrites = Promise.resolve();
  let paletteRevision = 0;

  function applyPalette(value, repaint = false) {
    const palette = palettes.has(value) ? value : 'orange';
    document.documentElement.dataset.accent = palette;
    byId('accent-picker').querySelector(`[value="${palette}"]`).checked = true;
    if (repaint) refreshAllCharts();
  }

  function load(preferences) {
    const { onboarding_complete, ...existingPreferences } = preferences;
    firstTime = onboarding_complete !== true && !Object.keys(existingPreferences).length;
    savedPalette = palettes.has(preferences.accent_palette) ? preferences.accent_palette : 'orange';
    applyPalette(savedPalette);
  }

  function choosePalette(event) {
    const palette = event.target.value;
    const status = byId('appearance-status');
    const revision = ++paletteRevision;
    applyPalette(palette, true);
    status.textContent = 'Saving color palette…';

    paletteWrites = paletteWrites.then(async () => {
      const result = await savePreferencesToCloud({ accent_palette: palette });
      if (result?.ok) savedPalette = palette;
      if (revision !== paletteRevision) return;
      if (!result?.ok) applyPalette(savedPalette, true);
      status.textContent = result?.ok ? 'Color palette saved.' : 'Could not save the color palette. Try again.';
    });
  }

  async function chooseMode(event) {
    const input = event.currentTarget;
    const mode = input.value;
    const status = byId('appearance-status');
    input.disabled = true;
    status.textContent = 'Saving color mode…';
    try {
      const result = await savePreferencesToCloud({ theme: mode === 'system' ? null : mode });
      await window.BarbellisticsLocalUI.applyAppearance();
      status.textContent = result?.ok ? 'Color mode saved.' : 'Could not save the color mode. Try again.';
    } catch {
      status.textContent = 'Could not refresh the color mode. Reopen the app to apply it.';
    } finally {
      input.disabled = false;
    }
  }

  function syncWeightUnit() {
    const unit = byId('setup-unit').value;
    const weight = byId('setup-bodyweight');
    const previous = byId('setup-weight-unit');
    if (weight.value && unit !== previous.textContent) {
      const converted = unit === 'kg' ? weight.valueAsNumber / 2.20462 : weight.valueAsNumber * 2.20462;
      weight.value = Math.round(converted * 10) / 10;
    }
    previous.textContent = unit;
    weight.min = unit === 'kg' ? '10' : '20';
    weight.max = unit === 'kg' ? '450' : '1000';
  }

  async function completeProfile(skip) {
    if (savingProfile) return;
    const setup = byId('athlete-setup');
    const form = byId('athlete-setup-form');
    const error = byId('setup-error');
    const updates = { onboarding_complete: true };
    if (!skip) {
      const unit = byId('setup-unit').value;
      const weight = byId('setup-bodyweight').valueAsNumber;
      const sex = byId('setup-sex').value;
      const age = byId('setup-age').valueAsNumber;
      updates.unit_pref = unit;
      if (sex) updates.sex = sex;
      if (Number.isFinite(age)) updates.age = age;
      if (Number.isFinite(weight)) {
        updates.bodyweight = Math.round((unit === 'lb' ? weight / 2.20462 : weight) * 100) / 100;
      }
    }

    savingProfile = true;
    const buttons = [...form.querySelectorAll('button')];
    buttons.forEach(button => { button.disabled = true; });
    error.hidden = true;
    const result = await savePreferencesToCloud(updates);
    buttons.forEach(button => { button.disabled = false; });
    savingProfile = false;
    if (!result?.ok && !skip) {
      error.textContent = 'Your profile could not be saved. Try again, or skip the profile to take the tour.';
      error.hidden = false;
      form.querySelector('[type="submit"]').focus();
      return;
    }
    if (result?.ok && !skip) {
      const { sex, age, bodyweight, unit_pref } = updates;
      Object.assign(_prefs, { sex: sex ?? null, age: age ?? null, bodyweight: bodyweight ?? null, unit_pref });
      invalidateRenderCache();
    }
    setup.close();
    startTour();
  }

  function maybeStartOnboarding() {
    if (!firstTime || allWorkouts.length || _usingSampleData) return;
    if (document.querySelector('dialog[open], .wd-overlay.open, .log-overlay.open') || document.body.dataset.activeTab === 'settings') return;
    firstTime = false;
    byId('setup-unit').value = dispUnit();
    syncWeightUnit();
    byId('athlete-setup').showModal();
    byId('athlete-setup-title').focus();
  }

  function tourSteps(welcome) {
    return [
      {
        title: 'Add your workouts',
        text: 'Import your workout history or choose New workout to log a session.',
        targets: ['#import-section .landing-ctas .btn-primary', '#desktop-import-workouts'],
      },
      {
        title: 'Find your training history',
        text: welcome
          ? 'After you add workouts, use Overview for trends and Workouts for individual sessions. Try sample data to see both views right away.'
          : 'Use Overview for training trends and Workouts to open individual sessions. Personal Records shows your best lifts.',
        targets: ['[data-desktop-nav="workouts"]', '#import-section .landing-ctas button:last-child'],
      },
      {
        title: 'Make it yours in Settings',
        text: 'In Preferences you can change your color palette, edit your athlete profile, or replay this tour.',
        targets: ['#settings-appearance h3'],
      },
    ];
  }

  function showTourView(welcome, tab, section) {
    byId('import-section').style.display = welcome ? '' : 'none';
    byId('dashboard').style.display = welcome ? 'none' : 'block';
    switchTab(tab, false);
    if (!welcome && tab === 'settings') switchSettingsTab(section, false);
  }

  function placeHighlight() {
    if (!appTour) return;
    const highlight = byId('tour-highlight');
    const targets = appTour.steps[appTour.index].targets;
    const rect = targets.map(selector => document.querySelector(selector)?.getBoundingClientRect())
      .find(box => box && box.width > 0 && box.height > 0 && box.left >= 0 && box.right <= innerWidth &&
        box.top >= 0 && box.bottom <= innerHeight);
    highlight.hidden = !rect;
    byId('app-tour').classList.toggle('tour-at-top', !!rect && rect.top > innerHeight / 2);
    if (!rect) return;
    highlight.style.left = `${rect.left - 4}px`;
    highlight.style.top = `${rect.top - 4}px`;
    highlight.style.width = `${rect.width + 8}px`;
    highlight.style.height = `${rect.height + 8}px`;
  }

  function showTourStep(index) {
    appTour.index = index;
    const { steps, welcome } = appTour;
    const { title, text } = steps[index];
    const last = index === steps.length - 1;
    showTourView(!last && welcome, last ? 'settings' : 'overview', 'preferences');
    window.scrollTo(0, 0);
    byId('tour-progress').textContent = `Quick tour · ${index + 1} of ${steps.length}`;
    byId('tour-title').textContent = title;
    byId('tour-description').textContent = text;
    byId('tour-back').hidden = index === 0;
    byId('tour-next').textContent = last ? 'Finish tour' : 'Next';
    placeHighlight();
    byId('tour-title').focus({ preventScroll: true });
  }

  function startTour(trigger) {
    if (appTour) return;
    const welcome = !allWorkouts.length;
    appTour = {
      index: 0,
      steps: tourSteps(welcome),
      welcome,
      returnToWelcome: getComputedStyle(byId('import-section')).display !== 'none',
      tab: document.body.dataset.activeTab || 'overview',
      section: document.querySelector('.settings-tab-content.active')?.id.replace('settings-', '') || 'preferences',
      scroll: window.scrollY,
      trigger,
    };
    byId('app-tour').showModal();
    showTourStep(0);
  }

  function finishTour() {
    if (!appTour) return;
    const { returnToWelcome, tab, section, scroll, trigger } = appTour;
    appTour = null;
    showTourView(returnToWelcome, tab, section);
    byId('app-tour').close();
    window.scrollTo(0, scroll);
    const focusTarget = trigger || document.querySelector('#import-section .landing-ctas .btn-primary');
    focusTarget?.focus({ preventScroll: true });
  }

  function setup() {
    byId('settings-preferences').querySelector('.settings-section-heading')
      .after(byId('local-appearance-template').content.cloneNode(true));
    byId('settings-body-units').after(byId('local-tour-template').content.cloneNode(true));
    byId('desktop-appearance').addEventListener('change', chooseMode);
    byId('accent-picker').addEventListener('change', choosePalette);
    byId('setup-unit').addEventListener('change', syncWeightUnit);
    byId('athlete-setup-form').addEventListener('submit', event => {
      event.preventDefault();
      completeProfile(false);
    });
    byId('skip-athlete-setup').addEventListener('click', () => completeProfile(true));
    byId('athlete-setup').addEventListener('cancel', event => {
      event.preventDefault();
      completeProfile(true);
    });
    byId('replay-app-tour').addEventListener('click', event => startTour(event.currentTarget));
    byId('tour-back').addEventListener('click', () => showTourStep(appTour.index - 1));
    byId('tour-next').addEventListener('click', () => {
      if (appTour.index === appTour.steps.length - 1) finishTour();
      else showTourStep(appTour.index + 1);
    });
    byId('skip-app-tour').addEventListener('click', finishTour);
    byId('app-tour').addEventListener('cancel', event => {
      event.preventDefault();
      finishTour();
    });
    window.addEventListener('resize', placeHighlight);
    document.addEventListener('scroll', placeHighlight, { capture: true, passive: true });
  }

  return { setup, load, maybeStartOnboarding };
})();
