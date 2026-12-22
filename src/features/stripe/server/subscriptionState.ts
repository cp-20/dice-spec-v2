import { getSubscriptionById } from './clients';
import type { SubscriptionPayload } from './handlers/types';

export const planForSubscriptionStatus = (status: SubscriptionPayload['status']) =>
  status === 'active' || status === 'trialing' || status === 'past_due' ? 'pro' : 'free';

export const isStaleSubscription = async (
  { stripeSubscriptionId }: { stripeSubscriptionId?: string },
  candidate: SubscriptionPayload,
) => {
  if (!stripeSubscriptionId || stripeSubscriptionId === candidate.id) return false;

  const currentSubscription = await getSubscriptionById(stripeSubscriptionId);
  return candidate.created <= currentSubscription.created;
};
