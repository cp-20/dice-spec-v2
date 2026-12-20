import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { commands } from 'vitest/browser';

import { click } from '@/test/browserActions';
import { BrowserApp } from '@/test/BrowserApp';

import DicePage from './page';

test('エンジンの取得を再試行しても入力を保持し、元のゲームに戻っても実行エラーを復活させない', async () => {
  render(
    <BrowserApp>
      <DicePage />
    </BrowserApp>,
  );
  await click(screen.getByRole('tab', { name: 'アドバンスド' }));
  const input = await screen.findByLabelText<HTMLInputElement>('ダイスコマンド');
  const submit = screen.getByRole<HTMLButtonElement>('button', { name: 'ダイスを振る' });
  fireEvent.change(input, { target: { value: '2D6+' } });
  await waitFor(() => expect(submit.disabled).toBe(false));
  await click(submit);
  const error = /式を判定できませんでした/;
  expect(screen.getByText(error)).toBeTruthy();
  const game = '新クトゥルフ神話TRPG';
  const changeSystem = async (from: string, to: string) => {
    await click(screen.getByRole('button', { name: from }));
    fireEvent.change(screen.getByPlaceholderText('ゲームシステムを検索'), { target: { value: to } });
    await click(await screen.findByRole('option', { name: to }));
  };
  await commands.blockScript('cthulhu', true);
  try {
    await changeSystem('DiceBot', game);
    const failure = await screen.findByText(/ゲームシステムを読み込めませんでした/);
    expect(failure.getAttribute('role')).toBe('alert');
    expect(input.value).toBe('2D6+');
    expect(submit.disabled).toBe(true);
    expect(screen.queryByText(error)).toBeNull();
  } finally {
    await commands.blockScript('cthulhu', false);
  }
  await click(screen.getByRole('button', { name: '再試行' }));
  await waitFor(() => expect(submit.disabled).toBe(false));
  expect(screen.getByText('「新クトゥルフ神話TRPG」の使い方')).toBeTruthy();
  await changeSystem(game, 'DiceBot');
  await waitFor(() => expect(submit.disabled).toBe(false));
  expect(input.value).toBe('2D6+');
  expect(screen.queryByText(error)).toBeNull();
  expect(input.getAttribute('aria-invalid')).toBe('false');
  await click(submit);
  expect(screen.getByText(error)).toBeTruthy();
});
