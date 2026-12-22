import { fireEvent, render, screen } from '@testing-library/react';
import { commands, userEvent } from 'vitest/browser';

import { AuthWidget } from './AuthWidget';

test('認証チャンクの取得に失敗しても本文の入力とフォーカスが残り、Tabで再試行に移動できる', async () => {
  await commands.blockScript('auth', true);
  try {
    render(
      <>
        <form>
          <input aria-label="コマンド" />
        </form>
        <AuthWidget />
      </>,
    );
    const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'コマンド' });
    input.focus();
    fireEvent.change(input, { target: { value: '2D6+3' } });
    expect(screen.queryByRole('button', { name: '認証を読み込めませんでした。再試行' })).toBeNull();

    const retry = await screen.findByRole('button', { name: '認証を読み込めませんでした。再試行' });
    expect(input.value).toBe('2D6+3');
    expect(document.activeElement).toBe(input);
    await userEvent.keyboard('{Tab}');
    expect(document.activeElement).toBe(retry);
  } finally {
    await commands.blockScript('auth', false);
  }
});
