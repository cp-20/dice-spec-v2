import { vValidator } from '@hono/valibot-validator';
import { Hono } from 'hono';

import { checkoutRequestSchema, portalRequestSchema } from '@/features/stripe/contract';
import { runtimeEnv } from '@/shared/lib/env';

import { getAuthenticatedUser } from './auth';
import { getPriceId, getStripeClient, getStripeCustomerIdByUserId, getUserById, updateUserById } from './clients';
import { StripeWebhookHandlerError } from './handlers/types';
import { scheduleStripeLog } from './logger';
import { appendEventContext, constructStripeEvent, processStripeEvent } from './webhook';

type StripeUser = { uid: string; email: string; name: string };
type UserRecord = NonNullable<Awaited<ReturnType<typeof getUserById>>>;

const readStripeCustomerId = (userDoc: UserRecord) => {
  const stripeCustomerId = userDoc.stripeCustomerId;
  return typeof stripeCustomerId === 'string' && stripeCustomerId.length > 0 ? stripeCustomerId : undefined;
};

// 料金画面は顧客作成の完了を待たずに決済を始める。create-customer と同じ冪等キーで二重作成を避ける。
const ensureStripeCustomerId = async (user: StripeUser, userDoc: UserRecord) => {
  const existingCustomerId = readStripeCustomerId(userDoc);
  if (existingCustomerId) return existingCustomerId;

  const customer = await (
    await getStripeClient()
  ).customers.create(
    { email: user.email, name: user.name, metadata: { userId: user.uid } },
    { idempotencyKey: `firebase-user-${user.uid}` },
  );
  await updateUserById(user.uid, { stripeCustomerId: customer.id });
  return customer.id;
};

export const stripeApp = new Hono()
  .basePath('/api/stripe')
  .post('/create-customer', async (c) => {
    const user = await getAuthenticatedUser(c.req.header('authorization'), 'create-customer');
    if (!user) return c.json({ error: 'Unauthorized' }, 401);

    const userId = user.uid;
    try {
      const userDoc = await getUserById(userId);
      if (!userDoc) return c.json({ error: 'User not found' }, 409);

      return c.json({ customerId: await ensureStripeCustomerId(user, userDoc) });
    } catch (error) {
      console.error('Error creating customer:', error);
      scheduleStripeLog({
        level: 'error',
        eventType: 'create-customer',
        message: 'Failed to create customer',
        userId,
        details: { userId },
        error,
      });
      return c.json({ error: 'Failed to create customer' }, 500);
    }
  })
  .post('/create-checkout-session', vValidator('json', checkoutRequestSchema), async (c) => {
    const payload = c.req.valid('json');
    const user = await getAuthenticatedUser(c.req.header('authorization'), 'create-checkout-session');
    if (!user) return c.json({ error: 'Unauthorized' }, 401);

    const userId = user.uid;
    try {
      const userDoc = await getUserById(userId);
      if (userDoc?.plan === 'pro') return c.json({ error: 'User already has an active subscription' }, 409);

      const customerId = userDoc ? await ensureStripeCustomerId(user, userDoc) : undefined;
      if (!customerId) return c.json({ error: 'Stripe customer not found' }, 400);

      const metadata = { ...payload, userId };
      const session = await (
        await getStripeClient()
      ).checkout.sessions.create({
        mode: 'subscription',
        customer: customerId,
        line_items: [{ price: getPriceId(payload.interval), quantity: 1 }],
        // 決済完了の計測で金額を復元できるよう、契約期間を戻り先に含める。
        success_url: `${runtimeEnv.appOrigin}/profile?session_id={CHECKOUT_SESSION_ID}&interval=${payload.interval}`,
        cancel_url: `${runtimeEnv.appOrigin}/profile`,
        client_reference_id: userId,
        allow_promotion_codes: true,
        metadata,
        subscription_data: { metadata },
      });
      if (session.url === null) return c.json({ error: 'Failed to create checkout session' }, 500);
      return c.json({ sessionId: session.id, url: session.url });
    } catch (error) {
      console.error('Error creating checkout session:', error);
      scheduleStripeLog({
        level: 'error',
        eventType: 'create-checkout-session',
        message: 'Failed to create checkout session',
        userId,
        details: { payload },
        error,
      });
      return c.json({ error: 'Failed to create checkout session' }, 500);
    }
  })
  .post('/create-portal-session', vValidator('json', portalRequestSchema), async (c) => {
    c.req.valid('json');
    const user = await getAuthenticatedUser(c.req.header('authorization'), 'create-portal-session');
    if (!user) return c.json({ error: 'Unauthorized' }, 401);

    const userId = user.uid;
    try {
      const customerId = await getStripeCustomerIdByUserId(userId);
      if (!customerId) return c.json({ error: 'Stripe customer not found' }, 400);

      const session = await (
        await getStripeClient()
      ).billingPortal.sessions.create({
        customer: customerId,
        return_url: `${runtimeEnv.appOrigin}/profile`,
      });
      return c.json({ url: session.url });
    } catch (error) {
      console.error('Error creating portal session:', error);
      scheduleStripeLog({
        level: 'error',
        eventType: 'create-portal-session',
        message: 'Failed to create portal session',
        userId,
        details: { userId },
        error,
      });
      return c.json({ error: 'Failed to create portal session' }, 500);
    }
  })
  .post('/webhook', async (c) => {
    const body = await c.req.text();
    const signature = c.req.header('stripe-signature');
    if (!signature) {
      scheduleStripeLog({
        level: 'warning',
        eventType: 'webhook',
        message: 'Missing Stripe signature',
        error: new Error('Missing signature header'),
      });
      return c.json({ error: 'Missing signature' }, 400);
    }

    const event = await constructStripeEvent(body, signature);
    if (!event) return c.json({ error: 'Invalid signature' }, 400);

    // TODO: event.id の重複排除を追加する場合は、処理成功後だけ記録し、失敗イベントの再配送を妨げないこと。
    try {
      await processStripeEvent(event);
      return c.json({ received: true });
    } catch (error) {
      if (!(error instanceof StripeWebhookHandlerError)) {
        console.error('Error processing webhook:', error);
        scheduleStripeLog({
          level: 'error',
          eventType: 'webhook',
          message: 'Webhook processing failed',
          details: appendEventContext({ eventType: event.type }, event),
          error,
        });
      }
      return c.json({ error: 'Webhook processing failed' }, 500);
    }
  });

export type StripeAppType = typeof stripeApp;
