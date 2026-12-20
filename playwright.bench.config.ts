import { defineConfig } from '@playwright/test';

import base from './playwright.config';

// 録画や並列実行の負荷が比較に混ざらないようにする。試行を増やすときは --repeat-each を使う。
export default defineConfig({
  ...base,
  testMatch: '**/*.bench.ts',
  testIgnore: '**/explore/local/**',
  outputDir: `exploration-results/bench-${process.pid}`,
  reporter: 'list',
  workers: 1,
  retries: 0,
  timeout: 90_000,
  use: {
    ...base.use,
    viewport: { width: 375, height: 812 },
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
    screenshot: 'off',
    trace: 'off',
    video: 'off',
  },
  projects: [{ name: 'chromium' }],
});
