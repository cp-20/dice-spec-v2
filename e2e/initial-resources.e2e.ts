import { devices, type Page, type Response } from '@playwright/test';

import { appUrl } from './app-server.mjs';
import { expect, test } from './fixtures/app';

test.use({ serviceWorkers: 'block' });

const openSignedOut = async (page: Page, route: string) => {
  const googleScripts: string[] = [];
  page.on('request', (request) => {
    if (request.url().startsWith('https://apis.google.com/js/api.js')) googleScripts.push(request.url());
  });
  await page.goto(route);
  // 外部スクリプトの通信状況にかかわらず、認証状態が確定した時点で初回表示を検証する。
  await page.waitForFunction(() => typeof window.__diceSpecFirebaseEmulatorSignIn === 'function');
  await expect(page.getByRole('banner').locator('.animate-pulse')).toHaveCount(0);
  return { login: page.getByRole('button', { name: 'Google でログイン' }), googleScripts };
};

for (const route of ['/dice', '/expect', '/analyze-logs', '/ccfolia', '/pricing', '/profile', '/blogs']) {
  test(`${route} の認証確認ではFirestoreとStorageを読み込まず、ログインボタンがあるときだけGoogleのSDKを準備する`, async ({
    page,
  }) => {
    const scripts: Response[] = [];
    const prefetched: string[] = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (request.resourceType() === 'fetch' && url.pathname === '/ccfolia') prefetched.push(url.pathname);
    });
    page.on('response', (response) => {
      if (response.url().startsWith(appUrl.href) && response.url().endsWith('.js') && response.ok())
        scripts.push(response);
    });
    const { login, googleScripts } = await openSignedOut(page, route);
    if (['/profile', '/pricing', '/ccfolia'].includes(route)) {
      await expect(login).toBeEnabled();
      await expect.poll(() => googleScripts.length).toBe(1);
    } else {
      await expect(login).toHaveCount(0);
      expect(googleScripts).toEqual([]);
    }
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

test.describe('スマホでのGoogleログインの準備', () => {
  test.use({ userAgent: devices['Pixel 7'].userAgent, viewport: devices['Pixel 7'].viewport });

  test('ログを読み込んで保存欄が表示されたときに初めてGoogleのSDKを読み込む', async ({ page }) => {
    const { login, googleScripts } = await openSignedOut(page, '/analyze-logs');
    await expect(login).toHaveCount(0);
    expect(googleScripts).toEqual([]);
    await page.locator('#log-file-uploader').setInputFiles('src/features/log-analysis/ccfolia/fixtures/new.json');
    await expect(login).toBeEnabled();
    await expect.poll(() => googleScripts.length).toBe(1);
  });
});
