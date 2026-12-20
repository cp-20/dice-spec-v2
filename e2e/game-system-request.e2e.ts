import { expect, test } from './fixtures/app';

test('ブログのゲームシステム名ラベルをクリックすると入力欄にフォーカスする', async ({ page }) => {
  await page.goto('/blogs/stats-for-trpg/6-tool-introduction');
  await page.getByText('ゲームシステム名', { exact: true }).click();
  const input = page.getByRole('textbox', { name: 'ゲームシステム名', exact: true });
  await expect(input).toBeFocused();
  await input.fill('テストシステム');
  await expect(input).toHaveValue('テストシステム');
  await expect(page.getByLabel('ログファイル (任意)')).toHaveAttribute('type', 'file');
});

test('解析画面のゲームシステム名ラベルをクリックすると入力欄にフォーカスする', async ({ page }) => {
  await page.goto('/analyze-logs');
  await page.getByRole('combobox', { name: 'ゲームシステムを選択' }).click();
  await page.getByRole('option', { name: '他ゲームシステム対応をリクエスト' }).click();
  const dialog = page.getByRole('dialog', { name: '他ゲームシステム対応をリクエスト' });
  await dialog.getByLabel('ログファイル (任意)').focus();
  await dialog.getByText('ゲームシステム名', { exact: true }).click();
  const input = dialog.getByRole('textbox', { name: 'ゲームシステム名', exact: true });
  await expect(input).toBeFocused();
  await input.fill('テストシステム');
  await expect(input).toHaveValue('テストシステム');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('combobox', { name: 'ゲームシステムを選択' })).toBeFocused();
});

test('ゲームを選択後、メニュー末尾のリクエストをキーボードで開閉しても集計対象が変わらない', async ({ page }) => {
  await page.goto('/analyze-logs');
  await page.locator('#log-file-uploader').setInputFiles('src/features/log-analysis/ccfolia/fixtures/new.json');
  const trigger = page.getByRole('combobox', { name: 'ゲームシステムを選択' });
  await expect(trigger).toContainText('新クトゥルフ神話TRPG');
  await trigger.press('Enter');
  await page.getByRole('option', { name: '新クトゥルフ神話TRPG', exact: true }).waitFor();
  await page.keyboard.press('End');
  const request = page.getByRole('option', { name: '他ゲームシステム対応をリクエスト' });
  await expect(request).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(request).not.toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(request).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('textbox', { name: 'ゲームシステム名' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(trigger).toContainText('新クトゥルフ神話TRPG');
  await expect(page.getByText('ダイスを振った回数').first().locator('..')).toContainText('2回');
});
