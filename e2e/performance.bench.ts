import { expect, test, type Page } from '@playwright/test';

import log from '../src/features/log-analysis/ccfolia/fixtures/new.json' with { type: 'json' };

const afterPaint = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(performance.now()))),
      ),
  );

const measureAction = async (page: Page, path: string) => {
  if (path === '/ccfolia') {
    const memo = page.getByLabel('メモ');
    const text = 'あ'.repeat(20_000);
    await memo.focus();
    const start = await page.evaluate(() => performance.now());
    await memo.fill(text);
    const output = page.getByRole('textbox', { name: '出力結果' });
    await expect(output).toHaveValue(/あ{20000}/, { timeout: 30_000 });
    const memoMs = Math.round((await afterPaint(page)) - start);
    expect(JSON.parse(await output.inputValue()).data.memo).toBe(text);
    return { memoMs };
  }
  if (path === '/analyze-logs') {
    const messages = Array.from({ length: 2000 }, (_, i) => ({
      ...log.messages[i % log.messages.length],
      createdAt: log.messages[0]!.createdAt + i,
    }));
    const buffer = Buffer.from(JSON.stringify({ messages }));
    const start = await page.evaluate(() => performance.now());
    await page
      .locator('#log-file-uploader')
      .setInputFiles({ name: 'session.json', mimeType: 'application/json', buffer });
    const count = page.getByText('ダイスを振った回数', { exact: true }).first().locator('..');
    await expect(count).toContainText(/2,?000回/, { timeout: 30_000 });
    await expect(page.getByRole('img', { name: '出目の分布', exact: true })).toBeVisible();
    const end = await afterPaint(page);
    await page.getByRole('checkbox', { name: '[情報]' }).click();
    await expect(count).toContainText(/1,?000回/);
    return { importMs: Math.round(end - start), filterMs: Math.round((await afterPaint(page)) - end) };
  }
  return {};
};

for (const path of ['/', '/dice', '/expect', '/analyze-logs', '/ccfolia', '/pricing', '/blogs']) {
  test(`${path} の初回読み込みと操作`, async ({ page }, info) => {
    const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
    expect(response?.status()).toBe(200);
    await page.waitForFunction(() => window.__NEXT_HYDRATED === true);
    const readyMs = await page.evaluate(() => Math.round(performance.now()));
    // 水和後のSDKやリンクの先読みも含め、圧縮やローカルキャッシュに左右されない展開後サイズを比べる。
    await page.waitForLoadState('networkidle');
    const resources = await page.evaluate(() => {
      const entries = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
      const scripts = entries.filter((e) => new URL(e.name).pathname.endsWith('.js'));
      const images = entries.filter((e) => e.initiatorType === 'img');
      const sizeKiB = (items: PerformanceResourceTiming[]) =>
        Math.round(items.reduce((sum, e) => sum + e.decodedBodySize, 0) / 1024);
      return {
        scripts: scripts.length,
        jsKiB: sizeKiB(scripts),
        images: images.length,
        imageKiB: sizeKiB(images),
        maxImageMs: Math.round(Math.max(0, ...images.map((e) => e.duration))),
      };
    });
    expect(resources.jsKiB).toBeGreaterThan(0);
    const metrics = { path, readyMs, ...resources, ...(await measureAction(page, path)) };
    console.log('BENCH ' + JSON.stringify(metrics));
    await info.attach('metrics', { body: JSON.stringify(metrics), contentType: 'application/json' });
  });
}
