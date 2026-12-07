import { test, expect, _electron as electron } from '@playwright/test';
import { dismissFirstRun } from './helpers/first-run.mjs';
import { mkdtemp, rm, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(fileURLToPath(new URL('../../', import.meta.url)));
const KEY = 'sk-ant-synthetic-desktop-test-1234567890';
let desktop, page, directory;
const errors = [];

async function launch() {
  desktop = await electron.launch({ timeout: 30000,
    ...(process.env.BARBELLISTICS_TEST_EXECUTABLE ? { executablePath: process.env.BARBELLISTICS_TEST_EXECUTABLE, args: [] } : { args: [root] }),
    env: { ...process.env, BARBELLISTICS_TEST_DATA_DIR: directory },
  });
  page = await desktop.firstWindow(); errors.length = 0;
  page.on('pageerror', error => errors.push(error.message));
  await expect(page.locator('.local-badge')).toHaveText('LOCAL · FREE');
  await expect.poll(() => page.evaluate(() => _historyFullyLoaded)).toBe(true);
  await dismissFirstRun(page);
  await desktop.evaluate(async ({ safeStorage }) => {
    const https = process.getBuiltinModule('node:https');
    const { EventEmitter } = process.getBuiltinModule('node:events');
    const { PassThrough } = process.getBuiltinModule('node:stream');
    const { createCipheriv, createDecipheriv } = process.getBuiltinModule('node:crypto');
    const encryptionKey = Buffer.alloc(32, 17);
    // Isolated synthetic credentials: exercise the bridge and vault without OS prompts.
    safeStorage.isAsyncEncryptionAvailable = async () => true;
    safeStorage.encryptStringAsync = async text => {
      const iv = Buffer.alloc(12, 9), cipher = createCipheriv('aes-256-gcm', encryptionKey, iv);
      const encrypted = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
      return Buffer.concat([cipher.getAuthTag(), encrypted]);
    };
    safeStorage.decryptStringAsync = async bytes => {
      const decipher = createDecipheriv('aes-256-gcm', encryptionKey, Buffer.alloc(12, 9));
      decipher.setAuthTag(bytes.subarray(0, 16));
      return { result: Buffer.concat([decipher.update(bytes.subarray(16)), decipher.final()]).toString('utf8'), shouldReEncrypt: false };
    };
    globalThis.__aiTest = { requests: [], status: 200, hang: false, canceled: 0,
      reply: { stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'record_workout', input: {
        exercises: [{ name: 'Back Squat', equipment: 'Barbell', sets: [
          { reps: 5, weight: 100, unit: 'kg', rpe: 8 }, { reps: 3, weight: 225, unit: 'lb' },
          { reps: 5, weight: 100, unit: 'kg', rpe: 8 },
        ] }], rawText: 'Two squat sets with different units.', confidence: 'high',
      } }], usage: { input_tokens: 180, output_tokens: 90 } } };
    https.request = (options, callback) => {
      const request = new EventEmitter();
      request.destroy = error => { request.emit('error', error || new Error('closed')); request.emit('close'); };
      const abort = () => { globalThis.__aiTest.canceled++; request.destroy(new Error('aborted')); };
      options.signal.addEventListener('abort', abort, { once: true });
      request.end = payload => {
        globalThis.__aiTest.requests.push({ host: options.hostname, path: options.path, body: payload ? JSON.parse(payload) : null });
        if (globalThis.__aiTest.hang && payload) return;
        setImmediate(() => {
          const response = new PassThrough(); response.statusCode = globalThis.__aiTest.status;
          callback(response);
          response.on('end', () => { options.signal.removeEventListener('abort', abort); request.emit('close'); });
          response.end(JSON.stringify(payload ? globalThis.__aiTest.reply : { id: 'claude-sonnet-5-5' }));
        });
      };
      return request;
    };
  });
}
async function settings() {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: /^AI Providers, voice, notes$/ }).click();
}
async function connect() {
  await settings(); await page.locator('#local-ai-key').fill(KEY);
  await page.locator('#local-ai-connect').click();
  await expect(page.locator('#local-ai-settings-message')).toContainText('connection verified');
  await expect(page.locator('#local-ai-key')).toHaveValue('');
}
async function workout() {
  await page.locator('#desktop-new-workout').click();
  await page.locator('.local-ai-capture > summary').click();
}
test.beforeEach(async () => { directory = await mkdtemp(join(tmpdir(), 'barbellistics-ai-desktop-')); await launch(); });
test.afterEach(async () => { if (desktop) await desktop.close(); await rm(directory, { recursive: true, force: true }); });

test('AI setup is optional; encrypted credentials survive restart and stay out of backups', async ({}, info) => {
  await workout();
  await page.locator('#local-ai-description').fill('3 x 5 squats at 100kg');
  await expect(page.locator('#local-ai-parse')).toBeDisabled();
  await page.keyboard.press('Escape');
  await connect();
  await page.screenshot({ path: info.outputPath('ai-settings.png'), fullPage: true });
  const encrypted = await readFile(join(directory, 'credentials', 'claude.enc'));
  expect(encrypted.includes(Buffer.from(KEY))).toBe(false);
  expect(await page.evaluate(() => Object.keys(barbellisticsLocal).some(key => /get.*key|decrypt|request|fetch/i.test(key)))).toBe(false);
  await page.evaluate(() => barbellisticsLocal.savePreferences({ unit_pref: 'kg' }));
  await desktop.close(); desktop = null; await launch();
  await settings(); await expect(page.locator('#local-ai-status')).toContainText('Key saved');
  await expect(page.locator('#local-ai-connection')).toContainText('Claude');
  await page.locator('#local-ai-test').click();
  await expect(page.locator('#local-ai-settings-message')).toContainText('Claude connection verified');
  const paths = await desktop.evaluate(() => globalThis.__aiTest.requests.map(item => item.path));
  expect(paths).toEqual(['/v1/models/claude-sonnet-5-5']);
  for (const name of await readdir(join(directory, 'backups'))) {
    expect((await readFile(join(directory, 'backups', name), 'utf8')).includes(KEY)).toBe(false);
  }
  await page.locator('#local-ai-remove').click();
  await expect(page.locator('#local-ai-connection')).toContainText('Not connected');
  expect(await page.evaluate(async () => (await barbellisticsLocal.getAIStatus()).configured)).toBe(false);
  expect(errors).toEqual([]);
});

test('AI draft requires review and explicit save, preserving edited sets and mixed units', async ({}, info) => {
  await connect(); await workout();
  await page.locator('#local-workout-name').fill('Reviewed squat session');
  await page.locator('#local-ai-description').fill('100kg x5 then 225lb x3 back squat');
  await page.locator('#local-ai-parse').click();
  await expect(page.locator('#local-ai-review')).toBeVisible();
  expect(await page.evaluate(async () => (await barbellisticsLocal.loadWorkouts('manual')).length)).toBe(0);
  await expect(page.locator('#local-ai-review-list')).toContainText('100 kg');
  await expect(page.locator('#local-ai-review-list')).toContainText('225 lb');
  await page.screenshot({ path: info.outputPath('ai-draft.png'), fullPage: true });
  await page.locator('#local-ai-use').click();
  // One card per parsed exercise, with every parsed set as its own row.
  await expect(page.locator('.local-exercise')).toHaveCount(1);
  await expect(page.locator('.local-exercise .local-set')).toHaveCount(3);
  expect(await page.evaluate(async () => (await barbellisticsLocal.loadWorkouts('manual')).length)).toBe(0);
  await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(780, 680));
  expect(await page.locator('.local-sheet').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await page.locator('.local-exercise [data-field="weight"]').first().fill('102.5');
  await page.locator('.local-exercise [data-field="unit"]').last().selectOption('lb');
  await page.getByRole('button', { name: 'Save workout', exact: true }).click();
  await expect(page.locator('#log-overlay')).not.toHaveClass(/open/);
  const saved = await page.evaluate(async () => (await barbellisticsLocal.loadWorkouts('manual'))[0]);
  expect(saved._aiParsed).toBe(true); expect(saved.exercises[0].equipment).toBe('Barbell');
  expect(saved.exercises[0].sets.map(set => [set.weight, set.unit, set.reps])).toEqual([[102.5, 'kg', 5], [225, 'lb', 3], [100, 'lb', 5]]);
  const requests = await desktop.evaluate(() => globalThis.__aiTest.requests);
  expect(requests).toHaveLength(2); expect(requests[1].host).toBe('api.anthropic.com');
  expect(requests[1].body.messages[0].content).toHaveLength(1);
  expect(JSON.stringify(saved)).not.toContain(KEY); expect(JSON.stringify(saved)).not.toContain('base64');
  expect(errors).toEqual([]);
});

test('photos are re-encoded, only selected input is sent, and provider text cannot inject HTML', async ({}, info) => {
  await connect();
  await desktop.evaluate(() => { globalThis.__aiTest.reply.content[0].input.rawText = '<img src=x onerror=alert(1)>'; globalThis.__aiTest.reply.content[0].input.confidence = 'low'; });
  await workout();
  await page.locator('#local-ai-photos').setInputFiles(join(root, 'public', 'logo-hd.png'));
  await expect(page.locator('#local-ai-photo-list img')).toHaveCount(1);
  await page.locator('#local-ai-description').fill('Extract the workout in this photo');
  await page.locator('#local-ai-parse').click();
  await expect(page.locator('#local-ai-review')).toBeVisible();
  await expect(page.locator('#local-ai-summary')).toHaveText('<img src=x onerror=alert(1)>');
  await expect(page.locator('#local-ai-summary img')).toHaveCount(0);
  await expect(page.locator('#local-ai-confidence')).toContainText('Low confidence');
  const parts = await desktop.evaluate(() => globalThis.__aiTest.requests.at(-1).body.messages[0].content);
  expect(parts).toHaveLength(2); expect(parts[0].source.media_type).toBe('image/jpeg');
  expect(Buffer.from(parts[0].source.data, 'base64').subarray(0, 3)).toEqual(Buffer.from([255,216,255]));
  expect(JSON.stringify(parts)).not.toContain('logo-hd.png');
  await page.screenshot({ path: info.outputPath('ai-review.png'), fullPage: true });
  await page.keyboard.press('Escape');
  expect(await page.evaluate(async () => (await barbellisticsLocal.loadWorkouts('manual')).length)).toBe(0);
  expect(errors).toEqual([]);
});

test('cancel/close discard requests and HTTP/invalid results leave data unchanged', async () => {
  await connect(); await workout();
  await page.locator('#local-ai-description').fill('100kg squats');
  await desktop.evaluate(() => { globalThis.__aiTest.hang = true; });
  await page.locator('#local-ai-parse').click();
  await expect(page.locator('#local-ai-cancel')).toBeVisible();
  await page.locator('#local-ai-cancel').click();
  await expect(page.locator('#local-ai-parse-message')).toContainText('Request canceled');
  await page.locator('#local-ai-parse').click();
  await expect(page.locator('#local-ai-cancel')).toBeVisible();
  await expect.poll(() => desktop.evaluate(() => globalThis.__aiTest.requests.filter(item => item.body).length)).toBe(2);
  await page.keyboard.press('Escape');
  await expect.poll(() => desktop.evaluate(() => globalThis.__aiTest.canceled)).toBe(2);
  await workout(); await page.locator('#local-ai-description').fill('100kg squats');
  await desktop.evaluate(() => { globalThis.__aiTest.hang = false; globalThis.__aiTest.status = 401; });
  await page.locator('#local-ai-parse').click();
  await expect(page.locator('#local-ai-parse-message')).toContainText('rejected');
  await expect(page.locator('#local-ai-review')).toBeHidden();
  await desktop.evaluate(() => { globalThis.__aiTest.status = 200; globalThis.__aiTest.reply.content[0].input.exercises[0].sets[0].weight = -100; });
  await page.locator('#local-ai-parse').click();
  await expect(page.locator('#local-ai-parse-message')).toContainText('invalid workout');
  expect(await page.evaluate(async () => (await barbellisticsLocal.loadWorkouts('manual')).length)).toBe(0);
  expect(errors).toEqual([]);
});
