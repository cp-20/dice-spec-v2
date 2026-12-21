import { defineConfig } from '@playwright/test';

import { appServer, base } from './playwright.config';

export default defineConfig({
  ...base,
  testMatch: '**/initial-load.e2e.ts',
  workers: 1,
  timeout: 90_000,
  webServer: appServer('dev --force'),
});
