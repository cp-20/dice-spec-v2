import * as fc from 'fast-check';

import log from '../../src/features/log-analysis/ccfolia/fixtures/new.json' with { type: 'json' };
import { expect, test } from './fixtures';

const tabs = ['[メイン]', '[情報]'] as const;
const operations = ['すべて', ...tabs, 'キャラ', 'ログ追加'] as const;

// 2人が別のタブで振った実例を使う。片方は20で成功、もう片方は60で失敗。
test('ログ追加、全解除、タブとキャラの選択後も対象者・回数・平均・成功率が一致する', async ({
  page,
  seed,
  activate,
  chooseFiles,
  checkpoint,
}) => {
  const input = fc.record({
    order: fc.shuffledSubarray(operations, { minLength: operations.length }),
    first: fc.integer({ min: 1, max: 5 }),
    second: fc.integer({ min: 1, max: 5 }),
    person: fc.integer({ min: 0, max: 1 }),
  });
  const samples = await fc.sample(input, { seed, numRuns: 3 });
  const rolls = [0, 0];
  const enabled = [true, true];
  let person: number | null = null;
  const checkbox = (name: string) => page.getByRole('checkbox', { name, exact: true });
  const character = page.getByRole('combobox', { name: 'キャラを選択' });
  const share = page.getByRole('button', { name: '解析結果をシェア' });
  const stat = (label: string) => page.getByText(label, { exact: true }).first().locator('..');

  await page.goto('/analyze-logs');
  for (const [i, sample] of samples.entries()) {
    for (const action of i ? sample.order : (['ログ追加'] as const)) {
      await test.step(i + 1 + ' ' + action, async () => {
        if (action === 'ログ追加') {
          const messages = log.messages.flatMap((message, index) =>
            Array.from({ length: index ? sample.second : sample.first }, () => ({
              ...message,
              createdAt: message.createdAt + ++rolls[index],
            })),
          );
          const name = 'セッション' + i + '.json';
          const trigger = page.getByRole('button', { name: i ? 'ログを追加' : /クリックしてアップロード/ });
          await chooseFiles(trigger, {
            name,
            mimeType: 'application/json',
            buffer: Buffer.from(JSON.stringify({ messages })),
          });
          await expect(page.getByText(name, { exact: true })).toBeVisible();
        } else if (action === 'キャラ' && enabled.some(Boolean)) {
          person = enabled[sample.person] ? sample.person : 1 - sample.person;
          await activate(character);
          await activate(page.getByRole('option', { name: log.messages[person].name, exact: true }));
        } else if (action === 'すべて' || action === 'キャラ') {
          await activate(checkbox('すべて'));
          enabled.fill(!enabled.every(Boolean));
        } else {
          await activate(checkbox(action));
          const index = tabs.indexOf(action);
          enabled[index] = !enabled[index];
        }
        if (person !== null && !enabled[person]) person = null;
        const [success, failure] = rolls.map((n, j) => (enabled[j] && (person === null || person === j) ? n : 0));
        const count = success + failure;
        await expect(checkbox('すべて')).toBeChecked({ checked: enabled.every(Boolean) });
        for (const [j, tab] of tabs.entries()) await expect(checkbox(tab)).toBeChecked({ checked: enabled[j] });
        await expect(character).toBeEnabled({ enabled: count > 0 });
        if (count) {
          await expect(share).toBeEnabled();
          await expect(character).toContainText(person === null ? '[ALL]' : log.messages[person].name);
          await expect(stat('ダイスを振った回数')).toHaveText('ダイスを振った回数' + count + '回');
          const average = Math.round(((20 * success + 60 * failure) * 100) / count) / 100;
          await expect(stat('平均')).toHaveText('平均' + average);
          await expect(stat('成功率')).toHaveText('成功率' + Math.round((10000 * success) / count) / 100 + '%');
        } else {
          await expect(share).toHaveCount(0);
          await expect(stat('ダイスを振った回数')).toHaveCount(0);
          await expect(page.getByText('解析するタブを1つ以上選択してください。')).toBeVisible();
        }
        await checkpoint(action);
      });
    }
  }
  await activate(page.getByRole('button', { name: '選択したログを削除' }));
  await expect(share).toHaveCount(0);
  await expect(checkbox('すべて')).toHaveCount(0);
  await checkpoint('全消去');
});
