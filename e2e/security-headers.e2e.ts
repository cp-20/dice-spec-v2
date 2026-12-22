import { readWorkerAssets } from '../scripts/retain-client-assets.mjs';
import { expect, test } from './fixtures/app';

const securityHeaders = {
  'content-security-policy': "base-uri 'none'; frame-ancestors 'none'; object-src 'none'",
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-content-type-options': 'nosniff',
};

for (const [name, path, status] of [
  ['事前に生成したページ', '/dice', 200],
  ['アクセスのたびに生成するページ', '/analyze-logs', 200],
  ['存在しないページ', '/no-such', 404],
  ['公開ファイル', '/icon.svg', 200],
  ['Service Worker', '/sw.js', 200],
] as const) {
  test(`${name}は、ほかのサイトの枠内での表示とContent-Typeの推測を禁止する`, async ({ request }) => {
    const response = await request.get(path);
    expect(response.status()).toBe(status);
    expect(response.headers()).toMatchObject(securityHeaders);
  });
}

test('APIの応答もContent-Typeの推測を禁止する', async ({ request }) => {
  const response = await request.post('/api/stripe/routing-test');
  expect(response.status()).toBe(404);
  expect(response.headers()).toMatchObject(securityHeaders);
});

test('ビルドしたJSは、共通のヘッダーを付けても1年間キャッシュできる', async ({ request }) => {
  const { manifest } = await readWorkerAssets();
  const chunk = Object.keys(manifest).find((path) => /^\/_next\/static\/chunks\/.+\.js$/.test(path));
  const response = await request.get(chunk!);
  expect(response.headers()).toMatchObject({
    ...securityHeaders,
    'cache-control': 'public,max-age=31536000,immutable',
  });
});
