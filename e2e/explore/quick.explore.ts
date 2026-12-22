import * as fc from 'fast-check';

import { expect, test } from './fixtures';

const actions = ['星', 'クイック', '手入力', '失敗', '開き直し'] as const;

test('クイック入力の保存順と表示順、ロール件数、編集中の式が操作に対応する', async ({
  page,
  seed,
  activate,
  checkpoint,
}) => {
  const samples = await fc.sample(
    fc.record({
      order: fc.shuffledSubarray(actions, { minLength: actions.length }),
      index: fc.integer({ min: 0, max: 8 }),
      invalid: fc.constantFrom('2D6+', 'C(1/0)', 'x0 1D6'),
    }),
    { seed, numRuns: 3 },
  );
  await page.addInitScript(() => {
    const items = Array.from({ length: 9 }, (_, i) => ({ command: i + 1 + 'D1', isFavorite: i < 2 }));
    localStorage.setItem('quick-input-items', JSON.stringify(items));
  });
  await page.goto('/dice');
  const advanced = page.getByRole('tab', { name: 'アドバンスド' });
  const input = page.getByLabel('ダイスコマンド');
  const group = page.getByRole('group', { name: 'クイック入力' });
  const stars = group.getByRole('button', { name: /をお気に入り/ });
  const buttons = group.getByRole('button', { name: /^\dD1$/ });
  const output = page.getByText(/^\(\dD1\) ＞/);
  const saved = (): Promise<{ command: string; isFavorite: boolean }[]> =>
    page.evaluate(() => JSON.parse(localStorage.getItem('quick-input-items')!));

  const open = async () => {
    await activate(advanced);
    await expect(buttons).toHaveCount(9);
    await expect(buttons.first()).toBeEnabled();
  };
  await open();
  let draft = '未実行の式';
  let count = 0;
  await input.fill(draft);
  for (const { order, index, invalid } of samples) {
    for (const action of order) {
      await test.step(action, async () => {
        const previous = await saved();
        const positions = await buttons.allTextContents();
        const command = positions[index]!;
        if (action === '星') {
          await activate(stars.nth(index));
          const wasFavorite = previous.find((item) => item.command === command)!.isFavorite;
          expect((await saved()).find((item) => item.command === command)?.isFavorite).toBe(!wasFavorite);
        } else if (action === '開き直し') {
          await activate(page.getByRole('tab', { name: 'シンプル' }));
          await open();
          expect(await saved()).toEqual(previous);
        } else if (action === '失敗') {
          draft = invalid;
          await input.fill(draft);
          await input.press('Enter');
          await expect(input).toHaveAttribute('aria-invalid', 'true');
          await expect(page.getByRole('button', { name: '通知を閉じる' })).toHaveCount(0);
          expect(await saved()).toEqual(previous);
        } else {
          if (action === 'クイック') await activate(buttons.nth(index));
          else {
            await input.fill(command);
            await input.press('Enter');
            draft = '';
          }
          count++;
          await expect(output.first()).toContainText('(' + command + ') ＞');
          if (!previous.find((item) => item.command === command)!.isFavorite) {
            expect((await saved()).find((item) => !item.isFavorite)?.command).toBe(command);
          }
        }
        const storage = await saved();
        const refresh = action === '手入力' || action === '開き直し';
        await expect(buttons).toHaveText(refresh ? storage.map((item) => item.command) : positions);
        await expect(output).toHaveCount(count);
        await expect(input).toHaveValue(draft);
        await checkpoint(action);
      });
    }
  }
});
