import { once } from 'node:events';
import { type AddressInfo, connect, createServer, type Socket } from 'node:net';

import { test as base } from '@playwright/test';

// Firefoxではcontext.setOffline()後もService Workerから配信元に接続できる。
// テストごとに実サーバーへのTCP接続を中継し、切断時には接続済みの通信も閉じる。
export const test = base.extend<{
  connection: { origin: string; block: (offline: boolean) => void } | undefined;
  setOffline: (offline: boolean) => Promise<void>;
}>({
  connection: async ({ browserName }, use, info) => {
    if (browserName !== 'firefox') return use(undefined);
    const target = new URL(info.project.use.baseURL!);
    const clients = new Set<Socket>();
    let blocked = false;
    const block = (offline: boolean) => {
      blocked = offline;
      if (offline) for (const client of clients) client.destroy();
    };
    const server = createServer((client) => {
      if (blocked) {
        client.destroy();
        return;
      }
      clients.add(client);
      const app = connect(Number(target.port), target.hostname);
      client.on('close', () => {
        clients.delete(client);
        app.destroy();
      });
      client.on('error', () => app.destroy());
      app.on('error', () => client.destroy());
      client.pipe(app).pipe(client);
    }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
      const { port } = server.address() as AddressInfo;
      await use({ origin: 'http://127.0.0.1:' + port, block });
    } finally {
      block(true);
      server.close();
    }
  },
  baseURL: async ({ baseURL, connection }, use) => use(connection?.origin ?? baseURL),
  setOffline: async ({ context, connection }, use) =>
    use(async (offline) => {
      connection?.block(offline);
      await context.setOffline(offline);
    }),
});
