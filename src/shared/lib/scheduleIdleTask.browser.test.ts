import { scheduleIdleTask } from './scheduleIdleTask';

test('ブラウザのアイドル時間にタスクを実行し、実行前の取り消しを尊重する', async () => {
  const order: string[] = [];
  const stop = scheduleIdleTask(() => order.push('取り消し'), 100);
  window.setTimeout(stop, 0);
  await new Promise<void>((resolve) => {
    scheduleIdleTask(() => {
      order.push('完了');
      resolve();
    }, 100);
  });
  expect(order).toEqual(['完了']);
});
