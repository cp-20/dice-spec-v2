import { act, renderHook, waitFor } from '@testing-library/react';

import { useTimedFeedback } from './useTimedFeedback';

test('コピー直後に編集したら元に戻しても完了表示は復活せず、古い書き込みの完了も表示しない', () => {
  const { result, rerender } = renderHook((text: string) => useTimedFeedback(1_000, text), { initialProps: '初版' });
  const first = result.current.show;
  act(first);
  expect(result.current.visible).toBe(true);
  rerender('第二版');
  expect(result.current.visible).toBe(false);
  rerender('初版');
  expect(result.current.visible).toBe(false);
  rerender('第三版');
  act(first);
  expect(result.current.visible).toBe(false);
  act(result.current.show);
  expect(result.current.visible).toBe(true);
});

test('完了表示は再実行時に表示時間を数え直し、最後の期限で消える', async () => {
  const { result, rerender } = renderHook(useTimedFeedback, { initialProps: 0 });
  expect(result.current.visible).toBe(false);
  act(() => result.current.show());
  expect(result.current.visible).toBe(true);
  rerender(100);
  act(() => result.current.show());
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(result.current.visible).toBe(true);
  await waitFor(() => expect(result.current.visible).toBe(false));
});
