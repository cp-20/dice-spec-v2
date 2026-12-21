import { expect, test } from '../fixtures/app';

test('本文は新しいページの先頭に移動し、履歴で戻る・進むとそれぞれの位置に戻る', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/expect');
  const main = page.getByRole('main');
  const scroll = (top?: number) =>
    main.evaluate((element, top) => {
      const panel = element.closest('[data-page-scroll]')!;
      if (top !== undefined) panel.scrollTop = top;
      return panel.scrollTop;
    }, top);
  const name = page.getByRole('textbox', { name: '名前', exact: true });
  const title = page.getByRole('heading', { name: 'ダイス予測', exact: true });
  await expect(title).toBeVisible();
  expect(await scroll(320)).toBe(320);
  await page.locator('nav:visible a[href="/ccfolia"]').click();
  await expect(name).toBeVisible();
  await expect.poll(() => scroll()).toBe(0);
  expect(await scroll(170)).toBe(170);
  await page.goBack();
  await expect(title).toBeVisible();
  await expect.poll(() => scroll()).toBe(320);
  await page.goForward();
  await expect(name).toBeVisible();
  await expect.poll(() => scroll()).toBe(170);
  await page.locator('nav:visible a[href="/expect"]').click();
  await expect(title).toBeVisible();
  await expect.poll(() => scroll()).toBe(0);
});

test('下まで読んで次の記事を開くと先頭から始まり、戻ると一覧の位置を復元する', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/');
  const position = () => page.evaluate(() => window.scrollY);
  await page.getByRole('link', { name: 'ブログ', exact: true }).click();
  const list = page.getByRole('heading', { name: 'ブログトップ' });
  await expect(list).toBeVisible();
  await expect.poll(position).toBe(0);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const bottom = await position();
  expect(bottom).toBeGreaterThan(0);
  await page.locator('a[href="/blogs/stats-for-trpg/6-tool-introduction"]').click();
  await expect(list).toBeHidden();
  await expect(page.locator('main h1')).toBeVisible();
  await expect.poll(position).toBe(0);
  await page.goBack();
  await expect(list).toBeVisible();
  await expect.poll(position).toBe(bottom);
});

test('図の多い記事からアプリへ移動して戻っても、リンクは読んでいた位置に残る', async ({ page }) => {
  await page.goto('/blogs/stats-for-trpg/6-tool-introduction');
  const link = page.locator('main a[href="/ccfolia"]').first();
  const chart = page.getByRole('img', { name: '確率分布', exact: true });
  const top = () => link.evaluate((element) => element.getBoundingClientRect().top);
  await expect(chart).toBeVisible();
  await link.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await expect(link).toBeInViewport();
  const before = await top();
  await link.click();
  await expect(page.getByRole('heading', { name: 'ココフォリア出力', exact: true })).toBeVisible();
  await page.goBack();
  await expect(chart).toBeVisible();
  await expect.poll(async () => Math.abs((await top()) - before)).toBeLessThanOrEqual(1);
});

for (const viewport of [
  { width: 320, height: 568 },
  { width: 740, height: 360 },
  { width: 1366, height: 768 },
]) {
  test(`${viewport.width}px幅のアプリではヘッダーとナビを残し、本文だけをスクロールできる`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/expect');
    const header = page.getByRole('banner');
    const nav = page.getByRole('navigation');
    const first = page.getByRole('heading', { name: 'ダイス予測', exact: true });
    const last = page.locator('summary').last();
    await expect(first).toBeInViewport();
    await expect(header).toBeInViewport({ ratio: 1 });
    await expect(nav).toBeInViewport({ ratio: 1 });
    const top = await header.boundingBox();
    const start = await nav.boundingBox();

    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
    await expect(first).not.toBeInViewport();
    expect(await header.boundingBox()).toEqual(top);
    expect(await nav.boundingBox()).toEqual(start);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);

    await nav.getByRole('link', { name: 'ココフォリア出力' }).click();
    await expect(page.getByRole('textbox', { name: '名前', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(viewport.height);
    expect(await header.boundingBox()).toEqual(top);
    expect(await nav.boundingBox()).toEqual(start);
  });
}

test('下部ナビは4等分し、ラベルが折り返してもアイコンが揃い「出力」が分かれない', async ({ page }) => {
  await page.goto('/dice');
  const nav = page.getByRole('navigation', { name: '主要機能' });
  for (const width of [320, 360, 375, 390, 414]) {
    await page.setViewportSize({ width, height: 740 });
    const links = nav.getByRole('link');
    await expect(links).toHaveCount(4);
    const positions = await links.evaluateAll((items) =>
      items.map((link) => ({
        width: link.getBoundingClientRect().width,
        top: link.querySelector('svg')!.getBoundingClientRect().top,
      })),
    );
    for (const item of positions) {
      expect.soft(item.width).toBeCloseTo(width / 4, 0);
      expect.soft(item.top).toBe(positions[0].top);
    }
    const output = nav.getByRole('link', { name: 'ココフォリア出力' });
    const suffix = output.getByText('出力', { exact: true });
    const lines = await suffix.evaluate((word) => {
      const lineHeight = parseFloat(getComputedStyle(word).lineHeight);
      return { word: word.clientHeight / lineHeight, label: word.parentElement!.clientHeight / lineHeight };
    });
    expect.soft(lines, `${width}px幅でラベルを読みやすく保つ`).toEqual({ word: 1, label: width < 360 ? 2 : 1 });
  }
});
