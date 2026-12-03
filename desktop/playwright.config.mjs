import { defineConfig } from '@playwright/test';
// Electron windows stay hidden during tests. Run with BARBELLISTICS_HIDE_WINDOWS=0 to watch them.
process.env.BARBELLISTICS_HIDE_WINDOWS ??= '1';
export default defineConfig({
  testDir: './tests', testMatch: '**/*.spec.mjs', testIgnore: 'hig-headless.spec.mjs', timeout: 60000,
  workers: 1, reporter: 'list', outputDir: '../test-results/desktop',
  use: { trace: 'retain-on-failure' },
});
