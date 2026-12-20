import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';

import mdx from '@mdx-js/rollup';
import svgr from 'vite-plugin-svgr';
import type { ViteUserConfigExport } from 'vitest/config';

import { suites } from './vitest.projects.ts';

export default {
  plugins: [{ enforce: 'pre', ...mdx({ providerImportSource: '@/mdx-components' }) }, svgr()],
  // 開発用の .env にある実サービスの接続情報をテストへ持ち込まない。
  envDir: false,
  resolve: {
    alias: [
      // Workers と同じ Web Crypto 実装で署名検証を行う。
      { find: /^stripe$/, replacement: fileURLToPath(new URL('stripe.esm.worker.js', import.meta.resolve('stripe'))) },
      { find: '@', replacement: fileURLToPath(new URL('./src', import.meta.url)) },
      // next パッケージは持たないため、vinext がビルド時に割り当てる互換実装をテストでも使う。
      { find: /^next\/([\w-]+)$/, replacement: 'vinext/shims/$1' },
    ],
  },
  test: {
    globals: true,
    pool: 'threads',
    maxWorkers: Math.min(availableParallelism(), 4),
    projects: [
      // DOMと外部サービスを使わないテストだけが、同じワーカー内のモジュールを共有する。
      { test: { ...suites.app, isolate: false } },
      // グローバルなプロトタイプを拡張するライブラリなどは専用ワーカーで実行する。
      { test: suites.isolated },
      // ファイルごとにグローバルを分け、happy-dom を読み込んだワーカーを再利用する。
      { test: { ...suites.dom, pool: 'vmThreads', environment: 'happy-dom' } },
      // BCDice の CommonJS からの動的 import は Node.js のローダーを使う。
      { test: { ...suites.isolatedDom, environment: 'happy-dom' } },
      { test: suites.scripts },
    ],
  },
} satisfies ViteUserConfigExport;
