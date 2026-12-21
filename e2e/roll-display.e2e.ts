import { expect, test } from './fixtures/app';

test.use({ viewport: { width: 320, height: 568 }, reducedMotion: 'no-preference' });

test('初めて開くときもモードを往復するときもパネルが横から入らず、本文が横にスクロールしない', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.addInitScript(() => {
    document.addEventListener('transitionrun', (event) => {
      if (
        ['transform', 'translate'].includes(event.propertyName) &&
        event.target instanceof Element &&
        event.target.matches('[role="tabpanel"]')
      ) {
        performance.mark('panel-motion');
      }
    });
  });
  await page.goto('/dice');
  await page.getByRole('tab', { name: 'アドバンスド' }).click();
  await expect(page.getByLabel('ダイスコマンド')).toBeVisible();
  await page.getByRole('tab', { name: 'シンプル' }).click();
  await expect(page.getByRole('button', { name: '振る', exact: true })).toBeVisible();
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  expect(await page.evaluate(() => performance.getEntriesByName('panel-motion').length)).toBe(0);
  expect(await page.locator('[data-page-scroll]').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
});

test('初期表示で320×568では「振る」、360×640では6種のクイック入力も画面に収まる', async ({ page }) => {
  await page.goto('/dice');
  const roll = page.getByRole('button', { name: '振る', exact: true });
  await expect.soft(roll).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 360, height: 640 });
  const presets = page.getByRole('button', { name: /^\d+D\d+$/ });
  await expect(presets).toHaveCount(6);
  for (const preset of await presets.all()) await expect(preset).toBeInViewport({ ratio: 1 });
});

test('面数一覧は本文より広く画面を使い、先頭の候補と末尾の手入力欄を同時に表示する', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 568 });
  await page.goto('/dice');
  const trigger = page.getByRole('button', { name: /ダイスの面数/ });
  await trigger.evaluate((button) => button.scrollIntoView({ block: 'center' }));
  await trigger.click();
  await expect(page.getByRole('button', { name: 'D2', exact: true })).toBeInViewport({ ratio: 1 });
  await expect(page.getByLabel('その他の面数')).toBeInViewport({ ratio: 1 });
});

for (const width of [320, 1366]) {
  test(`幅${width}pxで出目と履歴と操作欄の中心が揃い、振っても操作位置がずれない`, async ({ page }) => {
    await page.setViewportSize({ width, height: 840 });
    await page.goto('/dice');
    const submit = page.getByRole('button', { name: '振る', exact: true });
    const before = await submit.boundingBox();
    for (let i = 0; i < 4; i++) await submit.click();
    await page.getByRole('button', { name: '2D6', exact: true }).click();
    await expect(page.getByText(/^2D6 =>/)).toBeVisible();
    expect(await submit.boundingBox()).toEqual(before);
    for (const content of [
      page.getByRole('figure', { name: '出目と合計' }),
      page.getByText(/^2D6 =>/),
      page.getByText(/^1D6 =>/).first(),
      submit.locator('..'),
    ]) {
      const offset = await content.evaluate((element) => {
        const panel = element.closest('[role="tabpanel"]')!.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(element);
        const visible = range.getBoundingClientRect();
        return Math.abs(visible.left + visible.width / 2 - (panel.left + panel.width / 2));
      });
      expect(offset).toBeLessThanOrEqual(1);
    }
  });
}

test('シンプルに戻ると前の出目はすぐ読め、同じコマンドを振り直すと新しい出目が動く', async ({ page }) => {
  await page.goto('/dice');
  const roll = page.getByRole('button', { name: '2D6', exact: true });
  const result = page.getByText(/^2D6 =>/);
  const counter = await page.evaluateHandle(() => {
    const events = { popups: 0, hidden: false, duration: 0 };
    document.addEventListener('transitionrun', (event) => {
      if (
        event.propertyName === 'transform' &&
        event.target instanceof Element &&
        event.target.matches('figure[aria-label="出目と合計"] > :not(:last-child)')
      ) {
        events.popups++;
        const figure = event.target.parentElement!;
        events.hidden ||= [...figure.children].some((part) => getComputedStyle(part).opacity !== '1');
        for (const animation of figure.getAnimations({ subtree: true })) {
          events.duration = Math.max(events.duration, Number(animation.effect?.getComputedTiming().endTime ?? 0));
        }
      }
    });
    return events;
  });
  const popups = () => counter.evaluate((events) => events.popups);
  await roll.click();
  await expect.poll(popups).toBe(2);
  const motion = await counter.jsonValue();
  expect(motion.hidden).toBe(false);
  expect(motion.duration).toBeLessThanOrEqual(350);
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
      const main = document.querySelector('main')!;
      const events: string[] = [];
      main.addEventListener('animationstart', (event) => events.push(event.animationName));
      main.addEventListener('transitionrun', (event) => {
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

test('振り直すと本文を動かさず出力欄だけ先頭に戻り、長い式も欄内で折り返す', async ({ page }) => {
  await page.goto('/dice');
  await page.getByRole('tab', { name: 'アドバンスド' }).click();
  const quick = page.getByRole('button', { name: '1d6', exact: true });
  for (let i = 0; i < 12; i++) await quick.click();

  const output = page.getByRole('region', { name: '出力', exact: true });
  const input = page.getByLabel('ダイスコマンド');
  const position = () => input.evaluate((el) => el.getBoundingClientRect().top);
  // 入力欄のフォーカスでブラウザが本文をスクロールする前に、両方の欄を表示する。
  await output.evaluate((el) => {
    el.scrollIntoView({ block: 'start' });
    el.scrollTop = el.scrollHeight;
  });
  await expect(output).toBeInViewport({ ratio: 1 });
  await expect(input).toBeInViewport({ ratio: 1 });
  expect(await output.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await input.fill('2D1');
  const before = await position();
  await input.press('Enter');
  const latest = page.getByText('(2D1) ＞ 2[1,1] ＞ 2', { exact: true });
  await expect(latest).toBeVisible();
  expect.soft(await output.evaluate((el) => el.scrollTop)).toBe(0);
  await expect.soft(latest).toBeInViewport();
  expect(await position()).toBe(before);

  const long = Array(40).fill('1D1').join('+');
  await input.fill(long);
  await input.evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await expect(output).not.toBeInViewport();
  const scrolled = await position();
  await input.press('Enter');
  await expect(output).toContainText('＞ 40');
  expect(await position()).toBe(scrolled);
  expect(await output.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  const command = page.getByRole('button', { name: long, exact: true });
  expect((await command.boundingBox())!.width).toBeLessThan(320);
  await expect(output.getByText('DiceBot', { exact: true })).toHaveCount(14);
});
