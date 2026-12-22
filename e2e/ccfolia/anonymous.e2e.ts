import { expect, test } from '../fixtures/app';

test('メモ、チャットパレット、出力は長い日本語を文節解析せずに折り返し、全文を保つ', async ({ page }) => {
  await page.goto('/ccfolia');
  const memo = page.getByLabel('メモ');
  const commands = page.getByLabel('チャットパレット');
  const output = page.getByRole('textbox', { name: '出力結果' });
  for (const field of [memo, commands, output]) {
    await expect(field).toHaveCSS('word-break', 'normal');
  }
  const text = 'あ'.repeat(20_000);
  await memo.fill(text);
  await commands.fill('判定'.repeat(1_000));
  const { data } = JSON.parse(await output.inputValue());
  expect(data.memo).toBe(text);
  expect(data.commands).toBe('判定'.repeat(1_000));
});

test('キーボードで行を削除すると続きのラベルに移り、全行を消すと追加ボタンに戻る', async ({ page }) => {
  await page.goto('/ccfolia');
  const remove = async (name: string) => {
    const button = page.getByRole('button', { name, exact: true });
    await button.focus();
    await button.press('Enter');
  };
  await remove('MPのステータスを削除');
  const label = page.getByLabel('ラベル', { exact: true }).last();
  await expect(label).toHaveValue('SAN');
  await expect(label).toBeFocused();
  await remove('SANのステータスを削除');
  await expect(label).toHaveValue('HP');
  await expect(label).toBeFocused();
  await remove('HPのステータスを削除');
  await expect(page.getByRole('button', { name: '新しいステータスを追加' })).toBeFocused();
  const add = page.getByRole('button', { name: '新しいパラメータを追加' });
  await add.click();
  await page.getByLabel('ラベル', { exact: true }).fill('STR');
  await remove('STRのパラメータを削除');
  await expect(add).toBeFocused();
});

test('狭い画面でも色見本の左右をそろえ、カラーコードの大文字小文字にかかわらず選択中の色を示す', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/ccfolia');
  const input = page.getByRole('textbox', { name: 'チャットカラーの16進カラーコード' });
  await input.fill('#F44336');
  const red = page.getByRole('button', { name: 'チャットカラーに#f44336を選択' });
  await expect(red).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('textbox', { name: '出力結果' })).toHaveValue(/"color":"#F44336"/);

  const swatches = page.getByRole('button', { name: /^チャットカラーに#/ });
  const margins = await swatches.evaluateAll((buttons) => {
    const bounds = buttons[0]!.parentElement!.getBoundingClientRect();
    const first = buttons[0]!.getBoundingClientRect();
    const row = buttons.map((button) => button.getBoundingClientRect()).filter((rect) => rect.top === first.top);
    return { left: first.left - bounds.left, right: bounds.right - row.at(-1)!.right };
  });
  expect(Math.abs(margins.left - margins.right)).toBeLessThanOrEqual(1);
  const blue = page.getByRole('button', { name: 'チャットカラーに#2196f3を選択' });
  await blue.press('Enter');
  await expect(blue).toHaveAttribute('aria-pressed', 'true');
  await expect(red).toHaveAttribute('aria-pressed', 'false');
  await expect(input).toHaveValue('#2196f3');
});
