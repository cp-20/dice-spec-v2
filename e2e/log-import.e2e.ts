import { readFileSync } from 'node:fs';

import { strToU8, zipSync } from 'fflate';

import { expect, test } from './explore/fixtures';

const fixture = (name: string) =>
  readFileSync(new URL(`../src/features/log-analysis/ccfolia/fixtures/${name}`, import.meta.url));
const json = fixture('new.json');
const html = fixture('new.html');

test('シェア画面は横向きで下まで読んでも見出しと閉じるボタンが残り、閉じると元の操作に戻る', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await page.goto('/analyze-logs');
  await page.locator('#log-file-uploader').setInputFiles({ name: 'new.html', mimeType: 'text/html', buffer: html });
  const share = page.getByRole('button', { name: '解析結果をシェア' });
  await share.press('Enter');
  const dialog = page.getByRole('dialog', { name: '解析結果をシェア' });
  const post = dialog.getByRole('button', { name: /でシェア$/ });
  await expect(post).toBeEnabled();
  await post.scrollIntoViewIfNeeded();
  await expect(post).toBeInViewport({ ratio: 1 });
  await expect.soft(dialog.getByRole('heading', { name: '解析結果をシェア' })).toBeInViewport({ ratio: 1 });
  await expect.soft(dialog.getByRole('button', { name: '閉じる', exact: true })).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(share).toBeFocused();
});
const zip = Buffer.from(zipSync({ '卓[すべて].html': html, '同じ卓.json': json }));
const jsonData = JSON.parse(json.toString());
const splitZip = Buffer.from(
  zipSync(
    Object.fromEntries(
      jsonData.messages.map((message: unknown, index: number) => [
        `session_log_${index + 1}.json`,
        strToU8(JSON.stringify({ messages: [message] })),
      ]),
    ),
  ),
);

for (const [name, buffer] of [
  ['new.html', html],
  ['new.json', json],
  ['session.zip', zip],
  ['split.zip', splitZip],
] as const) {
  test(`${name}を読み込み、重複せず集計してタブで絞り込める`, async ({ page }) => {
    await page.goto('/analyze-logs');
    const shareButton = page.getByRole('button', { name: '解析結果をシェア', exact: true });
    const expectNoResult = async () => {
      await expect(shareButton).toHaveCount(0);
      await expect(page.getByText('ダイスを振った回数', { exact: true })).toHaveCount(0);
      await expect(page.getByText('ログインすると解析結果を保存できます', { exact: true })).toHaveCount(0);
      await expect(page.getByText('技能サマリー', { exact: true })).toHaveCount(0);
      await expect(page.getByRole('img', { name: '出目の分布', exact: true })).toHaveCount(0);
      await expect(page.getByRole('img', { name: '判定結果の内訳', exact: true })).toHaveCount(0);
    };
    await expectNoResult();
    await page.locator('#log-file-uploader').setInputFiles({ name, mimeType: 'application/octet-stream', buffer });
    const count = page.getByText('ダイスを振った回数', { exact: true }).first().locator('..');
    await expect(count).toContainText('2回');
    await expect(shareButton).toBeEnabled();
    await expect(page.getByText('ログインすると解析結果を保存できます', { exact: true })).toBeVisible();
    await expect(page.getByText('技能サマリー', { exact: true })).toBeVisible();
    await expect(page.getByRole('img', { name: '出目の分布', exact: true })).toBeVisible();
    await expect(page.getByRole('img', { name: '判定結果の内訳', exact: true })).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'ゲームシステムを選択' })).toContainText('新クトゥルフ神話TRPG');
    await expect(page.getByText('成功率', { exact: true }).first().locator('..')).toContainText('50%');
    await expect(page.getByText(/\[メイン\].*聞き耳/)).toBeVisible();
    await page.getByRole('checkbox', { name: '[情報]' }).click();
    await expect(count).toContainText('1回');
    await page.getByRole('button', { name: '選択したログを削除', exact: true }).click();
    await expect(
      page.getByText('クリックしてアップロード、あるいはドラッグアンドドロップしてアップロード', { exact: true }),
    ).toBeVisible();
    await expectNoResult();
  });
}

test('判別できないログには手動選択とログ追加を案内し、追加しても外したタブを集計に戻さない', async ({
  page,
  chooseFiles,
}) => {
  await page.goto('/analyze-logs');
  const notice = page.getByText(/ゲームシステムを判別できませんでした/);
  const initial = page.getByRole('button', { name: /クリックしてアップロード/ });
  const append = page.getByRole('button', { name: 'ログを追加' });
  const info = page.getByRole('checkbox', { name: '[情報]' });
  const chat = {
    name: '会話.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        messages: [{ ...jsonData.messages[1], extend: {}, text: 'よろしくお願いします', createdAt: 1788754800122 }],
      }),
    ),
  };
  await expect(notice).toHaveCount(0);
  await chooseFiles(initial, chat);
  await expect(notice).toContainText('手動で選択');
  await expect(notice).toContainText('別のログを追加');
  await expect(page.getByRole('button', { name: '解析結果をシェア' })).toHaveCount(0);
  await info.uncheck();
  await chooseFiles(append, { name: '追加.json', mimeType: 'application/json', buffer: json });
  await expect(page.getByRole('checkbox', { name: '[メイン]' })).toBeChecked();
  await expect(info).not.toBeChecked();
  await expect(notice).toHaveCount(0);
  await expect(page.getByText('ダイスを振った回数', { exact: true }).first().locator('..')).toContainText('1回');
  await page.getByRole('button', { name: '選択したログを削除' }).click();
  await chooseFiles(initial, chat);
  await expect(info).toBeChecked();
  await expect(notice).toBeVisible();
  await page.getByRole('combobox', { name: 'ゲームシステムを選択' }).click();
  await page.getByRole('option', { name: '新クトゥルフ神話TRPG', exact: true }).click();
  await expect(notice).toHaveCount(0);
  await expect(page.getByText(/解析できる判定がありません/)).toBeVisible();
});

test('ドラッグ＆ドロップで読み込み、失敗したファイルを示して既存の結果を維持する', async ({ page }) => {
  await page.goto('/analyze-logs');
  const transfer = await page.evaluateHandle((text) => {
    const data = new DataTransfer();
    data.items.add(new File([text], 'first.json', { type: 'application/json' }));
    return data;
  }, json.toString());
  await page.locator('[aria-busy]').dispatchEvent('drop', { dataTransfer: transfer });
  const count = page.getByText('ダイスを振った回数', { exact: true }).first().locator('..');
  await expect(count).toContainText('2回');
  await page.locator('#log-file-uploader').setInputFiles([
    { name: 'broken.zip', mimeType: 'application/zip', buffer: Buffer.from('broken') },
    { name: 'new.html', mimeType: 'text/html', buffer: html },
  ]);
  await expect(page.getByText(/^broken\.zip:/)).toBeVisible();
  await expect(count).toContainText('2回');
  await page
    .locator('#log-file-uploader')
    .setInputFiles({ name: 'fixed.json', mimeType: 'application/json', buffer: json });
  await expect(count).toContainText('2回');
});

test('ZIPの解析結果を保存して再読み込みできる', async ({ firebaseUser: _firebaseUser, page }) => {
  test.slow();
  await page.goto('/analyze-logs');
  await expect(page.getByPlaceholder('シナリオ名など')).toHaveCount(0);
  await page
    .locator('#log-file-uploader')
    .setInputFiles({ name: 'session.zip', mimeType: 'application/zip', buffer: zip });
  await page.getByPlaceholder('シナリオ名など').fill('変更前');
  await page.getByRole('checkbox', { name: 'すべて', exact: true }).click();
  await expect(page.getByText('解析するタブを1つ以上選択してください。')).toBeVisible();
  await expect(page.getByRole('button', { name: '解析結果をシェア' })).toHaveCount(0);
  await expect(page.getByRole('img', { name: '出目の分布' })).toHaveCount(0);
  await expect(page.getByText('技能サマリー')).toHaveCount(0);
  await expect(page.getByPlaceholder('シナリオ名など')).toHaveValue('変更前');
  await page.getByPlaceholder('シナリオ名など').fill('ZIP保存テスト');
  await expect(page.getByRole('button', { name: '保存する', exact: true })).toBeDisabled();
  await expect(page.getByPlaceholder('シナリオ名など')).toHaveValue('ZIP保存テスト');
  await page.getByRole('checkbox', { name: 'すべて', exact: true }).click();
  await page.getByRole('button', { name: '保存する' }).click();
  await expect(page).toHaveURL(/\/analyze-logs\/[^/]+$/, { timeout: 20_000 });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'ZIP保存テスト' })).toBeVisible();
  await expect(page.getByText('ダイスを振った回数', { exact: true }).first().locator('..')).toContainText('2回');
});

test('会話、HP変更、汎用ロール、別ゲーム、壊れた出目を除き、1件だけでも無料の技能表に案内を重ねる', async ({
  page,
}) => {
  const message = jsonData.messages[0];
  const roll = (text: string, result: string) => ({ ...message, text, extend: { roll: { result } } });
  const messages = [
    { ...message, text: '探索を始める', extend: {} },
    { ...message, text: 'HP : 10 → 9', extend: {} },
    roll('1D6', '(1D6) ＞ 3'),
    roll('SG>=5', '(SG@12#2>=5) ＞ 8[2,6] ＞ 8 ＞ 成功'),
    roll('CC(1)<=70 目星', '(1D100<=70) ボーナス・ペナルティダイス[1] ＞ 33, ＞ 33 ＞ ハード成功'),
    message,
  ].map((line, index) => ({ ...line, createdAt: message.createdAt + index }));
  await page.goto('/analyze-logs');
  await page.locator('#log-file-uploader').setInputFiles({
    name: 'mixed.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ messages })),
  });
  const system = page.getByRole('combobox', { name: 'ゲームシステムを選択' });
  await system.click();
  await page.getByRole('option', { name: '新クトゥルフ神話TRPG', exact: true }).click();
  await expect(page.getByText('ダイスを振った回数', { exact: true }).first().locator('..')).toContainText('1回');
  const table = page.getByRole('table').filter({ hasText: '技能値' });
  await expect(table.getByRole('row')).toHaveCount(2);
  const row = table.getByRole('row', { name: /聞き耳/ });
  const promotion = page.getByRole('link', { name: 'PROプランをはじめる' });
  await expect(promotion).toBeVisible();
  const [line, link] = await Promise.all([row.boundingBox(), promotion.boundingBox()]);
  expect(line).not.toBeNull();
  expect(link).not.toBeNull();
  expect(link!.y).toBeLessThan(line!.y + line!.height);
  expect(link!.y + link!.height).toBeGreaterThan(line!.y);
});

test.describe('高密度ディスプレイでの画像共有', () => {
  test.use({ deviceScaleFactor: 3 });

  test('端末の画素密度にかかわらずアップロード可能な1200×630のPNGを生成する', async ({ page }) => {
    await page.goto('/analyze-logs');
    await page
      .locator('#log-file-uploader')
      .setInputFiles({ name: 'session.json', mimeType: 'application/json', buffer: json });
    await page.getByRole('button', { name: '解析結果をシェア', exact: true }).click();
    const preview = page.getByRole('img', { name: '解析結果シェア画像のプレビュー' });
    const info = await preview.evaluate(async (image: HTMLImageElement) => {
      await image.decode();
      const png = await (await fetch(image.src)).blob();
      return {
        width: image.naturalWidth,
        height: image.naturalHeight,
        format: png.type,
        bytes: png.size,
        scale: devicePixelRatio,
      };
    });
    expect(info).toMatchObject({ width: 1200, height: 630, format: 'image/png', scale: 3 });
    expect(info.bytes).toBeGreaterThan(0);
    expect(info.bytes).toBeLessThan(1024 * 1024);
  });
});
