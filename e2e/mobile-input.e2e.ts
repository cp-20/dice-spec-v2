import { expect, test } from './fixtures/app';

test.use({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });

for (const [path, field, opener] of [
  ['/dice', ['textbox', 'ダイスコマンド'], ['tab', 'アドバンスド']],
  ['/expect', ['textbox', '計算式'], undefined],
  ['/analyze-logs', ['textbox', 'フィードバック'], ['button', 'フィードバック']],
  ['/ccfolia', ['spinbutton', '現在値'], ['button', '新しいステータスを追加']],
] as const) {
  test(`${path} の入力欄と連打するボタンは、触っても画面が拡大しない`, async ({ page }) => {
    await page.goto(path);
    if (opener) await page.getByRole(opener[0], { name: opener[1], exact: true }).tap();
    await expect(page.getByRole(field[0], { name: field[1], exact: true }).last()).toBeEditable();
    const controls = await page.locator('button, a, input, select, textarea').evaluateAll((elements) =>
      elements.map((element) => {
        const { fontSize, touchAction } = getComputedStyle(element);
        return { element: element.outerHTML.slice(0, 200), fontSize: Number.parseFloat(fontSize), touchAction };
      }),
    );
    expect(controls.filter(({ element, fontSize }) => !/^<(a|button)/.test(element) && fontSize < 16)).toEqual([]);
    expect(controls.filter(({ touchAction }) => touchAction !== 'manipulation')).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });
}

test('ダイス式の入力欄は、端末の自動修正や先頭の大文字化で書き換わらない', async ({ page }) => {
  for (const path of ['/dice', '/expect']) {
    await page.goto(path);
    if (path === '/dice') await page.getByRole('tab', { name: 'アドバンスド' }).tap();
    const command = page.getByRole('textbox', { name: path === '/dice' ? 'ダイスコマンド' : '計算式' });
    await expect(command).toHaveAttribute('autocorrect', 'off');
    await expect(command).toHaveAttribute('autocapitalize', 'none');
    await expect(command).toHaveAttribute('spellcheck', 'false');
  }
});
