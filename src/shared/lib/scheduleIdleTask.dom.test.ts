import { scheduleIdleTask } from './scheduleIdleTask';

test('idle callbackがない環境でも、取り消されなかったタスクだけを実行する', async () => {
  const order: string[] = [];
  const cancel = scheduleIdleTask(() => order.push('開始前に取り消し'), 0, 1);
  cancel();
  const stop = scheduleIdleTask(() => order.push('待機中に取り消し'), 0);
  await new Promise((resolve) => setTimeout(resolve, 0));
  stop();
  await new Promise<void>((resolve) => {
    scheduleIdleTask(() => {
      order.push('完了');
      resolve();
    }, 1);
  });
  expect(order).toEqual(['完了']);
});
