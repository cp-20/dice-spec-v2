import { renderToStaticMarkup } from 'react-dom/server';

import { createSentryClient } from '../lib/sentryClient';
import { SentryRelease } from './SentryRelease';

test('HTMLに書いたリリースを、実SDKがイベントに付ける', async () => {
  document.body.append(document.createRange().createContextualFragment(renderToStaticMarkup(<SentryRelease />)));
  const dsn = new URL('/__test__/sentry/2', location.origin);
  dsn.username = 'local';
  const client = createSentryClient(dsn.href);
  await client.getSentry();
  const sdk = await import('@sentry/nextjs');
  try {
    const sent = new Promise<{ release?: string }>((resolve) => sdk.getClient()!.on('beforeSendEvent', resolve));
    client.captureClientException(new Error('計算処理が失敗しました'));
    expect((await sent).release).toBe('test-release');
  } finally {
    await sdk.close(1500);
  }
}, 10000);
