import { expect, test } from './fixtures/app';

test('他の画面からダイスを初めて開いたとき、再読み込みせず最初のクリックで出目を表示する', async ({ page }) => {
  // 画面ごとに異なるアイコンを使う。新しい依存の検出で再読み込みが起きると最初の入力が消える。
  await page.goto('/blogs');
  const documents: string[] = [];
  page.on('request', (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documents.push(request.url());
  });

  await page.goto('/dice');
  await page.getByRole('button', { name: '1D6', exact: true }).click();
  await expect(page.getByText(/^1D6 => [1-6]\[[1-6]\] => [1-6]$/)).toBeVisible();
  expect(documents).toEqual([page.url()]);
});
