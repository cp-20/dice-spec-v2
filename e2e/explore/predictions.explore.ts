import * as fc from 'fast-check';

import { expect, test } from './fixtures';

const games = ['クトゥルフ神話TRPG', '新クトゥルフ神話TRPG', 'エモクロアTRPG', 'ダブルクロス3rd'] as const;
const lap = fc.record({
  order: fc.shuffledSubarray(games, { minLength: games.length }),
  active: fc.integer({ min: 1, max: 20 }),
  skill: fc.integer({ min: 1, max: 100 }),
  dice: fc.integer({ min: 1, max: 20 }),
  target: fc.integer({ min: 1, max: 10 }),
  modifier: fc.integer({ min: -10, max: 10 }),
  submit: fc.constantFrom('Enter', 'Tab'),
});

test('確率グラフは点の有無や塗り分けにかかわらず、矢印キー1回で隣の出目に移る', async ({ page, seed, checkpoint }) => {
  const [step, offset] = await fc.sample(fc.integer({ min: 2, max: 12 }), { seed, numRuns: 2 });
  await page.goto('/expect');
  const input = page.getByRole('textbox', { name: '計算式' });
  const chart = page.getByRole('img', { name: '確率分布', exact: true });
  const tip = page.locator('.ts-chart-tooltip');
  for (const sides of [6, 1000]) {
    const outcome = (roll: number) => (roll - offset) * step;
    await input.fill(`(1d${sides}-${offset})*${step}>=${outcome(3)}`);
    await input.press('Enter');
    await expect(page.getByText('範囲', { exact: true }).locator('..')).toContainText(
      `${outcome(1)} - ${outcome(sides)}`,
    );
    await chart.scrollIntoViewIfNeeded();
    for (const [key, roll] of [
      ['Home', 1],
      ['ArrowRight', 2],
      ['ArrowRight', 3],
      ['End', sides],
      ['ArrowLeft', sides - 1],
    ] as const) {
      await chart.press(key);
      await expect(tip.getByText(`出目 ${outcome(roll)}`, { exact: true })).toBeVisible();
    }
    await checkpoint(`1d${sides}のグラフ`);
  }
});

test('入力・ゲーム・端末の向きを変えても、保持した値と画面の計算が一致する', async ({
  page,
  activate,
  seed,
  checkpoint,
}) => {
  await page.goto('/expect');
  const panel = page.getByRole('tabpanel');
  const field = (name: string) => panel.getByRole('spinbutton', { name, exact: true });
  const stat = (name: string) => panel.getByText(name, { exact: true }).locator('..').locator('p').last();
  const saved = new Map<string, Record<string, number>>();
  for (const input of await fc.sample(lap, { seed, numRuns: 2 })) {
    for (const game of input.order) {
      await test.step(game, async () => {
        const tab = page.getByRole('tab', { name: game, exact: true });
        await activate(tab);
        await expect(tab).toHaveAttribute('aria-selected', 'true');
        await expect(panel).toHaveAccessibleName(game);
        for (const [name, value] of Object.entries(saved.get(game) ?? {})) {
          await expect(field(name)).toHaveValue(String(value));
        }

        const values: Record<string, number> = {};
        const edit = async (name: string, value: number) => {
          const control = field(name);
          await control.fill(value + '.8');
          await control.press(input.submit);
          await expect(control).toHaveValue(String(value));
          values[name] = value;
        };

        switch (game) {
          case 'クトゥルフ神話TRPG': {
            await edit('能動側の能力値', input.active);
            const active = Math.min(input.active * 5, 95);
            await expect(panel.getByText('能動側 ' + active + '%', { exact: true })).toBeVisible();
            await expect(panel.getByText('受動側 ' + (100 - active) + '%', { exact: true })).toBeVisible();
            break;
          }
          case '新クトゥルフ神話TRPG':
            await edit('技能値', input.skill);
            await expect(stat('成功率')).toHaveText(input.skill + '%');
            break;
          case 'エモクロアTRPG':
            await edit('ダイス数', input.dice);
            await edit('目標値', input.target);
            // 1と10の加点・減点が相殺し、目標値10でも10は失敗する。
            await expect(stat('平均成功数')).toHaveText(String((input.dice * Math.min(9, input.target)) / 10));
            break;
          case 'ダブルクロス3rd':
            await edit('ダイス数', 1);
            await edit('修正値', input.modifier);
            await edit('目標値', input.modifier + input.target);
            // 初回の1D10で届く目標では、振り足しがあっても達成率は変わらない。
            await expect(stat('達成率')).toHaveText((11 - input.target) * 10 + '%');
            break;
        }
        saved.set(game, values);
        await checkpoint(game);
      });
    }
    const { width, height } = page.viewportSize()!;
    await page.setViewportSize({ width: height, height: width });
    await checkpoint('縦横を切り替えた後');
  }
});
