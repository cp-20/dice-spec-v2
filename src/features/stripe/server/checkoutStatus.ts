import type { Stripe } from 'stripe';
import * as v from 'valibot';

import {
  type BillingInterval,
  type CheckoutStatus,
  PRO_PRICE_JPY,
  subscriptionMetadataSchema,
} from '@/features/stripe/contract';

import { getUserById } from './billingStore';
import { getPriceId, getStripeClient, isMissingStripeResource } from './clients';

export const checkoutLink = (
  session: Pick<Stripe.Checkout.Session, 'id' | 'url' | 'currency' | 'amount_total'>,
  interval: BillingInterval,
) => {
  if (!session.url) throw new Error('Checkout session has no payment URL');
  const { currency, amount_total: amount } = session;
  const displayed = PRO_PRICE_JPY[interval];
  if (currency !== 'jpy' || amount !== displayed) {
    throw new Error(
      `Stripeの請求額 ${amount} ${currency} が表示額 ${displayed} jpy (${interval}) と違うため申込を止めました。PRO_PRICE_JPY かStripeの価格を直してください`,
    );
  }
  return { sessionId: session.id, url: session.url };
};

export const isCheckoutPaid = (session: Stripe.Checkout.Session) =>
  session.status === 'complete' &&
  (session.payment_status === 'paid' ||
    (session.payment_status === 'no_payment_required' && session.amount_total === 0));

// 戻り先のURLは照会のきっかけにだけ使う。契約を変更するのはWebhookの役割。
export const readCheckoutStatus = async (userId: string, sessionId: string): Promise<CheckoutStatus> => {
  const user = await getUserById(userId);
  if (!user?.stripeCustomerId) return { status: 'unavailable' };
  const stripe = await getStripeClient();
  const session = await stripe.checkout.sessions
    .retrieve(sessionId, { expand: ['line_items'] })
    .catch((error: unknown) => {
      if (isMissingStripeResource(stripe, error)) return null;
      throw error;
    });
  if (
    !session ||
    session.customer !== user.stripeCustomerId ||
    session.client_reference_id !== userId ||
    session.mode !== 'subscription' ||
    session.status !== 'complete' ||
    !session.subscription
  ) {
    return { status: 'unavailable' };
  }

  const metadata = v.safeParse(subscriptionMetadataSchema, session.metadata);
  const items = session.line_items;
  if (
    !metadata.success ||
    metadata.output.userId !== userId ||
    !items ||
    items.has_more ||
    items.data.length !== 1 ||
    items.data[0]?.quantity !== 1 ||
    items.data[0].price?.id !== getPriceId(metadata.output.interval)
  ) {
    return { status: 'unavailable' };
  }

  const amount = session.amount_total;
  if (
    session.currency !== 'jpy' ||
    amount === null ||
    !Number.isSafeInteger(amount) ||
    amount < 0 ||
    (session.payment_status !== 'unpaid' && !isCheckoutPaid(session))
  ) {
    return { status: 'unavailable' };
  }
  if (
    session.payment_status === 'unpaid' ||
    user.plan !== 'pro' ||
    user.stripeSubscriptionId !== session.subscription
  ) {
    return { status: 'pending' };
  }
  return { status: 'confirmed', subscriptionId: user.stripeSubscriptionId, interval: metadata.output.interval, amount };
};
