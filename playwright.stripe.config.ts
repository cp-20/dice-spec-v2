import { defineConfig } from '@playwright/test';

// テストのワーカーとアプリサーバーの両方で Sandbox 専用の接続先を選ぶ。
process.env.STRIPE_E2E = 'true';
const { default: config } = await import('./playwright.config');
const webServer = config.webServer;
if (!webServer || Array.isArray(webServer)) throw new Error('E2E server configuration is required');

export default defineConfig({
  ...config,
  testIgnore: [],
  testMatch: '**/stripe-sandbox.e2e.ts',
  workers: 1,
  retries: 0,
  timeout: 120_000,
  webServer: {
    ...webServer,
    command: 'node e2e/stripe-server.mjs',
    timeout: 300_000,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
  },
});
