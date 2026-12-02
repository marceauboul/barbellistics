import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests', testMatch: '**/*.spec.mjs', testIgnore: 'hig-headless.spec.mjs', timeout: 60000,
  workers: 1, reporter: 'list', outputDir: '../test-results/desktop',
  use: { trace: 'retain-on-failure' },
});
