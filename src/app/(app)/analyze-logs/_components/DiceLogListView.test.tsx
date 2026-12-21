import { fireEvent, render, screen } from '@testing-library/react';

import { DiceLogListView } from './DiceLogListView';

test('ダイスログを100件ずつ表示する', async () => {
  const results = Array.from({ length: 201 }, (_, index) => ({
    evaluationStatus: 'success',
    fullStr: `log-${index}`,
  }));

  const { rerender } = render(<DiceLogListView results={results} />);
  expect(screen.getByText('log-99')).toBeTruthy();
  expect(screen.queryByText('log-100')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'もっと見る' }));
  expect(await screen.findByText('log-100')).toBeTruthy();
  expect(screen.queryByText('log-200')).toBeNull();

  rerender(<DiceLogListView results={results.slice(1)} />);
  expect(screen.getByText('log-100')).toBeTruthy();
  expect(screen.queryByText('log-101')).toBeNull();
  rerender(<DiceLogListView results={results} />);
  expect(screen.getByText('log-99')).toBeTruthy();
  expect(screen.queryByText('log-100')).toBeNull();
});
