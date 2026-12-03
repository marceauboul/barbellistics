import { defineConfig } from '@playwright/test';
// Locally, Electron windows stay hidden so tests don't flash on screen; run with
// BARBELLISTICS_HIDE_WINDOWS=0 to watch them. CI shows them: there is no screen to
// disturb, and a hidden window on Windows can stop producing animation frames,
// which stalls Playwright's "stable" check before clicks.
process.env.BARBELLISTICS_HIDE_WINDOWS ??= process.env.CI ? '0' : '1';
export default defineConfig({
  testDir: './tests', testMatch: '**/*.spec.mjs', testIgnore: 'hig-headless.spec.mjs', timeout: 60000,
  workers: 1, reporter: 'list', outputDir: '../test-results/desktop',
  use: { trace: 'retain-on-failure' },
});
