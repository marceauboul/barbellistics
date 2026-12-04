// Shared by the hosted app and the offline desktop edition.
window.BarbellisticsPersonalization = (() => {
  const palettes = new Set(['orange', 'ocean', 'forest', 'plum']);
  const byId = id => document.getElementById(id);
  const currentUser = () => _sbSession?.user?.id;
  let appTour;
  let setupStarted = false;
  let savingProfile = false;
  let paletteWrites = Promise.resolve();
  let paletteRevision = 0;

  function applyPalette(value, repaint = false) {
    const palette = palettes.has(value) ? value : 'orange';
    document.documentElement.dataset.accent = palette;
    byId('accent-picker').querySelector(`[value="${palette}"]`).checked = true;
    if (repaint) refreshAllCharts();
  }

  function syncColorMode(mode) {
    if (!_local) byId('appearance-mode').value = mode;
  }

  async function persist(updates) {
    try {
      const result = await savePreferencesToCloud(updates);
      return result?.ok === true;
    } catch {
      return false;
    }
  }

  function choosePalette(event) {
    const palette = event.target.value;
    if (!palettes.has(palette)) return;
    const user = currentUser();
    const revision = ++paletteRevision;
    const status = byId('appearance-status');
    applyPalette(palette, true);
    status.textContent = 'Saving color palette…';

    // Keep quick changes in the same order on disk and in the browser.
    paletteWrites = paletteWrites.then(async () => {
      if (user !== currentUser()) return;
      const saved = await persist({ accent_palette: palette });
      if (user !== currentUser()) return;
      if (saved) _prefs.accent_palette = palette;
      if (revision !== paletteRevision) return;
      if (!saved) applyPalette(_prefs.accent_palette, true);
      status.textContent = saved ? 'Color palette saved.' : 'Could not save the color palette. Try again.';
    });
  }

  async function chooseMode(event) {
    const input = event.currentTarget;
    const previous = _prefs.theme;
    const mode = input.value;
    const user = currentUser();
    const status = byId('appearance-status');
    input.disabled = true;
    status.textContent = 'Saving color mode…';
    const saved = await persist({ theme: mode === 'system' ? null : mode });
    input.disabled = false;
    if (user !== currentUser()) return;

    if (_local) {
      try {
        await window.BarbellisticsLocalUI.applyAppearance();
      } catch {
        status.textContent = 'Could not refresh the color mode. Reopen the app to apply it.';
        return;
      }
    } else {
      applyTheme(saved ? mode : previous, false);
    }
    status.textContent = saved ? 'Color mode saved.' : 'Could not save the color mode. Try again.';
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
    const user = currentUser();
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
    const saved = await persist(updates);
    buttons.forEach(button => { button.disabled = false; });
    savingProfile = false;
    if (user !== currentUser()) { setup.close(); return; }
    if (!saved && !skip) {
      error.textContent = 'Your profile could not be saved. Try again, or skip the profile to take the tour.';
      error.hidden = false;
      form.querySelector('[type="submit"]').focus();
      return;
    }
    if (saved) {
      Object.assign(_prefs, updates);
      invalidateRenderCache();
    }
    setup.close();
    startTour();
  }

  function maybeStartOnboarding() {
    if (setupStarted || _prefs.onboarding_complete || _prefs.sex || _prefs.age || getBodyweightKg() ||
        allWorkouts.length || _usingSampleData || Object.values(_creds).some(credential => credential?.connected)) return;
    if (document.querySelector('dialog[open], .wd-overlay.open, .log-overlay.open') || document.body.dataset.activeTab === 'settings') return;
    setupStarted = true;
    byId('setup-unit').value = dispUnit();
    syncWeightUnit();
    byId('athlete-setup').showModal();
    byId('athlete-setup-title').focus();
  }

  function tourSteps(welcome) {
    return [
      {
        title: 'Add your workouts',
        text: _local
          ? 'Import your workout history or choose New workout to log a session.'
          : 'Open Settings → Connections to link a training app or import your workout history.',
        targets: _local
          ? ['#import-section .landing-ctas .btn-primary', '#desktop-import-workouts']
          : ['#import-section .landing-ctas .btn-primary', '#header-settings'],
      },
      {
        title: 'Find your training history',
        text: welcome
          ? 'After you add workouts, use Overview for trends and Workouts for individual sessions. Try sample data to see both views right away.'
          : 'Use Overview for training trends and Workouts to open individual sessions. Personal Records shows your best lifts.',
        targets: [_local ? '[data-desktop-nav="workouts"]' : '.mob-bar-btn[data-tab="workouts"]',
          '#app-tour-workouts-tab', '#import-section .landing-ctas button:last-child'],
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
    if (!rect) return;
    highlight.style.left = `${rect.left - 4}px`;
    highlight.style.top = `${rect.top - 4}px`;
    highlight.style.width = `${rect.width + 8}px`;
    highlight.style.height = `${rect.height + 8}px`;
    byId('app-tour').classList.toggle('tour-at-top', rect.top > innerHeight / 2);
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
    const welcome = byId('dashboard').style.display === 'none' || (!allWorkouts.length && !_usingSampleData);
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
    const mode = byId('appearance-mode');
    mode.addEventListener('change', chooseMode);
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

  return { setup, syncColorMode, applyPalette, maybeStartOnboarding };
})();
