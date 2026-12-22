import { createServer } from 'node:http';

import { expect, test } from 'vitest';

import { describeAsset, fetchPreviousAsset, retainClientAssets, retentionModuleName } from './retain-client-assets.mjs';

test.each([
  ['bundle.js', '6b308744a6605029b6f1fb77653731b5'],
  ['bundle.css', 'd2381c55f54c12b412db638fd4779a58'],
  ['bundle', '088aee50809d5c769b0a0606f72a217f'],
])('配信済みの %s と同じ内容には、同じハッシュとバイト数を使う', (name, hash) => {
  expect(describeAsset('/_next/static/' + name, Buffer.from('ダイス'))).toEqual({ hash, size: 9 });
});

const day = 24 * 60 * 60 * 1000;
const file = (path, content) => ({ [path]: describeAsset(path, Buffer.from(content)) });
const version = (module) => ({ modules: [module] });
const history = (module) => JSON.parse(Buffer.from(module.content_base64, 'base64').toString('utf8'));

test('初回の旧JSと依存CSSを引き継ぎ、現役から外れた30日後にだけ削除する', async () => {
  const files = {
    '/_next/static/chunks/dialog-old.js': 'import "./shared.js"; export const version = "old";',
    '/_next/static/chunks/shared.js': 'export const shared = true;',
    '/_next/static/css/dialog-old.css': 'dialog { color: black; }',
  };
  const server = createServer((request, response) => {
    const content = files[request.url];
    response.writeHead(content === undefined ? 404 : 200, { 'content-type': 'text/plain' });
    response.end(content);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  try {
    const old = {
      urls: [`http://127.0.0.1:${server.address().port}`],
      // ビルド済みWorkerと同じ形式の一覧を使い、実際のHTTP取得・ハッシュ計算を通す。
      modules: [
        {
          name: './vinext-client-assets.js',
          content_base64: Buffer.from(
            `export default ${JSON.stringify({ lazyChunks: ['_next/static/chunks/dialog-old.js', '_next/static/chunks/shared.js'] })};`,
          ).toString('base64'),
        },
        {
          name: './__vite_rsc_assets_manifest.js',
          content_base64: Buffer.from(
            `export default ${JSON.stringify({ css: ['/_next/static/css/dialog-old.css'] })};`,
          ).toString('base64'),
        },
      ],
    };
    const latest = {
      ...file('/_next/static/chunks/dialog-new.js', 'export const version = "new";'),
      ...file('/_next/static/chunks/shared.js', files['/_next/static/chunks/shared.js']),
      ...file('/index.html', '<html>new</html>'),
      ...file('/sw.js', '/* new */'),
      ...file('/_next/static/chunks/dialog-new.js.map', '{}'),
    };
    const first = await retainClientAssets(old, latest, 50 * day);
    expect(first.count).toBe(2);
    expect(first.manifest).toMatchObject(latest);
    for (const [path, content] of Object.entries(files)) {
      expect(first.manifest[path]).toEqual(describeAsset(path, Buffer.from(content)));
    }
    expect(history(first.module).retained['/_next/static/chunks/dialog-old.js'].expiresAt).toBe(80 * day);
    expect(history(first.module).current).not.toHaveProperty('/index.html');
    expect(history(first.module).current).not.toHaveProperty('/sw.js');
    expect(history(first.module).current).not.toHaveProperty('/_next/static/chunks/dialog-new.js.map');
    expect(first.module.name).toBe(retentionModuleName);

    // 以後のデプロイはバージョンURLも元ファイルも不要で、保存した一覧だけを再利用する。
    const next = file('/_next/static/chunks/dialog-next.js', 'export const version = "next";');
    const second = await retainClientAssets(version(first.module), next, 79 * day);
    expect(second.manifest['/_next/static/chunks/dialog-old.js']).toEqual(
      first.manifest['/_next/static/chunks/dialog-old.js'],
    );
    expect(history(second.module).retained['/_next/static/chunks/dialog-old.js'].expiresAt).toBe(80 * day);
    expect(second.manifest).not.toHaveProperty('/index.html');
    expect(second.manifest).not.toHaveProperty('/sw.js');
    expect(second.manifest).not.toHaveProperty('/_next/static/chunks/dialog-new.js.map');

    const third = await retainClientAssets(version(second.module), next, 80 * day);
    expect(third.manifest).not.toHaveProperty('/_next/static/chunks/dialog-old.js');
    expect(third.manifest).not.toHaveProperty('/_next/static/css/dialog-old.css');
    expect(third.manifest['/_next/static/chunks/dialog-new.js']).toEqual(latest['/_next/static/chunks/dialog-new.js']);
    expect(history(third.module).retained['/_next/static/chunks/dialog-new.js'].expiresAt).toBe(109 * day);

    await expect(fetchPreviousAsset(old, '/missing.js')).rejects.toThrow('404');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

const initialVersion = (paths) => ({
  modules: ['./vinext-client-assets.js', './__vite_rsc_assets_manifest.js'].map((name) => ({
    name,
    content_base64: Buffer.from(JSON.stringify(paths)).toString('base64'),
  })),
});

test('初回の引き継ぎに必要な一覧か取得先がなければ、空の履歴で公開しない', async () => {
  await expect(retainClientAssets({ modules: [] }, {})).rejects.toThrow('一覧が見つかりません');
  await expect(retainClientAssets(initialVersion([]), {})).rejects.toThrow('一覧が空');
  await expect(retainClientAssets(initialVersion(['/_next/static/old.js.map']), {})).rejects.toThrow('一覧が空');
  await expect(retainClientAssets(initialVersion(['/_next/static/old.js']), {})).rejects.toThrow('バージョンURL');
});

test('以前のファイルが再び現役になったら古い期限を破棄し、次に一覧から外れた日から30日間残す', async () => {
  const path = '/_next/static/reused.js';
  const current = file(path, 'old');
  const retained = { ...file('/index.html', 'old'), ...file('/_next/static/reused.js.map', '{}') };
  const previous = version({
    name: retentionModuleName,
    content_base64: Buffer.from(JSON.stringify({ current, retained })).toString('base64'),
  });
  const retired = await retainClientAssets(previous, {}, day);
  expect(retired.manifest).toEqual(current);
  const latest = file(path, 'new');
  const restored = await retainClientAssets(version(retired.module), latest, 20 * day);
  expect(restored.manifest).toEqual(latest);
  expect(restored.count).toBe(0);
  const again = await retainClientAssets(version(restored.module), {}, 29 * day);
  expect(history(again.module).retained[path].expiresAt).toBe(59 * day);
  expect(again.manifest).toEqual(latest);
});

test('1つのバージョンに置ける2万ファイルに収まるよう、外れてから長いものから捨てる', async () => {
  const asset = describeAsset('/_next/static/a.js', Buffer.from('a'));
  const names = (prefix, count) => Array.from({ length: count }, (_, index) => `/_next/static/${prefix}-${index}.js`);
  const retained = {
    ...Object.fromEntries(names('newer', 9_000).map((path) => [path, { ...asset, expiresAt: 20 * day }])),
    ...Object.fromEntries(names('older', 10_000).map((path) => [path, { ...asset, expiresAt: 10 * day }])),
  };
  const current = Object.fromEntries(names('current', 700).map((path) => [path, asset]));
  const latest = Object.fromEntries([...names('latest', 700), '/index.html'].map((path) => [path, asset]));
  const previous = version({
    name: retentionModuleName,
    content_base64: Buffer.from(JSON.stringify({ current, retained })).toString('base64'),
  });
  const { manifest, module, count } = await retainClientAssets(previous, latest, day);
  const kept = (prefix) => Object.keys(manifest).filter((path) => path.includes(`/${prefix}-`)).length;
  expect(Object.keys(manifest)).toHaveLength(20_000);
  expect([kept('latest'), kept('current'), kept('newer'), kept('older')]).toEqual([700, 700, 9_000, 9_599]);
  expect(Object.keys(history(module).retained)).toHaveLength(count);
});
