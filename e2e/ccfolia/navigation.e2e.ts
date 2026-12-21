import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures/app';

// URLが変わらない場合も、履歴移動が取り消されるまで待つ。
const traverse = (page: Page, direction: 'back' | 'forward') =>
  page.evaluate(async (direction) => {
    try {
      const { committed, finished } = window.navigation![direction]();
      await Promise.all([committed, finished]);
      return true;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return false;
      throw error;
    }
  }, direction);

const dismissDialogs = (page: Page) => {
  const messages: string[] = [];
  page.on('dialog', (dialog) => {
    messages.push(dialog.message());
    return dialog.dismiss();
  });
  return messages;
};

test('行を削除して同じ内容を追加し直した場合は、離脱確認を出さない', async ({ page }) => {
  await page.goto('/ccfolia');
  const dialogs = dismissDialogs(page);
  const output = page.getByRole('textbox', { name: '出力結果' });
  const original = await output.inputValue();
  await page.getByRole('button', { name: 'SANのステータスを削除' }).click();
  await page.getByRole('button', { name: '新しいステータスを追加' }).click();
  await page.getByLabel('ラベル', { exact: true }).last().fill('SAN');
  await expect(output).toHaveValue(original);
  await page.getByRole('link', { name: 'ダイスロール', exact: true }).first().click();
  expect(dialogs).toEqual([]);
  await expect(page).toHaveURL('/dice');
});

test('編集中の再読み込みを取り消すと入力を保ち、元に戻した後は確認なしで再読み込みできる', async ({ page }) => {
  await page.goto('/ccfolia');
  const name = page.getByRole('textbox', { name: '名前' });
  await name.fill('編集中');
  await name.click();

  const confirmation = page.waitForEvent('dialog').then(async (dialog) => {
    await dialog.dismiss();
    return dialog.type();
  });
  await page.evaluate(() => location.reload());
  expect(await confirmation).toBe('beforeunload');
  await expect(name).toHaveValue('編集中');

  await name.clear();
  const dialogs = dismissDialogs(page);
  await page.reload();
  expect(dialogs).toEqual([]);
  await expect(name).toHaveValue('');
});

test('未保存の変更がある場合はページ離脱を確認し、キャンセルすると編集を保持する', async ({ context, page }) => {
  await page.goto('/ccfolia');
  await page.getByLabel('名前').fill('ページ離脱前の未保存キャラクター');

  const diceLink = page.getByRole('link', { name: 'ダイスロール' }).first();
  page.once('dialog', async (dialog) => {
    expect(dialog.message()).toBe('未保存の変更を破棄しますか？');
    await dialog.dismiss();
  });
  await diceLink.click();

  await expect(page).toHaveURL('/ccfolia');
  await expect(page.getByLabel('名前')).toHaveValue('ページ離脱前の未保存キャラクター');

  const leavingPage = await context.newPage();
  await leavingPage.goto('/ccfolia');
  await leavingPage.getByLabel('名前').fill('破棄してページ離脱するキャラクター');
  leavingPage.once('dialog', async (dialog) => {
    expect(dialog.message()).toBe('未保存の変更を破棄しますか？');
    await dialog.accept();
  });
  await leavingPage.getByRole('link', { name: 'ダイスロール' }).first().click();
  await expect(leavingPage).toHaveURL('/dice');
});

for (const accept of [false, true]) {
  const outcome = accept ? '許可すると前の画面に移動する' : '取り消すと編集内容と履歴をそのまま保つ';
  test(`未保存の変更があるとき、ブラウザの戻る操作を${outcome}`, async ({ page }) => {
    await page.goto('/dice');
    await page.getByRole('link', { name: 'ココフォリア出力' }).first().click();
    const name = page.getByRole('textbox', { name: '名前' });
    await name.fill('まだ保存していない探索者');
    await name.click();
    await expect(page).toHaveURL('/ccfolia');
    const history = () =>
      page.evaluate(() => ({
        current: window.navigation!.currentEntry!.key,
        entries: window.navigation!.entries().map(({ key, url }) => [key, url]),
      }));
    const before = await history();

    const confirmation = page.waitForEvent('dialog').then(async (dialog) => {
      const message = dialog.message();
      if (accept) await dialog.accept();
      else await dialog.dismiss();
      return message;
    });
    const [message, moved] = await Promise.all([confirmation, traverse(page, 'back')]);
    expect(message).toBe('未保存の変更を破棄しますか？');
    expect(moved).toBe(accept);
    if (accept) {
      await expect(page).toHaveURL('/dice');
      await expect(page.getByRole('button', { name: '1D6', exact: true })).toBeVisible();
    } else {
      await expect(page).toHaveURL('/ccfolia');
      await expect(name).toHaveValue('まだ保存していない探索者');
      expect(await history()).toEqual(before);
    }
  });
}

test('未編集で離れた画面に戻って編集を始めると、進む操作を取り消せる', async ({ page }) => {
  await page.goto('/ccfolia');
  const dialogs = dismissDialogs(page);
  await page.getByRole('link', { name: 'ダイスロール' }).first().click();
  await expect(page.getByRole('button', { name: '1D6', exact: true })).toBeVisible();
  expect(await traverse(page, 'back')).toBe(true);
  const name = page.getByRole('textbox', { name: '名前' });
  await expect(name).toHaveValue('');
  expect(dialogs).toEqual([]);

  await name.fill('戻ってから作成した探索者');
  await name.click();
  expect(await traverse(page, 'forward')).toBe(false);
  expect(dialogs).toEqual(['未保存の変更を破棄しますか？']);
  await expect(page).toHaveURL('/ccfolia');
  await expect(name).toHaveValue('戻ってから作成した探索者');
});

test('編集中のハッシュ移動では確認なしで編集が残り、変更を元に戻せば前の画面に戻れる', async ({ page }) => {
  await page.goto('/dice');
  await page.getByRole('link', { name: 'ココフォリア出力' }).first().click();
  const name = page.getByRole('textbox', { name: '名前' });
  await name.fill('編集中の探索者');
  const dialogs = dismissDialogs(page);
  await page.evaluate(async () => {
    await window.navigation!.navigate('#top').finished;
  });
  await expect(page).toHaveURL('/ccfolia#top');
  await name.click();
  expect(await traverse(page, 'back')).toBe(true);
  await expect(page).toHaveURL('/ccfolia');
  await expect(name).toHaveValue('編集中の探索者');

  await name.clear();
  await name.click();
  expect(await traverse(page, 'back')).toBe(true);
  await expect(page).toHaveURL('/dice');
  await expect(page.getByRole('button', { name: '1D6', exact: true })).toBeVisible();
  expect(dialogs).toEqual([]);
});
