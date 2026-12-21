import { once } from 'node:events';
import { createServer, type ServerResponse } from 'node:http';

import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeAuthStateChanged, deleteUser, signInAnonymously, updateProfile } from 'firebase/auth';
import { disableNetwork, doc, enableNetwork, getDocFromServer, Timestamp } from 'firebase/firestore';
import { Provider } from 'jotai';

import { useToast } from '@/shared/components/ui/use-toast';
import { getFirebaseAuth } from '@/shared/lib/firebase/auth';
import { getFirebaseFirestore } from '@/shared/lib/firebase/firestore';
import { BEFORE_SIGN_OUT_EVENT, signOutWithGuard } from '@/shared/lib/firebase/signOut';
import { setupBillingIntegration } from '@/test/billing';
import { withRestrictedFirestore } from '@/test/firebase';

import { useMeStore } from './accountStore';
import { subscribeToAccount } from './accountSubscription';

const billing = setupBillingIntegration();
const readMe = async () => (await getDocFromServer(doc(getFirebaseFirestore(), 'users', billing.uid()))).data();
const registrationEvents = () =>
  window.dataLayer.map((entry) => Array.from(entry as IArguments)).filter(([, event]) => event === 'sign_up');

beforeEach(() => {
  window.dataLayer = [];
});

// 初回のスナップショットを受け取った後、認証や別画面の登録が確定するまで画像の応答だけを保留する。
const mountWithPendingAvatar = async () => {
  const pending = Promise.withResolvers<ServerResponse>();
  let requests = 0;
  const server = createServer((request, response) => {
    response.setHeader('access-control-allow-origin', '*');
    if (request.method === 'OPTIONS') response.writeHead(204).end();
    else if (++requests === 1) pending.resolve(response);
    else response.writeHead(404).end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  onTestFinished(async () => {
    server.closeAllConnections();
    server.close();
    await once(server, 'close');
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('アイコン配信元のアドレスがありません');
  await updateProfile(getFirebaseAuth().currentUser!, {
    displayName: '初期化中',
    photoURL: `http://127.0.0.1:${address.port}/avatar.png`,
  });
  const { result } = renderHook(() => ({ ...useMeStore(), notice: useToast() }), { wrapper: Provider });
  const response = await pending.promise;
  expect(response.req.method).toBe('GET');
  expect(result.current).toMatchObject({ me: null, meLoading: true });
  const notice = result.current.notice;
  const finishAvatar = async () => {
    await act(async () => {
      response.writeHead(404).end();
      await (window as unknown as import('happy-dom').Window).happyDOM.waitUntilComplete();
    });
    expect(result.current.notice).toBe(notice);
    expect(requests).toBe(1);
  };
  return { result, finishAvatar };
};

test('初回の画像取得中に別のアカウントへ切り替えたら、前の登録や通知を持ち込まない', async () => {
  const auth = getFirebaseAuth();
  const previous = auth.currentUser!;
  await signOutWithGuard(auth);
  // deleteUser は現在の利用者もログアウトさせるので、切替先の後片付けを先に済ませる。
  onTestFinished(() => deleteUser(previous));
  const { user: next } = await signInAnonymously(auth);
  await billing.seedUser({ name: '切替先', plan: 'pro' });
  await auth.updateCurrentUser(previous);
  const { result, finishAvatar } = await mountWithPendingAvatar();
  await act(async () => auth.updateCurrentUser(next));
  await waitFor(() => expect(result.current.me?.id).toBe(next.uid));
  await finishAvatar();
  expect(auth.currentUser?.uid).toBe(next.uid);
  expect(result.current).toMatchObject({ me: { id: next.uid, name: '切替先', plan: 'pro' }, meLoading: false });
  expect(await billing.exists('users/' + previous.uid)).toBe(false);
  expect(billing.customers.size).toBe(0);
  expect(registrationEvents()).toEqual([]);
});

test('初回の画像取得中に別画面で登録が確定したら、そのプロフィールを上書きせず登録を計測しない', async () => {
  const { result, finishAvatar } = await mountWithPendingAvatar();
  await billing.seedUser({ name: '別画面で登録', avatarUrl: 'https://dicespec.test/selected.png' });
  await waitFor(() => expect(result.current.me?.name).toBe('別画面で登録'));
  const registered = await readMe();
  await finishAvatar();
  expect(result.current).toMatchObject({ me: registered, meLoading: false });
  expect(await readMe()).toEqual(registered);
  expect(billing.customers.size).toBe(0);
  expect(registrationEvents()).toEqual([]);
});

test('画像取得中の再接続で登録を重複させず、購読の停止中に別画面で登録されたプロフィールを保つ', async () => {
  const { result, finishAvatar } = await mountWithPendingAvatar();
  const db = getFirebaseFirestore();
  await disableNetwork(db);
  await enableNetwork(db);
  expect(await readMe()).toBeUndefined();
  // 購読で新しい文書が届く前に、初期化のトランザクションがサーバーの登録を読み取る。
  await disableNetwork(db);
  try {
    await billing.seedUser({ name: '別画面の登録', plan: 'pro' });
    await finishAvatar();
    expect(result.current.me).toBeNull();
  } finally {
    await enableNetwork(db);
  }
  await waitFor(() => expect(result.current.me).toMatchObject({ name: '別画面の登録', plan: 'pro' }));
  expect(await readMe()).toEqual(result.current.me);
  expect(registrationEvents()).toEqual([]);
  expect(billing.customers.size).toBe(0);
});

test('認証解除後に前のアカウントの読み取りが拒否されても、新しい画面に失敗を通知しない', async () => {
  const auth = getFirebaseAuth();
  const user = auth.currentUser!;
  await billing.seedUser();
  await signOutWithGuard(auth);
  const notifications: unknown[] = [];
  const notify = (value: unknown) => notifications.push(value);
  const unsubscribe = subscribeToAccount(user, notify, notify);
  try {
    const ref = doc(getFirebaseFirestore(), 'users', user.uid);
    await expect(getDocFromServer(ref)).rejects.toMatchObject({ code: 'permission-denied' });
    expect(notifications).toEqual([]);
  } finally {
    unsubscribe();
    await auth.updateCurrentUser(user);
  }
});

test('画像を取得できなくてもアカウントを初期化し、サーバーに確定した文書にだけ顧客を紐付ける', async () => {
  const uid = billing.uid();
  await updateProfile(getFirebaseAuth().currentUser!, {
    displayName: '　冒険者 ',
    photoURL: location.origin + '/missing.png',
  });
  const { result } = renderHook(useMeStore, { wrapper: Provider });
  await waitFor(() => expect(result.current.me?.stripeCustomerId).toMatch(/^cus_/), { timeout: 3000 });
  const me = await readMe();
  expect(me).toEqual({
    id: uid,
    name: '冒険者',
    plan: 'free',
    createdAt: expect.any(Timestamp),
    updatedAt: expect.any(Timestamp),
    stripeCustomerId: result.current.me!.stripeCustomerId,
    stripeSubscriptionId: '',
    analysisCount: 0,
    analysisCountSyncAnalysisId: null,
    ccfoliaCharacterCount: 0,
    ccfoliaCharacterCountSyncCharacterId: null,
  });
  expect(result.current).toEqual({ me, meLoading: false });
  expect(getFirebaseAuth().currentUser?.uid).toBe(uid);
  expect(billing.customers.size).toBe(1);
  expect(registrationEvents()).toEqual([['event', 'sign_up', { method: 'Google' }]]);
});

test('顧客未登録の既存ユーザーでは名前や件数を保持し、ログアウト後にプロフィールを残さない', async () => {
  const uid = billing.uid();
  await billing.seed(`users/${uid}`, {
    id: uid,
    name: '登録済',
    plan: 'pro',
    createdAt: Timestamp.fromMillis(1000),
    updatedAt: Timestamp.fromMillis(2000),
    stripeCustomerId: '',
    analysisCount: 3,
    analysisCountSyncAnalysisId: 'report',
  });
  const { result } = renderHook(useMeStore, { wrapper: Provider });
  await waitFor(() => expect(result.current.me?.stripeCustomerId).toMatch(/^cus_/), { timeout: 3000 });
  expect(result.current.me).toMatchObject({
    name: '登録済',
    plan: 'pro',
    analysisCount: 3,
    stripeSubscriptionId: '',
    ccfoliaCharacterCount: 0,
  });
  expect(registrationEvents()).toEqual([]);
  await act(async () => {
    await signOutWithGuard(getFirebaseAuth());
  });
  await waitFor(() => expect(result.current).toEqual({ me: null, meLoading: false }));
});

test.each(['成功', '中止', '失敗'])(
  '作成拒否時は読み込みを終了し、ログアウトが成功した場合だけ認証を解除する (ログアウト%s)',
  async (outcome) => {
    const uid = billing.uid();
    await withRestrictedFirestore('readOwnUser', async () => {
      let count = 0;
      const onLogout = (event: Event) => {
        count++;
        if (outcome === '中止') event.preventDefault();
      };
      const unregister = beforeAuthStateChanged(getFirebaseAuth(), (user) => {
        if (user === null && outcome === '失敗') throw new Error('ログアウトを中断');
      });
      window.addEventListener(BEFORE_SIGN_OUT_EVENT, onLogout);
      const { result, unmount } = renderHook(useMeStore, { wrapper: Provider });
      try {
        await waitFor(() => expect(count).toBe(1), { timeout: 3000 });
        await waitFor(() => expect(result.current).toEqual({ me: null, meLoading: false }));
        expect(getFirebaseAuth().currentUser?.uid).toBe(outcome === '成功' ? undefined : uid);
        expect(billing.customers.size).toBe(0);
        expect(registrationEvents()).toEqual([]);
        expect(await billing.exists(`users/${uid}`)).toBe(false);
        expect(count).toBe(1);
      } finally {
        unmount();
        unregister();
        window.removeEventListener(BEFORE_SIGN_OUT_EVENT, onLogout);
      }
    });
  },
);

test.each([
  ['形式が未対応', 'data:text/plain,not-image'],
  [
    '描画環境が未対応',
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  ],
])('外部アイコンを使えなくても画像なしで登録し、認証と初期化した名前を保つ (%s)', async (_, photoURL) => {
  await updateProfile(getFirebaseAuth().currentUser!, { displayName: '  登録者 ', photoURL });
  const { result } = renderHook(useMeStore, { wrapper: Provider });
  await waitFor(() => expect(result.current.me?.stripeCustomerId).toMatch(/^cus_/), { timeout: 3000 });
  const me = await readMe();
  expect(me).toMatchObject({ id: billing.uid(), name: '登録者', plan: 'free' });
  expect(me).not.toHaveProperty('avatarUrl');
  expect(await billing.storagePaths('avatars/' + billing.uid())).toEqual([]);
});

test('初回ログイン時に2画面で同時に開いても両方の認証が保たれ、アカウントと顧客は一度だけ登録される', async () => {
  const id = billing.uid();
  const first = renderHook(useMeStore, { wrapper: Provider });
  const second = renderHook(useMeStore, { wrapper: Provider });
  await waitFor(
    () => {
      expect(first.result.current.me?.stripeCustomerId).toMatch(/^cus_/);
      expect(second.result.current.me).toEqual(first.result.current.me);
    },
    { timeout: 3000 },
  );
  expect(getFirebaseAuth().currentUser?.uid).toBe(id);
  expect(await readMe()).toEqual(first.result.current.me);
  expect(registrationEvents()).toHaveLength(1);
  expect(billing.customers.size).toBe(1);
});

test.each(['　', 'あ'.repeat(101)])('初回ログインの名前が保存範囲外でも代替名で登録する (%#)', async (displayName) => {
  await updateProfile(getFirebaseAuth().currentUser!, { displayName });
  const { result } = renderHook(useMeStore, { wrapper: Provider });
  await waitFor(() => expect(result.current.me?.stripeCustomerId).toMatch(/^cus_/), { timeout: 3000 });
  expect((await readMe())?.name).toBe('ユーザー');
});

test('解析件数が未設定でアバターがnullの既存ユーザーを変換し、読み取りで書き戻さない', async () => {
  const id = billing.uid();
  const legacy = {
    id,
    name: '',
    avatarUrl: null,
    plan: 'free',
    createdAt: Timestamp.fromMillis(1),
    updatedAt: Timestamp.fromMillis(2),
    stripeCustomerId: 'cus_1',
  };
  await billing.seed(`users/${id}`, legacy);
  const { result } = renderHook(useMeStore, { wrapper: Provider });
  await waitFor(() => expect(result.current.meLoading).toBe(false));
  expect(result.current.me).toMatchObject({ name: '', analysisCount: 0, analysisCountSyncAnalysisId: null });
  expect(result.current.me?.avatarUrl).toBeUndefined();
  expect(await readMe()).toEqual(legacy);
  expect(billing.customers.size).toBe(0);
});

test.each([{ id: 'unknown' }, { plan: 'unknown' }])(
  '読み取れないアカウント情報は上書きも新規顧客登録もせず読み込みを終了する (%#)',
  async (invalid) => {
    await billing.seedUser({ stripeCustomerId: '', ...invalid });
    const { result } = renderHook(useMeStore, { wrapper: Provider });
    await waitFor(() => expect(result.current).toEqual({ me: null, meLoading: false }));
    expect(await readMe()).toMatchObject({ ...invalid, stripeCustomerId: '' });
    expect(billing.customers.size).toBe(0);
    expect(registrationEvents()).toEqual([]);
  },
);

test('決済側の顧客作成が拒否されてもアカウントの表示を続け、仮の顧客番号を書かない', async () => {
  billing.revokeKey();
  await billing.seedUser({ name: '登録済み', stripeCustomerId: '' });
  const { result } = renderHook(useMeStore, { wrapper: Provider });
  await waitFor(
    () =>
      expect(billing.audit).toContainEqual(expect.objectContaining({ level: 'error', eventType: 'create-customer' })),
    { timeout: 3000 },
  );
  expect(result.current.meLoading).toBe(false);
  expect(result.current.me).toMatchObject({ id: billing.uid(), name: '登録済み', stripeCustomerId: '' });
  expect(billing.customers.size).toBe(0);
  expect((await readMe())?.stripeCustomerId).toBe('');
  expect(registrationEvents()).toEqual([]);
});
