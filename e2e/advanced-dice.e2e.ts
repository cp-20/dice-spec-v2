import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures/app';

const openAdvanced = async (page: Page) => {
  await page.goto('/dice');
  await page.waitForFunction(() => window.__NEXT_HYDRATED === true);
  await page.getByRole('tab', { name: 'アドバンスド' }).click();
  await expect(page.getByRole('button', { name: 'DiceBot', exact: true })).toHaveAttribute('aria-busy', 'false');
};

const selectSystem = async (page: Page, current: string, next: string) => {
  await page.getByRole('button', { name: current, exact: true }).click();
  await page.getByPlaceholder('ゲームシステムを検索').fill(next);
  await page.getByRole('option', { name: next, exact: true }).click();
};

test('モードの切り替えで下書きを維持して形式を再検査し、実行エラーは消す。ページを離れると下書きも消える', async ({
  page,
}) => {
  await openAdvanced(page);
  const input = page.getByRole('textbox', { name: 'ダイスコマンド' });
  const advanced = page.getByRole('tab', { name: 'アドバンスド' });
  const reopen = async (command: string) => {
    await page.getByRole('tab', { name: 'シンプル' }).click();
    await expect(input).toBeHidden();
    await advanced.click();
    await expect(input).toHaveValue(command);
    await expect(page.getByRole('button', { name: 'DiceBot', exact: true })).toHaveAttribute('aria-busy', 'false');
  };
  await input.fill('1D6+2D6');
  await reopen('1D6+2D6');
  await input.press('Enter');
  await expect(input).toHaveValue('');
  await reopen('');

  await input.fill('2D6+');
  await input.press('Enter');
  const failure = page.getByText(/式を判定できませんでした/);
  await expect(failure).toBeVisible();
  await reopen('2D6+');
  await expect(failure).toBeHidden();
  await expect(input).toHaveAttribute('aria-invalid', 'false');

  await input.fill('CC<=60');
  await reopen('CC<=60');
  await expect(page.getByText('コマンドの形式が不正です')).toBeVisible();
  await expect(page.getByRole('button', { name: 'ダイスを振る' })).toBeDisabled();

  const nav = page.getByRole('navigation', { name: /^(主要機能|全機能)$/ });
  await nav.locator('a[href="/expect"]').click();
  await expect(page).toHaveURL(/\/expect$/);
  await nav.locator('a[href="/dice"]').click();
  await advanced.click();
  await expect(input).toHaveValue('');
});

test('システムを切り替えるとコマンドを維持し、実行エラーだけを消して形式を再検査する', async ({ page }) => {
  await openAdvanced(page);
  const input = page.getByRole('textbox', { name: 'ダイスコマンド' });
  const failure = page.getByText(/式を判定できませんでした/);
  const cthulhu = '新クトゥルフ神話TRPG';
  await input.fill('2D6+');
  await input.press('Enter');
  await expect(failure).toBeVisible();
  for (const [previous, next] of [
    ['DiceBot', cthulhu],
    [cthulhu, 'DiceBot'],
  ]) {
    await selectSystem(page, previous, next);
    await expect(page.getByRole('button', { name: next, exact: true })).toHaveAttribute('aria-busy', 'false');
    await expect(input).toHaveValue('2D6+');
    await expect(failure).toBeHidden();
  }
  await input.fill('CC<=60');
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  await selectSystem(page, 'DiceBot', cthulhu);
  await expect(input).toHaveValue('CC<=60');
  await expect(input).toHaveAttribute('aria-invalid', 'false');
});

test('システム・入力検証・判定表示・お気に入りを維持し、オフラインで再ロールできる', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    if (!localStorage.getItem('game-system-list')) {
      localStorage.setItem(
        'game-system-list',
        JSON.stringify([
          { id: 'MissingSystem', name: '保存済みシステム', sort_key: '' },
          { id: 'Cthulhu7th', name: '旧名称', sort_key: '' },
        ]),
      );
    }
  });
  await openAdvanced(page);
  await page.getByRole('button', { name: 'DiceBot', exact: true }).click();
  await expect(page.getByRole('option', { name: /保存済みシステム/ })).toHaveAttribute('aria-disabled', 'true');
  await page.getByRole('option', { name: '新クトゥルフ神話TRPG', exact: true }).click();
  await expect(page.getByRole('button', { name: '新クトゥルフ神話TRPG', exact: true })).toHaveAttribute(
    'aria-busy',
    'false',
  );

  const input = page.getByPlaceholder('コマンドを入力してください');
  const roll = page.getByRole('button', { name: 'ダイスを振る', exact: true });
  await input.fill('invalid');
  await expect(roll).toBeDisabled();
  await expect(page.getByText('コマンドの形式が不正です', { exact: true })).toBeVisible();
  await input.fill('CC<=60');
  await roll.click();
  await expect(input).toHaveValue('');
  const cthulhuResults = page.getByText(/^\(1D100<=60\).*＞/);
  await expect(cthulhuResults).toHaveCount(1);
  await expect(page.getByText('Cthulhu7th', { exact: true })).toBeVisible();
  await page
    .getByRole('button', { name: 'CC<=60', exact: true })
    .locator('..')
    .getByRole('button', { name: /をお気に入りに登録$/ })
    .click();

  await selectSystem(page, '新クトゥルフ神話TRPG', 'DiceBot');
  await expect(page.getByRole('button', { name: 'DiceBot', exact: true })).toHaveAttribute('aria-busy', 'false');
  await input.fill('CC<=60');
  await expect(roll).toBeDisabled();
  await expect(page.getByRole('button', { name: 'CC<=60', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'CC<=60をお気に入りから削除' }).click();
  await page.getByRole('button', { name: 'CC<=60をお気に入りに登録' }).click();
  await expect(cthulhuResults).toHaveCount(1);
  await input.fill('1D6>=1');
  await roll.click();
  await expect(page.getByText(/^\(1D6>=1\).*＞/)).toHaveClass(/text-blue-500/);
  await input.fill('1D6>=7');
  await roll.click();
  await expect(page.getByText(/^\(1D6>=7\).*＞/)).toHaveClass(/text-red-600/);

  await page.context().setOffline(true);
  await selectSystem(page, 'DiceBot', '新クトゥルフ神話TRPG');
  await page.getByRole('button', { name: 'CC<=60', exact: true }).click();
  await expect(cthulhuResults).toHaveCount(2);
  await page.getByRole('tab', { name: 'シンプル', exact: true }).click();
  await page.getByRole('tab', { name: 'アドバンスド' }).click();
  await expect(page.getByRole('button', { name: '新クトゥルフ神話TRPG', exact: true })).toHaveAttribute(
    'aria-busy',
    'false',
  );
  await expect(cthulhuResults).toHaveCount(2);
  await page.context().setOffline(false);

  await page.reload();
  await page.getByRole('tab', { name: 'アドバンスド' }).click();
  await expect(
    page
      .getByRole('button', { name: 'CC<=60', exact: true })
      .locator('..')
      .getByRole('button', { name: /をお気に入りから削除$/ }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'DiceBot', exact: true }).click();
  await expect(page.getByRole('option').first()).toHaveText('新クトゥルフ神話TRPG');
  await expect(page.getByRole('option', { name: /保存済みシステム/ })).toHaveAttribute('aria-disabled', 'true');
});

test('キーボードだけでゲームシステムを検索・選択し、閉じた後は選択ボタンに戻る', async ({ page }) => {
  await openAdvanced(page);
  const trigger = page.getByRole('button', { name: 'DiceBot', exact: true });
  await trigger.press('Enter');
  const search = page.getByPlaceholder('ゲームシステムを検索');
  await expect(search).toBeFocused();
  await search.fill('クトゥルフ神話TRPG');
  const matches = page.getByRole('option');
  await expect(matches.first()).toHaveAttribute('aria-selected', 'true');
  await search.press('ArrowDown');
  await expect(matches.nth(1)).toHaveAttribute('aria-selected', 'true');
  await search.press('ArrowUp');
  await expect(matches.first()).toHaveAttribute('aria-selected', 'true');
  await search.fill('新クトゥルフ神話TRPG');
  await search.press('Enter');
  await expect(search).toBeHidden();
  const selected = page.getByRole('button', { name: '新クトゥルフ神話TRPG', exact: true });
  await expect(selected).toHaveAttribute('aria-busy', 'false');
  await expect(selected).toBeFocused();
  await selected.press('Enter');
  await search.fill('DiceBot');
  await search.press('Escape');
  await expect(selected).toBeFocused();
});

test('手入力の失敗理由は入力の下にだけ出し、クイック入力の失敗だけを通知する', async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem('quick-input-items', JSON.stringify([{ command: 'C(1/0)', isFavorite: true }])),
  );
  await openAdvanced(page);
  const input = page.getByLabel('ダイスコマンド');
  const message = 'ゼロ除算が発生したため計算できませんでした';
  await input.fill('C(1/0)');
  await input.press('Enter');
  await expect(input).toHaveAccessibleDescription(message);
  await expect(input).toHaveValue('C(1/0)');
  const close = page.getByRole('button', { name: '通知を閉じる' });
  await expect(close).toHaveCount(0);
  await input.fill('1D6+2D6');
  await page.getByRole('button', { name: 'C(1/0)', exact: true }).click();
  await expect(close.locator('..')).toContainText(message);
  await expect(input).toHaveValue('1D6+2D6');
  await expect(input).toHaveAttribute('aria-invalid', 'false');
  await expect(page.locator('#command-error')).toHaveCount(0);
});

test.describe('クイック入力の連続タップ', () => {
  test.use({ viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true });

  const tapAtCenter = async (button: Locator) => {
    await button.scrollIntoViewIfNeeded();
    const { x, y, width, height } = (await button.boundingBox())!;
    return () => button.page().touchscreen.tap(x + width / 2, y + height / 2);
  };

  test('横スクロール後も同じ位置で同じダイスを振り、保存順は即時に、画面は手入力の成功時に更新する', async ({
    page,
  }) => {
    await page.addInitScript(() =>
      localStorage.setItem(
        'quick-input-items',
        JSON.stringify([1, 4, 5, 6, 7, 8, 9, 2].map((n) => ({ command: n + 'D1', isFavorite: false }))),
      ),
    );
    await openAdvanced(page);
    const quick = page.getByRole('button', { name: '2D1', exact: true });
    const press = await tapAtCenter(quick);
    const group = page.getByRole('group', { name: 'クイック入力' });
    const scroll = () => group.evaluate((list) => list.scrollLeft);
    const position = await scroll();
    expect(position).toBeGreaterThan(0);
    await press();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('quick-input-items')!)[0].command)).toBe('2D1');
    for (let i = 1; i < 5; i++) await press();
    await expect(page.getByText('(2D1) ＞ 2[1,1] ＞ 2', { exact: true })).toHaveCount(5);
    expect(await scroll()).toBe(position);
    const stars = page.getByRole('button', { name: /をお気に入り/ });
    await expect(stars.first()).toHaveAccessibleName('1D1をお気に入りに登録');
    await page.getByLabel('ダイスコマンド').fill('3D1');
    await page.getByLabel('ダイスコマンド').press('Enter');
    await expect(stars.first()).toHaveAccessibleName('3D1をお気に入りに登録');
    await expect(stars.nth(1)).toHaveAccessibleName('2D1をお気に入りに登録');
  });

  test('星を同じ位置で続けて押すと、同じコマンドだけを更新し、手入力のロールか開き直しで並べ替える', async ({
    page,
  }) => {
    await openAdvanced(page);
    const stars = page.getByRole('button', { name: /をお気に入り/ });
    const press = await tapAtCenter(stars.first());
    await press();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('quick-input-items')!))).toEqual([
      { command: '1d100', isFavorite: true },
      { command: '1d6', isFavorite: false },
    ]);
    await expect(stars.first()).toHaveAccessibleName('1d6をお気に入りに登録');
    await press();
    await expect(stars.first()).toHaveAccessibleName('1d6をお気に入りから削除');
    await expect(stars.last()).toHaveAccessibleName('1d100をお気に入りから削除');
    await press();
    await page.getByLabel('ダイスコマンド').fill('2D6+');
    await page.getByRole('button', { name: 'ダイスを振る' }).click();
    await expect(page.getByText(/式を判定できませんでした/)).toBeVisible();
    await expect(stars.first()).toHaveAccessibleName('1d6をお気に入りに登録');
    await page.getByRole('button', { name: '1d100', exact: true }).click();
    await expect(stars.first()).toHaveAccessibleName('1d6をお気に入りに登録');
    await page.getByLabel('ダイスコマンド').fill('1d100');
    await page.getByLabel('ダイスコマンド').press('Enter');
    await expect(stars.first()).toHaveAccessibleName('1d100をお気に入りから削除');
    await stars.last().click();
    await expect(stars.last()).toHaveAccessibleName('1d6をお気に入りから削除');
    await page.getByRole('tab', { name: 'シンプル' }).click();
    await page.getByRole('tab', { name: 'アドバンスド' }).click();
    await expect(stars.first()).toHaveAccessibleName('1d6をお気に入りから削除');
  });
});

test.describe('チャンク通信の制御', () => {
  // Service Worker経由の通信はpage.routeで遮断できない。
  test.use({ serviceWorkers: 'block' });

  test('認証チャンクがオフラインで失敗してもダイス操作を維持し、再読み込みで復旧する', async ({ page }) => {
    test.setTimeout(60_000);
    const authChunk = Promise.withResolvers<string>();
    const disconnect = Promise.withResolvers<void>();
    let offline = false;
    await page.route('**/_next/static/chunks/**', async (route) => {
      if (offline) {
        await route.continue();
        return;
      }
      const response = await route.fetch();
      // 本番ビルドではファイル名がハッシュになるため、export名で認証チャンクを特定する。
      if (/export\s*\{[^}]*\bFirebaseAuthWidget\b[^}]*\}/.test(await response.text())) {
        authChunk.resolve(route.request().url());
        await disconnect.promise;
        await route.abort('internetdisconnected');
      } else {
        await route.fulfill({ response });
      }
    });
    await openAdvanced(page);
    const input = page.getByPlaceholder('コマンドを入力してください');
    await input.fill('1D6');
    await page.getByRole('button', { name: 'ダイスを振る', exact: true }).click();
    const results = page.getByText(/^\(1D6\).*＞/);
    await expect(results).toHaveCount(1);

    const authChunkUrl = await authChunk.promise;
    offline = true;
    await page.context().setOffline(true);
    disconnect.resolve();
    const reload = page.getByRole('banner').getByRole('button', { name: '再読み込み', exact: true });
    await expect(reload).toBeVisible();
    await page.unrouteAll({ behavior: 'wait' });
    await page.getByRole('button', { name: '1D6', exact: true }).click();
    await expect(results).toHaveCount(2);
    await page.getByRole('tab', { name: 'シンプル', exact: true }).click();
    await page.getByRole('tab', { name: 'アドバンスド', exact: true }).click();
    await expect(results).toHaveCount(2);

    await page.context().setOffline(false);
    const [response] = await Promise.all([page.waitForResponse(authChunkUrl), reload.click()]);
    expect(response.ok()).toBe(true);
    await expect(reload).toHaveCount(0);
    await page.getByRole('tab', { name: 'アドバンスド', exact: true }).click();
    await expect(page.getByRole('button', { name: 'DiceBot', exact: true })).toHaveAttribute('aria-busy', 'false');
  });

  test('切り替え中は名称・スケルトン・表示領域を保ち、コマンドを消さず読み込みを再試行できる', async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openAdvanced(page);
    const input = page.getByPlaceholder('コマンドを入力してください');
    const inputTop = await input.evaluate((element) => (element as HTMLElement).offsetTop);
    const help = page.getByText(/の使い方$/, { exact: false }).locator('..');
    const helpHeight = await help.evaluate((element) => element.clientHeight);
    const gate = Promise.withResolvers<void>();
    await page.route('**/_next/static/chunks/**', async (route) => {
      await gate.promise;
      await route.continue();
    });
    try {
      await selectSystem(page, 'DiceBot', '新クトゥルフ神話TRPG');
      await expect(page.getByRole('button', { name: /新クトゥルフ神話TRPG/ })).toHaveAttribute('aria-busy', 'true');
      await expect(page.getByText('「新クトゥルフ神話TRPG」の使い方', { exact: true })).toBeVisible();
      await expect(help.locator('[aria-hidden="true"]')).toBeVisible();
      await expect(page.getByRole('button', { name: 'ダイスを振る', exact: true })).toBeDisabled();
      expect(await input.evaluate((element) => (element as HTMLElement).offsetTop)).toBe(inputTop);
      expect(await help.evaluate((element) => element.clientHeight)).toBe(helpHeight);
    } finally {
      gate.resolve();
    }
    await expect(page.getByRole('button', { name: '新クトゥルフ神話TRPG', exact: true })).toHaveAttribute(
      'aria-busy',
      'false',
    );
    await expect(help).toContainText('CC');
    expect(await input.evaluate((element) => (element as HTMLElement).offsetTop)).toBe(inputTop);
    expect(await help.evaluate((element) => element.clientHeight)).toBe(helpHeight);
    await page.unrouteAll({ behavior: 'wait' });

    await input.fill('K20+5');
    await page.context().setOffline(true);
    await selectSystem(page, '新クトゥルフ神話TRPG', 'ソード・ワールド2.5');
    const error = page.getByRole('alert').filter({ hasText: 'ゲームシステムを読み込めませんでした。' });
    await expect(error).toBeVisible();
    await expect(page.getByRole('button', { name: 'ダイスを振る', exact: true })).toBeDisabled();
    await page.context().setOffline(false);
    await error.getByRole('button', { name: '再試行' }).click();
    await expect(page.getByRole('button', { name: 'ソード・ワールド2.5', exact: true })).toHaveAttribute(
      'aria-busy',
      'false',
    );
    await expect(input).toHaveValue('K20+5');
    await page.getByRole('button', { name: 'ダイスを振る', exact: true }).click();
    await expect(page.getByText('SwordWorld2.5', { exact: true })).toBeVisible();
    await expect(error).toHaveCount(0);
  });
});

test('旧設定のヘルプ・音量を読み込み、設定変更を再読み込み後も保持する', async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => {
    if (!localStorage.getItem('dice-advanced-settings')) {
      localStorage.setItem(
        'dice-advanced-settings',
        JSON.stringify({
          showHelp: true,
          playSound: false,
          volume: 25,
          bcdiceApiEndpoint: 'old-invalid-endpoint',
        }),
      );
    }
  });
  await openAdvanced(page);
  await expect(page.getByText('「DiceBot」の使い方', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '高度な設定', exact: true }).click();
  await expect(page.getByRole('slider')).toHaveAttribute('aria-valuenow', '25');
  await page.getByRole('switch', { name: 'ヘルプを表示する' }).click();
  await expect(page.getByText('「DiceBot」の使い方', { exact: true })).toHaveCount(0);
  await page.getByRole('switch', { name: 'サウンドを再生する' }).click();
  await page.getByRole('slider').focus();
  await page.getByRole('slider').press('ArrowRight');
  await expect(page.getByRole('slider')).toHaveAttribute('aria-valuenow', '26');
  await page.reload();
  await page.getByRole('tab', { name: 'アドバンスド' }).click();
  await page.getByRole('button', { name: '高度な設定', exact: true }).click();
  await expect(page.getByRole('switch', { name: 'ヘルプを表示する' })).not.toBeChecked();
  await expect(page.getByRole('switch', { name: 'サウンドを再生する' })).toBeChecked();
  await expect(page.getByRole('slider')).toHaveAttribute('aria-valuenow', '26');
});

test('別タブで追加したお気に入りと履歴を保持し、同じ端末の変更を次のロールで上書きしない', async ({
  page,
  context,
}) => {
  await openAdvanced(page);
  const other = await context.newPage();
  try {
    await openAdvanced(other);
    await page.getByRole('textbox', { name: 'ダイスコマンド' }).fill('1D1');
    await page.getByRole('button', { name: 'ダイスを振る' }).click();
    await other.getByRole('button', { name: '1D1をお気に入りに登録', exact: true }).click();
    await expect(page.getByRole('button', { name: '1D1をお気に入りから削除', exact: true })).toBeVisible();
    await page.getByRole('textbox', { name: 'ダイスコマンド' }).fill('2D1');
    await page.getByRole('button', { name: 'ダイスを振る' }).click();
    await expect(other.getByRole('button', { name: '2D1', exact: true })).toBeVisible();
    await expect(other.getByRole('button', { name: '1D1をお気に入りから削除', exact: true })).toBeVisible();
  } finally {
    await other.close();
  }
});
