import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests', testMatch: ['hig-headless.spec.mjs', 'personalization-headless.spec.mjs'], workers: 1,
  timeout: 60000, reporter: 'list', outputDir: '../test-results/headless-hig',
  use: { headless: true, viewport: { width: 1380, height: 940 }, launchOptions: { args: ['--allow-file-access-from-files'] } },
});
