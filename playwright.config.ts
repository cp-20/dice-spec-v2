import { defineConfig } from '@playwright/test';

import { appUrl, serverArgs } from './e2e/app-server.mjs';
import { e2eFirebaseEnv, testProjectId } from './src/test/firebaseConfig';

if (process.env.NODE_ENV === 'production') throw new Error('Playwright は production 環境では実行できません');

const selected = process.env.EXPLORE_BROWSER ?? 'chromium';
if (selected !== 'chromium' && selected !== 'webkit' && selected !== 'firefox')
  throw new Error('EXPLORE_BROWSER は chromium、webkit、firefox のいずれかです');
export const browserName = selected;

export const appServer = (command: 'dev --force' | 'preview') => ({
  command: `node firebase/test/emulator-cli.mjs emulators:exec --only auth,firestore,storage --project ${testProjectId} --config firebase/firebase-e2e.json "pnpm ${command} ${serverArgs}"`,
  // ポートを開く前の接続確認は環境によってタイムアウトまで待たされる。Vite の起動通知を使う。
  wait: { stdout: /Local:.*http:/ },
  timeout: 180_000,
  // Firebase CLI が別プロセスの Firestore も終了してから次の実行に進む。
  gracefulShutdown: { signal: 'SIGTERM' as const, timeout: 15_000 },
  env: {
    ...e2eFirebaseEnv,
    // 開発サーバーと並行して動かすときにCloudflareのトレース用SQLiteを共有しない。
    X_LOCAL_OBSERVABILITY: 'false',
    NEXT_PUBLIC_DISCORD_WEBHOOK_URL: 'e2e-disabled',
    NEXT_PUBLIC_GOOGLE_ANALYTICS_ID: 'e2e-disabled',
  },
});

export const base = defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  testIgnore: ['**/stripe-sandbox.e2e.ts', ...(browserName === 'chromium' ? [] : ['**/*.chromium.e2e.ts'])],
  outputDir: 'test-results/' + browserName,
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  workers: browserName === 'chromium' ? 4 : 2,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: appUrl.origin,
    locale: 'ja-JP',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: browserName, use: { browserName } }],
  webServer: process.env.EXPLORE_SHARED === '1' ? undefined : appServer('preview'),
});

export default defineConfig({
  ...base,
  retries: process.env.CI ? 1 : 0,
  use: { ...base.use, trace: 'on-first-retry', video: 'on-first-retry' },
});
