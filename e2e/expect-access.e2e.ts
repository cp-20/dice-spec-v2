import { expect, test } from './fixtures/app';

test.use({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });

test('初回表示のままTabキーでシステム別予測に進み、矢印キーでゲームを選べる', async ({ page }) => {
  await page.goto('/expect');
  await page.getByRole('checkbox', { name: '変更時に自動で再計算' }).press('Tab');
  await expect(page.getByRole('tab', { name: 'クトゥルフ神話TRPG', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: '新クトゥルフ神話TRPG' })).toHaveAttribute('aria-selected', 'true');
});

test('320px幅でもゲーム名は2行までに収まり、対抗ロールの入力と補正が重ならない', async ({ page }) => {
  await page.goto('/expect');
  await page.getByRole('heading', { name: 'システム別予測' }).scrollIntoViewIfNeeded();
  await page.getByRole('tab', { name: '新クトゥルフ神話TRPG' }).tap();
  const lines = await page.getByRole('tab').evaluateAll((tabs) =>
    tabs.map((tab) => {
      const range = document.createRange();
      range.selectNodeContents(tab);
      return Math.round(range.getBoundingClientRect().height / parseFloat(getComputedStyle(tab).lineHeight));
    }),
  );
  expect.soft(Math.max(...lines)).toBeLessThanOrEqual(2);
  for (const [role, label] of [
    ['spinbutton', '技能値'],
    ['combobox', '補正'],
  ] as const) {
    const active = page.getByRole(role, { name: `能動側の${label}` });
    const passive = page.getByRole(role, { name: `受動側の${label}` });
    await expect(active).toBeVisible();
    await expect(passive).toBeVisible();
    const a = (await active.boundingBox())!;
    const b = (await passive.boundingBox())!;
    expect.soft(a.x + a.width < b.x || a.y + a.height < b.y, label).toBe(true);
  }
});

test('ゲームごとの値と補正は切り替えても残り、ページを開き直すと初期値に戻る', async ({ page }) => {
  await page.goto('/expect');
  await page.getByRole('heading', { name: 'システム別予測' }).scrollIntoViewIfNeeded();
  const switchGame = (name: string) => page.getByRole('tab', { name, exact: true }).tap();
  const number = (name: string) => page.getByRole('spinbutton', { name, exact: true });
  await number('能動側の能力値').fill('14');
  await switchGame('新クトゥルフ神話TRPG');
  await number('技能値').fill('70');
  const bonus = page.getByRole('combobox', { name: '補正', exact: true });
  await bonus.tap();
  await page.getByRole('option', { name: 'ボーナス1' }).tap();
  await switchGame('ダブルクロス3rd');
  await number('ダイス数').fill('8');
  await switchGame('エモクロアTRPG');
  await number('ダイス数').fill('3');
  await switchGame('新クトゥルフ神話TRPG');
  await expect(number('技能値')).toHaveValue('70');
  await expect(bonus).toHaveText('ボーナス1');
  await expect(page.getByRole('tabpanel').locator('p').filter({ hasText: /^91%$/ })).toBeVisible();
  await switchGame('クトゥルフ神話TRPG');
  await expect(number('能動側の能力値')).toHaveValue('14');
  await switchGame('ダブルクロス3rd');
  await expect(number('ダイス数')).toHaveValue('8');
  await switchGame('エモクロアTRPG');
  await expect(number('ダイス数')).toHaveValue('3');
  await page.reload();
  await switchGame('新クトゥルフ神話TRPG');
  await expect(number('技能値')).toHaveValue('60');
  await expect(bonus).toHaveText('なし');
});

test('確率の説明は別の出目へのタップで切り替わり、同じ出目かグラフ外へのタップで閉じる', async ({ page }) => {
  await page.goto('/expect');
  const input = page.getByRole('textbox', { name: '計算式' });
  await input.fill('2D6');
  await input.press('Enter');
  const chart = page.getByRole('img', { name: '確率分布', exact: true });
  await expect(chart).toBeVisible();
  await chart.scrollIntoViewIfNeeded();
  const markers = chart.locator('circle');
  await expect(markers).toHaveCount(11);
  const centers = await markers.evaluateAll((points) =>
    points
      .map((point) => {
        const { x, width, y, height } = point.getBoundingClientRect();
        return { x: x + width / 2, y: y + height / 2 };
      })
      .sort((a, b) => a.x - b.x),
  );
  const box = (await chart.boundingBox())!;
  const tapAt = (value: number, offset = 0) =>
    page.touchscreen.tap(centers[value - 2]!.x + offset, box.y + box.height / 2);
  const tip = page.locator('.ts-chart-tooltip');
  await tapAt(3);
  await expect(tip).toBeVisible();
  await expect(tip).toContainText('出目 3');
  await tapAt(9);
  await expect(tip).toBeVisible();
  await expect(tip).toContainText('出目 9');
  await tapAt(9, 1);
  await expect(tip).toBeHidden();
  await tapAt(3);
  await expect(tip).toBeVisible();
  await page.getByText('確率分布', { exact: true }).tap();
  await expect(tip).toBeHidden();

  await chart.press('Home');
  await expect(tip).toContainText('出目 2');
  await page.keyboard.press('ArrowRight');
  await expect(tip).toContainText('出目 3');
  await page.keyboard.press('ArrowLeft');
  await expect(tip).toContainText('出目 2');
  await page.touchscreen.tap(centers[0]!.x, centers[0]!.y);
  await expect(tip).toBeHidden();
  await chart.press('Home');
  await expect(tip).toContainText('出目 2');
  await tapAt(2);
  await expect(tip).toBeHidden();
  await tapAt(5);
  await expect(tip).toContainText('出目 5');
  await chart.press('End');
  await expect(tip).toContainText('出目 12');
  await tapAt(5);
  await expect(tip).toBeVisible();
  await expect(tip).toContainText('出目 5');
});
