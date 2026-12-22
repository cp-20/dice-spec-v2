import { getRequestListener } from '@hono/node-server';
import { Hono } from 'hono';
import type { Plugin } from 'vite';

// ブラウザから実際に送信した JSON と multipart/form-data を受け取るローカル専用の Webhook。
export const webhookPath = '/__test__/discord';
export const discordEmulator = (): Plugin => ({
  name: 'discord-emulator',
  configureServer(server) {
    const webhook = new Hono();
    let messages: unknown[] | undefined;
    webhook.put('/', (c) => {
      messages = [];
      return c.body(null, 204);
    });
    webhook.delete('/', (c) => {
      messages = undefined;
      return c.body(null, 204);
    });
    webhook.get('/', (c) => (messages ? c.json(messages) : c.notFound()));
    webhook.post('/', async (c) => {
      if (!messages) return c.notFound();
      const form = c.req.header('content-type')?.startsWith('multipart/form-data') ? await c.req.formData() : null;
      const data = form?.get('payload_json');
      if (form && typeof data !== 'string') return c.body(null, 400);
      const payload = typeof data === 'string' ? JSON.parse(data) : await c.req.json();
      if (!Array.isArray(payload.embeds) || !payload.content) return c.body(null, 400);
      const file = form?.get('files[0]');
      const attachment =
        file instanceof File ? { name: file.name, contentType: file.type, body: await file.text() } : null;
      messages.push({ payload, attachment });
      return c.body(null, 204);
    });
    const listener = getRequestListener(webhook.fetch, { overrideGlobalObjects: false });
    server.middlewares.use(webhookPath, (request, response) => void listener(request, response));
  },
});
