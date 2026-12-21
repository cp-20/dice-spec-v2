import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Provider } from 'jotai';
import { commands } from 'vitest/browser';

import { click } from '@/test/browserActions';

import ExpectPage from './page';

afterEach(cleanup);

test('確率分布の読み込み失敗後も計算を続けられ、再試行時の最新の点を描画する', async () => {
  await commands.blockScript('chart', true);
  try {
    render(
      <Provider>
        <ExpectPage />
      </Provider>,
    );
    const input = screen.getByRole('textbox', { name: '計算式' });
    const calculate = (value: string) => {
      fireEvent.change(input, { target: { value } });
      fireEvent.click(screen.getByRole('button', { name: '計算' }));
    };
    calculate('1d6');
    expect((await screen.findByRole('alert')).textContent).toContain('確率分布を読み込めませんでした');
    calculate('1d4');
    expect(screen.getByText('平均値').nextElementSibling?.textContent).toBe('2.5');
    expect(screen.getByRole('alert').textContent).toContain('確率分布を読み込めませんでした');
  } finally {
    await commands.blockScript('chart', false);
  }
  await click(screen.getByRole('button', { name: '再試行' }));
  const graph = await screen.findByRole('img', { name: '確率分布' });
  expect(graph.querySelectorAll('circle')).toHaveLength(4);
});
