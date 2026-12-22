import { onGoogleAnalyticsLoad, sendGoogleAnalyticsEvent, sendEventBeforeNavigation } from './googleAnalytics';

const events = () => window.dataLayer.map((entry) => Array.from(entry as IArguments));
beforeEach(() => {
  window.dataLayer = [];
  delete window.googleAnalyticsLoaded;
  delete window.gtag;
});

test('文字列・配列・オブジェクトをGAのキューに登録し、パラメータの順序と数値を保持する', () => {
  sendGoogleAnalyticsEvent('a', 'abc');
  sendGoogleAnalyticsEvent('b', ['1', '2']);
  sendGoogleAnalyticsEvent('c', { value: 0, quantity: 1 });
  sendGoogleAnalyticsEvent('d');
  expect(events()).toEqual([
    ['event', 'a', { param: 'abc' }],
    ['event', 'b', { params_0: '1', params_1: '2' }],
    ['event', 'c', { value: 0, quantity: 1 }],
    ['event', 'd', {}],
  ]);
});

test('SDKの送信完了と制限時間が両方来ても、遷移は1回だけ実行する', async () => {
  onGoogleAnalyticsLoad();
  const destinations: string[] = [];
  for (const target of ['complete', 'timeout']) {
    sendEventBeforeNavigation('navigate', { target }, () => destinations.push(target));
  }
  expect(destinations).toEqual([]);
  const [first, second] = events().map((event) => event[2] as { event_callback: () => void });
  expect(first).toMatchObject({ transport_type: 'beacon', target: 'complete', event_timeout: 2000 });
  first!.event_callback();
  first!.event_callback();
  expect(destinations).toEqual(['complete']);
  await vi.waitFor(() => expect(destinations).toEqual(['complete', 'timeout']), { timeout: 4000 });
  second!.event_callback();
  expect(destinations).toEqual(['complete', 'timeout']);
});

test('SDKの準備前やキューに書き込めないときも即座に遷移できる', () => {
  let count = 0;
  sendEventBeforeNavigation('first', {}, () => count++);
  expect(count).toBe(1);
  onGoogleAnalyticsLoad();
  Object.freeze(window.dataLayer);
  expect(sendGoogleAnalyticsEvent('failure')).toBe(false);
  sendEventBeforeNavigation('second', {}, () => count++);
  expect(count).toBe(2);
  expect(events()).toEqual([]);
});
