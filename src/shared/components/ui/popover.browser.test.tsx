import { fireEvent, render, screen } from '@testing-library/react';
import { userEvent } from 'vitest/browser';

import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from './popover';

test('メニューを閉じてすぐ次の入力欄に移ると、その欄に続けて入力できる', async () => {
  render(
    <>
      <Popover defaultOpen>
        <PopoverTrigger>選択</PopoverTrigger>
        <PopoverContent>
          <PopoverClose>決定</PopoverClose>
        </PopoverContent>
      </Popover>
      <input aria-label="コマンド" />
    </>,
  );
  const input = screen.getByRole<HTMLInputElement>('textbox');
  fireEvent.click(screen.getByRole('button', { name: '決定' }));
  input.focus();
  await userEvent.keyboard('1D6');
  expect(input.value).toBe('1D6');
});
