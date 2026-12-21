import type Stripe from 'stripe';

import { runtimeEnv } from '@/shared/lib/env';

import { commitWebhookEvent, hasProcessedEvent } from './billingStore';
import { getStripeClient } from './clients';
import { handleCheckout } from './handlers/checkout';
import { handleCustomerCreated } from './handlers/customer';
import {
  handleInvoicePaid,
  handleInvoicePaymentFailed,
  handleInvoicePaymentActionRequired,
  handleInvoiceFinalizationFailed,
} from './handlers/invoice';
import { handleSubscription } from './handlers/subscription';
import type { HandlerResult } from './handlers/types';
import { scheduleStripeLog } from './logger';

export const appendEventContext = (details: Record<string, unknown> | undefined, event: Stripe.Event) => ({
  ...details,
  eventId: event.id,
  eventCreatedAt: new Date(event.created * 1000).toISOString(),
  livemode: event.livemode,
});

const reportResult = (result: HandlerResult, event: Stripe.Event) => {
  if (result.ok) {
    if (result.log) {
      scheduleStripeLog({ ...result.log, details: appendEventContext(result.log.details, event) });
    }
    return;
  }

  scheduleStripeLog({
    level: result.error.fatal ? 'error' : 'warning',
    eventType: result.error.eventType,
    message: result.error.message,
    notify: true,
    userId: result.error.userId,
    details: appendEventContext(result.error.details, event),
    error: result.error.cause ?? result.error,
  });
  if (result.error.fatal) throw result.error;
};

export const constructStripeEvent = async (body: string, signature: string) => {
  try {
    return await (
      await getStripeClient()
    ).webhooks.constructEventAsync(body, signature, runtimeEnv.stripe.webhookSecret);
  } catch (error) {
    console.error('Webhook signature verification failed:', error);
    scheduleStripeLog({
      level: 'warning',
      eventType: 'webhook',
      message: 'Webhook signature verification failed',
      error,
    });
    return null;
  }
};

const prepareEvent = async (event: Stripe.Event): Promise<HandlerResult> => {
  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
    case 'checkout.session.async_payment_failed':
      return handleCheckout(event.type, event.data.object);
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
      return handleSubscription(event.type, {
        subscription: event.data.object,
        previousAttributes: event.data.previous_attributes,
      });
    case 'customer.created':
      return handleCustomerCreated(event.data.object);
    case 'invoice.paid':
      return handleInvoicePaid(event.data.object);
    case 'invoice.payment_failed':
      return handleInvoicePaymentFailed(event.data.object);
    case 'invoice.payment_action_required':
      return handleInvoicePaymentActionRequired(event.data.object);
    case 'invoice.finalization_failed':
      return handleInvoiceFinalizationFailed(event.data.object);
    case 'billing_portal.session.created':
      return { ok: true };
    default:
      return {
        ok: true,
        log: {
          level: 'info',
          eventType: event.type,
          message: 'Unhandled webhook event type',
        },
      };
  }
};

export const processStripeEvent = async (event: Stripe.Event) => {
  if (await hasProcessedEvent(event.id)) return;
  const result = await prepareEvent(event);
  if (!result.ok && result.error.fatal) return reportResult(result, event);
  if (await commitWebhookEvent(event.id, result.ok ? result.change : undefined)) reportResult(result, event);
};
