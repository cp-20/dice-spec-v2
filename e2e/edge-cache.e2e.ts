import { expect, test } from './fixtures/app';

for (const [name, path, cached] of [
  ['事前に生成したページ', '/dice', true],
  ['アクセスのたびに生成するページ', '/analyze-logs?ogp=shared', true],
  ['存在しないページ', '/no-such', true],
  ['公開設定で内容が変わる解析', '/analyze-logs/no-such', false],
  ['切り替え中に見つからないことがあるJS', '/_next/static/chunks/no-such.js', false],
  ['API', '/api/stripe/routing-test', false],
] as const) {
  test(`${name}は、Cloudflareに${cached ? '60秒だけ保存させる' : '保存させない'}`, async ({ request }) => {
    const response = await request.get(path);
    expect(response.headers()['cloudflare-cdn-cache-control']).toBe(cached ? 'max-age=60' : undefined);
    if (!cached) expect(response.headers()['cache-control']).toContain('no-store');
  });
}
