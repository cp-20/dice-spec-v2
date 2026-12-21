import { render, waitFor } from '@testing-library/react';

import { ServiceWorkerRegistration } from './ServiceWorkerRegistration';
import { WebVitals, reportWebVital } from './WebVitals';

const events = () => window.dataLayer.map((event) => Array.from(event as IArguments));
beforeEach(() => {
  window.dataLayer = [];
});

test('開発・テスト時はブラウザにサービスワーカーを登録しない', async () => {
  render(<ServiceWorkerRegistration />);
  expect(await navigator.serviceWorker.getRegistration('/')).toBeUndefined();
});

test('ブラウザが測った初期応答の時間を取得し、再描画で二重登録しない', async () => {
  const { rerender } = render(<WebVitals />);
  rerender(<WebVitals />);
  await waitFor(() =>
    expect(events()).toContainEqual([
      'event',
      'TTFB',
      expect.objectContaining({
        event_label: expect.any(String),
        event_action: 'TTFB',
        event_category: 'Web Vitals',
        non_interaction: true,
        value: expect.any(Number),
      }),
    ]),
  );
  expect(events().filter((event) => event[1] === 'TTFB')).toHaveLength(1);
});

test('CLSは千分の一単位に変換し、時間の指標はミリ秒単位で整数に丸める', () => {
  reportWebVital({ name: 'CLS', id: 'layout', rating: 'needs-improvement', value: 0.1236 });
  reportWebVital({ name: 'LCP', id: 'load', rating: 'good', value: 120.4 });
  expect(events()).toEqual([
    [
      'event',
      'CLS',
      {
        event_label: 'layout',
        event_action: 'CLS',
        event_category: 'Web Vitals',
        non_interaction: true,
        rating: 'needs-improvement',
        value: 124,
      },
    ],
    [
      'event',
      'LCP',
      {
        event_label: 'load',
        event_action: 'LCP',
        event_category: 'Web Vitals',
        non_interaction: true,
        rating: 'good',
        value: 120,
      },
    ],
  ]);
});
