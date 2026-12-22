import { fireEvent, render, screen } from '@testing-library/react';
import { Provider } from 'jotai';
import { commands } from 'vitest/browser';

import { importLogFile, MAX_LOG_FILE_BYTES } from '@/features/log-analysis/ccfolia/importLogFile';
import { Toaster } from '@/shared/components/ui/toaster';
import { expectNotice } from '@/test/browserActions';

import { UploadLogFileButton } from './UploadLogFileButton';

test('選択後にファイルの実体が失われたら、ファイル名と再選択の案内を表示する', async () => {
  render(
    <Provider>
      <input type="file" id="file-to-remove" aria-label="選択後に削除するファイル" />
      <UploadLogFileButton />
      <Toaster />
    </Provider>,
  );
  await commands.selectThenRemoveLog();
  const selection = screen.getByLabelText<HTMLInputElement>('選択後に削除するファイル');
  const input = document.querySelector<HTMLInputElement>('#log-file-uploader')!;
  input.files = selection.files;
  fireEvent.change(input);
  expect(await screen.findByText('log.html: ファイルを読み込めませんでした。もう一度選択してください。')).toBeTruthy();
  expect(input.value).toBe('');
  expect(input.disabled).toBe(false);
});

test('ZIPの展開機能を取得できないときは、他のログを残し、展開済みのファイルで続ける方法を案内する', async () => {
  await commands.blockScript('zip', true);
  try {
    render(
      <Provider>
        <UploadLogFileButton />
        <Toaster />
      </Provider>,
    );
    const transfer = new DataTransfer();
    transfer.items.add(new File([], '前編.zip'));
    transfer.items.add(new File(['<p><span>main</span><span>A</span><span>会話</span></p>'], '後編.html'));
    const input = document.querySelector<HTMLInputElement>('#log-file-uploader')!;
    input.files = transfer.files;
    fireEvent.change(input);
    await expectNotice(/前編\.zip: .*ZIPを展開して/);
    expect(screen.getByText('後編.html')).toBeTruthy();
    expect(input.disabled).toBe(false);
  } finally {
    await commands.blockScript('zip', false);
  }
});

test('上限を1バイト超えた実ファイルをメモリに展開せずに拒否する', async () => {
  // 同じBlobを参照する実ファイルなら、256MiBのディスク割り当てや連続した配列を必要としない。
  const block = new Blob([new Uint8Array(1024 * 1024)]);
  const file = new File([...Array<Blob>(256).fill(block), '!'], 'large.json');
  expect(file.size).toBe(MAX_LOG_FILE_BYTES + 1);
  await expect(importLogFile(file)).rejects.toMatchObject({ code: 'too-large' });
});

test('クリックで選択を開始し、読取中の追加要求を履歴や計測に含めない', async () => {
  window.dataLayer = [];
  render(
    <Provider>
      <UploadLogFileButton />
    </Provider>,
  );
  const input = document.querySelector<HTMLInputElement>('#log-file-uploader')!;
  const clicks: Event[] = [];
  input.addEventListener('click', (event) => {
    event.preventDefault();
    clicks.push(event);
  });
  const trigger = screen.getByRole('button', { name: /クリックしてアップロード/ });
  fireEvent.click(trigger);
  expect(clicks).toHaveLength(1);
  const drop = (name: string) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File(['<p><span>[main]</span><span>A</span><span>会話</span></p>'], name));
    fireEvent(trigger, new DragEvent('drop', { bubbles: true, dataTransfer }));
  };
  drop('本編.html');
  expect(input.disabled).toBe(true);
  drop('重複.html');
  await screen.findByText('本編.html');
  expect(screen.queryByText('重複.html')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'ログを追加' }));
  expect(clicks).toHaveLength(2);
  expect(
    window.dataLayer.map((event) => Array.from(event as IArguments)).filter(([, name]) => name === 'upload_log'),
  ).toEqual([['event', 'upload_log', { file_count: 1 }]]);
});
