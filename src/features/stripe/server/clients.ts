import type Stripe from 'stripe';

import type { BillingInterval } from '@/features/stripe/contract';
import { testEnv } from '@/shared/lib/env';

import { serverEnv } from './env';

let stripePromise: Promise<Stripe> | null = null;

export const getStripeClient = () => {
  stripePromise ??= import('stripe').then(
    ({ default: Stripe }) =>
      new Stripe(serverEnv('STRIPE_SECRET_KEY'), {
        ...(testEnv?.servicesPort && { host: '127.0.0.1', port: testEnv.servicesPort, protocol: 'http' as const }),
        httpClient: Stripe.createFetchHttpClient(),
      }),
  );
  return stripePromise;
};

export const getSubscriptionById = async (subscriptionId: string) =>
  (await getStripeClient()).subscriptions.retrieve(subscriptionId, { expand: ['discounts'] });

export const isMissingStripeResource = (stripe: Stripe, error: unknown) =>
  error instanceof stripe.errors.StripeInvalidRequestError && error.code === 'resource_missing';

const priceVariables = { monthly: 'STRIPE_PRICE_ID_PRO_MONTHLY', yearly: 'STRIPE_PRICE_ID_PRO_YEARLY' } as const;
export const getPriceId = (interval: BillingInterval) => serverEnv(priceVariables[interval]);
