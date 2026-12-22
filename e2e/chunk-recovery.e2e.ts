import { expect, type Locator, type Page, test } from '@playwright/test';

import { clientChunk } from './fixtures/clientChunk';
import { expectSentryRelease } from './fixtures/sentryRelease';

// Service Worker に通信制御を迂回させず、取得失敗と復旧の順序を固定する。
test.use({ serviceWorkers: 'block' });

const hydrated = (page: Page) => page.waitForFunction(() => window.__NEXT_HYDRATED === true);

// 同じ文書でも履歴更新やチャンクの再試行が起きる。文書の取得番号で自動再読み込みを区別する。
const countDocuments = (page: Page) => {
  let documents = 0;
  page.on('request', (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documents += 1;
  });
  return () => documents;
};

for (const failure of ['404', '通信切断'] as const) {
  test(`レイアウトの${failure}からページを再読み込みしてダイス操作に戻れる`, async ({ page }) => {
    test.setTimeout(60_000);
    if (failure === '通信切断') await page.setViewportSize({ width: 320, height: 640 });
    const failedChunk = await clientChunk(/\bAppFrame\b/);
    const documents = countDocuments(page);
    let failedDocument = 0;
    await page.route(failedChunk, async (route) => {
      failedDocument = documents();
      // 旧ビルドのファイルが削除された状況を、実サーバーに存在しないURLで再現する。
      if (failure === '404') await route.continue({ url: new URL('missing-layout.js', route.request().url()).href });
      else await route.abort('internetdisconnected');
    });

    await page.goto('/dice');
    // 最初の失敗で一度だけ自動再読み込みし、続いても失敗するときは操作を出す。
    await expect.poll(() => failedDocument, { timeout: 15000 }).toBe(2);
    await page.waitForLoadState('load');
    const reload = page.getByRole('button', { name: 'ページを再読み込み', exact: true });
    await expect(reload).toBeVisible();
    await expectSentryRelease(page);

    await page.unroute(failedChunk);
    const [documentResponse, chunkResponse] = await Promise.all([
      page.waitForResponse((response) => response.request().isNavigationRequest()),
      page.waitForResponse(failedChunk),
      reload.click(),
    ]);
    expect(documentResponse.ok()).toBe(true);
    expect(chunkResponse.ok()).toBe(true);
    expect(documents()).toBe(3);
    await hydrated(page);
    await page.getByRole('tab', { name: 'アドバンスド' }).click();
    await expect(page.getByRole('button', { name: 'DiceBot', exact: true })).toHaveAttribute('aria-busy', 'false');
    await page.getByPlaceholder('コマンドを入力してください').fill('1D6');
    await page.getByRole('button', { name: 'ダイスを振る', exact: true }).click();
    await expect(page.getByText(/^\(1D6\).*＞/)).toHaveCount(1);
  });
}

const expectCalculator = async (page: Page) => {
  await hydrated(page);
  await page.getByRole('textbox', { name: '計算式' }).fill('1D100<=25');
  await page.getByRole('button', { name: '計算', exact: true }).click();
  await expect(page.getByText('確率', { exact: true }).locator('..')).toContainText('25%');
};

const calculator = /計算式を入力してください/;

// 指定した文書の間だけ、旧ビルドのファイルが削除された状況にする。
const removeChunk = async (page: Page, pattern: RegExp, removed: () => boolean) => {
  const chunk = await clientChunk(pattern);
  await page.route(chunk, (route) =>
    route.continue(removed() ? { url: new URL('missing-page.js', route.request().url()).href } : {}),
  );
  return chunk;
};

// 先読みで失敗させておくと、移動先の描画は必ず URL が変わる前に失敗する。
const failPrefetch = async (page: Page, link: Locator, chunk: string) => {
  await Promise.all([page.waitForResponse(/missing-page\.js/), link.hover()]);
  await page.evaluate((url) => import(url).catch(() => new Promise((resolve) => setTimeout(resolve, 100))), chunk);
};

test('ページのチャンクを一度だけ取得できないとき、操作しなくても復旧する', async ({ page }) => {
  const documents = countDocuments(page);
  await removeChunk(page, calculator, () => documents() === 1);
  await page.goto('/expect');
  await expect.poll(documents).toBe(2);
  await expectCalculator(page);
  expect(documents()).toBe(2);
});

test('先読みの失敗では読み直さず、移動すると移動先を一度だけ読み直し、ナビゲーションを残してボタンで復旧できる', async ({
  page,
}) => {
  const documents = countDocuments(page);
  const failedChunk = await removeChunk(page, calculator, () => true);
  await page.goto('/dice');
  await hydrated(page);
  const link = page.getByRole('link', { name: 'ダイス予測' }).first();
  await failPrefetch(page, link, failedChunk);
  expect(documents()).toBe(1);
  await link.click();
  await expect.poll(documents).toBe(2);
  await hydrated(page);
  await expect(page).toHaveURL('/expect');
  await expect(page.getByText('予期せぬエラーが発生しました')).toBeVisible();
  await expect(link).toBeVisible();

  await page.unroute(failedChunk);
  await page.getByRole('button', { name: '再読み込み', exact: true }).click();
  await expectCalculator(page);
  expect(documents()).toBe(3);
});

test('トップから移動してレイアウトを取得できないときも、移動先を読み直して復旧する', async ({ page }) => {
  const documents = countDocuments(page);
  const failedChunk = await removeChunk(page, /\bAppFrame\b/, () => documents() === 1);
  await page.goto('/');
  await hydrated(page);
  const link = page.locator('a[href="/expect"]').first();
  await failPrefetch(page, link, failedChunk);
  expect(documents()).toBe(1);
  await link.click();
  await expect.poll(documents).toBe(2);
  await expect(page).toHaveURL('/expect');
  await expectCalculator(page);
  expect(documents()).toBe(2);
});

test('戻る操作でURLが変わった後に取得できないときも、戻り先を読み直して復旧する', async ({ page }) => {
  await page.goto('/expect');
  await hydrated(page);
  await page.getByRole('link', { name: 'ダイスロール' }).first().click();
  await expect(page).toHaveURL('/dice');
  await page.reload();
  await hydrated(page);
  const documents = countDocuments(page);
  await removeChunk(page, calculator, () => documents() === 0);
  await page.goBack();
  await expect.poll(documents).toBe(1);
  await expect(page).toHaveURL('/expect');
  await expectCalculator(page);
  expect(documents()).toBe(1);
});
