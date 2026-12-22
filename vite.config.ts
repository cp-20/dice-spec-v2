import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';

import { cloudflare } from '@cloudflare/vite-plugin';
import mdx from '@mdx-js/rollup';
import transformImports from '@rolldown/plugin-transform-imports';
import { sentryVitePlugin } from '@sentry/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import { staticAssetsAdapter } from '@vinext/cloudflare/cache/static-assets-adapter';
import { imagesOptimizer } from '@vinext/cloudflare/images/images-optimizer';
import vinext from 'vinext';
import { defineConfig } from 'vite';
import { imagetools } from 'vite-imagetools';
import svgr from 'vite-plugin-svgr';

import { bcdicePlugins } from './scripts/bcdice-vite.ts';
import { buildEnv, clientEnv, testEnv } from './src/shared/lib/env.ts';

const sentryAuthToken = testEnv?.emulators ? undefined : buildEnv.sentryAuthToken;
const release = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();

// Workers の nodejs_compat で gRPC 版が選ばれないよう、アプリのバンドルにだけ Web 版を指定する。
// Node.js のテストや管理ツールでは標準の Node 版を利用する。
const firebase = createRequire(import.meta.resolve('firebase/firestore'));
const firestoreManifest = firebase.resolve('@firebase/firestore/package.json');
const firestoreBrowser = path.resolve(
  path.dirname(firestoreManifest),
  firebase(firestoreManifest).exports['.'].browser.import,
);

// vinext が各環境で探索するアプリのファイルから、隣に置いたテストを除く。
const appSources = { optimizeDeps: { entries: ['!src/**/*.test.*'] } };
const serverSources = { ...appSources, define: { 'process.env.SENTRY_RELEASE': JSON.stringify(release) } };

export default defineConfig({
  resolve: { alias: [{ find: /^@firebase\/firestore$/, replacement: firestoreBrowser }] },
  environments: { client: appSources, rsc: serverSources, ssr: serverSources },
  optimizeDeps: {
    // 個別のアイコンを新しい依存と判定して初回操作中に画面を再読み込みさせない。
    exclude: ['@tabler/icons-react'],
    rolldownOptions: { plugins: bcdicePlugins() },
  },
  plugins: [
    {
      // 値が欠けてもビルドは成功し、画面が200を返すのに動かなくなる。
      name: 'require-client-env',
      apply: 'build',
      configResolved() {
        Object.values(clientEnv);
      },
    },
    {
      // 1つのファイルに入るだけで、それを参照するほぼすべてのJSの名前がデプロイのたびに変わる。
      name: 'keep-release-out-of-client',
      applyToEnvironment: ({ name }) => name === 'client',
      generateBundle: {
        order: 'post',
        handler(_, bundle) {
          for (const output of Object.values(bundle)) {
            if (output.type === 'chunk' && output.code.includes(release)) {
              this.error(`${output.fileName} にコミットSHAが含まれています。`);
            }
          }
        },
      },
    },
    tailwindcss(),
    imagetools({ include: /\/assets\/blog-images\/.*\.png\?/, exclude: [] }),
    // vinext が自動登録する MDX プラグインは mdx-components.tsx を読まないため、明示的に登録する。
    { enforce: 'pre', ...mdx({ providerImportSource: '@/mdx-components' }) },
    svgr(),
    // アイコンの再エクスポートをすべて変換しないよう、使用するファイルだけを読み込む。
    transformImports({
      '@tabler/icons-react': { transform: '@tabler/icons-react/dist/esm/icons/{{member}}.mjs' },
    }),
    vinext({
      cache: { cdn: staticAssetsAdapter() },
      prerender: { routes: '*' },
      images: { optimizer: imagesOptimizer() },
    }),
    cloudflare({
      viteEnvironment: {
        name: 'rsc',
        childEnvironments: ['ssr'],
      },
    }),
    sentryVitePlugin({
      org: 'cp20',
      project: 'javascript-nextjs',
      authToken: sentryAuthToken,
      release: { name: release, inject: false },
      telemetry: false,
      silent: !buildEnv.ci,
      sourcemaps: { filesToDeleteAfterUpload: ['dist/**/*.map', '.cloudflare/output/**/*.map'] },
      bundleSizeOptimizations: { excludeDebugStatements: true },
    }),
  ],
  build: {
    // Safari 16.4未満でも依存コードのstatic初期化ブロックを解析できるように変換する。
    target: 'safari15',
    // bcdice のゲームシステムは可変パスの import() で読み込むため、node_modules の中でも bcdice だけは展開対象にする。
    dynamicImportVarsOptions: { exclude: [/node_modules\/(?!(\.pnpm\/bcdice@[^/]+\/node_modules\/)?bcdice\/)/] },
    // ソースマップは Sentry へアップロードする場合だけ生成し、アップロード後に削除する。
    sourcemap: sentryAuthToken ? 'hidden' : false,
  },
  css: {
    modules: {
      generateScopedName(name: string, filename: string) {
        const relativePath = path.relative(import.meta.dirname, filename.replace(/\?.*$/, '')).replaceAll('\\', '/');
        return `_${name}_${createHash('sha256').update(relativePath).digest('hex').slice(0, 7)}`;
      },
    },
  },
});
