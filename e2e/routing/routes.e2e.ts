import { contents } from '../../src/app/blogs/contents';
import { expect, test } from '../fixtures/app';

const draftPaths = contents.flatMap(({ category, articles }) =>
  articles.filter((article) => !article.isPublished).map((article) => `/blogs/${category}/${article.slug}`),
);
const invalidPaths = [
  ...draftPaths,
  '/xx/dice',
  '/no-such',
  '/xx/blogs',
  '/api/dice',
  '/ja/dice',
  '/blogs/missing-category',
  '/blogs/stats-for-trpg/not-published',
];

for (const path of invalidPaths) {
  test(`${path} は初期 HTML に復帰導線のある 404 を返す`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
    const page = await context.newPage();
    try {
      const response = await page.goto(path);
      expect(response?.status()).toBe(404);
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
      await expect(page).toHaveTitle(/404/);
      await expect(page.getByRole('heading', { name: 'ページが見つかりません' })).toBeVisible();
      await page.getByRole('link', { name: 'トップへ' }).click();
      await expect(page).toHaveURL(`${baseURL}/`);
      await expect(page.locator('body')).not.toContainText('ページが見つかりません');
    } finally {
      await context.close();
    }
  });
}

test('トップページではPC幅でもスマホ幅でも機能と特長のカード、クレジットを読める', async ({ page }) => {
  await page.goto('/');
  for (const width of [1280, 320]) {
    await page.setViewportSize({ width, height: 720 });
    for (const name of ['ダイススペックの機能', 'ダイススペックの特長', 'クレジット']) {
      await expect(page.getByRole('heading', { name }), `画面幅${width}px`).toBeVisible();
    }
  }
});

test('/en/blogs からブログ一覧を開ける', async ({ page }) => {
  expect((await page.goto('/en/blogs'))?.status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'ブログトップ' })).toBeVisible();
});

test('ブログ一覧は公開記事ごとにビルド済みのサムネイルを表示する', async ({ page }) => {
  expect((await page.goto('/blogs'))?.status()).toBe(200);
  const images = page.locator('main a img');
  const count = contents.flatMap(({ articles }) => articles).filter((article) => article.isPublished).length;
  await expect(images).toHaveCount(count);
  const paths = await images.evaluateAll(async (items: HTMLImageElement[]) => {
    for (const image of items) {
      image.scrollIntoView({ block: 'nearest' });
      await image.decode();
    }
    return items.map((image) => new URL(image.currentSrc).pathname);
  });
  for (const path of paths) expect(path).toMatch(/^\/_next\/static\//);
  expect(new Set(paths).size).toBe(count);
});

for (const prefix of ['', '/en']) {
  test(`${prefix}/analyze-logs の ID は実行時に解決する`, async ({ page }) => {
    const response = await page.goto(`${prefix}/analyze-logs/routing-test-${Date.now()}`, { waitUntil: 'commit' });
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('link', { name: /解析一覧に戻る|Back to analysis list/ })).toBeVisible();
    await expect(page.locator('body')).not.toContainText('ページが見つかりません');
  });
}

test('アプリ内遷移で未知のパスに移動した後もトップへ復帰できる', async ({ page }) => {
  await page.goto('/dice');
  // Next.js が公開するルーターで、document navigation を経由せずに遷移する。
  await page.evaluate(() => {
    const appWindow = window as typeof window & { next: { router: { push: (href: string) => void } } };
    appWindow.next.router.push('/xx/dice');
  });
  await expect(page.getByRole('heading', { name: 'ページが見つかりません' })).toBeVisible();
  await page.getByRole('link', { name: 'トップへ' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('body')).not.toContainText('ページが見つかりません');
});

test('API の動的ルートを通常どおり解決する', async ({ request }) => {
  const response = await request.post('/api/stripe/routing-test');
  expect(response.status()).toBe(404);
  expect(await response.text()).toBe('404 Not Found');
});

for (const path of ['', '/dice', '/analyze-logs/example', '/blogs/stats-for-trpg/1-introduction', '/no-such']) {
  test(`/en${path} は対応するパスへ恒久リダイレクトする`, async ({ request }) => {
    const response = await request.get(`/en${path}?from=legacy`, { maxRedirects: 0 });
    expect(response.status()).toBe(308);
    expect(response.headers().location).toBe(`${path || '/'}?from=legacy`);
  });
}

test('日本語のメタデータとサイトマップだけを公開する', async ({ page, request }) => {
  await page.goto('/en/expect');
  await expect(page).toHaveURL(/\/expect$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://dicespec.app/expect');
  await expect(page.locator('link[hreflang]')).toHaveCount(0);
  const response = await request.get('/sitemap.xml');
  expect(response.status()).toBe(200);
  const sitemap = await response.text();
  expect(sitemap).toContain('<loc>https://dicespec.app/expect</loc>');
  expect(sitemap).not.toMatch(/dicespec\.app\/(en|ja)(\/|<)/);
  expect(sitemap).not.toContain('hreflang');
});
