import { playwright } from '@vitest/browser-playwright';
import vinext from 'vinext';
import { defineConfig } from 'vitest/config';

import pkg from './package.json' with { type: 'json' };
import { bcdicePlugins } from './scripts/bcdice-vite.ts';
import { discordEmulator, webhookPath } from './src/test/discord.ts';
import { firebaseTestEnv, integrationProjectId } from './src/test/firebaseConfig.ts';
import { browserCommands, integrationCommands } from './src/test/playwrightCommands.ts';
import { sentryEmulator } from './src/test/sentry.ts';
import { suites } from './vitest.projects.ts';
import unit from './vitest.unit.ts';

const clientTestEnv = firebaseTestEnv(integrationProjectId);
// Node.js 専用 API をブラウザへ持ち込まないよう、本番の vinext と同じ変換を使う。
const vinextClient = vinext().filter(
  (plugin) => plugin && typeof plugin === 'object' && 'name' in plugin && plugin.name === 'vinext:async-hooks-stub',
);
const clientShims = [
  'vinext',
  'next/router',
  'next/error',
  'next/navigation',
  'next/dynamic',
  'next/link',
  'next/web-vitals',
  'next/script',
];
// 事前バンドルは上記の変換を通らない。対応するモジュールを外し、遅延読み込みによる再最適化を防ぐ。
const browserDeps = [
  'react',
  'react-dom',
  'react/jsx-runtime',
  'react/jsx-dev-runtime',
  'lucide-react',
  'nanoid',
  '@tabler/icons-react',
  'class-variance-authority',
  'clsx',
  'fflate',
  'jotai',
  'jotai/utils',
  'jotai-effect',
  'tailwind-merge',
  'valibot',
  ...Object.keys(pkg.dependencies).filter((name) => name.startsWith('@radix-ui/')),
  ...[
    'area',
    'bar',
    'crosshair',
    'dot',
    'focus',
    'line',
    'motion',
    'react/core',
    'scales/band',
    'scales/linear',
    'scales/point',
    'scene',
    'tooltip',
    'tooltip/portal',
  ].map((name) => '@tanstack/charts/' + name),
];

// 失敗時に満たされなかった条件を表示できるよう、domSetup.ts の asyncUtilTimeout より十分に長くする。
const timeouts = { hookTimeout: 60_000, testTimeout: 60_000 };

const browserOptions = () => ({
  enabled: true,
  headless: true,
  provider: playwright(),
  instances: [{ browser: 'chromium' as const }],
  screenshotFailures: false,
});

export default defineConfig({
  ...unit,
  test: {
    ...unit.test,
    coverage: {
      reportOnFailure: true,
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/test/**', '**/*.test.{ts,tsx}', '**/*.bench.ts', '**/*.d.ts'],
      reporter: [
        'text-summary',
        ['text', { file: 'gaps.txt', skipFull: true, maxCols: 180 }],
        'html',
        'json',
        'json-summary',
      ],
      thresholds: { 100: true },
    },
    projects: [
      ...unit.test.projects,
      {
        test: {
          ...suites.integration,
          environment: 'happy-dom',
          setupFiles: ['./src/test/domSetup.ts', './src/test/firebaseProject.ts'],
          ...timeouts,
        },
      },
      {
        // ブラウザでは Node の環境変数を公開せず、ビルドと同じ静的置換でテスト用の値だけを渡す。
        plugins: [...vinextClient, sentryEmulator()],
        define: { 'process.env': { NODE_ENV: 'test' } },
        optimizeDeps: {
          entries: suites.browser.include,
          exclude: clientShims,
          rolldownOptions: { plugins: bcdicePlugins() },
          include: [
            ...browserDeps,
            '@sentry/nextjs',
            'bcdice',
            'react-hook-form',
            '@hookform/resolvers/valibot',
            'cmdk',
          ],
        },
        test: {
          ...suites.browser,
          setupFiles: ['./src/test/domSetup.ts'],
          ...timeouts,
          browser: {
            ...browserOptions(),
            commands: browserCommands,
          },
        },
      },
      {
        plugins: [...vinextClient, discordEmulator()],
        define: { 'process.env': { NODE_ENV: 'test', NEXT_PUBLIC_DISCORD_WEBHOOK_URL: webhookPath } },
        optimizeDeps: { entries: suites.browserIntegration.include, exclude: clientShims, include: [...browserDeps] },
        test: {
          ...suites.browserIntegration,
          setupFiles: ['./src/test/domSetup.ts', './src/test/firebaseProject.ts', './src/test/nativeDialogs.ts'],
          ...timeouts,
          browser: {
            ...browserOptions(),
            provider: playwright({ contextOptions: { permissions: ['clipboard-read', 'clipboard-write'] } }),
            commands: integrationCommands(clientTestEnv.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL),
          },
        },
      },
      {
        // 管理用 CLI はブラウザのキャッシュや DOM を使わず、Node.js の HTTP 実装で実行する。
        test: {
          ...suites.maintenance,
          setupFiles: ['./src/test/firebaseProject.ts'],
          ...timeouts,
        },
      },
      {
        // Rules テストは DOM を必要とせず、Firebase SDK の Node 向け通信を使う。
        test: suites.rules,
      },
    ],
  },
});
