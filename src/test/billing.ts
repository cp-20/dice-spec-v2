import { once } from 'node:events';
import type { Server } from 'node:http';

import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import type Stripe from 'stripe';
import { closeAfterResponse, createRequestContext, runWithRequestContext } from 'vinext/shims/unified-request-context';

import { POST } from '@/app/api/stripe/[...path]/route';
import { clientEnv } from '@/shared/lib/env';

import config from '../../firebase/firebase-integration.json';
import { createFirestoreAdminProxy } from '../../firebase/test/firestore-admin.mjs';
import { setupFirebaseIntegration } from './firebase';

const host = '127.0.0.1';
const apiKey = 'sk_test_dicespec_local';

type Subscription = Pick<Stripe.Subscription, 'id' | 'metadata' | 'status' | 'created'> & Partial<Stripe.Subscription>;
type Checkout = Pick<
  Stripe.Checkout.Session,
  | 'id'
  | 'mode'
  | 'status'
  | 'amount_total'
  | 'currency'
  | 'customer'
  | 'payment_status'
  | 'subscription'
  | 'client_reference_id'
  | 'metadata'
> & {
  line_items: { has_more: boolean; data: { price: { id: string }; quantity: number }[] };
};

export const setupBillingIntegration = () => {
  const firebase = setupFirebaseIntegration();
  const activeKeys = new Set([apiKey]);
  const customers = new Map<
    string,
    { id: string; email: string | null; name: string | null; metadata: { userId: string | null } }
  >();
  const sessions = new Map<string, URLSearchParams>();
  const checkouts = new Map<string, Checkout>();
  const subscriptions = new Map<string, Subscription>();
  const idempotency = new Map<string, string>();
  const prices = new Map<string, Pick<Checkout, 'amount_total' | 'currency'>>();
  const audit: Record<string, unknown>[] = [];
  const notifications: { title: string; description: string }[] = [];
  const sentryEvents: { exception: { values: { type: string; value: string; stacktrace?: object }[] } }[] = [];
  const discordWebhooks = new Set(['audit', 'notification']);
  const app = new Hono();
  const proxy = createFirestoreAdminProxy(config.emulators.firestore);
  let server: ReturnType<typeof serve>;

  // after() の通知も実際のリクエストスコープを閉じてから検証する。
  const inRequestScope = async (handle: () => Response | Promise<Response>) => {
    const context = createRequestContext();
    const response = await runWithRequestContext(context, handle);
    await closeAfterResponse(context);
    return response;
  };

  app.post('/api/stripe/*', (c) => inRequestScope(() => POST(c.req.raw)));

  app.use('/v1/*', async (c, next) => {
    if (!activeKeys.has(apiKey) || c.req.header('authorization') !== `Bearer ${apiKey}`)
      return c.json({ error: { message: 'Invalid key' } }, 401);
    return next();
  });
  app.post('/v1/customers', async (c) => {
    const form = new URLSearchParams(await c.req.text());
    const key = c.req.header('idempotency-key');
    const id = (key && idempotency.get(key)) || `cus_${crypto.randomUUID()}`;
    if (!customers.has(id)) {
      customers.set(id, {
        id,
        email: form.get('email'),
        name: form.get('name'),
        metadata: { userId: form.get('metadata[userId]') },
      });
      if (key) idempotency.set(key, id);
    }
    return c.json(customers.get(id));
  });
  app.get('/v1/subscriptions/:id', (c) => {
    const subscription = subscriptions.get(c.req.param('id'));
    return subscription
      ? c.json(subscription)
      : c.json(
          { error: { type: 'invalid_request_error', message: 'No such subscription', code: 'resource_missing' } },
          404,
        );
  });
  app.post('/v1/:kind{checkout|billing_portal}/sessions', async (c) => {
    const form = new URLSearchParams(await c.req.text());
    if (!customers.has(form.get('customer') ?? '')) return c.json({ error: { message: 'No such customer' } }, 404);
    const prefix = c.req.param('kind') === 'checkout' ? 'cs' : 'bps';
    const id = `${prefix}_${crypto.randomUUID()}`;
    sessions.set(id, form);
    if (prefix === 'cs') {
      const price = form.get('line_items[0][price]')!;
      checkouts.set(id, {
        id,
        mode: 'subscription',
        status: 'open',
        customer: form.get('customer'),
        payment_status: 'unpaid',
        subscription: null,
        client_reference_id: form.get('client_reference_id'),
        ...prices.get(price)!,
        metadata: Object.fromEntries(['userId', 'interval', 'type'].map((key) => [key, form.get(`metadata[${key}]`)!])),
        line_items: {
          has_more: false,
          data: [{ price: { id: price }, quantity: Number(form.get('line_items[0][quantity]')) }],
        },
      });
    }
    return c.json({ ...checkouts.get(id), id, url: `${location.origin}/#${id}` });
  });
  app.get('/v1/checkout/sessions/:id', (c) => {
    const session = checkouts.get(c.req.param('id'));
    if (!session)
      return c.json(
        { error: { type: 'invalid_request_error', code: 'resource_missing', message: 'No such checkout session' } },
        404,
      );
    return c.json({
      ...session,
      line_items: c.req.query('expand[0]') === 'line_items' ? session.line_items : undefined,
    });
  });

  app.post('/discord/audit', async (c) => {
    if (!discordWebhooks.has('audit')) return c.notFound();
    const { content } = await c.req.json<{ content: unknown }>();
    if (typeof content !== 'string' || content.length > 2000) return c.body(null, 400);
    audit.push(JSON.parse(content.slice(1, -1)));
    return c.body(null, 204);
  });
  app.post('/discord/notification', async (c) => {
    if (!discordWebhooks.has('notification')) return c.notFound();
    const { embeds } = await c.req.json<{ embeds: typeof notifications }>();
    notifications.push(...embeds);
    return c.body(null, 204);
  });

  app.post('/sentry/api/1/envelope/', async (c) => {
    const [, ...lines] = (await c.req.text()).split('\n');
    for (let index = 0; index + 1 < lines.length; index += 2) {
      if (JSON.parse(lines[index]!).type === 'event') sentryEvents.push(JSON.parse(lines[index + 1]!));
    }
    return c.json({});
  });

  beforeAll(async () => {
    proxy.listen(0, host);
    await once(proxy, 'listening');
    const address = proxy.address();
    if (!address || typeof address === 'string') throw new Error('Firestore Emulator の接続先がありません');
    server = serve({ fetch: app.fetch, hostname: host, port: 0, overrideGlobalObjects: false });
    await once(server, 'listening');
    const port = (server as Server).address();
    if (!port || typeof port === 'string') throw new Error('テスト用サービスの接続先がありません');
    const origin = `http://${host}:${port.port}`;
    Object.assign(process.env, {
      APP_ORIGIN: origin,
      FIREBASE_WEB_API_KEY: clientEnv.firebaseApiKey,
      FIRESTORE_EMULATOR_HOST: `${host}:${address.port}`,
      TEST_SERVICES_PORT: String(port.port),
      STRIPE_SECRET_KEY: apiKey,
      STRIPE_WEBHOOK_SECRET: 'whsec_dicespec_local',
      STRIPE_DISCORD_WEBHOOK_URL: origin + '/discord/notification',
      STRIPE_AUDIT_DISCORD_WEBHOOK_URL: '',
      STRIPE_PRICE_ID_PRO_MONTHLY: 'price_month',
      STRIPE_PRICE_ID_PRO_YEARLY: 'price_year',
    });
    (window as unknown as import('happy-dom').Window).happyDOM.setURL(origin);
  });

  beforeEach(() => {
    prices.set('price_month', { currency: 'jpy', amount_total: 300 });
    prices.set('price_year', { currency: 'jpy', amount_total: 3000 });
  });
  afterEach(() => {
    activeKeys.add(apiKey);
    discordWebhooks.add('audit').add('notification');
    for (const data of [customers, sessions, checkouts, subscriptions, idempotency]) data.clear();
    audit.length = 0;
    notifications.length = 0;
    sentryEvents.length = 0;
  });
  afterAll(async () => {
    await Promise.all(
      [server, proxy].map(async (listener) => {
        if (!listener?.listening) return;
        listener.close();
        await once(listener, 'close');
      }),
    );
  });
  return {
    ...firebase,
    revokeKey: () => activeKeys.delete(apiKey),
    restoreKey: () => activeKeys.add(apiKey),
    customers,
    prices,
    sessions,
    checkouts,
    subscriptions,
    audit,
    notifications,
    sentryEvents,
    discordWebhooks,
    inRequestScope,
  };
};
