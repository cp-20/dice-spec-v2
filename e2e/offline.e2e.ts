import { expect, type Page } from '@playwright/test';

import { test } from './fixtures/offline';
import { expectSentryRelease } from './fixtures/sentryRelease';

const open = async (page: Page, path: string) => {
  const response = await page.goto(path);
  expect(response?.status()).toBe(200);
  await page.waitForFunction(() => window.__NEXT_HYDRATED);
  return response;
};

const activate = async (page: Page) => {
  await open(page, '/');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
};

const cachedPaths = (page: Page) =>
  page.evaluate(async () => {
    const keys = await caches.keys();
    const urls = await Promise.all(keys.map(async (key) => (await caches.open(key)).keys()));
    return urls.flat().map((request) => {
      const url = new URL(request.url);
      return url.pathname + url.search;
    });
  });

test('インストール時に必要な公開ファイルを確保し、同じオリジンにある別用途のキャッシュは残す', async ({ page }) => {
  // アプリの登録処理を始めず、同じオリジンのキャッシュだけを用意する。
  await page.goto('/robots.txt');
  await page.evaluate(async () => {
    await caches.open('another-app');
    await caches.open('dice-spec-v1');
  });
  await activate(page);
  const names = await page.evaluate(() => caches.keys());
  expect(names).toContain('another-app');
  expect(names).not.toContain('dice-spec-v1');
  expect(await cachedPaths(page)).toEqual(
    expect.arrayContaining([
      '/',
      '/manifest.webmanifest',
      '/favicon.ico',
      '/icon-192.png',
      '/icon-512.png',
      '/dice.wav',
    ]),
  );
});

for (const visit of ['初回の直接表示', 'アプリ内リンク'] as const) {
  test(`${visit}ではページを追加保存せず、ダイスを振った後のオフライン再読込時に復帰方法を示す`, async ({
    page,
    setOffline,
  }) => {
    if (visit === '初回の直接表示') {
      await open(page, '/dice');
      await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    } else {
      await activate(page);
      await open(page, '/expect');
      await page.locator('nav:visible a[href="/dice"]').click();
    }
    await page.getByRole('button', { name: '1D6', exact: true }).click();
    await expect(page.getByText(/^1D6 => [1-6]\[[1-6]\] => [1-6]$/)).toBeVisible();
    expect(await cachedPaths(page)).not.toContain('/dice');
    await setOffline(true);
    const response = await page.reload();
    expect(response?.status()).toBe(503);
    await expect(page).toHaveURL(/\/dice$/);
    await expect(page.getByRole('heading', { name: /オフライン/ })).toBeVisible();
    await expect(page.getByRole('button', { name: '再読み込み' })).toBeEnabled();
    await expect(page.getByRole('button', { name: '戻る' })).toBeVisible();
  });
}

test('Service Workerの有効化後に直接開いたダイスはオフラインで再読込しても振れる', async ({ page, setOffline }) => {
  await activate(page);
  await open(page, '/dice');
  await expect.poll(() => cachedPaths(page)).toContain('/dice');
  await setOffline(true);
  const response = await page.reload();
  expect(response?.fromServiceWorker()).toBe(true);
  await expectSentryRelease(page);
  await page.waitForFunction(() => window.__NEXT_HYDRATED);
  await page.getByRole('button', { name: '1D6', exact: true }).click();
  await expect(page.getByText(/^1D6 => [1-6]\[[1-6]\] => [1-6]$/)).toBeVisible();
});

for (const back of ['案内の戻るボタン', 'ブラウザの履歴'] as const) {
  test(`アプリ内移動後にオフラインで再読込しても${back}で保存済みページに戻って操作できる`, async ({
    page,
    setOffline,
  }) => {
    await activate(page);
    await open(page, '/dice');
    const roll = page.getByRole('button', { name: '1D6', exact: true });
    await expect.poll(() => cachedPaths(page)).toContain('/dice');
    await page.locator('nav:visible a[href="/ccfolia"]').click();
    await expect(page.getByRole('textbox', { name: '名前', exact: true })).toBeVisible();
    await setOffline(true);
    expect((await page.reload())?.status()).toBe(503);
    await expect(page.getByRole('heading', { name: /オフライン/ })).toBeVisible();
    if (back === '案内の戻るボタン') await page.getByRole('button', { name: '戻る' }).click();
    else await page.goBack();
    await expect(page).toHaveURL(/\/dice$/);
    await expect(roll).toBeVisible();
    await page.waitForFunction(() => window.__NEXT_HYDRATED);
    await roll.click();
    await expect(page.getByText(/^1D6 => [1-6]\[[1-6]\] => [1-6]$/)).toBeVisible();
  });
}

test('手元にないページはURLを保ってオフラインを案内し、戻る操作と復帰後の再読み込みができる', async ({
  page,
  setOffline,
}) => {
  await activate(page);
  await open(page, '/dice');
  await expect.poll(() => cachedPaths(page)).toContain('/dice');
  await setOffline(true);
  const unavailable = async () => {
    const response = await page.goto('/expect');
    expect(response?.fromServiceWorker()).toBe(true);
    expect(response?.status()).toBe(503);
    await expect(page).toHaveURL(/\/expect$/);
    await expect(page.getByRole('heading', { name: /オフライン/ })).toBeVisible();
    await expect(page.getByRole('button', { name: '再読み込み' })).toBeVisible();
    await expect(page.getByRole('button', { name: '戻る' })).toBeVisible();
    expect(await cachedPaths(page)).not.toContain('/expect');
  };
  await unavailable();
  await page.getByRole('button', { name: '戻る' }).click();
  await expect(page.getByRole('heading', { name: 'ダイスロール', exact: true })).toBeVisible();
  await unavailable();
  await setOffline(false);
  await page.getByRole('button', { name: '再読み込み' }).click();
  await expect(page.getByRole('heading', { name: 'ダイス予測', exact: true })).toBeVisible();
  await expect.poll(() => cachedPaths(page)).toContain('/expect');
});

test('初めて開くアドバンスドモードの読み込みに失敗してもシンプルで振れ、履歴を保って再試行できる', async ({
  page,
  setOffline,
}) => {
  await activate(page);
  await open(page, '/dice');
  const roll = page.getByRole('button', { name: '1D6', exact: true });
  const result = page.getByText(/^1D6 =>/);
  const advanced = page.getByRole('tab', { name: 'アドバンスド' });
  const simple = page.getByRole('tab', { name: 'シンプル', exact: true });
  await roll.click();
  await expect(result).toHaveCount(1);
  await setOffline(true);
  await advanced.click();
  const retry = page.getByRole('button', { name: '再試行', exact: true });
  await expect(page.getByText(/アドバンスドモードを読み込めませんでした/)).toBeVisible();
  await simple.click();
  await roll.click();
  await expect(result).toHaveCount(2);
  await advanced.click();
  await expect(retry).toBeVisible();
  await setOffline(false);
  await retry.click();
  await expect(page.getByLabel('ダイスコマンド')).toBeVisible();
  await expect(page.getByRole('button', { name: 'DiceBot', exact: true })).toHaveAttribute('aria-busy', 'false');
  await simple.click();
  await expect(result).toHaveCount(2);
});

test('未読込のグラフだけを再試行し、オフライン中に変更した計算式と確率を保つ', async ({ page, setOffline }) => {
  await activate(page);
  await open(page, '/expect');
  const input = page.getByRole('textbox', { name: '計算式' });
  await setOffline(true);
  await input.fill('1D100<=50');
  await input.press('Enter');
  await expect(page.getByText(/確率分布を読み込めませんでした/)).toBeVisible();
  await expect(input).toHaveValue('1D100<=50');
  await input.fill('1D100<=73');
  await input.press('Enter');
  await expect(page.getByText('確率', { exact: true }).locator('..')).toContainText('73%');
  await setOffline(false);
  await page.getByRole('button', { name: '再試行', exact: true }).click();
  await expect(page.getByRole('img', { name: '確率分布', exact: true })).toBeVisible();
  await expect(input).toHaveValue('1D100<=73');
  await expect(page.getByText('確率', { exact: true }).locator('..')).toContainText('73%');
});

test('オフラインでログを読み込むと集計は利用でき、絞り込みを保って未読込の機能を個別に再試行できる', async ({
  page,
  setOffline,
}) => {
  await activate(page);
  await open(page, '/analyze-logs');
  await setOffline(true);
  await page.locator('#log-file-uploader').setInputFiles('src/features/log-analysis/ccfolia/fixtures/new.json');
  const count = page.getByText('ダイスを振った回数', { exact: true }).first().locator('..');
  await expect(count).toContainText('2回');
  const block = (name: string) => page.getByRole('alert').filter({ hasText: name + 'を読み込めませんでした' });
  const share = page.getByRole('button', { name: '解析結果をシェア' });
  const features = [
    ['グラフ', page.getByRole('img', { name: '出目の分布', exact: true })],
    ['技能サマリー', page.getByText('技能サマリー', { exact: true })],
    ['シェア機能', share],
    ['保存欄', page.getByText('ログインすると解析結果を保存できます', { exact: true })],
  ] as const;
  for (const [name] of features) await expect(block(name)).toBeVisible();
  await page.getByRole('checkbox', { name: '[情報]' }).click();
  await expect(count).toContainText('1回');
  await setOffline(false);
  for (const [name, view] of features) {
    await block(name).getByRole('button', { name: '再試行' }).click();
    await expect(view).toBeVisible();
  }
  await expect(share).toBeEnabled();
  await expect(count).toContainText('1回');
  await expect(page.getByRole('checkbox', { name: '[情報]' })).not.toBeChecked();
});

test('フィードバックをオフラインで開いても本文の入力が残り、再試行でダイアログを開ける', async ({
  page,
  setOffline,
}) => {
  await activate(page);
  await open(page, '/ccfolia');
  const input = page.getByRole('textbox', { name: '名前', exact: true });
  await input.fill('編集中の探索者');
  await setOffline(true);
  await page.getByRole('button', { name: 'フィードバック', exact: true }).click();
  const retry = page.getByRole('button', { name: 'フィードバックを読み込めませんでした。再試行' });
  await expect(retry).toBeVisible();
  await expect(input).toHaveValue('編集中の探索者');
  await setOffline(false);
  await retry.click();
  await expect(page.getByRole('dialog', { name: 'フィードバック' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(input).toHaveValue('編集中の探索者');
});

test('決済、個別の解析、OG画像を指定したURLや404の本文はオフライン用に保存しない', async ({ page }) => {
  await activate(page);
  const paths = ['/profile?session_id=cs_unknown', '/analyze-logs/testid', '/analyze-logs?ogp=og_' + 'a'.repeat(32)];
  for (const path of paths) await open(page, path);
  const missing = '/blogs/stats-for-trpg/not-published';
  expect((await page.goto(missing))?.status()).toBe(404);
  await open(page, '/expect');
  await expect.poll(() => cachedPaths(page)).toContain('/expect');
  const entries = await cachedPaths(page);
  for (const path of [...paths, missing]) expect(entries).not.toContain(path);
});
