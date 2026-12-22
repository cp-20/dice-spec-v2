import { expect, test } from './explore/fixtures';

test.use({
  viewport: { width: 375, height: 667 },
  reducedMotion: 'reduce',
  isMobile: true,
  hasTouch: true,
  actionTimeout: 12_000,
});

test.beforeEach(async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32 } });
});

test('標準フォントを2倍にしても主要機能のナビゲーションと操作が画面幅に収まる', async ({
  page,
  activate,
  checkpoint,
}) => {
  test.slow();
  await page.goto('/analyze-logs');
  await expect(page.locator('html')).toHaveCSS('font-size', '32px');
  const nav = page.getByRole('navigation', { name: '主要機能' });
  await expect(nav.getByRole('link')).toHaveCount(4);
  await checkpoint('拡大したログ解析');
  for (const path of ['/expect', '/ccfolia', '/dice']) {
    await activate(nav.locator('a[href="' + path + '"]'));
    await expect(nav.locator('[aria-current="page"]')).toHaveAttribute('href', path);
    await expect(page.locator('main h1')).toBeVisible();
    await checkpoint(path);
  }

  const count = page.getByLabel('ダイスの個数');
  await page.getByRole('button', { name: 'ダイスを1個増やす' }).evaluate((button: HTMLButtonElement) => {
    for (let i = 1; i < 100; i++) button.click();
  });
  await expect(count).toHaveText('100');
  const faces = page.getByRole('button', { name: /ダイスの面数/ });
  const plus = await page.getByRole('button', { name: 'ダイスを1個増やす' }).boundingBox();
  const trigger = await faces.boundingBox();
  expect.soft(plus!.x + plus!.width <= trigger!.x || plus!.y + plus!.height <= trigger!.y).toBe(true);
  await activate(faces);
  await expect(page.getByLabel('その他の面数')).toBeVisible();
  await checkpoint('面数の選択');
  await page.getByLabel('その他の面数').fill('1000');
  await activate(page.getByRole('button', { name: '決定' }));
  await expect(faces).toHaveText('D1000');
  expect.soft(await faces.evaluate((button) => button.scrollWidth - button.clientWidth)).toBeLessThanOrEqual(1);
  await activate(page.getByRole('tab', { name: 'アドバンスド' }));
  await expect(page.getByLabel('ダイスコマンド')).toBeVisible();
  await checkpoint('アドバンスド');
});

test('小画面で文字を2倍にしても、ダイアログの見出しが読め、操作は横に切れない', async ({
  page,
  activate,
  checkpoint,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/analyze-logs');
  const dialog = page.getByRole('dialog');
  const checkDialog = async (name: string) => {
    const title = dialog.getByRole('heading', { name, exact: true });
    const close = dialog.getByRole('button', { name: '閉じる', exact: true });
    await expect(title).toBeVisible();
    const clipped = await dialog.evaluate((container) =>
      Array.from(container.querySelectorAll('h2, div, form'))
        .filter(
          (node) =>
            node.scrollWidth > node.clientWidth + 1 ||
            (node.matches('h2') && node.scrollHeight > node.clientHeight + 1),
        )
        .map((node) => node.tagName + '.' + node.classList[0]),
    );
    expect.soft(clipped).toEqual([]);
    const submit = dialog.getByRole('button', { name: '送信' });
    await submit.scrollIntoViewIfNeeded();
    await expect.soft(submit).toBeInViewport({ ratio: 1 });
    await expect.soft(title).toBeInViewport({ ratio: 1 });
    await expect.soft(close).toBeInViewport({ ratio: 1 });
    await checkpoint(name);
    await activate(close);
  };
  const label = '他ゲームシステム対応をリクエスト';
  await activate(page.getByRole('combobox', { name: 'ゲームシステムを選択' }));
  await activate(page.getByRole('option', { name: label }));
  await checkDialog(label);
  await activate(page.getByRole('button', { name: 'フィードバック', exact: true }));
  await checkDialog('フィードバック');
});

test('文字を2倍にした縦・横画面でも、失敗通知を横に切らず、タッチで閉じられる', async ({
  page,
  context,
  baseURL,
  activate,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], {
    origin: new URL('/ccfolia', baseURL).origin,
  });
  await page.goto('/ccfolia');
  await page.evaluate(() => navigator.clipboard.writeText('{'));
  for (const viewport of [
    { width: 320, height: 568 },
    { width: 740, height: 360 },
  ]) {
    await page.setViewportSize(viewport);
    await activate(page.getByRole('button', { name: 'クリップボードから読み込む' }));
    const close = page.getByRole('button', { name: '通知を閉じる' });
    const toast = close.locator('..');
    await expect(toast).toContainText('クリップボードから読み込みに失敗しました');
    await expect(toast).toContainText('読み込みが許可されていません');
    expect.soft(await toast.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await expect(toast).toBeInViewport({ ratio: 1 });
    await expect(close).toHaveCSS('opacity', '1');
    await activate(close);
    await expect(toast).toBeHidden();
  }
});

test('幅320pxで文字を2倍にしても、駒の数値やパラメータを読み取れる幅が残る', async ({ page, activate, checkpoint }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/ccfolia');
  await activate(page.getByRole('button', { name: '新しいパラメータを追加' }));
  for (const name of ['ラベル', '現在値', '最大値', '値', 'チャットカラーの16進カラーコード']) {
    const fields = page.getByLabel(name, { exact: true });
    const widths = await fields.evaluateAll((elements) =>
      elements.map((el) => {
        const style = getComputedStyle(el);
        const insets = [style.paddingLeft, style.paddingRight, style.borderLeftWidth, style.borderRightWidth];
        const contentWidth = el.getBoundingClientRect().width - insets.reduce((sum, size) => sum + parseFloat(size), 0);
        return contentWidth / parseFloat(style.fontSize);
      }),
    );
    expect(widths.length).toBeGreaterThan(0);
    expect.soft(Math.min(...widths), name).toBeGreaterThanOrEqual(3);
  }
  await checkpoint('拡大した駒の入力');
});

test('文字を2倍にしても編集中の駒の名前と操作が読め、カードからはみ出さない', async ({
  page,
  firebaseUser,
  activate,
  checkpoint,
}) => {
  const name = '遠い町からやってきた探偵と小さな相棒';
  await firebaseUser.seedCharacters([{ id: 'wide', name }]);
  await page.goto('/ccfolia');
  const card = page.getByRole('article', { name });
  const edit = card.getByRole('button').first();
  await activate(edit);
  await expect(edit).toHaveAttribute('aria-pressed', 'true');
  for (const viewport of [
    { width: 320, height: 568 },
    { width: 375, height: 667 },
    { width: 740, height: 360 },
  ]) {
    await page.setViewportSize(viewport);
    await card.scrollIntoViewIfNeeded();
    await checkpoint('選択中の駒 ' + viewport.width);
    const title = card.getByTitle(name);
    expect
      .soft(await title.evaluate((el) => el.clientWidth / parseFloat(getComputedStyle(el).fontSize)))
      .toBeGreaterThanOrEqual(3);
    const copy = card.getByRole('button', { name: /^エクスポート/ });
    const label = await copy.locator('[aria-hidden="false"]').boundingBox();
    const frame = await copy.boundingBox();
    expect.soft(label!.y).toBeGreaterThanOrEqual(frame!.y - 1);
    expect.soft(label!.y + label!.height).toBeLessThanOrEqual(frame!.y + frame!.height + 1);
    expect.soft(await card.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  }
});

for (const [path, summary] of [
  ['/dice', 'ダイスの書き方と使い方'],
  ['/expect', 'ダイス・サイコロの期待値一覧'],
] as const) {
  test(summary + 'は小画面でも本文全体が横にずれず、最後の列まで読める', async ({ page, activate, checkpoint }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(path);
    await activate(page.getByText(summary, { exact: true }));
    const cell = page.getByRole('table').getByRole('cell').last();
    await cell.scrollIntoViewIfNeeded();
    await expect(cell).toBeInViewport();
    await checkpoint('説明表を開いた後');
  });
}

test('文字を2倍にした横向きの端末でも画面下部の点の説明が見切れない', async ({ page }) => {
  await page.setViewportSize({ width: 740, height: 360 });
  await page.goto('/expect');
  const input = page.getByRole('textbox', { name: '計算式' });
  await input.fill('2D6');
  await input.press('Enter');
  const chart = page.getByRole('img', { name: '確率分布', exact: true });
  const markers = chart.locator('circle');
  await expect(markers).toHaveCount(11);
  await markers.evaluateAll((points) => {
    const last = points.map((point) => point.getBoundingClientRect()).sort((a, b) => b.x - a.x)[0]!;
    const panel = points[0]!.closest('[data-page-scroll]')!;
    panel.scrollTop += last.bottom - panel.getBoundingClientRect().bottom + 16;
  });
  const point = await markers.evaluateAll((points) => {
    const last = points.map((point) => point.getBoundingClientRect()).sort((a, b) => b.x - a.x)[0]!;
    return { x: last.x + last.width / 2, y: last.y + last.height / 2 };
  });
  await page.touchscreen.tap(point.x, point.y);
  const tip = page.locator('.ts-chart-tooltip');
  await expect(tip).toContainText('出目 12');
  await expect(tip).toBeInViewport({ ratio: 1 });
});

test('文字を2倍に拡大しても各ゲームの入力欄がパネル内に収まり、互いに重ならない', async ({
  page,
  activate,
  checkpoint,
}) => {
  await page.goto('/expect');
  for (const viewport of [
    { width: 740, height: 360 },
    { width: 320, height: 568 },
    { width: 768, height: 1024 },
  ]) {
    await page.setViewportSize(viewport);
    for (const tab of await page.getByRole('tab').all()) {
      await activate(tab);
      const panel = page.getByRole('tabpanel');
      const bounds = await panel.evaluate((panel) => {
        const { left, right } = panel.getBoundingClientRect();
        const boxes = [...panel.querySelectorAll('input, [role=combobox]')].map((control) =>
          control.getBoundingClientRect(),
        );
        return (
          boxes.length > 0 &&
          boxes.every(
            (a, i) =>
              a.left >= left &&
              a.right <= right &&
              boxes
                .slice(0, i)
                .every((b) => b.right <= a.left || a.right <= b.left || b.bottom <= a.top || a.bottom <= b.top),
          )
        );
      });
      const label = viewport.width + 'px ' + (await tab.innerText());
      expect.soft(bounds, label).toBe(true);
      await checkpoint(label);
    }
  }
});

test('文字を2倍にしてもプロフィールの入力欄と契約管理を横スクロールせず使える', async ({
  page,
  firebaseUser,
  checkpoint,
}) => {
  await firebaseUser.setPlan('pro');
  await page.goto('/profile');
  const portal = page.getByRole('button', { name: /サブスクリプション管理/ });
  await expect(portal).toBeEnabled();
  for (const width of [320, 768]) {
    await page.setViewportSize({ width, height: 800 });
    await checkpoint(`プロフィール 幅${width}px`);
    const name = page.getByRole('textbox', { name: '表示名' });
    const section = page.getByRole('region', { name: 'アカウント情報' });
    const bounds = (await section.boundingBox())!;
    const field = (await name.boundingBox())!;
    expect.soft(field.x + field.width).toBeLessThanOrEqual(bounds.x + bounds.width);
    await portal.scrollIntoViewIfNeeded();
    await expect(portal).toBeInViewport({ ratio: 1 });
  }
});

for (const path of ['/', '/pricing', '/blogs', '/blogs/stats-for-trpg/1-introduction']) {
  test(path + ' の見出しやボタンは200%の文字でも横に溢れない', async ({ page, checkpoint }) => {
    await page.goto(path);
    await expect(page.locator('html')).toHaveCSS('font-size', '32px');
    await expect(page.locator('main h1')).toBeVisible();
    await checkpoint(path);
  });
}
