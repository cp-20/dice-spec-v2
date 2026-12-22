import { once } from 'node:events';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { text } from 'node:stream/consumers';

import { onRequestError } from './instrumentation';

test('サーバーの未処理例外は、発生したルートとスタックだけを送り、リクエストの内容は送らない', async () => {
  const envelopes: string[] = [];
  const receive = async (request: IncomingMessage, response: ServerResponse) => {
    envelopes.push(await text(request));
    response.end('{}');
  };
  const server = createServer((request, response) => void receive(request, response)).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const request = { path: '/analyze-logs/private-id', method: 'GET', headers: { authorization: 'Bearer secret' } };
  const route = { routePath: '/analyze-logs/[id]', routeType: 'render' };
  try {
    await onRequestError(new Error('通知先なし'), request, route);
    process.env.TEST_SERVICES_PORT = String((server.address() as AddressInfo).port);
    for (const message of ['1回目の失敗', '2回目の失敗']) await onRequestError(new Error(message), request, route);
  } finally {
    delete process.env.TEST_SERVICES_PORT;
    server.close();
  }

  const events = envelopes.flatMap((envelope) => {
    const [, item, body] = envelope.split('\n');
    return JSON.parse(item!).type === 'event' ? [JSON.parse(body!)] : [];
  });
  expect(events.map(({ exception }) => exception.values[0].value)).toEqual(['1回目の失敗', '2回目の失敗']);
  for (const event of events) {
    expect(event.tags).toEqual(route);
    expect(JSON.stringify(event.exception)).toContain('instrumentation.isolated.test.ts');
    for (const field of ['request', 'user']) expect(event).not.toHaveProperty(field);
  }
  expect(envelopes.join()).not.toMatch(/private-id|secret/);
});
