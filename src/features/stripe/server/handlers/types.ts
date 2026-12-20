import type Stripe from 'stripe';

import type { SubscriptionChange } from '../billingStore';

export type SubscriptionPayload = Stripe.Subscription;

export type InvoicePayload = Stripe.Invoice;

export type SubscriptionUpdatedPayload = {
  subscription: SubscriptionPayload;
  previousAttributes?: Record<string, unknown>;
};

type HandlerLogLevel = 'info' | 'success' | 'warning';

type HandlerLog = {
  level: HandlerLogLevel;
  eventType: string;
  message: string;
  notify?: boolean;
  userId?: string;
  details?: Record<string, unknown>;
};

export class StripeWebhookHandlerError extends Error {
  readonly eventType: string;
  readonly userId?: string;
  readonly details?: Record<string, unknown>;
  readonly fatal: boolean;
  readonly cause?: unknown;

  constructor(params: {
    message: string;
    eventType: string;
    userId?: string;
    details?: Record<string, unknown>;
    fatal: boolean;
    cause?: unknown;
  }) {
    super(params.message);
    this.name = 'StripeWebhookHandlerError';
    this.eventType = params.eventType;
    this.userId = params.userId;
    this.details = params.details;
    this.fatal = params.fatal;
    this.cause = params.cause;
  }
}

export type HandlerResult =
  | {
      ok: true;
      log?: HandlerLog;
      change?: SubscriptionChange;
    }
  | {
      ok: false;
      error: StripeWebhookHandlerError;
    };
