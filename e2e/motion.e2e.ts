import { expect, test } from './explore/fixtures';

test.use({ reducedMotion: 'reduce', viewport: { width: 740, height: 360 } });

test('選択肢は開いた位置で操作でき、リクエスト画面の背景と入力欄は同時に現れる', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/analyze-logs');
  // 最初に押せる位置と表示が落ち着いた位置を比べる。動きの途中でクリック先がずれてはいけない。
  const opened = await page.evaluateHandle(() => {
    const positions = new Map<Element, DOMRect>();
    document.addEventListener('focusin', ({ target }) => {
      if (!(target instanceof HTMLElement)) return;
      const panel = target.closest('[role="listbox"], [role="dialog"]');
      if (panel && !positions.has(panel)) {
        requestAnimationFrame(() => positions.set(panel, panel.getBoundingClientRect()));
      }
    });
    return positions;
  });
  const trigger = page.getByRole('combobox', { name: 'ゲームシステムを選択' });
  await trigger.click();
  const options = page.getByRole('listbox');
  await expect(options).toBeVisible();
  await expect.poll(() => opened.evaluate((positions) => positions.size)).toBe(1);
  const movement = await options.evaluate(async (panel, positions) => {
    const start = positions.get(panel)!;
    await Promise.all(panel.getAnimations().map((a) => a.finished));
    const end = panel.getBoundingClientRect();
    return Math.hypot(start.left - end.left, start.top - end.top);
  }, opened);
  expect.soft(movement).toBeLessThan(1);

  const fades = await page.evaluateHandle(() => {
    const seen = new Set<Element>();
    document.addEventListener('transitionrun', ({ target, propertyName }) => {
      if (propertyName === 'opacity' && target instanceof Element) seen.add(target);
    });
    return seen;
  });
  await page.getByRole('option', { name: '他ゲームシステム対応をリクエスト' }).click();
  const dialog = page.getByRole('dialog', { name: '他ゲームシステム対応をリクエスト' });
  await expect(dialog.getByRole('textbox', { name: 'ゲームシステム名' })).toBeFocused();
  await expect
    .poll(() =>
      dialog.evaluate(
        (panel, seen) => ({
          dialog: seen.has(panel),
          backdrop: seen.has(panel.previousElementSibling!),
        }),
        fades,
      ),
    )
    .toEqual({ dialog: true, backdrop: true });
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
});

test('本文と記事はスクロールバーの有無が変わっても横にずれない', async ({ page }) => {
  for (const route of ['/dice', '/blogs']) {
    await page.goto(route);
    const target = page.locator(route === '/dice' ? '[data-page-scroll]' : 'html');
    await expect.soft(target).toHaveCSS('scrollbar-gutter', /stable/);
  }
});

test('端末の動きを有効にしても表示中のアップロードやコピーのボタンは動き直さない', async ({ page }) => {
  for (const [path, label] of [
    ['/analyze-logs', /クリックしてアップロード/],
    ['/ccfolia', /クリップボードから読み込む/],
  ] as const) {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(path);
    const control = page.getByRole('button', { name: label });
    await expect(control).toBeVisible();
    const spinning = await control.evaluate(
      (button) =>
        button.getAnimations({ subtree: true }).filter((a) => a.effect?.getTiming().iterations === Infinity).length,
    );
    expect.soft(spinning, `${path} の待機中のボタン`).toBe(0);
    const events = await control.evaluateHandle((button: HTMLElement) => {
      const changes: string[] = [];
      button.addEventListener('animationstart', (e) => changes.push(e.animationName));
      button.addEventListener('transitionrun', (e) => changes.push(e.propertyName));
      return changes;
    });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await control.evaluate(async (el) => {
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      await Promise.all(
        el
          .getAnimations({ subtree: true })
          .filter((animation) => animation.effect?.getTiming().iterations === 1)
          .map((animation) => animation.finished),
      );
    });
    expect.soft(await events.jsonValue(), path).toEqual([]);
  }
});

test('動きを減らす設定では出目と合計をすぐに表示し、画面移動や集計でも移動・拡縮しない', async ({
  page,
  checkpoint,
}) => {
  await page.goto('/dice');
  await page.getByRole('button', { name: '3D6', exact: true }).click();
  const output = page.getByText(/^3D6 =>/);
  await expect(output).toBeVisible();
  const visuals = page.getByRole('figure', { name: '出目と合計' }).locator(':scope > *');
  await expect(visuals).toHaveCount(4);
  expect
    .soft(await visuals.evaluateAll((els) => els.map((el) => getComputedStyle(el).opacity)))
    .toEqual(['1', '1', '1', '1']);
  await checkpoint('出目と合計');

  await page.getByRole('tab', { name: 'アドバンスド' }).click();
  await expect(page.getByLabel('ダイスコマンド')).toBeVisible();
  await checkpoint('タブ切替');

  await page.getByRole('link', { name: 'ログ解析', exact: true }).first().click();
  await page.locator('#log-file-uploader').setInputFiles('src/features/log-analysis/ccfolia/fixtures/new.json');
  await expect(page.getByText('ダイスを振った回数').first().locator('..')).toContainText('2回');
  await page.getByRole('checkbox', { name: '[情報]' }).click();
  await expect(page.getByText('ダイスを振った回数').first().locator('..')).toContainText('1回');
  await checkpoint('ログの絞り込み');
});

test('フィードバックは本文欄が2行分から伸縮し、長文でも送信と閉じる操作に届く', async ({ page, checkpoint }) => {
  await page.goto('/dice');
  const feedback = page.getByRole('button', { name: 'フィードバック' });
  await feedback.click();
  const dialog = page.getByRole('dialog', { name: 'フィードバック' });
  await expect(dialog).toHaveAccessibleDescription(/改善.*バグ.*この機能が欲しい/);
  const body = dialog.getByLabel('フィードバック', { exact: true });
  const name = dialog.getByLabel('名前 (任意)');
  const send = dialog.getByRole('button', { name: '送信' });
  await expect(body).toBeFocused();
  const height = () => body.evaluate((field) => field.clientHeight);
  const initialHeight = await height();
  await body.fill('出目の表示が\n見やすいです');
  expect(await height()).toBe(initialHeight);
  await body.fill('出目の表示が\n見やすいです。\n次は履歴も見たいです。');
  expect(await height()).toBeGreaterThan(initialHeight);
  await body.fill('出目の表示が見やすいです');
  expect(await height()).toBe(initialHeight);
  await expect(send).toBeEnabled();
  await body.press('Tab');
  await expect(name).toBeFocused();
  await name.press('Tab');
  await expect(send).toBeFocused();
  const input = (await name.boundingBox())!;
  const button = (await send.boundingBox())!;
  expect(input.x + input.width).toBeLessThanOrEqual(button.x);
  expect(input.y).toBeLessThan(button.y + button.height);
  expect(button.y).toBeLessThan(input.y + input.height);
  await checkpoint('短文');
  await body.fill('動作確認のための入力です。\n'.repeat(24));
  await checkpoint('長文');
  await send.scrollIntoViewIfNeeded();
  await expect.soft(send).toBeInViewport({ ratio: 1 });
  await expect.soft(dialog.getByRole('heading', { name: 'フィードバック' })).toBeInViewport({ ratio: 1 });
  const close = dialog.getByRole('button', { name: '閉じる', exact: true });
  await expect.soft(close).toBeInViewport({ ratio: 1 });
  await close.click();
  await expect(dialog).toHaveCount(0);
  await expect(feedback).toBeFocused();
});
