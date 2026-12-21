import { getRequestListener } from '@hono/node-server';
import { Hono } from 'hono';
import type { Plugin } from 'vite';

// SDKが送信したエンベロープのイベントだけをメモリ内に保存する。
export const sentryEmulator = (): Plugin => ({
  name: 'sentry-emulator',
  configureServer(server) {
    const app = new Hono();
    const events: unknown[] = [];
    app.post('/api/1/envelope/', async (c) => {
      const [header, ...lines] = (await c.req.text()).split('\n');
      if (!header || !JSON.parse(header).sdk) return c.body(null, 400);
      for (let index = 0; index < lines.length && lines[index]; index += 2) {
        const item = JSON.parse(lines[index]);
        if (item.type === 'event') events.push(JSON.parse(lines[index + 1]));
      }
      return c.json({});
    });
    app.get('/', (c) => c.json(events.splice(0)));
    server.middlewares.use('/__test__/sentry', getRequestListener(app.fetch, { overrideGlobalObjects: false }));
  },
});
