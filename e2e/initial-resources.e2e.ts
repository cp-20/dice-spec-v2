import type { Response } from '@playwright/test';

import { expect, test } from './fixtures/app';

test.use({ serviceWorkers: 'block' });

for (const route of ['/dice', '/expect', '/analyze-logs', '/ccfolia', '/pricing', '/profile', '/blogs']) {
  test(`${route} で未ログインの認証確認に Firestore と Storage を読み込まない`, async ({ page }) => {
    const scripts: Response[] = [];
    const prefetched: string[] = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (request.resourceType() === 'fetch' && url.pathname === '/ccfolia') prefetched.push(url.pathname);
    });
    page.on('response', (response) => {
      if (response.url().endsWith('.js') && response.ok()) scripts.push(response);
    });
    await page.goto(route);
    await page.waitForFunction(() => typeof window.__diceSpecFirebaseEmulatorSignIn === 'function');
    // ナビゲーションの先読みは水和後に始まるため、初回通信が落ち着いた時点まで調べる。
    await page.waitForLoadState('networkidle');
    expect(prefetched).toEqual([]);
    const sources = await Promise.all(scripts.map((response) => response.text()));
    // 共通モジュールには全SDKの名前があるため、各SDKが持つ接続先の文字列リテラルを調べる。
    const hosts = sources.flatMap((source) =>
      Array.from(source.matchAll(/["'`]([\w.-]+\.googleapis\.com)["'`]/g), ([, host]) => host),
    );
    expect(hosts).toContain('identitytoolkit.googleapis.com');
    expect(hosts).not.toContain('firestore.googleapis.com');
    expect(hosts).not.toContain('firebasestorage.googleapis.com');

    if (route === '/ccfolia' || route === '/blogs') return;
    const link = page.locator('nav:visible a[href="/ccfolia"]');
    if (route === '/dice') await link.hover();
    else await link.focus();
    await expect.poll(() => prefetched).toContain('/ccfolia');
  });
}
