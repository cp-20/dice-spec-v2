import { once } from 'node:events';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { registerHooks } from 'node:module';
import type { AddressInfo } from 'node:net';
import { text } from 'node:stream/consumers';
import { setTimeout } from 'node:timers/promises';

import { sendStripeLog } from './logger';

test('SentryのSDKを読み込めなくても、送信中の監査通知を最後まで待つ', async () => {
  const received: string[] = [];
  const receive = async (request: IncomingMessage, response: ServerResponse) => {
    const body = await text(request);
    await setTimeout(50);
    received.push(`${request.url} ${body}`);
    response.end('{}');
  };
  const server = createServer((request, response) => void receive(request, response)).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const hooks = registerHooks({
    resolve: (specifier, context, next) => {
      if (specifier.includes('@sentry/nextjs')) throw new Error('読み込み失敗');
      return next(specifier, context);
    },
  });
  try {
    process.env.TEST_SERVICES_PORT = String((server.address() as AddressInfo).port);
    await sendStripeLog({ level: 'error', eventType: 'webhook', message: '処理に失敗しました' });
    expect(received).toContainEqual(expect.stringMatching(/^\/discord\/audit .*処理に失敗しました/));
  } finally {
    hooks.deregister();
    delete process.env.TEST_SERVICES_PORT;
    server.close();
  }
});
