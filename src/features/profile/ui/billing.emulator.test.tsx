import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { disableNetwork, enableNetwork } from 'firebase/firestore';
import { Provider } from 'jotai';

import { ProfileContent } from '@/features/profile/ProfileContent';
import { createCheckoutSession } from '@/features/stripe/api';
import { PlanManagementSection } from '@/features/stripe/PlanManagementSection';
import { updateUserById } from '@/features/stripe/server/billingStore';
import { Toaster } from '@/shared/components/ui/toaster';
import { useToast } from '@/shared/components/ui/use-toast';
import { getFirebaseAuth } from '@/shared/lib/firebase/auth';
import { getFirebaseFirestore } from '@/shared/lib/firebase/firestore';
import { signOutWithGuard } from '@/shared/lib/firebase/signOut';
import { onGoogleAnalyticsLoad } from '@/shared/lib/googleAnalytics';
import { setupBillingIntegration } from '@/test/billing';

import { userDoc } from '../../../../firebase/test/firestore-fixtures';

const billing = setupBillingIntegration();
const purchases = () =>
  window.dataLayer.map((event) => Array.from(event as ArrayLike<unknown>)).filter(([, event]) => event === 'purchase');
const mount = () =>
  render(
    <Provider>
      <ProfileContent />
      <Toaster />
    </Provider>,
  );
const button = (name: RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
const waitForResponses = () =>
  act(() => (window as unknown as import('happy-dom').Window).happyDOM.waitUntilComplete());
const showReturn = (sessionId: string) => {
  history.replaceState({ app: true }, '', '/profile?session_id=' + sessionId + '&interval=monthly&tab=account#plans');
};
beforeEach(async () => {
  history.replaceState(null, '', '/profile');
  window.dataLayer = [];
  await billing.seedUser({ stripeCustomerId: '' });
});

const startCheckout = async () => {
  const { sessionId } = await createCheckoutSession({ interval: 'yearly' });
  const session = billing.checkouts.get(sessionId)!;
  session.status = 'complete';
  session.amount_total = 1250;
  session.payment_status = 'paid';
  session.subscription = 'sub_current';
  showReturn(sessionId);
  return session;
};
const activate = () =>
  updateUserById(billing.uid(), { plan: 'pro', stripeSubscriptionId: 'sub_current', updatedAt: new Date() });
const addCustomer = (id: string) =>
  billing.customers.set(id, { id, email: null, name: null, metadata: { userId: billing.uid() } });
const seedPro = () => {
  addCustomer('cus_current');
  return billing.seedUser({ plan: 'pro', stripeCustomerId: 'cus_current' });
};

test('決済完了後もWebhookの反映までは購入を計測せず、反映時だけサーバー確認済みのプランと割引後の額を計測する', async () => {
  const session = await startCheckout();
  const original = structuredClone(history.state);
  mount();
  expect(await screen.findByText('決済状況を確認しています')).toBeTruthy();
  expect(screen.getByLabelText('表示名')).toBeTruthy();
  await screen.findByText(/契約への反映を待っています/);
  expect(purchases()).toEqual([]);
  expect(screen.queryByRole('button', { name: /PROプランをはじめる/ })).toBeNull();
  await act(activate);
  await screen.findByText('PROプランへの登録が完了しました');
  expect(location.search + location.hash).toBe('?tab=account#plans');
  expect(history.state).toEqual(original);
  cleanup();
  mount();
  await screen.findByRole('button', { name: /サブスクリプション管理/ });
  expect(purchases()).toEqual([
    [
      'event',
      'purchase',
      {
        transaction_id: session.id,
        currency: 'JPY',
        value: 1250,
        items: [{ item_id: 'pro_yearly', item_name: 'Pro', price: 1250, quantity: 1 }],
      },
    ],
  ]);
});

test.each(['free', 'pro'] as const)(
  'サーバーで決済が確定しても、画面に同じ契約が届くまでは反映を待つ (変更前は%s)',
  async (plan) => {
    const session = await startCheckout();
    if (plan === 'pro') {
      await updateUserById(billing.uid(), { plan, stripeSubscriptionId: 'sub_old', updatedAt: new Date() });
    }
    mount();
    await screen.findByText(/契約への反映を待っています/);
    const db = getFirebaseFirestore();
    await disableNetwork(db);
    try {
      await activate();
      for (let attempt = 0; attempt < 2; attempt++) {
        fireEvent.click(button(/再確認/));
        expect(screen.getByText('決済状況を確認しています')).toBeTruthy();
        await screen.findByText(/契約への反映を待っています/);
      }
      expect(screen.getByText(plan === 'pro' ? 'PRO' : 'フリー')).toBeTruthy();
      expect(screen.queryByRole('button', { name: /PROプランをはじめる/ })).toBeNull();
      expect(location.search).toContain(session.id);
      expect(purchases()).toEqual([]);
    } finally {
      await enableNetwork(db);
    }
    await screen.findByText('PROプランへの登録が完了しました');
    expect(button(/サブスクリプション管理/).disabled).toBe(false);
    expect(purchases()).toHaveLength(1);
  },
);

test('登録完了後に別の端末で解約すると、再読み込みなしで完了表示が消え、再加入できる', async () => {
  const session = await startCheckout();
  await activate();
  mount();
  await screen.findByText('PROプランへの登録が完了しました');
  expect(location.search).toBe('?tab=account');
  expect(purchases()).toHaveLength(1);

  await act(() =>
    updateUserById(billing.uid(), {
      plan: 'free',
      stripeSubscriptionId: 'sub_current',
      updatedAt: new Date(),
    }),
  );
  await screen.findByText('フリー');
  expect(screen.queryByText('PROプランへの登録が完了しました')).toBeNull();
  expect(button(/PROプランをはじめる/).disabled).toBe(false);
  fireEvent.click(button(/PROプランをはじめる/));
  await waitFor(() => expect(location.hash).toMatch(/^#cs_/));
  expect(location.hash).not.toBe('#' + session.id);
  expect(purchases()).toHaveLength(1);
});

test('別の契約へ切り替わったら、前の契約の登録完了を表示せず再計測もしない', async () => {
  await startCheckout();
  await activate();
  mount();
  await screen.findByText('PROプランへの登録が完了しました');
  await act(() =>
    updateUserById(billing.uid(), {
      plan: 'pro',
      stripeSubscriptionId: 'sub_new',
      updatedAt: new Date(),
    }),
  );
  await waitFor(() => expect(screen.queryByText('PROプランへの登録が完了しました')).toBeNull());
  expect(button(/サブスクリプション管理/).disabled).toBe(false);
  expect(purchases()).toHaveLength(1);
});

test('未決済ならPRO反映後も確定せず、再確認後に全額割引を0円で計測する', async () => {
  const session = await startCheckout();
  session.payment_status = 'unpaid';
  await activate();
  mount();
  await screen.findByText(/契約への反映を待っています/);
  expect(purchases()).toEqual([]);
  session.payment_status = 'no_payment_required';
  session.amount_total = 0;
  fireEvent.click(button(/再確認/));
  await screen.findByText('PROプランへの登録が完了しました');
  expect(purchases()[0]![2]).toMatchObject({ value: 0, items: [{ item_id: 'pro_yearly', price: 0 }] });
});

test('購入計測のキューに書き込めなくても契約完了を表示し、再表示時に確認し直して一度だけ計測する', async () => {
  const session = await startCheckout();
  await activate();
  Object.freeze(window.dataLayer);
  const { unmount } = mount();
  await screen.findByText('PROプランへの登録が完了しました');
  expect(purchases()).toEqual([]);
  expect(location.search).toContain(session.id);
  unmount();
  window.dataLayer = [];
  mount();
  await screen.findByText('PROプランへの登録が完了しました');
  expect(purchases()).toHaveLength(1);
  expect(location.search).toBe('?tab=account');
});

test('計測できず決済IDが残った場合も、PROの一時停止と復帰後に古い決済の完了表示や計測を再開しない', async () => {
  const session = await startCheckout();
  await activate();
  Object.freeze(window.dataLayer);
  mount();
  await screen.findByText('PROプランへの登録が完了しました');
  expect(location.search).toContain(session.id);
  window.dataLayer = [];

  await act(() =>
    updateUserById(billing.uid(), {
      plan: 'free',
      stripeSubscriptionId: 'sub_current',
      updatedAt: new Date(),
    }),
  );
  await screen.findByText('フリー');
  await screen.findByRole('button', { name: /PROプランをはじめる/ });
  expect(screen.queryByText(/登録が完了|反映を待っています/)).toBeNull();
  expect(location.search + location.hash).toBe('?tab=account#plans');
  expect(purchases()).toEqual([]);

  await act(activate);
  await screen.findByRole('button', { name: /サブスクリプション管理/ });
  expect(screen.queryByText(/登録が完了|反映を待っています/)).toBeNull();
  expect(purchases()).toEqual([]);
});

test('決済から戻っても、未ログインの間はプロフィールと完了表示を出さず、本人のログイン後に確認する', async () => {
  await startCheckout();
  await activate();
  const auth = getFirebaseAuth();
  const owner = auth.currentUser!;
  await signOutWithGuard(auth);
  mount();
  await screen.findByRole('button', { name: 'Google でログイン' });
  expect(screen.queryByLabelText('表示名')).toBeNull();
  expect(screen.queryByText(/登録が完了|決済状況を確認/)).toBeNull();
  expect(location.search).toContain('session_id=');
  expect(purchases()).toEqual([]);
  await act(() => auth.updateCurrentUser(owner));
  await screen.findByText('PROプランへの登録が完了しました');
  expect(screen.getByLabelText('表示名')).toBeTruthy();
  expect(purchases()).toHaveLength(1);
});

test('無効な戻り先は購入扱いせず、無関係なクエリを残す', async () => {
  showReturn('cs_missing');
  mount();
  await screen.findByText('このアカウントの決済を確認できませんでした');
  expect(purchases()).toEqual([]);
  expect(location.search + location.hash).toBe('?tab=account#plans');
});

test('確認に失敗した場合は再確認でき、画面を閉じた後に購入を記録しない', async () => {
  const session = await startCheckout();
  await activate();
  const previous = process.env.STRIPE_PRICE_ID_PRO_YEARLY!;
  delete process.env.STRIPE_PRICE_ID_PRO_YEARLY;
  try {
    mount();
    await screen.findByText('決済状況を取得できませんでした');
    expect(purchases()).toEqual([]);
    expect(location.search).toContain(session.id);
  } finally {
    process.env.STRIPE_PRICE_ID_PRO_YEARLY = previous;
  }
  fireEvent.click(button(/再確認/));
  cleanup();
  const { unmount } = mount();
  await screen.findByText('PROプランへの登録が完了しました');
  unmount();
  expect(purchases()).toHaveLength(1);
});

test('決済確認を再試行した直後に別の決済へ移ったら、前の失敗を表示せず新しい決済IDを残す', async () => {
  const session = await startCheckout();
  session.payment_status = 'unpaid';
  mount();
  await screen.findByText(/契約への反映を待っています/);
  billing.revokeKey();
  fireEvent.click(button(/再確認/));
  showReturn('cs_next');
  await waitFor(() => expect(billing.audit).toContainEqual(expect.objectContaining({ eventType: 'checkout-status' })));
  await waitForResponses();
  expect(screen.queryByText('決済状況を取得できませんでした')).toBeNull();
  expect(location.search).toContain('session_id=cs_next');
  expect(purchases()).toEqual([]);
});

test.each(['monthly', 'yearly'] as const)(
  '決済を経由しない表示では計測せず、選んだ契約期間のCheckoutへ進む (%s)',
  async (interval) => {
    mount();
    await screen.findByRole('button', { name: /PROプランをはじめる/ });
    fireEvent.click(button(interval === 'monthly' ? /月ごと/ : /年ごと/));
    fireEvent.click(button(/PROプランをはじめる/));
    expect(button(/処理中/).disabled).toBe(true);
    await waitFor(() => expect(location.hash).toMatch(/^#cs_/));
    expect(billing.sessions.get(location.hash.slice(1))?.get('metadata[interval]')).toBe(interval);
    expect(purchases()).toEqual([]);
  },
);

test('PROユーザーは管理画面へ遷移できる', async () => {
  await seedPro();
  mount();
  fireEvent.click(await screen.findByRole('button', { name: /サブスクリプション管理/ }));
  expect(button(/読み込み中/).disabled).toBe(true);
  await waitFor(() => expect(location.hash).toMatch(/^#bps_/));
  expect(billing.sessions.get(location.hash.slice(1))?.get('return_url')).toBe(location.origin + '/profile');
});

test('アカウント切り替え直後に前の利用者の管理ボタンを押しても、切り替え先のセッションを作らない', async () => {
  render(<PlanManagementSection me={{ ...userDoc(), plan: 'pro', stripeCustomerId: 'cus_previous' }} />);
  fireEvent.click(button(/サブスクリプション管理/));
  expect(button(/サブスクリプション管理/).disabled).toBe(false);
  await waitForResponses();
  expect(billing.sessions.size).toBe(0);
  expect(location.hash).toBe('');
});

test('決済開始後に画面を離れたら、移動先には失敗を通知しない', async () => {
  billing.revokeKey();
  const { unmount } = mount();
  fireEvent.click(await screen.findByRole('button', { name: /PROプランをはじめる/ }));
  unmount();
  const { result } = renderHook(useToast);
  const previous = result.current;
  await waitFor(() =>
    expect(billing.audit).toContainEqual(expect.objectContaining({ eventType: 'create-checkout-session' })),
  );
  await waitForResponses();
  expect(result.current).toBe(previous);
  expect(location.hash).toBe('');
});

test.each([
  ['free', /PROプランをはじめる/, 'begin_checkout', 'ログアウト'],
  ['pro', /サブスクリプション管理/, 'open_billing_portal', 'ログアウト'],
  ['pro', /サブスクリプション管理/, 'open_billing_portal', '画面移動'],
] as const)(
  '計測の完了待ちに離れた場合は以前のアカウントの決済画面を開かない (%s %s %s %s)',
  async (plan, name, event, action) => {
    if (plan === 'pro') await seedPro();
    onGoogleAnalyticsLoad();
    try {
      const { unmount } = mount();
      fireEvent.click(await screen.findByRole('button', { name }));
      await waitFor(() => expect(window.dataLayer).toHaveLength(1));
      const [, type, params] = Array.from(window.dataLayer[0] as IArguments);
      expect(type).toBe(event);
      expect(button(/処理中|読み込み中/).disabled).toBe(true);
      if (action === 'ログアウト')
        await act(async () => {
          await signOutWithGuard(getFirebaseAuth());
        });
      else unmount();
      await act(async () => params.event_callback());
      expect(location.hash).toBe('');
    } finally {
      delete window.googleAnalyticsLoaded;
    }
  },
);

test('サインインしただけでは顧客を作らず、申し込んだときに本人の顧客を1人だけ作る', async () => {
  mount();
  await screen.findByRole('button', { name: /PROプランをはじめる/ });
  await waitForResponses();
  expect(billing.customers.size).toBe(0);
  fireEvent.click(button(/PROプランをはじめる/));
  await waitFor(() => expect(location.hash).toMatch(/^#cs_/));
  expect([...billing.customers.values()]).toMatchObject([{ metadata: { userId: billing.uid() } }]);
});

test('PROで顧客IDがなければ管理画面を開かず、契約情報が見つからないと案内する', async () => {
  await billing.seedUser({ plan: 'pro', stripeCustomerId: '' });
  mount();
  fireEvent.click(await screen.findByRole('button', { name: /サブスクリプション管理/ }));
  await screen.findByText('契約情報が見つかりませんでした');
  expect(button(/サブスクリプション管理/).disabled).toBe(false);
  expect(billing.sessions.size).toBe(0);
  expect(location.hash).toBe('');
});

test.each([
  ['free', /PROプランをはじめる/, 'アップグレードに失敗しました'],
  ['pro', /サブスクリプション管理/, 'サブスクリプション管理に失敗しました'],
] as const)('顧客情報を取得できない場合は再試行できる (%s)', async (plan, name, message) => {
  await billing.seedUser({ plan, stripeCustomerId: 'cus_removed' });
  mount();
  fireEvent.click(await screen.findByRole('button', { name }));
  await screen.findByText(message);
  await waitFor(() => expect(button(name).disabled).toBe(false));
  expect(location.hash).toBe('');
  addCustomer('cus_removed');
  fireEvent.click(button(name));
  await waitFor(() => expect(location.hash).toMatch(plan === 'pro' ? /^#bps_/ : /^#cs_/));
});
