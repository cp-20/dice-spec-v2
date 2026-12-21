import * as v from 'valibot';

const billingIntervalSchema = v.picklist(['monthly', 'yearly']);
export type BillingInterval = v.InferOutput<typeof billingIntervalSchema>;
export const billingIntervalLabels: Record<BillingInterval, string> = { monthly: '月額', yearly: '年額' };

export const checkoutStatusRequestSchema = v.object({
  sessionId: v.pipe(v.string(), v.maxLength(255), v.regex(/^cs_[A-Za-z0-9_-]+$/)),
});

export type CheckoutStatus =
  | { status: 'unavailable' | 'pending' }
  | { status: 'confirmed'; subscriptionId: string; interval: BillingInterval; amount: number };

// 料金表に表示する割引前の金額 (円)。購入イベントには決済ごとの確定額を使う。
export const PRO_PRICE_JPY: Record<BillingInterval, number> = { monthly: 300, yearly: 3000 };

export const checkoutRequestSchema = v.object({
  type: v.literal('subscription.pro'),
  interval: billingIntervalSchema,
});

export const subscriptionMetadataSchema = v.object({
  ...checkoutRequestSchema.entries,
  userId: v.string(),
});

export const customerMetadataSchema = v.object({ userId: v.string() });
export const portalRequestSchema = v.object({});
