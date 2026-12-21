import { expect, test } from './fixtures/firebase';

test.describe('認証UIの初期表示', () => {
  // Service Worker経由の通信はpage.routeで待機させられない。
  test.use({ serviceWorkers: 'block' });

  test('JavaScriptの読み込み前からスケルトンを表示し、未ログインなら読み込み後に消える', async ({ page }) => {
    const scripts = Promise.withResolvers<void>();
    await page.route('**/*.js', async (route) => {
      await scripts.promise;
      await route.continue();
    });
    const navigation = page.goto('/dice');
    const skeleton = page.getByRole('banner').locator('.animate-pulse');
    try {
      await expect(skeleton).toBeVisible();
      expect(await page.evaluate(() => window.__NEXT_HYDRATED)).not.toBe(true);
    } finally {
      scripts.resolve();
      await navigation;
    }
    await expect(skeleton).toHaveCount(0);
  });
});

test('ログイン済みのユーザーメニューがホバーせずに表示され、再読み込み後も利用できる', async ({
  page,
  firebaseUser,
}) => {
  for (const path of ['/dice', '/blogs']) {
    await page.goto(path);
    const menu = page.getByRole('button', { name: 'ユーザーメニュー', exact: true });
    await expect(menu).toBeVisible({ timeout: 5_000 });
    await menu.click();
    await expect(page.getByText(firebaseUser.email, { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'プロフィール', exact: true })).toBeVisible();

    await page.mouse.move(0, 0);
    await page.reload();
    await expect(menu).toBeVisible({ timeout: 5_000 });
  }
});

test('別タブで表示名と画像を変更すると、両方が相手のタブに反映され、再読み込みしても残る', async ({
  page,
  context,
  firebaseUser,
}) => {
  const other = await context.newPage();
  await Promise.all([page.goto('/profile'), other.goto('/profile')]);
  for (const tab of [page, other]) {
    await expect(tab.getByLabel('メールアドレス', { exact: true })).toHaveValue(firebaseUser.email);
  }

  await page.getByLabel('表示名').fill('　冒険者  ');
  await Promise.all([
    page.getByRole('button', { name: '保存する', exact: true }).click(),
    other.getByLabel('アバター画像', { exact: true }).setInputFiles('public/icon-192.png'),
  ]);
  const avatar = page.getByRole('button', { name: 'ユーザーメニュー' }).locator('img');
  await expect(other.getByLabel('表示名')).toHaveValue('冒険者');
  await expect(avatar).toHaveJSProperty('naturalWidth', 512);
  await other.close();
  await page.reload();
  await expect(page.getByLabel('表示名')).toHaveValue('冒険者');
  await expect(avatar).toHaveJSProperty('naturalWidth', 512);
});

test('プロフィールに移動するとメニューが閉じ、ログアウト後も本人として再ログインできる', async ({
  firebaseUser,
  page,
}) => {
  const menu = page.getByRole('button', { name: 'ユーザーメニュー' });
  const profile = page.getByRole('link', { name: 'プロフィール', exact: true });
  await menu.press('Enter');
  await expect(profile).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await menu.press('Enter');
  await expect(profile).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/profile$/);
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await expect(profile).toBeHidden();
  await menu.click();
  await page.getByRole('button', { name: 'ログアウト' }).click();
  await expect(menu).toBeHidden();
  await firebaseUser.signIn();
  await menu.click();
  await expect(page.getByText(firebaseUser.email, { exact: true })).toBeVisible();
});
