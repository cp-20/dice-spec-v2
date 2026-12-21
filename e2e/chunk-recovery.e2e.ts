import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

for (const failure of ['404', '通信切断'] as const) {
  test(`レイアウトの${failure}からページを再読み込みしてダイス操作に戻れる`, async ({ page }) => {
    // Service Worker に通信制御を迂回させず、取得失敗と復旧の順序を固定する。
    test.setTimeout(60_000);
    if (failure === '通信切断') await page.setViewportSize({ width: 320, height: 640 });
    let failing = true;
    let failedChunk = '';
    let documents = 0;
    let failedDocument = 0;
    // 同じ文書でも履歴更新やチャンクの再試行が起きる。文書の取得番号で自動再読み込みを区別する。
    page.on('request', (request) => {
      if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documents += 1;
    });
    await page.route('**/_next/static/chunks/*.js', async (route) => {
      const url = route.request().url();
      const current = documents;
      // 初回だけ実レスポンスでレイアウトを特定し、以後は同じ URL のみを対象にする。
      if (failing && (failedChunk ? url === failedChunk : (await (await route.fetch()).text()).includes('max-w-6xl'))) {
        failedChunk = url;
        failedDocument = current;
        // 旧ビルドのファイルが削除された状況を、実サーバーに存在しないURLで再現する。
        if (failure === '404') await route.continue({ url: new URL('missing-layout.js', failedChunk).href });
        else await route.abort('internetdisconnected');
      } else {
        await route.continue();
      }
    });

    await page.goto('/dice');
    // 最初の失敗で一度だけ自動再読み込みし、続いても失敗するときは操作を出す。
    await expect.poll(() => failedDocument, { timeout: 15000 }).toBe(2);
    await page.waitForLoadState('load');
    const reload = page.getByRole('button', { name: 'ページを再読み込み', exact: true });
    await expect(reload).toBeVisible();

    failing = false;
    const [documentResponse, chunkResponse] = await Promise.all([
      page.waitForResponse((response) => response.request().isNavigationRequest()),
      page.waitForResponse(failedChunk),
      reload.click(),
    ]);
    expect(documentResponse.ok()).toBe(true);
    expect(chunkResponse.ok()).toBe(true);
    expect(documents).toBe(3);
    await page.waitForFunction(() => window.__NEXT_HYDRATED === true);
    await page.getByRole('tab', { name: 'アドバンスド' }).click();
    await expect(page.getByRole('button', { name: 'DiceBot', exact: true })).toHaveAttribute('aria-busy', 'false');
    await page.getByPlaceholder('コマンドを入力してください').fill('1D6');
    await page.getByRole('button', { name: 'ダイスを振る', exact: true }).click();
    await expect(page.getByText(/^\(1D6\).*＞/)).toHaveCount(1);
  });
}
