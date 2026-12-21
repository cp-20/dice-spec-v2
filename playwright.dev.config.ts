import { defineConfig } from '@playwright/test';

import base, { appServer } from './playwright.config';

export default defineConfig({
  ...base,
  testMatch: '**/initial-load.e2e.ts',
  workers: 1,
  retries: 0,
  timeout: 90_000,
  webServer: appServer('dev --force'),
});
