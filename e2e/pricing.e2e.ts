import { expect, test } from './fixtures/firebase';
import { renderedLines } from './fixtures/layout';

test('未ログインのアカウント情報は320×568でも先頭にログインと規約を表示し、料金はリンク先で確認できる', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/profile');
  const main = page.getByRole('main');
  const login = main.getByRole('button', { name: 'Google でログイン' });
  await expect(login).toBeEnabled();
  await expect(login).toBeInViewport({ ratio: 1 });
  for (const name of ['利用規約', 'プライバシーポリシー', 'PROプランを見る']) {
    await expect(main.getByRole('link', { name })).toBeInViewport({ ratio: 1 });
  }
  await expect(main.getByRole('button', { name: '月ごと' })).toHaveCount(0);
  await main.getByRole('link', { name: 'PROプランを見る' }).click();
  await expect(page).toHaveURL(/\/pricing$/);
  await expect(main.getByRole('button', { name: '月ごと' })).toBeVisible();
});

test('320px幅では「アップグレードで」の後で折り返し、375px幅では料金とログインを一緒に見られる', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/pricing');
  const title = page.getByRole('heading', { name: /アップグレードで/ });
  const login = page.getByRole('button', { name: 'Google でログイン' });
  await expect(login).toBeEnabled();
  await expect(page.getByRole('main').getByRole('link', { name: '特定商取引法に基づく表記' })).toBeVisible();
  expect.soft(await renderedLines(title)).toEqual(['アップグレードで', 'より便利に']);

  await page.setViewportSize({ width: 375, height: 740 });
  expect.soft(await renderedLines(title)).toEqual(['アップグレードでより便利に']);
  await expect.soft(login).toBeInViewport({ ratio: 1 });
  const before = await login.boundingBox();
  await page.getByRole('button', { name: '月ごと' }).click();
  await expect(page.getByText('月払い', { exact: true })).toBeVisible();
  expect(await login.boundingBox()).toEqual(before);
});

test('320px幅では無料会員に登録、PRO会員に管理を先頭で案内し、管理画面も横スクロールせず操作できる', async ({
  page,
  firebaseUser,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/pricing');
  const upgrade = page.getByRole('button', { name: /PROプランをはじめる/ });
  await expect(upgrade).toBeEnabled();
  expect.soft(await renderedLines(upgrade.getByText('PROプランをはじめる'))).toEqual(['PROプランをはじめる']);

  await firebaseUser.setPlan('pro');
  await page.reload();
  const manage = page.getByRole('link', { name: 'プランを管理する' });
  await expect(manage).toBeVisible();
  const status = page.getByRole('heading', { name: 'PROプランをご利用中です' });
  const annual = page.getByRole('button', { name: /年ごと/ });
  await expect(status).toBeInViewport({ ratio: 1 });
  expect((await status.boundingBox())!.y).toBeLessThan((await manage.boundingBox())!.y);
  expect((await manage.boundingBox())!.y).toBeLessThan((await annual.boundingBox())!.y);
  await expect(page.getByRole('heading', { name: /アップグレード/ })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'フリープランとPROプランの違い' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'よくある質問' })).toBeVisible();
  await expect(upgrade).toHaveCount(0);
  expect.soft(await renderedLines(manage)).toEqual(['プランを管理する']);
  await manage.click();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByText('現在のプラン')).toBeVisible();
  const portal = page.getByRole('button', { name: 'サブスクリプション管理' });
  await expect(portal).toBeEnabled();
  expect(await renderedLines(portal)).toEqual(['サブスクリプション管理']);
  await expect(page.getByText('プランの変更・解約はStripeで行います。')).toBeVisible();
  expect(
    await page.getByRole('main').evaluate((element) => element.scrollWidth - element.clientWidth),
  ).toBeLessThanOrEqual(1);
  await portal.scrollIntoViewIfNeeded();
  await expect(portal).toBeInViewport({ ratio: 1 });
});
