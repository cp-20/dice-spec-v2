import * as v from 'valibot';

import { billingIntervalLabels, subscriptionMetadataSchema } from '@/features/stripe/contract';

import { getSubscriptionUser, type SubscriptionChange } from '../billingStore';
import { getSubscriptionById } from '../clients';
import { isStaleSubscription, planForSubscriptionStatus } from '../subscriptionState';
import type { HandlerResult, SubscriptionPayload, SubscriptionUpdatedPayload } from './types';
import { StripeWebhookHandlerError } from './types';

const failureMessages = {
  'customer.subscription.created': 'サブスクリプションの作成反映に失敗しました',
  'customer.subscription.updated': 'サブスクリプションの更新に失敗しました',
  'customer.subscription.deleted': 'サブスクリプションの解除に失敗しました',
};

const normalizePlan = (plan: unknown) => (plan === 'free' || plan === 'pro' ? plan : 'unknown');

const formatUnixTimeToIso = (unixTime: number | null | undefined): string | null => {
  if (typeof unixTime !== 'number') {
    return null;
  }

  return new Date(unixTime * 1000).toISOString();
};

const calcRemainingDays = (unixTime: number | null | undefined): number | null => {
  if (typeof unixTime !== 'number') {
    return null;
  }

  const millisPerDay = 1000 * 60 * 60 * 24;
  const remainingMillis = unixTime * 1000 - Date.now();

  return Math.max(0, Math.ceil(remainingMillis / millisPerDay));
};

const describeUpdate = (
  current: SubscriptionPayload,
  previousCancelAtPeriodEnd: unknown,
  previousStatus: string | undefined,
  cancelAt: string | null,
  remainingDays: number | null,
) => {
  if (previousCancelAtPeriodEnd === false && current.cancel_at_period_end) {
    const daysText = remainingDays === null ? '不明' : `${remainingDays}日`;
    return {
      action: 'cancellation_scheduled',
      notify: true,
      message: `サブスクリプションの解約が予約されました (終了予定: ${cancelAt ?? '不明'}, 残り ${daysText})`,
    };
  }
  if (previousCancelAtPeriodEnd === true && !current.cancel_at_period_end) {
    return {
      action: 'cancellation_resumed',
      notify: true,
      message: 'サブスクリプションの解約予約が取り消されました (契約は継続されます)',
    };
  }
  if (previousStatus && previousStatus !== current.status) {
    return {
      action: 'subscription_status_changed',
      notify: false,
      message: `サブスクリプションの状態が ${previousStatus} から ${current.status} に更新されました`,
    };
  }
  return { action: 'subscription_updated', notify: false, message: 'サブスクリプション情報が更新されました' };
};

export const handleSubscription = async (
  eventType: keyof typeof failureMessages,
  { subscription, previousAttributes }: SubscriptionUpdatedPayload,
): Promise<HandlerResult> => {
  const metadata = v.safeParse(subscriptionMetadataSchema, subscription.metadata);
  if (!metadata.success) {
    return {
      ok: false,
      error: new StripeWebhookHandlerError({
        message: 'Invalid subscription metadata',
        eventType,
        details: { subscriptionId: subscription.id, metadata: subscription.metadata, errors: metadata.issues },
        fatal: false,
      }),
    };
  }

  const { userId, interval: billingInterval } = metadata.output;
  try {
    // 終了した契約は取得できないことがあるため、削除時のみイベントの内容を使う。
    const deleted = eventType === 'customer.subscription.deleted';
    const [userDoc, current] = await Promise.all([
      getSubscriptionUser(userId),
      deleted ? subscription : getSubscriptionById(subscription.id),
    ]);
    if (await isStaleSubscription(userDoc, current)) {
      return {
        ok: true,
        log: {
          level: 'warning',
          eventType,
          message: '現在の契約とは異なる古いサブスクリプションイベントを無視しました',
          userId,
          details: {
            action: 'stale_subscription_ignored',
            subscriptionId: subscription.id,
            currentSubscriptionId: userDoc.stripeSubscriptionId,
          },
        },
      };
    }

    const status = current.status;
    const change: SubscriptionChange = {
      userId,
      updateTime: userDoc.updateTime,
      plan: deleted ? 'free' : planForSubscriptionStatus(status),
      stripeSubscriptionId: current.id,
    };
    const cancelAt = formatUnixTimeToIso(current.cancel_at);
    const canceledAt = formatUnixTimeToIso(current.canceled_at);
    if (eventType === 'customer.subscription.created') {
      return {
        ok: true,
        change,
        log: {
          level: 'success',
          eventType,
          message: `PROプラン (${billingIntervalLabels[billingInterval]}) のサブスクリプションが作成されました`,
          userId,
          details: {
            action: 'subscription_created',
            subscriptionId: current.id,
            status,
            billingInterval,
            cancelAtPeriodEnd: current.cancel_at_period_end,
            cancelAt,
            canceledAt,
          },
        },
      };
    }

    const changes = { plan: { before: normalizePlan(userDoc.plan), after: change.plan } };
    const endedAt = formatUnixTimeToIso(current.ended_at);
    const cancellation = {
      cancellationReason: current.cancellation_details?.reason,
      cancellationFeedback: current.cancellation_details?.feedback,
      hasCancellationComment: Boolean(current.cancellation_details?.comment),
    };
    if (deleted) {
      return {
        ok: true,
        change,
        log: {
          level: 'success',
          eventType,
          message: 'サブスクリプションが終了し、無料プランに移行しました',
          notify: true,
          userId,
          details: {
            action: 'subscription_expired',
            subscriptionId: subscription.id,
            status,
            billingInterval,
            changes,
            endedAt,
            canceledAt,
            cancelAt,
            ...cancellation,
          },
        },
      };
    }

    const remainingDays = calcRemainingDays(current.cancel_at);
    const previousCancelAtPeriodEnd = previousAttributes?.cancel_at_period_end;
    const previousStatus = typeof previousAttributes?.status === 'string' ? previousAttributes.status : undefined;
    const { action, message, notify } = describeUpdate(
      current,
      previousCancelAtPeriodEnd,
      previousStatus,
      cancelAt,
      remainingDays,
    );

    return {
      ok: true,
      change,
      log: {
        level: 'success',
        eventType,
        message,
        notify,
        userId,
        details: {
          action,
          subscriptionId: subscription.id,
          status,
          previousStatus,
          billingInterval,
          changes,
          cancelAtPeriodEnd: current.cancel_at_period_end,
          remainingDays,
          cancelAt,
          canceledAt,
          endedAt,
          ...cancellation,
        },
      },
    };
  } catch (error) {
    return {
      ok: false,
      error: new StripeWebhookHandlerError({
        message: failureMessages[eventType],
        eventType,
        userId,
        fatal: true,
        cause: error,
      }),
    };
  }
};
