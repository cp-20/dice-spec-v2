import { expect, test } from '../fixtures/firebase';

const clipboardCharacter = {
  kind: 'character',
  data: {
    name: '読み込み元の探索者',
    memo: '読み込みテスト',
    initiative: 12,
    externalUrl: 'https://dicespec.test/character',
    status: [{ label: 'HP', value: 8, max: 10 }],
    params: [{ label: 'STR', value: '13' }],
    color: '#123abc',
    commands: 'CC<=70 【目星】',
  },
};

test.beforeEach(async ({ baseURL, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], {
    origin: new URL('/ccfolia', baseURL).origin,
  });
});

test('クリップボードから読み込み、編集結果をココフォリア形式でコピーできる', async ({ page }) => {
  await page.goto('/ccfolia');
  await page.waitForFunction(() => typeof window.__diceSpecFirebaseEmulatorSignIn === 'function');
  await expect(page.getByText('Googleでログインすると、キャラクターをアカウントに保存できます。')).toBeVisible();

  await page.evaluate(
    async (character) => navigator.clipboard.writeText(JSON.stringify(character)),
    clipboardCharacter,
  );
  await page.getByRole('button', { name: 'クリップボードから読み込む' }).click();

  await expect(page.getByLabel('名前')).toHaveValue('読み込み元の探索者');
  await expect(page.getByLabel('メモ')).toHaveValue('読み込みテスト');
  await expect(page.getByLabel('イニシアティブ')).toHaveValue('12');

  await page.getByLabel('名前').fill('編集後の探索者');
  await page.getByLabel('メモ').fill('編集後のメモ');

  const output = page.getByRole('textbox', { name: '出力結果' });
  await expect(output).toHaveValue(/"name":"編集後の探索者"/);
  await expect(output).toHaveValue(/"memo":"編集後のメモ"/);

  await page.getByRole('button', { name: 'クリップボードにコピー' }).click();
  await expect(page.getByRole('button', { name: 'コピーしました' })).toBeVisible();
  // 成功表示は書き込み完了後に出るため、同じ完了条件を再度ポーリングしない。
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await output.inputValue());
});

test('保存済みキャラクターを上書き・出力・削除できる', async ({ firebaseUser, page }) => {
  await firebaseUser.seedCharacters([
    {
      id: 'seeded-character',
      name: '保存済みキャラクター',
      memo: '上書き前',
      commands: 'CC<=60 【聞き耳】',
    },
  ]);
  await page.goto('/ccfolia');

  await page.getByRole('article', { name: '保存済みキャラクター' }).getByRole('button').first().click();
  await page.getByLabel('名前').fill('上書き後キャラクター');
  await page.getByLabel('メモ').fill('上書き後');
  await page.getByRole('button', { name: '上書き保存' }).click();
  await expect(page.getByRole('button', { name: '保存しました' })).toBeVisible();
  await expect(page.getByRole('article', { name: '上書き後キャラクター' })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('article', { name: '上書き後キャラクター' })).toBeVisible();
  await page.getByRole('button', { name: 'エクスポート: 上書き後キャラクター' }).click();
  await expect(page.getByRole('button', { name: 'コピーしました: 上書き後キャラクター' })).toBeVisible();
  // 成功表示は書き込み完了後に出るため、同じ完了条件を再度ポーリングしない。
  const exported = await page.evaluate(() => navigator.clipboard.readText());
  expect(JSON.parse(exported)).toMatchObject({
    kind: 'character',
    data: { name: '上書き後キャラクター', memo: '上書き後' },
  });

  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: '削除: 上書き後キャラクター' }).click();
  await expect(page.getByRole('article', { name: '上書き後キャラクター' })).toHaveCount(0);
  await expect(page.getByText('0 / 3件保存中')).toBeVisible();
});
