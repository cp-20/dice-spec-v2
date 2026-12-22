import { deleteUser, EmailAuthProvider, linkWithCredential, updateProfile } from 'firebase/auth';

import { getFirebaseAuth } from '@/shared/lib/firebase/auth';
import { setupBillingIntegration } from '@/test/billing';

import { createCheckoutSession, createCustomer, createPortalSession, getCheckoutStatus } from './api';
import { stripeApp } from './server';
import { commitWebhookEvent, getSubscriptionUser, hasProcessedEvent, updateUserById } from './server/billingStore';

const billing = setupBillingIntegration();
const readUser = () => billing.read('users/' + billing.uid());

test('ログアウト後は処理中の顧客IDを受け取れない', async () => {
  await billing.seed(`users/${billing.uid()}`, { plan: 'free' });
  const first = createCustomer();
  await getFirebaseAuth().signOut();
  await Promise.all([
    expect(first).resolves.toHaveProperty('customerId'),
    expect(createCustomer()).rejects.toThrow('Missing Firebase authentication token'),
  ]);
});

test('認証ヘッダーのないリクエストは、署名で検証するWebhookを除くすべてのAPIで拒否する', async () => {
  const routes = new Set(stripeApp.routes.map(({ method, path }) => `${method} ${path}`));
  expect(routes.delete('POST /api/stripe/webhook')).toBe(true);
  for (const route of routes) {
    const [method, path] = route.split(' ') as [string, string];
    // Next.js の経路は POST しか公開していないため、アプリへ直接送ってほかのメソッドも確かめる。
    const response = await billing.inRequestScope(() => stripeApp.request(path, { method }));
    expect([route, response.status, await response.json()]).toEqual([route, 401, { error: 'Unauthorized' }]);
    expect(billing.audit.at(-1)).toMatchObject({ eventType: path.split('/').at(-1), level: 'warning' });
  }
  expect(billing.customers.size).toBe(0);
  expect(billing.sessions.size).toBe(0);
});

test('JSONとして読めない本文は400で断り、障害として通知しない', async () => {
  const token = await getFirebaseAuth().currentUser!.getIdToken();
  const response = await fetch(`${location.origin}/api/stripe/create-portal-session`, {
    method: 'POST',
    body: '{',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
  });
  expect(response.status).toBe(400);
  expect(billing.notifications).toHaveLength(0);
});

test('無効なトークンは認証失敗として記録し、APIキーの欠落はサービス障害としてSentryにも報告する', async () => {
  const request = async () =>
    fetch(`${location.origin}/api/stripe/create-customer`, {
      method: 'POST',
      headers: { authorization: 'Bearer invalid' },
    });
  expect((await request()).status).toBe(401);
  expect(billing.audit.at(-1)).toMatchObject({ eventType: 'create-customer', level: 'warning' });
  const key = process.env.FIREBASE_WEB_API_KEY!;
  delete process.env.FIREBASE_WEB_API_KEY;
  try {
    expect((await request()).status).toBe(401);
    expect(billing.audit.at(-1)).toMatchObject({ eventType: 'create-customer', level: 'error' });
    expect(billing.sentryEvents).toMatchObject([{ tags: { eventType: 'create-customer' } }]);
  } finally {
    process.env.FIREBASE_WEB_API_KEY = key;
  }
  expect(billing.customers.size).toBe(0);
});

const registerEmail = async () => {
  const user = getFirebaseAuth().currentUser!;
  const email = `${user.uid.toLowerCase()}@dicespec.test`;
  await linkWithCredential(user, EmailAuthProvider.credential(email, 'test-password'));
  await billing.seedUser({ stripeCustomerId: '' });
  return { user, email };
};

test('認証情報の名前が未登録でも顧客に本人のメールアドレスを登録する', async () => {
  const { email } = await registerEmail();
  const { customerId } = await createCustomer();
  expect(billing.customers.get(customerId)).toMatchObject({ email, name: 'unknown' });
  expect(billing.audit).toContainEqual(expect.objectContaining({ eventType: 'create-customer', level: 'warning' }));
});

test('名前のある本人の認証情報を顧客に反映し、削除後のトークンには顧客IDを返さない', async () => {
  const { user, email } = await registerEmail();
  await updateProfile(user, { displayName: '冒険者' });
  const { customerId } = await createCustomer();
  expect(billing.customers.get(customerId)).toMatchObject({ email, name: '冒険者' });
  expect(billing.audit).toHaveLength(0);

  const token = await user.getIdToken();
  await deleteUser(user);
  const response = await fetch(`${location.origin}/api/stripe/create-customer`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
  });
  expect(response.status).toBe(401);
  expect(await response.json()).toEqual({ error: 'Unauthorized' });
  expect(billing.audit.at(-1)).toMatchObject({ level: 'warning', eventType: 'create-customer' });
  expect(billing.customers.size).toBe(1);
});

test('Stripeで削除済みの顧客に対しては決済と管理画面を発行しない', async () => {
  await billing.seed(`users/${billing.uid()}`, { plan: 'free', stripeCustomerId: 'cus_missing' });
  await expect(createCheckoutSession({ interval: 'yearly' })).rejects.toMatchObject({
    cause: { error: 'Failed to create checkout session' },
  });
  await expect(createPortalSession()).rejects.toMatchObject({ cause: { error: 'Failed to create portal session' } });
  expect(billing.sessions.size).toBe(0);
  expect(billing.notifications).toHaveLength(2);
});

test('ユーザー文書がない場合は顧客登録と決済を断り、不完全な文書を作らない', async () => {
  const token = await getFirebaseAuth().currentUser!.getIdToken();
  const response = await fetch(`${location.origin}/api/stripe/create-customer`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
  });
  expect(response.status).toBe(409);
  expect(await response.json()).toEqual({ error: 'User not found' });
  await expect(createCheckoutSession({ interval: 'yearly' })).rejects.toMatchObject({
    cause: { error: 'Stripe customer not found' },
  });
  await expect(updateUserById(billing.uid(), { stripeCustomerId: 'cus_1' })).rejects.toThrow('User not found');
  expect(await readUser()).toBeUndefined();
  expect(billing.customers.size).toBe(0);
  expect(billing.sessions.size).toBe(0);
});

test('契約状態と顧客IDを同時に更新しても、一方や無関係のプロフィールを失わない', async () => {
  const uid = billing.uid();
  await billing.seed(`users/${uid}`, { name: '冒険者', plan: 'free', stripeCustomerId: '', analysisCount: 2 });
  await Promise.all([
    updateUserById(uid, { stripeCustomerId: 'cus_next' }),
    updateUserById(uid, { plan: 'pro', stripeSubscriptionId: 'sub_next', updatedAt: new Date(1000) }),
  ]);
  expect(await readUser()).toMatchObject({
    name: '冒険者',
    plan: 'pro',
    stripeCustomerId: 'cus_next',
    stripeSubscriptionId: 'sub_next',
    analysisCount: 2,
  });
});

test('サインイン後の顧客登録より先に年払いを申し込むと、本人の顧客IDを保存して決済を開始する', async () => {
  const { user, email } = await registerEmail();
  const { sessionId } = await createCheckoutSession({ interval: 'yearly' });
  const [customer] = billing.customers.values();
  expect(customer).toMatchObject({ email, metadata: { userId: user.uid } });
  const customerId = customer!.id;
  expect(billing.checkouts.get(sessionId)?.customer).toBe(customerId);
  expect(await readUser()).toMatchObject({ stripeCustomerId: customerId, plan: 'free' });
  expect(await createCustomer()).toEqual({ customerId });
  expect(billing.customers.size).toBe(1);
});

test('契約中の利用者は顧客IDが空でも新しい顧客や決済を作らない', async () => {
  await billing.seedUser({ plan: 'pro', stripeCustomerId: '' });
  await expect(createCheckoutSession({ interval: 'monthly' })).rejects.toMatchObject({
    cause: { error: 'User already has an active subscription' },
  });
  expect(billing.customers.size).toBe(0);
  expect(billing.sessions.size).toBe(0);
});

test('申込時に顧客を登録できなければ決済を開始せず、復旧後に申し込み直せる', async () => {
  await billing.seedUser({ stripeCustomerId: '' });
  billing.revokeKey();
  await expect(createCheckoutSession({ interval: 'monthly' })).rejects.toMatchObject({
    cause: { error: 'Failed to create checkout session' },
  });
  expect(await readUser()).toMatchObject({ stripeCustomerId: '', plan: 'free' });
  expect(billing.sessions.size).toBe(0);

  billing.restoreKey();
  const { sessionId } = await createCheckoutSession({ interval: 'monthly' });
  expect(billing.checkouts.get(sessionId)?.customer).toBe((await readUser())?.stripeCustomerId);
  expect(billing.customers.size).toBe(1);
});

test('顧客登録と申込が重なっても同じ顧客で決済を開始する', async () => {
  await billing.seedUser({ stripeCustomerId: '' });
  const [{ customerId }, { sessionId }] = await Promise.all([
    createCustomer(),
    createCheckoutSession({ interval: 'monthly' }),
  ]);
  expect(billing.checkouts.get(sessionId)?.customer).toBe(customerId);
  expect((await readUser())?.stripeCustomerId).toBe(customerId);
  expect(billing.customers.size).toBe(1);
});

test('同じ利用者の顧客は並行作成と再試行で重複せず、保存したIDで決済と管理画面を開ける', async () => {
  const uid = billing.uid();
  await billing.seed(`users/${uid}`, { plan: 'free', stripeCustomerId: '' });
  await expect(createPortalSession()).rejects.toThrow('Failed to create portal session');
  expect(billing.customers.size).toBe(0);
  const [{ customerId }, second] = await Promise.all([createCustomer(), createCustomer()]);
  expect(second.customerId).toBe(customerId);
  expect((await createCustomer()).customerId).toBe(customerId);
  expect(billing.customers.size).toBe(1);
  expect(billing.customers.get(customerId)?.metadata.userId).toBe(uid);
  expect(await readUser()).toMatchObject({ stripeCustomerId: customerId, plan: 'free' });

  for (const interval of ['monthly', 'yearly'] as const) {
    const { sessionId, url } = await createCheckoutSession({ interval });
    expect(url).toBe(`${location.origin}/#${sessionId}`);
    expect(Object.fromEntries(billing.sessions.get(sessionId)!)).toMatchObject({
      mode: 'subscription',
      customer: customerId,
      'line_items[0][price]': interval === 'monthly' ? 'price_month' : 'price_year',
      'line_items[0][quantity]': '1',
      'metadata[userId]': uid,
      'metadata[interval]': interval,
      'subscription_data[metadata][userId]': uid,
      'subscription_data[metadata][interval]': interval,
      'subscription_data[metadata][type]': 'subscription.pro',
      client_reference_id: uid,
      allow_promotion_codes: 'true',
      success_url: `${location.origin}/profile?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${location.origin}/profile`,
    });
  }
  const { url } = await createPortalSession();
  expect(Object.fromEntries(billing.sessions.get(new URL(url).hash.slice(1))!)).toEqual({
    customer: customerId,
    return_url: `${location.origin}/profile`,
  });
  await updateUserById(uid, { plan: 'pro', stripeSubscriptionId: 'sub_pro', updatedAt: new Date() });
  await expect(createCheckoutSession({ interval: 'yearly' })).rejects.toMatchObject({
    cause: { error: 'User already has an active subscription' },
  });
  expect(billing.sessions.size).toBe(3);
});

const checkout = async (interval: 'monthly' | 'yearly') => {
  await billing.seedUser({ stripeCustomerId: '' });
  const { customerId } = await createCustomer();
  const { sessionId } = await createCheckoutSession({ interval });
  const session = billing.checkouts.get(sessionId)!;
  return { sessionId, customerId, session };
};

test.each([
  ['monthly', 220, 'paid'],
  ['yearly', 3000, 'paid'],
  ['monthly', 0, 'no_payment_required'],
] as const)(
  '本人の決済と同じ契約が反映された後だけ、割引後の実額とプランを返す (%s %i円)',
  async (interval, amount, payment) => {
    const { sessionId, session } = await checkout(interval);
    expect(await getCheckoutStatus(sessionId)).toEqual({ status: 'unavailable' });
    session.status = 'complete';
    session.subscription = 'sub_new';
    expect(await getCheckoutStatus(sessionId)).toEqual({ status: 'pending' });
    session.amount_total = amount;
    session.payment_status = payment;
    expect(await getCheckoutStatus(sessionId)).toEqual({ status: 'pending' });
    expect((await readUser())?.plan).toBe('free');
    await updateUserById(billing.uid(), { plan: 'pro', stripeSubscriptionId: 'sub_old', updatedAt: new Date() });
    expect(await getCheckoutStatus(sessionId)).toEqual({ status: 'pending' });
    await updateUserById(billing.uid(), { plan: 'pro', stripeSubscriptionId: 'sub_new', updatedAt: new Date() });
    expect(await getCheckoutStatus(sessionId)).toEqual({
      status: 'confirmed',
      interval,
      amount,
      subscriptionId: 'sub_new',
    });
    session.payment_status = 'unpaid';
    expect(await getCheckoutStatus(sessionId)).toEqual({ status: 'pending' });
  },
);

test('確認できないセッションは理由や顧客・契約・金額を明かさず、契約を変更しない', async () => {
  const { sessionId, session } = await checkout('monthly');
  await updateUserById(billing.uid(), { plan: 'pro', stripeSubscriptionId: 'sub_verified', updatedAt: new Date() });
  const initial = await readUser();
  Object.assign(session, { status: 'complete', subscription: 'sub_verified', payment_status: 'paid' });
  expect(await getCheckoutStatus('cs_missing')).toEqual({ status: 'unavailable' });
  await expect(getCheckoutStatus('')).rejects.toThrow('確認');
  for (const invalid of [
    { customer: 'cus_other' },
    { client_reference_id: 'other' },
    { mode: 'payment' },
    { metadata: null },
    { metadata: { ...session.metadata, userId: 'other' } },
    { metadata: { ...session.metadata, interval: 'yearly' } },
    { status: 'expired' },
    { currency: 'usd' },
    { subscription: null },
    { line_items: { has_more: true, data: session.line_items.data } },
    { line_items: { has_more: false, data: [] } },
    { line_items: { has_more: false, data: [{ price: { id: 'price_other' }, quantity: 1 }] } },
    { line_items: { has_more: false, data: [{ price: { id: 'price_month' }, quantity: 2 }] } },
    { amount_total: null },
    { amount_total: -1 },
    { amount_total: 0.5 },
    { payment_status: 'no_payment_required' },
  ] satisfies Partial<typeof session>[]) {
    billing.checkouts.set(sessionId, { ...session, ...invalid });
    expect(await getCheckoutStatus(sessionId)).toEqual({ status: 'unavailable' });
  }
  expect(await readUser()).toEqual(initial);
});

test('顧客IDが空のまま戻り先に来ても決済完了とせず、ユーザーの状態を維持する', async () => {
  await billing.seedUser({ stripeCustomerId: '' });
  expect(await getCheckoutStatus('cs_unknown')).toEqual({ status: 'unavailable' });
  expect(billing.checkouts.size).toBe(0);
  expect((await readUser())?.plan).toBe('free');
});

test('Stripeのキーが失効したら、照会エラーと存在しない決済を区別してSentryに報告し、契約情報や鍵を応答に含めない', async () => {
  const { sessionId } = await checkout('monthly');
  billing.revokeKey();
  await expect(getCheckoutStatus(sessionId)).rejects.toThrow('決済状況を確認できませんでした');
  expect(billing.audit).toContainEqual(expect.objectContaining({ level: 'error', eventType: 'checkout-status' }));
  await billing.seedUser({ stripeCustomerId: '' });
  await expect(createCustomer()).rejects.toMatchObject({ cause: { error: 'Failed to create customer' } });
  expect(billing.audit).toContainEqual(expect.objectContaining({ level: 'error', eventType: 'create-customer' }));
  expect(billing.sentryEvents).toMatchObject([
    { tags: { eventType: 'checkout-status' }, exception: { values: [{ value: 'Failed to confirm checkout' }] } },
    { tags: { eventType: 'create-customer' }, exception: { values: [{ value: 'Failed to create customer' }] } },
  ]);
  expect(await readUser()).toMatchObject({ plan: 'free', stripeCustomerId: '' });
});

test('契約読み取り後に別の書き込みが確定した場合は変更と処理済み記録を両方取り消し、再読込してやり直せる', async () => {
  const uid = billing.uid();
  await billing.seedUser({ plan: 'free', name: '旧' });
  const { updateTime } = await getSubscriptionUser(uid);
  await billing.seedUser({ plan: 'free', name: '新' });
  const change = { userId: uid, plan: 'pro' as const, stripeSubscriptionId: 'sub_retry', updateTime };
  await expect(commitWebhookEvent('evt_retry', change)).rejects.toThrow('Failed to commit Stripe event');
  expect(await hasProcessedEvent('evt_retry')).toBe(false);
  expect(await readUser()).toMatchObject({ plan: 'free', name: '新' });
  const latest = await getSubscriptionUser(uid);
  expect(await commitWebhookEvent('evt_retry', { ...change, updateTime: latest.updateTime })).toBe(true);
  expect(await hasProcessedEvent('evt_retry')).toBe(true);
  expect(await readUser()).toMatchObject({
    plan: 'pro',
    name: '新',
    stripeSubscriptionId: 'sub_retry',
  });
});
