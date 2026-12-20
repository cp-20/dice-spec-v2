import { fireEvent, render, screen } from '@testing-library/react';
import { Provider } from 'jotai';
import { commands } from 'vitest/browser';

import { Toaster } from '@/shared/components/ui/toaster';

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
