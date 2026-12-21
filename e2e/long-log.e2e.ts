import log from '../src/features/log-analysis/ccfolia/fixtures/new.json' with { type: 'json' };
import { expect, test } from './explore/fixtures';

test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });

test('長いファイル名とタブ名を表示しても横に溢れず、末尾で区別できるキャラを選べる', async ({
  page,
  activate,
  checkpoint,
}) => {
  await page.goto('/analyze-logs');
  const filename = 'F'.repeat(120) + '.json';
  const tab = 'Channel'.repeat(13);
  const prefix = 'A'.repeat(90);
  const messages = log.messages.map((message, i) => ({
    ...message,
    name: prefix + i,
    channel: i === 0 ? 'custom' : message.channel,
    channelName: i === 0 ? tab : message.channelName,
  }));
  await page.locator('#log-file-uploader').setInputFiles({
    name: filename,
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ messages })),
  });
  await expect(page.getByText(filename, { exact: true })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: '[' + tab + ']' })).toBeChecked();
  await checkpoint('ファイル名とタブ名');

  const select = page.getByRole('combobox', { name: 'キャラを選択' });
  await activate(select);
  const option = page.getByRole('option', { name: prefix + '1' });
  await expect(option).toBeVisible();
  await checkpoint('キャラの選択肢');
  await expect.soft(option).toBeInViewport({ ratio: 0.99 });
  await activate(option);
  await expect(select).toContainText(prefix + '1');
  await expect(page.getByText('ダイスを振った回数').first().locator('..')).toContainText('1回');
  await checkpoint('選択後');
});
