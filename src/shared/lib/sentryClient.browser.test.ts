import { commands } from 'vitest/browser';

import { createSentryClient, getSentry } from './sentryClient';

test('オフライン時の読込失敗から復帰し、実SDKからローカルの受信先へ調査が必要なエラーだけを送る', async () => {
  expect(await getSentry()).toBeNull();
  const endpoint = new URL('/__test__/sentry/', location.origin);
  const dsn = new URL('1', endpoint);
  dsn.username = 'local';
  const client = createSentryClient(dsn.href);
  await commands.blockScript('sentry', true);
  try {
    expect(await client.getSentry()).toBeNull();
  } finally {
    await commands.blockScript('sentry', false);
  }
  const ready = await Promise.all([client.getSentry(), client.getSentry()]);
  expect(ready[0]).toBe(ready[1]);
  expect(ready[0]).not.toBeNull();
  const sdk = await import('@sentry/nextjs');
  try {
    sdk.captureException(new TypeError('clipboard.writeText is not a function'));
    sdk.captureEvent({ message: 'Loading chunk main-b failed' });
    sdk.captureEvent({ exception: { values: [{ type: 'ReferenceError', value: 'currentInset is not defined' }] } });
    sdk.captureEvent({ exception: { values: [{ value: 'Importing a module script failed' }] } });
    const sent = [
      sdk.captureException(new Error('計算処理が失敗しました')),
      sdk.captureMessage('要調査'),
      sdk.captureEvent({ exception: { values: [{ type: 'RangeError' }] } }),
      sdk.captureEvent({ level: 'warning', extra: { operation: 'import' } }),
    ];
    expect(await sdk.flush(4000)).toBe(true);
    const events: { event_id: string }[] = await (await fetch(endpoint)).json();
    expect(events.map((event) => event.event_id).sort()).toEqual(sent.sort());
    expect(JSON.stringify(events)).toContain('計算処理が失敗しました');
    await vi.waitFor(() => expect(sdk.getClient()?.getIntegrationByName('Replay')).toBeDefined(), { timeout: 4000 });
    const withoutStack = new Error('スタックなしの処理失敗');
    withoutStack.stack = '';
    client.captureClientException(withoutStack);
    client.captureClientException(new TypeError('スタック付きの処理失敗'));
    client.captureClientException(new Error('Loading chunk detail-01 failed'));
    await client.getSentry();
    expect(await sdk.flush(4000)).toBe(true);
    const reported = await (await fetch(endpoint)).json();
    expect(reported).toHaveLength(2);
    const stackless = reported.find((event: { fingerprint?: string[] }) => event.fingerprint);
    expect(stackless.fingerprint).toEqual(['{{ default }}', 'Error: スタックなしの処理失敗']);
    expect(reported.find((event: unknown) => event !== stackless)).toMatchObject({
      exception: { values: [{ type: 'TypeError', value: 'スタック付きの処理失敗' }] },
    });
  } finally {
    await sdk.close(1500);
  }
}, 10000);
