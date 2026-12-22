import { getRequestListener } from '@hono/node-server';
import { Hono } from 'hono';
import type { Plugin } from 'vite';

export const sentryEmulator = (): Plugin => ({
  name: 'sentry-emulator',
  configureServer(server) {
    const app = new Hono();
    const inboxes = new Map<string, unknown[]>();
    app.post('/api/:project/envelope/', async (c) => {
      const [header, ...lines] = (await c.req.text()).split('\n');
      if (!header || !JSON.parse(header).sdk) return c.body(null, 400);
      const project = c.req.param('project');
      const events = inboxes.get(project) ?? [];
      inboxes.set(project, events);
      for (let index = 0; index < lines.length && lines[index]; index += 2) {
        const item = JSON.parse(lines[index]!);
        if (item.type === 'event') events.push(JSON.parse(lines[index + 1]!));
      }
      return c.json({});
    });
    app.get('/:project', (c) => c.json(inboxes.get(c.req.param('project'))?.splice(0) ?? []));
    const listener = getRequestListener(app.fetch, { overrideGlobalObjects: false });
    server.middlewares.use('/__test__/sentry', (request, response) => void listener(request, response));
  },
});
