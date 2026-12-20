import * as fc from 'fast-check';

import { expect, test } from './fixtures';

const paths = ['/dice', '/expect', '/analyze-logs', '/ccfolia'] as const;

// 操作と入力はシードで再現し、実際の出目には範囲と合計の条件だけを課す。
test('主要機能を行き来しても、選択と結果が一致し、ページ内の操作が収まる', async ({
  page,
  seed,
  activate,
  chooseFiles,
  checkpoint,
}) => {
  const [tour] = await fc.sample(
    fc.record({
      order: fc.shuffledSubarray(paths, { minLength: paths.length }),
      dice: fc.constantFrom('1D6', '2D6', '3D6', '1D100', '2D10', '2D3'),
      target: fc.integer({ min: 1, max: 99 }),
      name: fc.constantFrom('冒険者🎲', '長い名前'.repeat(20), 'Storm'.repeat(15)),
      log: fc.constantFrom('new.html', 'new.json'),
    }),
    { seed, numRuns: 1 },
  );

  for (const [index, path] of tour.order.entries()) {
    await test.step(path, async () => {
      if (index === 0) await page.goto(path);
      else await activate(page.locator('nav:visible a[href="' + path + '"]'));
      await expect(page.locator('nav:visible [aria-current="page"]')).toHaveAttribute('href', path);
      await expect(page.locator('main h1')).toBeVisible();
      await expect(page.locator('[data-page-scroll]')).toHaveJSProperty('scrollTop', 0);

      if (path === '/dice') {
        const [count, faces] = tour.dice.split('D').map(Number);
        await activate(page.getByRole('button', { name: tour.dice, exact: true }));
        const output = page.getByText(/^\d+D\d+ => \d+\[[\d, ]+\] => \d+$/).first();
        await expect(output).toBeVisible();
        const result = (await output.innerText()).match(/\d+/g)!.map(Number);
        const rolls = result.slice(3, -1);
        expect(rolls.length).toBe(count);
        expect(rolls.every((v) => v >= 1 && v <= faces)).toBe(true);
        const sum = rolls.reduce((a, b) => a + b);
        expect(result).toEqual([count, faces, sum, ...rolls, sum]);
        await checkpoint('ロール結果');
        await activate(page.getByRole('tab', { name: 'アドバンスド' }));
        await expect(page.getByLabel('ダイスコマンド')).toBeVisible();
        await checkpoint('モード切替');
        await activate(page.getByRole('tab', { name: 'シンプル' }));
        await expect(output).toBeVisible();
      }

      if (path === '/expect') {
        await page.getByPlaceholder('計算式を入力してください').fill('1D100<=' + tour.target);
        await activate(page.getByRole('button', { name: '計算', exact: true }));
        const stat = (label: string) => page.getByText(label, { exact: true }).locator('..');
        await expect(stat('確率')).toContainText(tour.target + '%');
        await expect(stat('平均値')).toContainText('50.5');
        await expect(page.getByRole('img', { name: '確率分布', exact: true })).toBeVisible();
      }

      if (path === '/analyze-logs') {
        await chooseFiles(
          page.getByRole('button', { name: /クリックしてアップロード/ }),
          'src/features/log-analysis/ccfolia/fixtures/' + tour.log,
        );
        const count = page.getByText('ダイスを振った回数', { exact: true }).first().locator('..');
        await expect(count).toContainText('2回');
        await activate(page.getByRole('checkbox', { name: '[情報]' }));
        await expect(count).toContainText('1回');
        await checkpoint('タブ絞り込み');
        await activate(page.getByRole('button', { name: '選択したログを削除' }));
        await expect(page.getByRole('button', { name: '解析結果をシェア' })).toHaveCount(0);
      }

      if (path === '/ccfolia') {
        const name = page.getByLabel('名前', { exact: true });
        await name.fill(tour.name);
        const json = page.getByRole('textbox', { name: '出力結果' });
        await expect(json).toHaveValue(/"name":"[^"]+"/);
        expect(JSON.parse(await json.inputValue()).data.name).toBe(tour.name);
        await checkpoint('キャラクター編集');
        await name.clear();
      }
      await checkpoint(path);
    });
  }

  await page.goBack();
  await expect(page.locator('nav:visible [aria-current="page"]')).toHaveAttribute('href', tour.order.at(-2)!);
  await checkpoint('戻る');
  await page.goForward();
  await expect(page.locator('nav:visible [aria-current="page"]')).toHaveAttribute('href', tour.order.at(-1)!);
  await checkpoint('進む');
});
