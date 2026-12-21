import type { Stripe } from 'stripe';
import * as v from 'valibot';

import { type BillingInterval, subscriptionMetadataSchema } from '@/features/stripe/contract';

import { getStripeClient, getSubscriptionById, isMissingStripeResource } from '../clients';
import { type DiscountSummary, summarizeSubscriptionDiscounts } from '../discounts';
import type { HandlerResult, InvoicePayload, SubscriptionPayload } from './types';
import { StripeWebhookHandlerError } from './types';

type InvoiceEventType =
  | 'invoice.paid'
  | 'invoice.payment_failed'
  | 'invoice.payment_action_required'
  | 'invoice.finalization_failed';

const formatUnixTimeToIso = (unixTime: number | null | undefined): string | null => {
  if (typeof unixTime !== 'number') {
    return null;
  }

  return new Date(unixTime * 1000).toISOString();
};

const getSubscriptionIdFromInvoice = (invoice: InvoicePayload): string | null => {
  const subscription = invoice.parent?.subscription_details?.subscription;

  if (!subscription) {
    return null;
  }

  return typeof subscription === 'string' ? subscription : subscription.id;
};

const getInvoiceCurrency = (invoice: InvoicePayload): string | null => {
  if (typeof invoice.currency !== 'string') {
    return null;
  }

  return invoice.currency.toUpperCase();
};

const loadSubscriptionContext = async (
  eventType: InvoiceEventType,
  invoice: InvoicePayload,
): Promise<
  | {
      ok: true;
      context: {
        userId: string;
        subscriptionId: string;
        billingInterval: BillingInterval;
        discounts: DiscountSummary[];
      };
    }
  | {
      ok: false;
      result: HandlerResult;
    }
> => {
  const subscriptionId = getSubscriptionIdFromInvoice(invoice);

  if (!subscriptionId) {
    return {
      ok: false,
      result: { ok: true },
    };
  }

  let subscription: SubscriptionPayload;

  try {
    subscription = await getSubscriptionById(subscriptionId);
  } catch (error) {
    // 存在しない契約だけを警告で終え、認証や通信の障害時は再送できるようにする。
    const missing = isMissingStripeResource(await getStripeClient(), error);
    return {
      ok: false,
      result: {
        ok: false,
        error: new StripeWebhookHandlerError({
          message: 'Failed to retrieve subscription for invoice webhook',
          eventType,
          details: {
            invoiceId: invoice.id,
            subscriptionId,
          },
          fatal: !missing,
          cause: error,
        }),
      },
    };
  }

  const metadata = v.safeParse(subscriptionMetadataSchema, subscription.metadata);
  if (!metadata.success) {
    return {
      ok: false,
      result: {
        ok: false,
        error: new StripeWebhookHandlerError({
          message: 'Invalid subscription metadata in invoice webhook',
          eventType,
          details: {
            invoiceId: invoice.id,
            subscriptionId,
            metadata: subscription.metadata,
            errors: metadata.issues,
          },
          fatal: false,
        }),
      },
    };
  }

  const { userId, interval } = metadata.output;

  return {
    ok: true,
    context: {
      userId,
      subscriptionId,
      billingInterval: interval,
      discounts: summarizeSubscriptionDiscounts(subscription),
    },
  };
};

const getPaidMessage = (billingReason: Stripe.Invoice.BillingReason | null): string => {
  switch (billingReason) {
    case 'subscription_cycle':
      return 'サブスクリプションが自動更新されました';
    case 'subscription_create':
      return 'サブスクリプションの初回請求が完了しました';
    default:
      return 'サブスクリプション請求の支払いが完了しました';
  }
};

const getPaymentFailedMessage = (billingReason: Stripe.Invoice.BillingReason | null): string => {
  if (billingReason === 'subscription_cycle') {
    return 'サブスクリプションの自動更新決済に失敗しました';
  }

  return 'サブスクリプション請求の決済に失敗しました';
};

export const handleInvoicePaid = async (invoice: InvoicePayload): Promise<HandlerResult> => {
  const context = await loadSubscriptionContext('invoice.paid', invoice);

  if (!context.ok) {
    return context.result;
  }

  const { userId, subscriptionId, billingInterval, discounts } = context.context;

  return {
    ok: true,
    log: {
      level: 'success',
      eventType: 'invoice.paid',
      message: getPaidMessage(invoice.billing_reason),
      notify: invoice.billing_reason === 'subscription_cycle',
      userId,
      details: {
        action: invoice.billing_reason === 'subscription_cycle' ? 'subscription_renewal_succeeded' : 'invoice_paid',
        invoiceId: invoice.id,
        invoiceStatus: invoice.status,
        hostedInvoiceUrl: invoice.hosted_invoice_url,
        subscriptionId,
        billingInterval,
        amountPaid: invoice.amount_paid,
        currency: getInvoiceCurrency(invoice),
        billingReason: invoice.billing_reason,
        paidAt: formatUnixTimeToIso(invoice.status_transitions.paid_at),
        discounts,
      },
    },
  };
};

export const handleInvoicePaymentFailed = async (invoice: InvoicePayload): Promise<HandlerResult> => {
  const context = await loadSubscriptionContext('invoice.payment_failed', invoice);

  if (!context.ok) {
    return context.result;
  }

  const { userId, subscriptionId, billingInterval, discounts } = context.context;

  return {
    ok: true,
    log: {
      level: 'warning',
      eventType: 'invoice.payment_failed',
      message: getPaymentFailedMessage(invoice.billing_reason),
      notify: true,
      userId,
      details: {
        action: 'subscription_payment_failed',
        invoiceId: invoice.id,
        invoiceStatus: invoice.status,
        hostedInvoiceUrl: invoice.hosted_invoice_url,
        subscriptionId,
        billingInterval,
        amountDue: invoice.amount_due,
        currency: getInvoiceCurrency(invoice),
        attemptCount: invoice.attempt_count,
        billingReason: invoice.billing_reason,
        nextPaymentAttempt: formatUnixTimeToIso(invoice.next_payment_attempt),
        discounts,
      },
    },
  };
};

const createInvoiceAttentionHandler = (
  eventType: 'invoice.payment_action_required' | 'invoice.finalization_failed',
) => {
  return async (invoice: InvoicePayload): Promise<HandlerResult> => {
    const context = await loadSubscriptionContext(eventType, invoice);

    if (!context.ok) {
      return context.result;
    }

    const { userId, subscriptionId, billingInterval, discounts } = context.context;
    const finalizationError = invoice.last_finalization_error;

    return {
      ok: true,
      log: {
        level: 'warning',
        eventType,
        message:
          eventType === 'invoice.payment_action_required'
            ? 'サブスクリプション決済に追加認証が必要です'
            : 'サブスクリプション請求書の確定に失敗しました',
        notify: true,
        userId,
        details: {
          action:
            eventType === 'invoice.payment_action_required' ? 'payment_action_required' : 'invoice_finalization_failed',
          invoiceId: invoice.id,
          invoiceStatus: invoice.status,
          hostedInvoiceUrl: invoice.hosted_invoice_url,
          subscriptionId,
          billingInterval,
          amountDue: invoice.amount_due,
          currency: getInvoiceCurrency(invoice),
          billingReason: invoice.billing_reason,
          attemptCount: invoice.attempt_count,
          nextPaymentAttempt: formatUnixTimeToIso(invoice.next_payment_attempt),
          failureCode: finalizationError?.code,
          failureMessage: finalizationError?.message,
          automaticTaxStatus: invoice.automatic_tax?.status,
          discounts,
        },
      },
    };
  };
};

export const handleInvoicePaymentActionRequired = createInvoiceAttentionHandler('invoice.payment_action_required');

export const handleInvoiceFinalizationFailed = createInvoiceAttentionHandler('invoice.finalization_failed');
