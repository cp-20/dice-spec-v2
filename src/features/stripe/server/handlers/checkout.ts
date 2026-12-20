import type { Stripe } from 'stripe';
import * as v from 'valibot';

import { billingIntervalLabels, subscriptionMetadataSchema } from '@/features/stripe/contract';

import { getSubscriptionUser } from '../billingStore';
import { isCheckoutPaid } from '../checkoutStatus';
import { getSubscriptionById } from '../clients';
import { summarizeSubscriptionDiscounts } from '../discounts';
import { isStaleSubscription, planForSubscriptionStatus } from '../subscriptionState';
import type { HandlerResult } from './types';
import { StripeWebhookHandlerError } from './types';

const getSubscriptionIdFromCheckoutSession = (session: Stripe.Checkout.Session): string | null => {
  if (!session.subscription) {
    return null;
  }

  return typeof session.subscription === 'string' ? session.subscription : session.subscription.id;
};

const getCheckoutCurrency = (session: Stripe.Checkout.Session): string | null => {
  if (typeof session.currency !== 'string') {
    return null;
  }

  return session.currency.toUpperCase();
};

export const handleCheckout = async (
  eventType:
    | 'checkout.session.completed'
    | 'checkout.session.async_payment_succeeded'
    | 'checkout.session.async_payment_failed',
  session: Stripe.Checkout.Session,
): Promise<HandlerResult> => {
  const metadata = v.safeParse(subscriptionMetadataSchema, session.metadata);
  if (!metadata.success) {
    return {
      ok: false,
      error: new StripeWebhookHandlerError({
        message: 'Invalid metadata in checkout session',
        eventType,
        details: { sessionId: session.id, metadata: session.metadata, errors: metadata.issues },
        fatal: false,
      }),
    };
  }

  const { userId, interval: billingInterval } = metadata.output;

  if (eventType === 'checkout.session.async_payment_failed' || !isCheckoutPaid(session)) {
    const failed = eventType === 'checkout.session.async_payment_failed';
    return {
      ok: true,
      log: {
        level: failed ? 'warning' : 'info',
        eventType,
        userId,
        notify: failed,
        message: failed ? '遅延決済に失敗しました' : 'Checkoutの決済確定を待っています',
        details: { action: failed ? 'checkout_payment_failed' : 'checkout_payment_pending', sessionId: session.id },
      },
    };
  }
  const subscriptionId = getSubscriptionIdFromCheckoutSession(session);
  if (!subscriptionId) {
    return {
      ok: false,
      error: new StripeWebhookHandlerError({
        message: 'Checkout session is missing a subscription',
        eventType,
        userId,
        fatal: true,
      }),
    };
  }

  try {
    const [subscription, userDoc] = await Promise.all([
      getSubscriptionById(subscriptionId),
      getSubscriptionUser(userId),
    ]);
    if (await isStaleSubscription(userDoc, subscription)) {
      return {
        ok: true,
        log: {
          level: 'warning',
          eventType,
          message: '現在の契約より古い Checkout イベントを無視しました',
          userId,
          details: {
            action: 'stale_subscription_ignored',
            subscriptionId,
            currentSubscriptionId: userDoc.stripeSubscriptionId,
          },
        },
      };
    }

    const plan = planForSubscriptionStatus(subscription.status);
    return {
      ok: true,
      change: { userId, updateTime: userDoc.updateTime, plan, stripeSubscriptionId: subscription.id },
      log: {
        level: 'success',
        eventType,
        message: `ユーザーがPROプラン (${billingIntervalLabels[billingInterval]}) を契約しました`,
        notify: true,
        userId,
        details: {
          action: 'subscription_started',
          sessionId: session.id,
          sessionStatus: session.status,
          paymentStatus: session.payment_status,
          subscriptionId,
          subscriptionStatus: subscription.status,
          billingInterval,
          amountTotal: session.amount_total,
          currency: getCheckoutCurrency(session),
          discounts: summarizeSubscriptionDiscounts(subscription),
        },
      },
    };
  } catch (error) {
    return {
      ok: false,
      error: new StripeWebhookHandlerError({
        message: 'ユーザーのアップグレードに失敗しました',
        eventType,
        userId,
        fatal: true,
        cause: error,
      }),
    };
  }
};
