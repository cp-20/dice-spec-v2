import { subscribeAfterLoad } from './subscribeAfterLoad';

test('読み込みを待つ間に購読をやめたら、イベントを受け取らない', async () => {
  const source = Promise.withResolvers<EventTarget>();
  const events: string[] = [];
  const unsubscribe = subscribeAfterLoad(
    source.promise,
    (target) => {
      events.push('購読開始');
      return () => target.dispatchEvent(new Event('stop'));
    },
    (error) => events.push(String(error)),
  );
  unsubscribe();
  source.resolve(new EventTarget());
  await source.promise;
  expect(events).toEqual([]);
});

test('読み込み後にだけイベントを受け取り、購読をやめたら解除する', async () => {
  const target = new EventTarget();
  const events: string[] = [];
  const source = Promise.resolve(target);
  const stop = subscribeAfterLoad(
    source,
    (channel) => {
      const receive = ({ type }: Event) => events.push(type);
      channel.addEventListener('change', receive);
      return () => channel.removeEventListener('change', receive);
    },
    (error) => events.push(String(error)),
  );
  target.dispatchEvent(new Event('change'));
  await source;
  target.dispatchEvent(new Event('change'));
  stop();
  target.dispatchEvent(new Event('change'));
  expect(events).toEqual(['change']);
});

test.each([false, true])('読み込みの失敗は購読中だけ通知する (解除済み %s)', async (cancel) => {
  const error = new Error('読み込めません');
  const errors: unknown[] = [];
  const source = Promise.reject(error);
  const stop = subscribeAfterLoad(
    source,
    () => {
      throw new Error('購読できない');
    },
    (value) => errors.push(value),
  );
  if (cancel) stop();
  await expect(source).rejects.toBe(error);
  expect(errors).toEqual(cancel ? [] : [error]);
});
