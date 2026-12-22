import * as fc from 'fast-check';

import { expect, test } from './fixtures';

const operations = ['文章', 'イニシアティブ', 'ステータス追加', '削除', 'パラメータ追加'] as const;
const number = fc.constantFrom('0', '-2.5', '1e2', '0.125', '12', '');
const lap = fc.record({
  order: fc.shuffledSubarray(operations, { minLength: operations.length }),
  text: fc.constantFrom('探索者🎲', '"秘密"と\\記号', '魔法使い'.repeat(60)),
  initiative: number,
  current: number,
  max: number,
  remove: fc.nat(8),
});

test('駒の入力、行の追加と削除を繰り返しても、画面と出力の順序・数値・改行が一致する', async ({
  page,
  seed,
  activate,
  checkpoint,
}) => {
  await page.goto('/ccfolia');
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const labels = field('ラベル');
  const status = ['HP', 'MP', 'SAN'].map((label) => ({ label, value: 0, max: 0 }));
  const params: { label: string; value: string }[] = [];
  let memo = '';
  let commands = '';
  let initiative: number | undefined;
  const samples = await fc.sample(lap, { seed, numRuns: 2 });
  for (const [i, input] of samples.entries()) {
    for (const action of input.order) {
      await test.step(i + 1 + ' ' + action, async () => {
        if (action === '文章') {
          memo = input.text + '\n記録' + i;
          commands = '1d6\nCC<=60 ' + input.text;
          await field('メモ').fill(memo);
          await field('チャットパレット').fill(commands);
        } else if (action === 'イニシアティブ') {
          initiative = input.initiative === '' ? undefined : Number(input.initiative);
          await field('イニシアティブ').fill(input.initiative);
        } else if (action === 'ステータス追加') {
          await activate(button('新しいステータスを追加'));
          const label = '体力' + i;
          await labels.nth(status.length).fill(label);
          await field('現在値').last().fill(input.current);
          await field('最大値').last().fill(input.max);
          status.push({ label, value: Number(input.current), max: Number(input.max) });
        } else if (action === 'パラメータ追加') {
          await activate(button('新しいパラメータを追加'));
          const label = '技能' + i;
          await labels.last().fill(label);
          await field('値').last().fill(input.text);
          params.push({ label, value: input.text });
        } else {
          const index = input.remove % status.length;
          await activate(button(status[index]!.label + 'のステータスを削除'));
          status.splice(index, 1);
        }
        const rows = [...status, ...params];
        await expect(labels).toHaveCount(rows.length);
        await Promise.all(rows.map(({ label }, index) => expect(labels.nth(index)).toHaveValue(label)));
        const expected = {
          name: '',
          memo,
          commands,
          status,
          params,
          color: '#888888',
          externalUrl: '',
          ...(initiative === undefined ? {} : { initiative }),
        };
        await expect
          .poll(async () => JSON.parse(await field('出力結果').inputValue()))
          .toEqual({ kind: 'character', data: expected });
        await checkpoint(action);
      });
    }
  }
});
