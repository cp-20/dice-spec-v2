import type Stripe from 'stripe';

import type { BillingInterval } from '@/features/stripe/contract';
import { runtimeEnv, testEnv } from '@/shared/lib/env';

let stripePromise: Promise<Stripe> | null = null;

export const getStripeClient = () => {
  stripePromise ??= import('stripe').then(
    ({ default: Stripe }) =>
      new Stripe(runtimeEnv.stripe.secretKey, {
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

const priceKeys = { monthly: 'priceIdProMonthly', yearly: 'priceIdProYearly' } as const satisfies Record<
  BillingInterval,
  keyof typeof runtimeEnv.stripe
>;
export const getPriceId = (interval: BillingInterval) => runtimeEnv.stripe[priceKeys[interval]];
