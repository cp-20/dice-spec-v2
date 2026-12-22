import { globSync } from 'node:fs';

import { expect, test } from './fixtures/app';

const staticPages = globSync('src/app/**/page.tsx')
  .map((file) => file.replaceAll(/^src\/app|\/\([^)]+\)|\/page\.tsx$/g, '') || '/')
  .filter((path) => !path.includes('['));

test('どの画面も、Cloudflareに60秒だけ保存させる', async ({ request }) => {
  expect(staticPages).toContain('/analyze-logs/list');
  for (const path of [
    ...staticPages,
    '/blogs/stats-for-trpg',
    '/blogs/stats-for-trpg/1-introduction',
    '/analyze-logs?ogp=shared',
    '/no-such',
  ]) {
    const response = await request.get(path);
    expect([path, response.headers()['cloudflare-cdn-cache-control']]).toEqual([path, 'max-age=60']);
  }
});

for (const [name, path] of [
  ['公開設定で内容が変わる解析', '/analyze-logs/no-such'],
  ['切り替え中に見つからないことがあるJS', '/_next/static/chunks/no-such.js'],
  ['API', '/api/stripe/routing-test'],
] as const) {
  test(`${name}は、Cloudflareに保存させない`, async ({ request }) => {
    const headers = (await request.get(path)).headers();
    expect(headers['cloudflare-cdn-cache-control']).toBeUndefined();
    expect(headers['cache-control']).toContain('no-store');
  });
}
