import { defineConfig } from '@playwright/test';

process.env.STRIPE_E2E = 'true';
const { base } = await import('./playwright.config');
const webServer = base.webServer;
if (!webServer || Array.isArray(webServer)) throw new Error('E2E server configuration is required');

export default defineConfig({
  ...base,
  testIgnore: [],
  testMatch: '**/stripe-sandbox.e2e.ts',
  workers: 1,
  timeout: 120_000,
  webServer: {
    ...webServer,
    command: 'node e2e/stripe-server.mjs',
    timeout: 300_000,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
  },
});
