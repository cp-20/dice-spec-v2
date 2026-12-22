import { vValidator } from '@hono/valibot-validator';
import { Hono } from 'hono';
import { defineMiddleware } from 'hono/handler';
import { HTTPException } from 'hono/http-exception';

import { checkoutRequestSchema, checkoutStatusRequestSchema, portalRequestSchema } from '@/features/stripe/contract';
import { runtimeEnv } from '@/shared/lib/env';

import { getAuthenticatedUser, type getBillingIdentity } from './auth';
import { getUserById, updateUserById } from './billingStore';
import { checkoutLink, readCheckoutStatus } from './checkoutStatus';
import { getPriceId, getStripeClient } from './clients';
import { StripeWebhookHandlerError } from './handlers/types';
import { scheduleStripeLog } from './logger';
import { appendEventContext, constructStripeEvent, processStripeEvent } from './webhook';

type BillingUser = ReturnType<typeof getBillingIdentity>;

const basePath = '/api/stripe';

const customerApi = (failure: string, status: 500 | 502 = 500) =>
  defineMiddleware<{ Variables: { user: BillingUser } }>(async (c, next): Promise<Response | void> => {
    const eventType = c.req.path.slice(basePath.length + 1);
    const user = await getAuthenticatedUser(c.req.header('authorization'), eventType);
    if (!user) return c.json({ error: 'Unauthorized' }, 401);
    c.set('user', user);
    await next();

    // HTTPException は、壊れたJSONへの400のように投げた側が応答を決めている。
    if (!c.error || c.error instanceof HTTPException) return;
    scheduleStripeLog({ level: 'error', eventType, message: failure, userId: user.uid, error: c.error });
    c.res = c.json({ error: failure }, status);
  });

// サインイン時の顧客登録と申込は並行するため、どちらからも同じ冪等キーで作成する。
const ensureCustomerId = async ({ uid: userId, email, name }: BillingUser, customerId: string | undefined) => {
  if (customerId) return customerId;
  const stripe = await getStripeClient();
  const customer = await stripe.customers.create(
    { email, name, metadata: { userId } },
    { idempotencyKey: `firebase-user-${userId}` },
  );
  await updateUserById(userId, { stripeCustomerId: customer.id });
  return customer.id;
};

export const stripeApp = new Hono()
  .basePath(basePath)
  .post('/create-customer', customerApi('Failed to create customer'), async (c) => {
    const { user } = c.var;
    const userDoc = await getUserById(user.uid);
    if (!userDoc) return c.json({ error: 'User not found' }, 409);

    return c.json({ customerId: await ensureCustomerId(user, userDoc.stripeCustomerId) });
  })
  .post(
    '/create-checkout-session',
    customerApi('Failed to create checkout session'),
    vValidator('json', checkoutRequestSchema),
    async (c) => {
      const payload = c.req.valid('json');
      const { user } = c.var;
      const userDoc = await getUserById(user.uid);
      if (!userDoc) return c.json({ error: 'Stripe customer not found' }, 400);
      if (userDoc.plan === 'pro') return c.json({ error: 'User already has an active subscription' }, 409);

      const customerId = await ensureCustomerId(user, userDoc.stripeCustomerId);
      const metadata = { ...payload, userId: user.uid };
      const session = await (
        await getStripeClient()
      ).checkout.sessions.create({
        mode: 'subscription',
        customer: customerId,
        line_items: [{ price: getPriceId(payload.interval), quantity: 1 }],
        integration_identifier: 'dicespec_pro_fdqshezy',
        success_url: `${runtimeEnv.appOrigin}/profile?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${runtimeEnv.appOrigin}/profile`,
        client_reference_id: user.uid,
        allow_promotion_codes: true,
        metadata,
        subscription_data: { metadata },
      });
      return c.json(checkoutLink(session));
    },
  )
  .post(
    '/checkout-status',
    customerApi('Failed to confirm checkout', 502),
    vValidator('json', checkoutStatusRequestSchema),
    async (c) => c.json(await readCheckoutStatus(c.var.user.uid, c.req.valid('json').sessionId)),
  )
  .post(
    '/create-portal-session',
    customerApi('Failed to create portal session'),
    vValidator('json', portalRequestSchema),
    async (c) => {
      const customerId = (await getUserById(c.var.user.uid))?.stripeCustomerId;
      if (!customerId) return c.json({ error: 'Stripe customer not found' }, 400);

      const session = await (
        await getStripeClient()
      ).billingPortal.sessions.create({
        customer: customerId,
        return_url: `${runtimeEnv.appOrigin}/profile`,
      });
      return c.json({ url: session.url });
    },
  )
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
