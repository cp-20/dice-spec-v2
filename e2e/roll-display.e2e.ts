import { expect, test } from './fixtures/app';

test.use({ viewport: { width: 320, height: 568 }, reducedMotion: 'no-preference' });

test('タブ切り替えの途中でも本文が横にスクロールしない', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/dice');
  const widths = await page.evaluateHandle(() => {
    const scroller = document.querySelector('[data-page-scroll]')!;
    const overflowing: number[] = [];
    document.addEventListener('transitionrun', (event) => {
      if (
        event.propertyName === 'transform' &&
        event.target instanceof Element &&
        event.target.matches('[role="tabpanel"]')
      ) {
        overflowing.push(scroller.scrollWidth - scroller.clientWidth);
      }
    });
    return overflowing;
  });
  await page.getByRole('tab', { name: 'アドバンスド' }).click();
  await expect(page.getByLabel('ダイスコマンド')).toBeVisible();
  await page.getByRole('tab', { name: 'シンプル' }).click();
  await expect.poll(() => widths.evaluate((values) => values.length)).toBeGreaterThanOrEqual(2);
  expect(await widths.jsonValue()).toEqual([0, 0]);
});

test('シンプルに戻ると前の出目はすぐ読め、同じコマンドを振り直すと新しい出目が動く', async ({ page }) => {
  await page.goto('/dice');
  const roll = page.getByRole('button', { name: '2D6', exact: true });
  const result = page.getByText(/^2D6 =>/);
  const counter = await page.evaluateHandle(() => {
    const events = { popups: 0 };
    document.addEventListener('transitionrun', (event) => {
      if (
        event.propertyName === 'transform' &&
        event.target instanceof Element &&
        event.target.matches('figure[aria-label="出目と合計"] > :not(:last-child)')
      )
        events.popups++;
    });
    return events;
  });
  const popups = () => counter.evaluate((events) => events.popups);
  await roll.click();
  await expect.poll(popups).toBe(2);
  const first = await result.innerText();
  await page.getByRole('tab', { name: 'アドバンスド' }).click();
  await expect(page.getByLabel('ダイスコマンド')).toBeVisible();
  await page.getByRole('tab', { name: 'シンプル' }).click();
  await expect(result).toHaveText(first);
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getTiming().iterations === 1)
        .map((animation) => animation.finished),
    ),
  );
  expect(await popups()).toBe(2);
  await roll.click();
  await expect(result).toHaveCount(2);
  await expect.poll(popups).toBe(4);
});

test('動きを減らす設定を切り替えただけでは、タブと表示済みの出目を再生しない', async ({ page }) => {
  await page.goto('/dice');
  const roll = page.getByRole('button', { name: '3D6', exact: true });
  const settle = () =>
    page.evaluate(async () => {
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      await Promise.all(
        document
          .getAnimations()
          .filter((a) => a.effect?.getTiming().iterations === 1)
          .map((a) => a.finished),
      );
    });
  await roll.click();
  await settle();
  for (const reducedRoll of [false, true]) {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    if (reducedRoll) await roll.click();
    await settle();
    const replayed = await page.evaluateHandle(() => {
      const events: string[] = [];
      document.addEventListener('animationstart', (event) => events.push(event.animationName));
      document.addEventListener('transitionrun', (event) => {
        if (['transform', 'translate', 'scale', 'opacity'].includes(event.propertyName))
          events.push(event.propertyName);
      });
      return events;
    });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await settle();
    expect.soft(await replayed.jsonValue()).toEqual([]);
  }
  await expect(page.getByText(/^3D6 =>/)).toHaveCount(2);
});

test('古い判定を読んだ後に振ると新しい結果が見え、長い式も出力欄の幅で折り返す', async ({ page }) => {
  await page.goto('/dice');
  await page.getByRole('tab', { name: 'アドバンスド' }).click();
  const quick = page.getByRole('button', { name: '1d6', exact: true });
  for (let i = 0; i < 12; i++) await quick.click();

  const output = page.getByText('出力', { exact: true }).locator('..');
  await output.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  expect(await output.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  const input = page.getByLabel('ダイスコマンド');
  await input.fill('2D1');
  await input.press('Enter');
  const latest = page.getByText('(2D1) ＞ 2[1,1] ＞ 2', { exact: true });
  await expect(latest).toBeVisible();
  expect.soft(await output.evaluate((el) => el.scrollTop)).toBe(0);
  await expect.soft(latest).toBeInViewport();

  const long = Array(40).fill('1D1').join('+');
  await input.fill(long);
  await input.press('Enter');
  await expect(output).toContainText('＞ 40');
  expect(await output.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  const command = page.getByRole('button', { name: long, exact: true });
  expect((await command.boundingBox())!.width).toBeLessThan(320);
  await expect(output.getByText('DiceBot', { exact: true })).toHaveCount(14);
});
