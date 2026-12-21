import { act, cleanup, render, renderHook, screen, waitFor } from '@testing-library/react';

import { click } from '@/test/browserActions';

import { Toaster } from './toaster';
import { closeToast, toast, useToast } from './use-toast';

test('以前の通知から遅れて閉じる操作が届いても、新しい通知を閉じない', () => {
  const { result } = renderHook(useToast);
  act(() => toast({ title: '保存中' }));
  const previous = result.current!.id;
  act(() => toast({ title: '保存完了' }));
  act(() => closeToast(previous));
  expect(result.current).toMatchObject({ title: '保存完了', open: true });
  act(() => closeToast(result.current!.id));
});

afterEach(cleanup);

test('通知は最新の1件だけを表示し、閉じた通知は再マウントしても現れない', async () => {
  render(<Toaster />);
  act(() => {
    toast({ title: '最初の通知', description: '古い情報' });
  });
  expect(await screen.findByText('古い情報')).toBeTruthy();
  act(() => {
    toast({ title: '次の通知', variant: 'destructive' });
  });
  expect(await screen.findByText('次の通知')).toBeTruthy();
  expect(screen.queryByText('最初の通知')).toBeNull();
  await click(screen.getByRole('button', { name: '通知を閉じる' }));
  await waitFor(() => expect(screen.queryByText('次の通知')).toBeNull());
  cleanup();
  render(<Toaster />);
  expect(screen.queryByText('次の通知')).toBeNull();
});

test('表示領域の準備より早く届いた通知を表示し、指定時間後に閉じる', async () => {
  toast({ title: '準備完了', duration: 120 });
  render(<Toaster />);
  expect(await screen.findByText('準備完了')).toBeTruthy();
  await waitFor(() => expect(screen.queryByText('準備完了')).toBeNull());
});
