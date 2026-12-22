import Stripe from 'stripe';

import { setupBillingIntegration } from '@/test/billing';

import { createCheckoutSession, createCustomer, getCheckoutStatus } from '../api';
import { updateUserById } from './billingStore';
import { sendStripeLog } from './logger';

const billing = setupBillingIntegration();
const user = () => billing.read('users/' + billing.uid());
const metadata = (interval = 'monthly') => ({ type: 'subscription.pro', userId: billing.uid(), interval });
const subscribe = (id = 'sub_current', created = 200, status: Stripe.Subscription.Status = 'active') => {
  const subscription = { id, created, status, metadata: metadata(), discounts: [], cancel_at_period_end: false };
  billing.subscriptions.set(id, subscription);
  return subscription;
};
const deliver = async (
  type: string,
  object: object,
  previous?: object,
  signature: 'valid' | 'absent' | 'mismatch' = 'valid',
  id = `evt_${crypto.randomUUID()}`,
) => {
  const payload = JSON.stringify({
    id,
    object: 'event',
    type,
    created: 1_700_000_000,
    livemode: false,
    data: { object, previous_attributes: previous },
  });
  const header = await Stripe.webhooks.generateTestHeaderStringAsync({
    payload,
    secret: 'whsec_dicespec_local',
    cryptoProvider: Stripe.createSubtleCryptoProvider(),
  });
  return fetch(`${location.origin}/api/stripe/webhook`, {
    method: 'POST',
    body: signature === 'mismatch' ? payload + ' ' : payload,
    headers: signature === 'absent' ? {} : { 'stripe-signature': header },
  });
};

beforeEach(async () => {
  await billing.seed(`users/${billing.uid()}`, { plan: 'free', stripeSubscriptionId: '' });
});

test('Web Cryptoの署名が本文と一致するイベントだけで契約を変更する', async () => {
  const subscription = subscribe();
  for (const signature of ['absent', 'mismatch'] as const) {
    const response = await deliver(
      'customer.subscription.created',
      subscription,
      undefined,
      signature,
      'evt_unverified',
    );
    expect(await billing.exists('stripeWebhookEvents/evt_unverified')).toBe(false);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: signature === 'absent' ? 'Missing signature' : 'Invalid signature',
    });
    expect((await user())?.plan).toBe('free');
  }
  const response = await deliver('customer.subscription.created', subscription);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ received: true });
  expect(await user()).toMatchObject({ plan: 'pro', stripeSubscriptionId: subscription.id });
  expect(billing.audit.at(-1)).toMatchObject({
    eventType: 'customer.subscription.created',
    details: { action: 'subscription_created', livemode: false, eventCreatedAt: '2023-11-14T22:13:20.000Z' },
  });
});

test.each(['monthly', 'yearly'])('Checkoutの %s の試用契約を保存し、本契約と同じ権限を与える', async (interval) => {
  const subscription = subscribe('sub_trial', 100, 'trialing');
  const session = {
    id: 'cs_trial',
    subscription: interval === 'monthly' ? subscription.id : { id: subscription.id },
    status: 'complete',
    payment_status: 'paid',
    amount_total: 0,
    currency: interval === 'monthly' ? 'jpy' : null,
    metadata: metadata(interval),
  };
  expect((await deliver('checkout.session.completed', session)).status).toBe(200);
  expect(await user()).toMatchObject({ plan: 'pro', stripeSubscriptionId: subscription.id });
  expect(billing.notifications).toHaveLength(1);
  expect(billing.audit[0]).toMatchObject({
    details: { action: 'subscription_started', billingInterval: interval, subscriptionStatus: 'trialing' },
  });
});

test('遅延決済は未払いの完了通知でPROを付与せず、失敗を通知し、成功で反映する', async () => {
  const sub = subscribe('sub_delayed');
  const session = {
    id: 'cs_delayed',
    status: 'complete',
    payment_status: 'unpaid',
    amount_total: 300,
    currency: 'jpy',
    subscription: sub.id,
    metadata: metadata(),
  };
  expect((await deliver('checkout.session.completed', session)).status).toBe(200);
  expect((await user())?.plan).toBe('free');
  expect(billing.notifications).toHaveLength(0);
  expect(billing.audit.at(-1)).toMatchObject({ details: { action: 'checkout_payment_pending' } });
  await deliver('checkout.session.async_payment_failed', session);
  expect((await user())?.plan).toBe('free');
  expect(billing.notifications).toHaveLength(1);
  expect(billing.audit.at(-1)).toMatchObject({ eventType: 'checkout.session.async_payment_failed', level: 'warning' });
  await deliver('checkout.session.async_payment_succeeded', { ...session, payment_status: 'paid' });
  expect(await user()).toMatchObject({ plan: 'pro', stripeSubscriptionId: sub.id });
  expect(billing.audit.at(-1)).toMatchObject({
    eventType: 'checkout.session.async_payment_succeeded',
    details: { action: 'subscription_started' },
  });
});

test.each([
  ['monthly', 0, 'no_payment_required'],
  ['yearly', 2200, 'paid'],
] as const)(
  '割引後のCheckout (%s、%i円) はWebhookで契約確定後に同じ金額を照会・通知できる',
  async (interval, amount, payment) => {
    const { customerId } = await createCustomer();
    const { sessionId } = await createCheckoutSession({ interval });
    const session = billing.checkouts.get(sessionId)!;
    const sub = subscribe('sub_discounted');
    billing.subscriptions.set(sub.id, { ...sub, metadata: metadata(interval), customer: customerId });
    Object.assign(session, { status: 'complete', payment_status: payment, amount_total: amount, subscription: sub.id });
    expect(await getCheckoutStatus(sessionId)).toEqual({ status: 'pending' });
    expect((await deliver('checkout.session.completed', session)).status).toBe(200);
    expect(await user()).toMatchObject({ plan: 'pro', stripeSubscriptionId: sub.id, stripeCustomerId: customerId });
    expect(await getCheckoutStatus(sessionId)).toEqual({
      status: 'confirmed',
      interval,
      amount,
      subscriptionId: sub.id,
    });
    expect(billing.audit.filter((entry) => entry.eventType === 'checkout.session.completed')).toMatchObject([
      {
        details: { sessionId, amountTotal: amount, billingInterval: interval },
      },
    ]);
    expect(billing.notifications).toHaveLength(1);
    expect(billing.notifications[0].description.match(/金額: `JPY\s([\d,]+)`/)?.[1]).toBe(
      amount.toLocaleString('ja-JP'),
    );
  },
);

test('Checkoutの契約参照が失敗したら未変更のまま再送を求め、再送時に保存できる', async () => {
  const session = {
    id: 'cs_retry',
    status: 'complete',
    payment_status: 'paid',
    subscription: 'sub_retry',
    metadata: metadata(),
  };
  const deliverAgain = () => deliver('checkout.session.completed', session, undefined, 'valid', 'evt_retry');
  expect((await deliverAgain()).status).toBe(500);
  expect(await billing.exists('stripeWebhookEvents/evt_retry')).toBe(false);
  expect((await user())?.plan).toBe('free');
  expect(billing.audit.at(-1)?.level).toBe('error');
  subscribe('sub_retry');
  expect((await deliverAgain()).status).toBe(200);
  expect(await billing.exists('stripeWebhookEvents/evt_retry')).toBe(true);
  expect((await user())?.plan).toBe('pro');
  expect((await deliver('checkout.session.completed', { ...session, subscription: null })).status).toBe(500);
});

test('契約開始、更新、解約、Checkoutの遅延イベントは新しい契約を上書きしない', async () => {
  const older = subscribe('sub_old', 100, 'canceled');
  const newer = subscribe('sub_new', 200);
  await deliver('customer.subscription.created', older);
  await deliver('customer.subscription.created', newer);
  const active = await user();
  expect(active).toMatchObject({ plan: 'pro', stripeSubscriptionId: newer.id });
  for (const action of ['created', 'updated', 'deleted']) {
    expect((await deliver('customer.subscription.' + action, older)).status).toBe(200);
    expect(billing.audit.at(-1)).toMatchObject({ level: 'warning', details: { action: 'stale_subscription_ignored' } });
    expect(await user()).toEqual(active);
  }
  const session = {
    id: 'cs_old',
    status: 'complete',
    payment_status: 'paid',
    subscription: older.id,
    metadata: metadata(),
  };
  expect((await deliver('checkout.session.completed', session)).status).toBe(200);
  expect(billing.audit.at(-1)).toMatchObject({ details: { action: 'stale_subscription_ignored' } });
  expect(await user()).toEqual(active);
  expect(
    (await deliver('customer.subscription.deleted', { ...newer, ended_at: 1_700_000_000, canceled_at: 1_700_000_000 }))
      .status,
  ).toBe(200);
  expect(await user()).toMatchObject({ plan: 'free', stripeSubscriptionId: newer.id });
});

test.each(['customer.subscription.created', 'customer.subscription.updated'])(
  '%s は契約を取得できなければ再送を求め、復旧後に最新状態を反映する',
  async (type) => {
    const sub = subscribe();
    const send = () => deliver(type, { ...sub, status: 'incomplete' }, undefined, 'valid', 'evt_retry_subscription');
    billing.subscriptions.delete(sub.id);
    expect((await send()).status).toBe(500);
    expect(await billing.exists('stripeWebhookEvents/evt_retry_subscription')).toBe(false);
    expect(await user()).toEqual({ plan: 'free', stripeSubscriptionId: '' });

    billing.subscriptions.set(sub.id, sub);
    expect((await send()).status).toBe(200);
    expect(await user()).toMatchObject({ plan: 'pro', stripeSubscriptionId: sub.id });
    expect(billing.audit.at(-1)).toMatchObject({ eventType: type, details: { status: 'active' } });
    expect(await billing.exists('stripeWebhookEvents/evt_retry_subscription')).toBe(true);
  },
);

test('解約済みの契約を取得できなくても、終了通知から無料プランに戻す', async () => {
  const sub = subscribe('sub_expired', 200, 'canceled');
  await billing.seed(`users/${billing.uid()}`, { plan: 'pro', stripeSubscriptionId: sub.id });
  billing.subscriptions.delete(sub.id);
  expect((await deliver('customer.subscription.deleted', sub)).status).toBe(200);
  expect(await user()).toMatchObject({ plan: 'free', stripeSubscriptionId: sub.id });
  expect(billing.audit.at(-1)).toMatchObject({
    details: { action: 'subscription_expired', changes: { plan: { before: 'pro', after: 'free' } } },
  });
  expect(billing.notifications).toHaveLength(1);
});

test('更新はイベント到着時の最新契約に従い、支払い再試行中はPROプランを保つ', async () => {
  const event = subscribe();
  for (const [status, plan] of [
    ['active', 'pro'],
    ['past_due', 'pro'],
    ['unpaid', 'free'],
    ['trialing', 'pro'],
    ['canceled', 'free'],
  ] as const) {
    billing.subscriptions.set(event.id, { ...event, status });
    expect(
      (await deliver('customer.subscription.updated', { ...event, status: 'incomplete' }, { status: 'incomplete' }))
        .status,
    ).toBe(200);
    expect(await user()).toMatchObject({ plan, stripeSubscriptionId: event.id });
    expect(billing.audit.at(-1)).toMatchObject({
      message: `サブスクリプションの状態が incomplete から ${status} に更新されました`,
      details: { status, action: 'subscription_status_changed' },
    });
  }
  expect(billing.notifications).toHaveLength(0);
});

test('同じ契約の変更では解約予約とその取り消しだけを通知する', async () => {
  const sub = subscribe();
  const update = async (before: boolean, after: boolean) => {
    billing.subscriptions.set(sub.id, { ...sub, cancel_at_period_end: after, cancel_at: after ? 1_700_000_000 : null });
    expect((await deliver('customer.subscription.updated', sub, { cancel_at_period_end: before })).status).toBe(200);
  };
  await update(false, true);
  expect(billing.audit.at(-1)).toMatchObject({ details: { action: 'cancellation_scheduled', remainingDays: 0 } });
  await update(true, true);
  expect(billing.audit.at(-1)).toMatchObject({ details: { action: 'subscription_updated' } });
  await update(true, false);
  expect(billing.audit.at(-1)).toMatchObject({ details: { action: 'cancellation_resumed' } });
  expect(billing.notifications).toHaveLength(2);
  expect((await user())?.plan).toBe('pro');
});

test.each([
  ['invoice.paid', 'subscription_cycle', 'subscription_renewal_succeeded', 1],
  ['invoice.paid', 'subscription_create', 'invoice_paid', 0],
  ['invoice.paid', 'manual', 'invoice_paid', 0],
  ['invoice.payment_failed', 'subscription_cycle', 'subscription_payment_failed', 1],
  ['invoice.payment_failed', 'subscription_create', 'subscription_payment_failed', 1],
  ['invoice.payment_action_required', 'subscription_cycle', 'payment_action_required', 1],
  ['invoice.finalization_failed', 'subscription_cycle', 'invoice_finalization_failed', 1],
] as const)('%s の %s では請求結果だけを通知しプランを変えない', async (type, reason, action, count) => {
  const sub = subscribe();
  await billing.seed(`users/${billing.uid()}`, { plan: 'pro', stripeSubscriptionId: sub.id });
  const error = { code: 'tax_id_invalid', message: 'Tax ID is invalid' };
  const invoice = {
    id: 'in_1',
    parent: { subscription_details: { subscription: reason === 'manual' ? sub : sub.id } },
    billing_reason: reason,
    status: 'open',
    amount_due: 300,
    amount_paid: 300,
    currency: reason === 'manual' ? null : 'jpy',
    attempt_count: 1,
    hosted_invoice_url: 'https://invoice.dicespec.test/in_1',
    next_payment_attempt: reason === 'subscription_cycle' ? 1_700_000_000 : null,
    last_finalization_error: type === 'invoice.finalization_failed' ? error : null,
    status_transitions: { paid_at: reason === 'manual' ? null : 1_700_000_000 },
  };
  expect((await deliver(type, invoice)).status).toBe(200);
  expect(await user()).toEqual({ plan: 'pro', stripeSubscriptionId: sub.id });
  expect(billing.notifications).toHaveLength(count);
  expect(billing.audit[0]).toMatchObject({ details: { action, invoiceId: 'in_1' } });
  const finalizationFailed = type === 'invoice.finalization_failed';
  expect(billing.audit[0]).toMatchObject({
    details: finalizationFailed ? { failureCode: error.code, failureMessage: error.message } : {},
  });
  expect(billing.notifications.some((item) => item.description.includes(error.message))).toBe(finalizationFailed);
});

test('契約に紐づかない請求は無視し、契約の参照エラーと不正なメタデータは警告にする', async () => {
  expect((await deliver('invoice.paid', { id: 'in_free' })).status).toBe(200);
  expect(billing.audit).toEqual([]);
  const invoice = { id: 'in_2', parent: { subscription_details: { subscription: 'sub_error' } } };
  expect((await deliver('invoice.paid', invoice)).status).toBe(200);
  billing.subscriptions.set('sub_error', { ...subscribe('sub_error'), metadata: {} });
  expect((await deliver('invoice.paid', invoice)).status).toBe(200);
  expect(billing.audit.map((log) => log.level)).toEqual(['warning', 'warning']);
  expect(await user()).toEqual({ plan: 'free', stripeSubscriptionId: '' });
});

test('請求に紐づく契約の取得が認証エラーになったら、復旧後の再送で1回だけ更新を通知する', async () => {
  const sub = subscribe();
  const invoice = {
    id: 'in_retry',
    parent: { subscription_details: { subscription: sub.id } },
    billing_reason: 'subscription_cycle',
    status_transitions: { paid_at: 1_700_000_000 },
    amount_paid: 250,
    currency: 'jpy',
  };
  const send = () => deliver('invoice.paid', invoice, undefined, 'valid', 'evt_invoice_retry');
  billing.revokeKey();
  expect((await send()).status).toBe(500);
  expect(await billing.exists('stripeWebhookEvents/evt_invoice_retry')).toBe(false);
  expect(billing.audit.at(-1)).toMatchObject({ level: 'error', eventType: 'invoice.paid' });

  billing.restoreKey();
  expect((await send()).status).toBe(200);
  expect((await send()).status).toBe(200);
  expect(await billing.exists('stripeWebhookEvents/evt_invoice_retry')).toBe(true);
  expect(billing.audit).toHaveLength(2);
  expect(billing.audit.at(-1)).toMatchObject({
    details: { action: 'subscription_renewal_succeeded', amountPaid: 250 },
  });
  expect(billing.notifications.filter((message) => message.title.includes('自動更新されました'))).toHaveLength(1);
  expect(billing.notifications.at(-1)?.description).toMatch(/金額: `JPY\s250`/);
});

test('管理権限なしでは契約と処理済み記録に触れず、復旧後の同じイベントで契約を反映できる', async () => {
  const sub = subscribe();
  const send = () => deliver('customer.subscription.created', sub, undefined, 'valid', 'evt_denied');
  const proxy = process.env.FIRESTORE_EMULATOR_HOST!;
  // 管理権限を付けるプロキシを通さず、EmulatorにSDKのダミートークンを拒否させる。
  process.env.FIRESTORE_EMULATOR_HOST = `127.0.0.1:${process.env.NEXT_PUBLIC_FIREBASE_FIRESTORE_EMULATOR_PORT}`;
  try {
    const response = await send();
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'Webhook processing failed' });
    expect(billing.audit.at(-1)).toMatchObject({
      level: 'error',
      eventType: 'webhook',
      details: { eventId: 'evt_denied' },
    });
    expect(billing.sentryEvents).toHaveLength(1);
    expect(billing.sentryEvents[0]).toMatchObject({
      tags: { eventType: 'webhook' },
      exception: { values: [{ value: 'Webhook processing failed', stacktrace: { frames: expect.any(Array) } }] },
    });
    // 利用者や契約の識別子、リクエストの内容は送らない。
    expect(JSON.stringify(billing.sentryEvents)).not.toMatch(new RegExp(`${billing.uid()}|${sub.id}|evt_denied`));
    for (const field of ['request', 'user']) expect(billing.sentryEvents[0]).not.toHaveProperty(field);
    await expect(updateUserById(billing.uid(), { stripeCustomerId: 'cus_denied' })).rejects.toThrow(
      'Failed to update billing fields',
    );
    expect(await user()).toEqual({ plan: 'free', stripeSubscriptionId: '' });
    expect(await billing.exists('stripeWebhookEvents/evt_denied')).toBe(false);
  } finally {
    process.env.FIRESTORE_EMULATOR_HOST = proxy;
  }
  expect((await send()).status).toBe(200);
  expect(await user()).toMatchObject({ plan: 'pro', stripeSubscriptionId: sub.id });
  expect(await billing.exists('stripeWebhookEvents/evt_denied')).toBe(true);
});

test.each(['audit', 'notification'])(
  'Discordの %s が削除されても他方に送信し、決済の確定後は再通知しない',
  async (destination) => {
    const sub = subscribe();
    const session = {
      id: 'cs_log',
      subscription: sub.id,
      status: 'complete',
      payment_status: 'paid',
      metadata: metadata(),
    };
    const send = () => deliver('checkout.session.completed', session, undefined, 'valid', 'evt_discord');
    billing.discordWebhooks.delete(destination);
    expect((await send()).status).toBe(200);
    expect(await user()).toMatchObject({ plan: 'pro', stripeSubscriptionId: sub.id });
    expect(await billing.exists('stripeWebhookEvents/evt_discord')).toBe(true);
    billing.discordWebhooks.add(destination);
    expect((await send()).status).toBe(200);
    expect(billing.audit).toHaveLength(destination === 'audit' ? 0 : 1);
    expect(billing.notifications).toHaveLength(destination === 'notification' ? 0 : 1);
  },
);

test('ローカル通知先の未設定や不正なポートでログ送信が失敗しても、設定を直すと次のログを送信できる', async () => {
  const port = process.env.TEST_SERVICES_PORT!;
  const log = { level: 'error', eventType: 'webhook', message: '契約の照会に失敗しました' } as const;
  try {
    for (const unavailable of ['', '65536']) {
      process.env.TEST_SERVICES_PORT = unavailable;
      await sendStripeLog(log);
      expect(billing.notifications).toHaveLength(0);
      expect(billing.audit).toHaveLength(0);
    }
  } finally {
    process.env.TEST_SERVICES_PORT = port;
  }
  await sendStripeLog(log);
  expect(billing.notifications).toHaveLength(1);
  expect(billing.audit).toHaveLength(1);
});

test('利用者を特定できないイベントは警告を残し、再送やプラン変更を行わない', async () => {
  for (const type of [
    'customer.created',
    'checkout.session.completed',
    'customer.subscription.created',
    'customer.subscription.updated',
    'customer.subscription.deleted',
  ]) {
    expect((await deliver(type, { id: 'invalid', metadata: {} })).status).toBe(200);
    expect(billing.audit.at(-1)).toMatchObject({ eventType: type, level: 'warning' });
  }
  expect(await user()).toEqual({ plan: 'free', stripeSubscriptionId: '' });
});

test('ポータル開始は無通知、顧客作成と未知のイベントは監査だけに残す', async () => {
  await deliver('billing_portal.session.created', { id: 'bps_1' });
  expect(billing.audit).toHaveLength(0);
  await deliver('customer.created', { id: 'cus_1', metadata: metadata() });
  await deliver('customer.updated', { id: 'cus_1' });
  expect(billing.audit.map((log) => log.eventType)).toEqual(['customer.created', 'customer.updated']);
  expect(billing.notifications).toHaveLength(0);
});

test('割引を未展開・ID・クーポン・プロモーションコードの各形式で読み、支払い額と区別して記録する', async () => {
  const sub = subscribe();
  const coupon: Stripe.Coupon = {
    id: 'coupon_yen',
    object: 'coupon',
    name: '100円引き',
    amount_off: 100,
    currency: 'jpy',
    percent_off: null,
    duration: 'once',
    created: 100,
    duration_in_months: null,
    livemode: false,
    max_redemptions: null,
    metadata: {},
    redeem_by: null,
    times_redeemed: 1,
    valid: true,
  };
  const promotion: Stripe.PromotionCode = {
    id: 'promo_sale',
    object: 'promotion_code',
    active: true,
    code: 'SALE',
    created: 100,
    customer: null,
    customer_account: null,
    expires_at: null,
    livemode: false,
    max_redemptions: null,
    metadata: {},
    promotion: { type: 'coupon', coupon: coupon.id },
    restrictions: { first_time_transaction: false, minimum_amount: null, minimum_amount_currency: null },
    times_redeemed: 1,
  };
  const discount: Stripe.Discount = {
    id: 'di_simple',
    object: 'discount',
    checkout_session: null,
    customer: 'cus_1',
    customer_account: null,
    end: null,
    invoice: null,
    invoice_item: null,
    promotion_code: promotion.id,
    source: { type: 'coupon', coupon: coupon.id },
    start: 100,
    subscription: sub.id,
    subscription_item: null,
  };
  const session = {
    id: 'cs_coupon',
    status: 'complete',
    payment_status: 'paid',
    amount_total: 200,
    currency: 'jpy',
    subscription: sub.id,
    metadata: sub.metadata,
  };
  billing.subscriptions.set(sub.id, {
    ...sub,
    discounts: [
      'di_id',
      discount,
      { ...discount, id: 'di_expanded', promotion_code: promotion, source: { type: 'coupon', coupon } },
      { ...discount, id: 'di_without_promo', promotion_code: null, source: { type: 'coupon', coupon: null } },
    ],
  });
  expect((await deliver('checkout.session.completed', session)).status).toBe(200);
  expect(billing.audit.at(-1)).toMatchObject({
    details: {
      amountTotal: 200,
      discounts: [
        { discountId: 'di_id' },
        {
          discountId: 'di_simple',
          promotionCode: promotion.id,
          couponId: coupon.id,
          couponName: null,
          amountOff: null,
          percentOff: null,
        },
        {
          discountId: 'di_expanded',
          promotionCode: 'SALE',
          couponId: coupon.id,
          couponName: coupon.name,
          amountOff: 100,
          percentOff: null,
          duration: 'once',
        },
        { discountId: 'di_without_promo', promotionCode: null },
      ],
    },
  });
  billing.subscriptions.set(sub.id, { ...sub, discounts: undefined });
  expect(
    (
      await deliver('invoice.paid', {
        id: 'in_nodiscount',
        parent: { subscription_details: { subscription: sub.id } },
        status_transitions: { paid_at: null },
      })
    ).status,
  ).toBe(200);
  expect(billing.audit.at(-1)).toMatchObject({ details: { discounts: [] } });
});

test.each(['invoice.payment_failed', 'invoice.payment_action_required', 'invoice.finalization_failed'])(
  '購読に紐付かない請求を通知対象にせず、%s を受領する',
  async (type) => {
    expect((await deliver(type, { id: 'in_unrelated', parent: null })).status).toBe(200);
    expect(billing.audit).toEqual([]);
    expect(billing.notifications).toEqual([]);
  },
);

test.each(['customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted'])(
  '反映先のユーザーがない場合、%s で不完全なユーザーを作らず再送を求める',
  async (type) => {
    const sub = subscribe();
    await billing.remove(`users/${billing.uid()}`);
    const response = await deliver(type, sub);
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'Webhook processing failed' });
    expect(await user()).toBeUndefined();
    expect(billing.audit.at(-1)).toMatchObject({ level: 'error', eventType: type });
  },
);

test('請求日や前回値が欠ける更新、旧プラン、年契約を区別し、未指定の日付は推測しない', async () => {
  const sub = { ...subscribe(), metadata: metadata('yearly') };
  billing.subscriptions.set(sub.id, sub);
  await billing.seed(`users/${billing.uid()}`, { plan: 'legacy' });
  expect((await deliver('customer.subscription.created', sub)).status).toBe(200);
  expect(billing.audit.at(-1)).toMatchObject({ details: { billingInterval: 'yearly' } });
  await billing.seed(`users/${billing.uid()}`, { plan: 'legacy' });
  expect((await deliver('customer.subscription.updated', sub)).status).toBe(200);
  expect(billing.audit.at(-1)).toMatchObject({
    details: { action: 'subscription_updated', changes: { plan: { before: 'unknown', after: 'pro' } } },
  });
  billing.subscriptions.set(sub.id, { ...sub, cancel_at_period_end: true });
  expect((await deliver('customer.subscription.updated', sub, { cancel_at_period_end: false })).status).toBe(200);
  expect(billing.audit.at(-1)).toMatchObject({
    details: { action: 'cancellation_scheduled', cancelAt: null, remainingDays: null },
  });
  expect(billing.notifications.at(-1)?.title).toContain('不明');
});

test.each([{}, { plan: 1, stripeSubscriptionId: 2 }])(
  'ユーザーに保存された項目が %j でも、契約を反映する',
  async (fields) => {
    const sub = subscribe();
    await billing.seed(`users/${billing.uid()}`, fields);
    expect((await deliver('customer.subscription.updated', sub)).status).toBe(200);
    expect(await user()).toMatchObject({ plan: 'pro', stripeSubscriptionId: sub.id });
    expect(billing.audit.at(-1)).toMatchObject({
      details: { changes: { plan: { before: 'unknown', after: 'pro' } } },
    });
  },
);

test('同時に届いた同じイベントは1回だけ反映し、確定済みの再配信では契約の再取得も通知も行わない', async () => {
  const sub = subscribe();
  const session = {
    id: 'cs_once',
    status: 'complete',
    payment_status: 'paid',
    subscription: sub.id,
    metadata: metadata(),
  };
  const send = () => deliver('checkout.session.completed', session, undefined, 'valid', 'evt_once');
  const responses = await Promise.all([send(), send(), send()]);
  expect(responses.map((res) => res.status)).toEqual([200, 200, 200]);
  expect(billing.notifications).toHaveLength(1);
  expect(billing.audit).toHaveLength(1);
  const first = await user();
  expect(first).toMatchObject({ plan: 'pro', stripeSubscriptionId: sub.id });
  expect(await billing.exists('stripeWebhookEvents/evt_once')).toBe(true);

  billing.subscriptions.clear();
  expect((await send()).status).toBe(200);
  expect(await user()).toEqual(first);
  expect(billing.notifications).toHaveLength(1);
  expect(billing.audit).toHaveLength(1);
});

test('ユーザーが未作成なら処理済みにせず、作成後の同じイベントで契約と処理済み記録を確定する', async () => {
  const sub = subscribe();
  const send = () => deliver('customer.subscription.created', sub, undefined, 'valid', 'evt_user_retry');
  await billing.remove(`users/${billing.uid()}`);
  expect((await send()).status).toBe(500);
  expect(await billing.exists('stripeWebhookEvents/evt_user_retry')).toBe(false);
  expect(await user()).toBeUndefined();
  await billing.seedUser({ name: '変更後' });
  expect((await send()).status).toBe(200);
  expect(await user()).toMatchObject({ plan: 'pro', name: '変更後', stripeSubscriptionId: sub.id });
  expect(await billing.exists('stripeWebhookEvents/evt_user_retry')).toBe(true);
});

test('プラン変更のない通知でも同一IDは1回、別IDなら同内容でも個別に受け付ける', async () => {
  const data = { id: 'cs_failed', metadata: metadata() };
  const send = (id: string) => deliver('checkout.session.async_payment_failed', data, undefined, 'valid', id);
  for (const id of ['evt_first', 'evt_first', 'evt_second']) expect((await send(id)).status).toBe(200);
  expect(billing.notifications).toHaveLength(2);
  expect(billing.audit.map((entry) => entry.details)).toMatchObject([
    { eventId: 'evt_first' },
    { eventId: 'evt_second' },
  ]);
  expect((await user())?.plan).toBe('free');
});
