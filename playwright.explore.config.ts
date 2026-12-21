import { randomInt } from 'node:crypto';

import { defineConfig } from '@playwright/test';

import base, { browserName } from './playwright.config';

// ワーカーと同じ値を使い、別プロセスの出力や再現用のトレースを上書きしない。
const seed = Number((process.env.EXPLORE_SEED ??= String(randomInt(1, 2 ** 31))));
if (!Number.isInteger(seed) || seed < 1 || seed >= 2 ** 31) throw new Error('EXPLORE_SEED は1〜2147483647の整数です');
const run = Number((process.env.EXPLORE_RUN ??= String(process.pid)));

export default defineConfig({
  ...base,
  testMatch: '**/*.explore.ts',
  testIgnore: process.env.EXPLORE_LOCAL === '1' ? [] : ['**/explore/local/**'],
  outputDir: `exploration-results/${seed}-${run}`,
  metadata: { seed },
  reporter: 'list',
  workers: 2,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 12_000 },
  use: { ...base.use, browserName, actionTimeout: 12_000 },
  projects: [
    {
      name: 'phone',
      use: { viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' },
    },
    {
      name: 'landscape',
      use: { viewport: { width: 740, height: 360 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
    },
    { name: 'tablet', use: { viewport: { width: 768, height: 1024 }, hasTouch: true } },
    { name: 'desktop', use: { viewport: { width: 1366, height: 768 } } },
  ],
});
