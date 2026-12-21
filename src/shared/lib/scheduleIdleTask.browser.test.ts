import { afterPageLoad, scheduleIdleTask } from './scheduleIdleTask';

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

test('読み込み中の処理はページ表示後に開始し、表示後の登録を取りこぼさない', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const page = frame.contentWindow!;
    const starts: string[] = [];
    page.document.open();
    page.document.write('<p>本文</p>');
    const loaded = new Promise<void>((resolve) => {
      afterPageLoad(page, () => {
        starts.push('表示前に登録');
        resolve();
      });
    });
    expect(starts).toEqual([]);
    page.document.close();
    await loaded;
    afterPageLoad(page, () => starts.push('表示後に登録'));
    expect(starts).toEqual(['表示前に登録', '表示後に登録']);
  } finally {
    frame.remove();
  }
});
