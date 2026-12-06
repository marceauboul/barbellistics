import { test, expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const appUrl = pathToFileURL(resolve('desktop/ui/app.html')).href;
// Chromium's fake microphone: a real MediaRecorder path with no device or permission prompt.
test.use({ launchOptions: { args: ['--allow-file-access-from-files', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] } });

// A stateful stand-in for the desktop bridge: provider state lives in the page, no network, no secrets.
async function boot(page, { providers = {}, active = null, notes = false, library = [], noteFails = false } = {}) {
  await page.addInitScript(({ providers, active, notes, library, noteFails }) => {
    const NAMES = { claude: ['Claude', 'Claude Sonnet 4.6'], openai: ['OpenAI', 'GPT-6.1 Terra'], chatgpt: ['ChatGPT', 'GPT-6.2 Sol'] };
    const ai = window.__ai = { providers: { claude: false, openai: false, chatgpt: false, ...providers }, active, notes, calls: [], noteFacts: [], noteContexts: [], noteFails,
      usage: { limit: 30, today: { notes: 0, input: 0, output: 0 }, month: { notes: 12, input: 24000, output: 1500 } } };
    const info = id => ({ id, name: NAMES[id][0], configured: ai.providers[id], model: id, modelLabel: NAMES[id][1],
      transcribe: id === 'openai', ...(id === 'chatgpt' && ai.providers.chatgpt ? { account: 'athlete@example.com' } : {}) });
    const status = () => {
      const list = ['claude', 'openai', 'chatgpt'].map(info);
      const current = list.find(item => item.id === ai.active && item.configured) || list.find(item => item.configured);
      return { configured: !!current, active: current?.id || null, provider: current?.name || null, model: current?.model || null,
        modelLabel: current?.modelLabel || null, notes: !!current && ai.notes, transcribe: ai.providers.openai, providers: list, usage: ai.usage };
    };
    let preferences = { onboarding_complete: true };
    const noop = async () => ({});
    window.barbellisticsLocal = new Proxy({
      platform: 'darwin',
      getPreferences: async () => preferences,
      savePreferences: async value => Object.assign(preferences, value),
      loadWorkouts: async source => source === 'manual' ? library.map(item => ({ ...item, date: new Date(Date.now() - item.daysAgo * 86400000).toISOString() })) : [],
      getStandards: async () => ({ strength_standards: [], age_multipliers: [] }),
      getWindowState: async () => ({ platform: 'darwin', focused: true, fullScreen: false, reducedTransparency: false, dark: false, appearance: 'light' }),
      getProviderStatus: async () => [],
      getUpdateStatus: async () => ({ phase: 'idle', version: '0.2.13', automatic: false }),
      onWindowState: () => {}, onCommand: () => {}, onUpdateState: () => {},
      getAIStatus: async () => status(),
      connectAI: async (id, input) => {
        ai.calls.push(['connect', id, typeof input]);
        if (id !== 'chatgpt' && !/^sk-/.test(input || '')) throw new Error('Paste an API key starting with sk-.');
        ai.providers[id] = true; if (!status().active || !ai.providers[ai.active]) ai.active = id; return status();
      },
      testAI: async id => ({ ...info(id), ok: true }),
      removeAI: async id => { ai.providers[id] = false; return { ...status(), revoked: true }; },
      selectAI: async id => { ai.active = id; return status(); },
      setAINotes: async value => { ai.notes = value; return status(); },
      allowMicrophone: async () => ({ granted: true }),
      transcribeAudio: async bytes => { ai.audio = { size: bytes.length, head: [...bytes.slice(0, 4)], type: bytes.constructor.name }; return { text: 'three by five back squat at 100 kilos', provider: 'OpenAI' }; },
      parseWorkout: async input => { ai.calls.push(['parse', input.text]); return { provider: status().provider, modelLabel: status().modelLabel,
        exercises: [{ name: 'Back Squat', equipment: 'Barbell', sets: [{ reps: 5, weight: 100, unit: 'kg', rpe: null }, { reps: 5, weight: 100, unit: 'kg', rpe: null }, { reps: 5, weight: 100, unit: 'kg', rpe: null }] }],
        rawText: 'Three sets of five back squats at 100 kg.', confidence: 'high', usage: { input_tokens: 120, output_tokens: 60 } }; },
      writeAINote: async (kind, facts, context) => {
        ai.noteFacts.push([kind, JSON.stringify(facts)]); ai.noteContexts.push([kind, context ? JSON.stringify(context) : null]);
        if (ai.noteFails) throw new Error('Your ChatGPT plan limit is reached for now.');
        if (ai.usage.today.notes >= ai.usage.limit) throw new Error(`Daily AI note limit reached (${ai.usage.limit}). It resets tomorrow, or raise it in Settings → AI.`);
        ai.usage.today.notes++; ai.usage.today.input += 1800; ai.usage.today.output += 60; ai.usage.month.notes++;
        return { text: `Synthetic ${kind} note: load climbed while sessions held steady.`, provider: status().provider, budget: ai.usage };
      },
      setAINoteLimit: async value => { ai.usage.limit = value; return status(); },
      cancelAI: noop, openAIPage: noop,
    }, { get: (target, key) => target[key] || noop });
  }, { providers, active, notes, library, noteFails });
  await page.goto(appUrl);
  await expect.poll(() => page.evaluate(() => _historyFullyLoaded)).toBe(true);
}

async function openAISettings(page) {
  await page.locator('[data-desktop-nav="settings"]').click();
  await page.getByRole('button', { name: /^AI\s+Providers, voice, notes$/ }).click();
}

const lift = (name, weight, reps, sets = 3) => ({ name, equipment: 'Barbell', muscleGroup: 'Legs', sets: Array.from({ length: sets }, () => ({ weight, reps, unit: 'kg', rpe: 8 })) });
const library = [
  { _sourceId: 'a', source: 'manual', daysAgo: 2, name: 'Secret title', note: 'private note about my knee', workoutType: 'weightlifting', duration: 3600, effort: 8, exercises: [lift('Back Squat', 105, 5), lift('Bench Press', 80, 5)] },
  { _sourceId: 'b', source: 'manual', daysAgo: 6, name: 'Legs', workoutType: 'weightlifting', duration: 3300, effort: 7, exercises: [lift('Back Squat', 100, 5)] },
  { _sourceId: 'c', source: 'manual', daysAgo: 10, name: 'Push', workoutType: 'weightlifting', duration: 3000, effort: 7, exercises: [lift('Bench Press', 77.5, 5)] },
  { _sourceId: 'd', source: 'manual', daysAgo: 20, name: 'Legs old', workoutType: 'weightlifting', duration: 3400, effort: 6, exercises: [lift('Back Squat', 95, 5)] },
  { _sourceId: 'e', source: 'manual', daysAgo: 40, name: 'Earlier', workoutType: 'weightlifting', duration: 3400, effort: 6, exercises: [lift('Back Squat', 90, 5)] },
];

test('Settings → AI connects OpenAI and ChatGPT, picks the active provider and opts in to notes', async ({ page }, info) => {
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await boot(page);
  await openAISettings(page);
  await expect(page.locator('#settings-ai .local-ai-provider')).toHaveCount(3);
  await expect(page.locator('#local-ai-connection')).toHaveText('Not connected · AI is optional');
  await expect(page.getByRole('switch', { name: 'AI notes' })).toBeDisabled();
  await page.locator('#local-ai-openai-key').fill('bad');
  await page.locator('#local-ai-openai-connect').click();
  await expect(page.locator('#local-ai-settings-message')).toContainText('starting with sk-');
  await page.locator('#local-ai-openai-key').fill('sk-proj-synthetic-key-for-tests-0000000000');
  await page.locator('#local-ai-openai-connect').click();
  await expect(page.locator('#local-ai-settings-message')).toContainText('OpenAI key saved');
  await expect(page.locator('#local-ai-openai-key')).toHaveValue('');
  await expect(page.locator('#local-ai-openai-status')).toHaveText('GPT-6.1 Terra · Key saved on this computer');
  await expect(page.locator('#local-ai-connection')).toContainText('OpenAI · GPT-6.1 Terra handles your workouts · voice on');
  await expect(page.locator('input[name="local-ai-active"][value="openai"]')).toBeChecked();
  await expect(page.locator('input[name="local-ai-active"][value="chatgpt"]')).toBeDisabled();

  await page.getByRole('button', { name: 'Continue with ChatGPT' }).click();
  await expect(page.locator('#local-ai-chatgpt-status')).toHaveText('Using ChatGPT plan · athlete@example.com · GPT-6.2 Sol');
  await expect(page.getByRole('button', { name: 'Manage usage ↗' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue with ChatGPT' })).toBeHidden();
  await page.locator('input[name="local-ai-active"][value="chatgpt"]').check();
  await expect(page.locator('#local-ai-connection')).toContainText('ChatGPT · GPT-6.2 Sol handles your workouts');

  const toggle = page.getByRole('switch', { name: 'AI notes' });
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#local-ai-notes-provider')).toHaveText('ChatGPT');
  await expect(page.locator('#local-ai-usage-line')).toHaveText('Today: 0 of 30 notes · 0 tokens in, 0 out · This month: 12 notes');
  await page.locator('#local-ai-note-limit').selectOption('60');
  await expect(page.locator('#local-ai-settings-message')).toContainText('Daily limit set to 60 notes');
  await expect(page.locator('#local-ai-usage-line')).toContainText('of 60 notes');
  expect(await page.evaluate(() => window.__ai.usage.limit)).toBe(60);
  await page.locator('.local-ai-preview > summary').click();
  await expect(page.locator('#local-ai-context-preview')).toContainText('Nothing yet');
  // A saved key shows Test, Replace and Remove; the key field opens only to replace it.
  await expect(page.locator('#local-ai-openai-key')).toBeHidden();
  await expect(page.locator('#local-ai-openai-pill')).toHaveText('Connected');
  await expect(page.locator('#local-ai-chatgpt-pill')).toHaveText('In use');
  await expect(page.locator('#local-ai-pill')).toHaveText('No key');
  await expect(page.locator('#local-ai-test')).toBeHidden();
  await page.locator('#local-ai-openai-replace').click();
  await expect(page.locator('#local-ai-openai-key')).toBeFocused();
  await expect(page.locator('#local-ai-openai-connect')).toHaveText('Save new key');
  await page.locator('#local-ai-openai-replace').click();
  await expect(page.locator('#local-ai-openai-key')).toBeHidden();
  const list = page.locator('.local-ai-providers');
  for (const width of [1380, 768, 480]) for (const theme of ['light', 'dark']) {
    await page.setViewportSize({ width, height: 940 });
    await page.evaluate(theme => applyTheme(theme, false), theme);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    expect(await list.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await list.screenshot({ path: info.outputPath(`ai-providers-${width}-${theme}.png`) });
  }
  await page.setViewportSize({ width: 1380, height: 940 }); await page.evaluate(() => applyTheme('light', false));
  await page.screenshot({ path: info.outputPath('ai-settings.png'), fullPage: true });
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.locator('#local-ai-settings-message')).toContainText('Signed out of ChatGPT');
  await expect(page.locator('#local-ai-connection')).toContainText('OpenAI · GPT-6.1 Terra');
  expect(errors).toEqual([]);
});

test('voice: record, transcribe into the description, then ⌘↩ sends it for a reviewed draft', async ({ page }, info) => {
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await boot(page, { providers: { claude: true, openai: true }, active: 'claude' });
  await page.locator('#desktop-new-workout').click();
  await page.locator('.local-ai-capture > summary').click();
  await expect(page.locator('#local-ai-workout-connection')).toHaveText('Claude · Claude Sonnet 4.6 · voice on');
  await expect(page.locator('#local-ai-parse')).toHaveText('Send to Claude');
  await page.locator('#local-ai-description').fill('Warm-up first.');
  const mic = page.getByRole('button', { name: 'Speak your workout' });
  await mic.click();
  await expect(page.getByRole('button', { name: 'Stop recording' })).toBeVisible();
  await expect(page.locator('.local-ai-rec-time')).toHaveText(/0:0[1-9]/, { timeout: 5000 });
  await page.screenshot({ path: info.outputPath('ai-recording.png') });
  await expect(page.locator('#local-ai-parse')).toBeDisabled();
  await page.locator('#local-ai-voice').getByRole('button', { name: 'Stop' }).click();
  await expect(page.locator('#local-ai-description')).toHaveValue('Warm-up first. three by five back squat at 100 kilos');
  const audio = await page.evaluate(() => window.__ai.audio);
  expect(audio.type).toBe('Uint8Array'); expect(audio.size).toBeGreaterThan(64);
  expect(audio.head).toEqual([0x1a, 0x45, 0xdf, 0xa3]);
  await expect(page.locator('#local-ai-parse-message')).toContainText('⌘+Enter');
  await page.locator('#local-ai-description').press('Meta+Enter');
  await expect(page.locator('#local-ai-review')).toBeVisible();
  await expect(page.locator('#local-ai-review-list')).toContainText('Back Squat: 3 × 5 at 100 kg');
  await expect(page.locator('#local-ai-usage')).toContainText('Claude · Claude Sonnet 4.6 · 120 input / 60 output tokens. Billed by Anthropic.');
  expect(await page.evaluate(() => window.__ai.calls.filter(call => call[0] === 'parse'))).toEqual([['parse', 'Warm-up first. three by five back squat at 100 kilos']]);
  await page.screenshot({ path: info.outputPath('ai-voice-draft.png') });
  expect(errors).toEqual([]);
});

test('voice without an OpenAI key offers macOS dictation instead of recording', async ({ page }) => {
  await boot(page, { providers: { chatgpt: true }, active: 'chatgpt' });
  await page.locator('#desktop-new-workout').click();
  await page.locator('.local-ai-capture > summary').click();
  await expect(page.locator('#local-ai-workout-connection')).toHaveText('ChatGPT · GPT-6.2 Sol');
  await page.getByRole('button', { name: 'Speak your workout' }).click();
  await expect(page.locator('#local-ai-voice')).toContainText('press Fn (🌐) twice');
  await expect(page.locator('#local-ai-disclosure')).toContainText('using your ChatGPT plan');
  expect(await page.evaluate(() => window.__ai.audio)).toBeUndefined();
});

test('AI notes appear on Overview, Training Load and workout detail, send summaries only, and are cached', async ({ page }, info) => {
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await boot(page, { providers: { claude: true }, active: 'claude', notes: true, library });
  await page.locator('[data-desktop-nav="overview"]').click();
  const overviewNote = page.locator('#local-ai-note-overview');
  await expect(overviewNote).toContainText('Synthetic overview note');
  await expect(overviewNote.locator('.local-ai-note-eyebrow')).toHaveText('AI NOTE · Claude');
  await expect(overviewNote.locator('.local-ai-note-foot')).toContainText('Based on');
  await page.screenshot({ path: info.outputPath('ai-note-overview.png') });
  // On the dark summary card the note uses the card's ink at body size, not the page's muted text.
  const noteStyle = selector => page.evaluate(sel => { const text = getComputedStyle(document.querySelector(sel)); return { color: text.color, size: parseFloat(text.fontSize) }; }, selector);
  const overviewInk = await noteStyle('#local-ai-note-overview .local-ai-note-text');
  expect(overviewInk.color).toBe(await page.evaluate(() => getComputedStyle(document.querySelector('.glance-hero h3')).color));
  expect(overviewInk.size).toBeGreaterThanOrEqual(14);

  await page.locator('[data-desktop-nav="trainingload"]').click();
  await expect(page.locator('#local-ai-note-trainingload')).toContainText('Synthetic trainingload note');

  await page.locator('[data-desktop-nav="workouts"]').click();
  await page.evaluate(() => openWorkoutDetail(_wlFiltered.findIndex(workout => workout._sourceId === 'a')));
  // Workout notes wait for a click: opening a workout sends nothing.
  const ask = page.getByRole('button', { name: 'Ask Claude about this workout' });
  await expect(ask).toBeVisible();
  // The workout's own numbers come first: the ask sits right after the Set Breakdown.
  expect(await page.locator('#local-ai-note-workout').evaluate(el => el.previousElementSibling?.classList.contains('wd-set-breakdown'))).toBe(true);
  expect(await page.evaluate(() => window.__ai.noteFacts.length)).toBe(2);
  await page.screenshot({ path: info.outputPath('ai-note-ask.png') });
  await ask.click();
  await expect(page.locator('#local-ai-note-workout')).toContainText('Synthetic workout note');
  await expect(page.locator('#local-ai-note-workout .local-ai-note-foot')).toContainText('Written today');
  await page.screenshot({ path: info.outputPath('ai-note-workout.png') });
  const workoutInk = await noteStyle('#local-ai-note-workout .local-ai-note-text');
  expect(workoutInk.color).toBe(await page.evaluate(() => getComputedStyle(document.querySelector('#wd-content h3, #wd-content strong') || document.body).color));
  expect(workoutInk.size).toBeGreaterThanOrEqual(14);
  for (const width of [768, 480]) for (const theme of ['light', 'dark']) {
    await page.setViewportSize({ width, height: 940 });
    await page.evaluate(value => applyTheme(value, false), theme);
    await page.locator('#local-ai-note-workout').scrollIntoViewIfNeeded();
    await page.locator('#local-ai-note-workout').screenshot({ path: info.outputPath(`ai-note-workout-${width}-${theme}.png`) });
  }
  await page.setViewportSize({ width: 1380, height: 940 }); await page.evaluate(() => applyTheme('light', false));
  const facts = await page.evaluate(() => window.__ai.noteFacts);
  expect(facts.map(([kind]) => kind)).toEqual(['overview', 'trainingload', 'workout']);
  const contexts = await page.evaluate(() => window.__ai.noteContexts);
  for (const [, json] of [...facts, ...contexts]) {
    if (!json) continue;
    expect(json).not.toContain('Secret title'); expect(json).not.toContain('private note'); expect(json).not.toMatch(/bodyweight|"age"|"sex"/i);
  }
  // Overview carries the long-term summary; Training Load a part of it; the workout only its own history.
  const overviewContext = JSON.parse(contexts[0][1]);
  expect(overviewContext).toMatchObject({ unit: 'lb', sessionsAllTime: 5 });
  expect(overviewContext.months).toHaveLength(12);
  expect(overviewContext.lifts[0]).toMatchObject({ exercise: 'Back Squat', sessions26w: 4 });
  expect(Object.keys(JSON.parse(contexts[1][1])).sort()).toEqual(['asOfWeek', 'cardio', 'months', 'sessionsAllTime', 'streakWeeks', 'unit', 'weeks']);
  expect(contexts[2][1]).toBeNull();
  const workoutFacts = JSON.parse(facts[2][1]);
  expect(workoutFacts.exercises[0]).toMatchObject({ exercise: 'Back Squat', topSet: '231 lb × 5', sessionsBefore: 3,
    previousSessions: [{ topSet: '220 lb × 5', daysBefore: 4 }, { topSet: '209 lb × 5', daysBefore: 18 }, { topSet: '198 lb × 5', daysBefore: 38 }] });
  expect(workoutFacts.exercises[0].bestBefore.estimatedMax).toBeGreaterThan(0);
  expect(workoutFacts.unit).toBe('lb');
  await page.keyboard.press('Escape');
  // Reopening the workout shows the saved note without asking again.
  await page.evaluate(() => openWorkoutDetail(_wlFiltered.findIndex(workout => workout._sourceId === 'a')));
  await expect(page.locator('#local-ai-note-workout')).toContainText('Synthetic workout note');
  expect(await page.evaluate(() => window.__ai.noteFacts.length)).toBe(3);
  await page.keyboard.press('Escape');

  // Returning to Overview reuses the cached note: no second request.
  await page.locator('[data-desktop-nav="overview"]').click();
  await expect(overviewNote).toContainText('Synthetic overview note');
  expect(await page.evaluate(() => window.__ai.noteFacts.length)).toBe(3);
  await page.evaluate(() => applyTheme('dark', false));
  await overviewNote.screenshot({ path: info.outputPath('ai-note-overview-dark.png') });
  await page.evaluate(() => applyTheme('light', false));

  await overviewNote.getByRole('button', { name: 'AI note options' }).click();
  await page.getByRole('menuitem', { name: 'Turn off AI notes' }).click();
  await expect(overviewNote).toBeHidden();
  expect(await page.evaluate(() => window.__ai.notes)).toBe(false);
  expect(errors).toEqual([]);
});

test('AI notes stay off by default and failures show a retry instead of breaking the page', async ({ page }) => {
  await boot(page, { providers: { claude: true }, active: 'claude', notes: false, library });
  await page.locator('[data-desktop-nav="overview"]').click();
  await expect(page.locator('#athlete-overview')).toBeVisible();
  await expect(page.locator('#local-ai-note-overview')).toBeHidden();
  expect(await page.evaluate(() => window.__ai.noteFacts.length)).toBe(0);

  await page.evaluate(() => { window.__ai.noteFails = true; });
  await openAISettings(page);
  await page.getByRole('switch', { name: 'AI notes' }).click();
  await expect(page.getByRole('switch', { name: 'AI notes' })).toHaveAttribute('aria-checked', 'true');
  await page.locator('[data-desktop-nav="overview"]').click();
  await expect(page.locator('#local-ai-note-overview')).toContainText('AI note unavailable · Your ChatGPT plan limit is reached for now.');
  await page.evaluate(() => { window.__ai.noteFails = false; });
  await page.locator('#local-ai-note-overview').getByRole('button', { name: 'Retry' }).click();
  await expect(page.locator('#local-ai-note-overview')).toContainText('Synthetic overview note');
});
