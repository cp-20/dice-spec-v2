import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeAuthStateChanged, deleteUser, signInAnonymously, updateProfile } from 'firebase/auth';
import { doc, getDocFromServer } from 'firebase/firestore';
import { getBlob, getDownloadURL, getMetadata, ref, uploadBytes } from 'firebase/storage';
import { commands } from 'vitest/browser';

import { AuthWidget } from '@/features/account/ui/AuthWidget';
import { getFirebaseAuth } from '@/shared/lib/firebase/auth';
import { getFirebaseFirestore } from '@/shared/lib/firebase/firestore';
import { signOutWithGuard } from '@/shared/lib/firebase/signOut';
import { uploadAvatarFromFileToStorage, uploadAvatarFromUrlToStorage } from '@/shared/lib/firebase/storage/avatars';
import { getFirebaseStorage } from '@/shared/lib/firebase/storage/client';
import { click, expectNotice } from '@/test/browserActions';
import { BrowserApp } from '@/test/BrowserApp';
import { setupFirebaseIntegration, withRestrictedFirestore } from '@/test/firebase';
import { withStorageDisconnected } from '@/test/storageNetwork';

import { analysisDoc, userDoc } from '../../../../firebase/test/firestore-fixtures';
import { PricingCards } from './_components/PricingCards';
import { ProfileSettingsSection } from './_components/ProfileSettingsSection';
import ProfilePage, { generateMetadata } from './page';

// ログインボタンの表示時点でSDKの準備が始まるため、前のテストが取得したSDKを使わないようにする。
beforeAll(() => commands.restrictAuthNetwork(false));

const firebase = setupFirebaseIntegration();
const read = async (path: string) => (await getDocFromServer(doc(getFirebaseFirestore(), path))).data();
const nameInput = () => screen.getByRole<HTMLInputElement>('textbox', { name: '表示名' });
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
const save = () => button('保存する');
const changeName = (value: string) => fireEvent.change(nameInput(), { target: { value } });
const mountAccount = async (overrides: Record<string, unknown>) => {
  await firebase.seedUser(overrides);
  render(
    <BrowserApp>
      <AuthWidget />
      <ProfilePage />
    </BrowserApp>,
  );
  await screen.findByRole('button', { name: 'ユーザーメニュー' });
};
const mount = async (overrides: Record<string, unknown> = {}) => {
  await mountAccount(overrides);
  await screen.findByRole('textbox', { name: '表示名' });
};
afterEach(cleanup);

test('表示名の文字数エラーは空欄・空白のみ・101文字以上のときにだけ入力欄で伝える', async () => {
  await mount({ name: '探索者' });
  const error = '1〜100文字で入力してください';
  expect(screen.queryByText(/1〜100文字/)).toBeNull();
  for (const value of ['', '　 ', 'あ'.repeat(101)]) {
    changeName(value);
    expect(screen.getByRole('alert').textContent).toBe(error);
    expect(screen.getByRole('textbox', { name: '表示名', description: error })).toBe(nameInput());
    expect(nameInput().getAttribute('aria-invalid')).toBe('true');
    expect(save().disabled).toBe(true);
  }
  changeName('　旅 ');
  expect(screen.queryByText(error)).toBeNull();
  expect(nameInput().hasAttribute('aria-describedby')).toBe(false);
  expect(save().disabled).toBe(false);
});

test('既存の空欄は代替名で表示し、保存時に前後の空白を除いて旧形式の解析にも反映する', async () => {
  const uid = firebase.uid();
  await firebase.seed('analyses/legacy', analysisDoc('legacy', uid));
  await mount({ name: '　', avatarUrl: null, analysisCount: 1 });
  expect(await generateMetadata({ params: Promise.resolve({}), searchParams: Promise.resolve({}) })).toMatchObject({
    robots: { index: false, follow: false },
  });
  expect(nameInput().value).toBe('ユーザー');
  expect((await read('users/' + uid))?.name).toBe('　');
  expect(screen.getByLabelText<HTMLInputElement>('メールアドレス').readOnly).toBe(true);
  expect(save().disabled).toBe(true);
  await click(button('ユーザーメニュー'));
  expect(await screen.findByText('ユーザー')).toBeTruthy();
  expect(screen.getByRole<HTMLAnchorElement>('link', { name: 'プロフィール' }).pathname).toBe('/profile');
  fireEvent.keyDown(document, { key: 'Escape' });
  const name = '🎲'.repeat(100);
  changeName('　' + name + ' ');
  expect(save().disabled).toBe(false);
  await click(save());
  await expectNotice('表示名が更新されました');
  expect(nameInput().value).toBe(name);
  expect((await read('users/' + uid))?.name).toBe(name);
  expect((await read('analyses/legacy'))?.owner).toEqual({
    id: uid,
    name,
    plan: 'free',
    createdAt: expect.anything(),
    updatedAt: expect.anything(),
  });
  changeName(' ' + name + ' ');
  expect(save().disabled).toBe(true);
  await click(button('ユーザーメニュー'));
  expect(await screen.findByText(name)).toBeTruthy();
  await click(button('ログアウト'));
  await screen.findByRole('button', { name: 'Google でログイン' });
  expect(getFirebaseAuth().currentUser).toBeNull();
  expect(screen.queryByLabelText('表示名')).toBeNull();
  expect(screen.queryByRole('button', { name: /PROプランをはじめる/ })).toBeNull();
});

test('別の端末の変更で入力中の名前を失わず、保存拒否後も修正して再試行できる', async () => {
  await mount();
  changeName('  新しい名前  ');
  await act(async () => {
    await firebase.seedUser({ name: '別端末', plan: 'pro' });
  });
  await screen.findByRole('button', { name: /サブスクリプション管理/ });
  expect(nameInput().value).toBe('  新しい名前  ');
  const uid = firebase.uid();
  await firebase.seed('analyses/invalid', { ownerUid: uid });
  await click(save());
  await expectNotice('表示名の更新に失敗しました');
  expect((await read('users/' + uid))?.name).toBe('別端末');
  expect(nameInput().value).toBe('  新しい名前  ');
  expect(save().disabled).toBe(false);
  await firebase.remove('analyses/invalid');
  await click(save());
  await expectNotice('表示名が更新されました');
  expect((await read('users/' + uid))?.name).toBe('新しい名前');
});

test('表示名の更新に失敗した後、アカウントだけが同じ名前に更新されても解析への反映を再試行できる', async () => {
  const uid = firebase.uid();
  await firebase.seed('analyses/existing', analysisDoc('existing', uid));
  await firebase.seed('analyses/invalid', { ownerUid: uid });
  await mount({ name: 'Alice', analysisCount: 2 });
  changeName('新しい名前');
  await click(save());
  await expectNotice('表示名の更新に失敗しました');
  await firebase.remove('analyses/invalid');
  await act(async () => firebase.seedUser({ name: '新しい名前', plan: 'pro', analysisCount: 1 }));
  await screen.findByRole('button', { name: /サブスクリプション管理/ });
  expect((await read('analyses/existing'))?.owner.name).toBe('Alice');
  expect(nameInput().value).toBe('新しい名前');
  expect(save().disabled).toBe(false);
  await click(save());
  await expectNotice('表示名が更新されました');
  expect((await read('analyses/existing'))?.owner).toMatchObject({ name: '新しい名前', plan: 'pro' });
  expect(save().disabled).toBe(true);
});

test.each(['次の名前', '最初'])(
  '表示名の保存中も入力を続けられ、連続送信と画像のドロップを防ぎ、追加入力「%s」は次の保存で反映する',
  async (next) => {
    await mount({ name: '最初' });
    const path = 'users/' + firebase.uid();
    const image = await avatarFile('image/png');
    changeName('保存する名前');
    fireEvent.click(save());
    expect(button('保存中').disabled).toBe(true);
    expect(nameInput().disabled).toBe(false);
    changeName(next);
    fireEvent.submit(nameInput().form!);
    dropAvatar(image);
    await expectNotice('表示名が更新されました');
    expect((await read(path))?.name).toBe('保存する名前');
    expect(nameInput().value).toBe(next);
    expect(save().disabled).toBe(false);
    await click(save());
    await expectNotice('表示名が更新されました');
    expect(save().disabled).toBe(true);
    expect((await read(path))?.name).toBe(next);
    expect(await firebase.storagePaths('avatars/' + firebase.uid())).toEqual([]);
  },
);

test('月払いと年払いの価格、年間割引と選択状態を切り替えられる', async () => {
  await mount();
  expect(button(/^年ごと/).getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByText('¥3000 年払い')).toBeTruthy();
  expect(screen.getByText('¥250')).toBeTruthy();
  expect(screen.getByText('-¥600')).toBeTruthy();
  await click(button('月ごと'));
  expect(button('月ごと').getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByText('¥300')).toBeTruthy();
  expect(screen.queryByText('-¥600')).toBeNull();
  await click(button(/^年ごと/));
  expect(button('月ごと').getAttribute('aria-pressed')).toBe('false');
  expect(button(/PROプランをはじめる/).disabled).toBe(false);
});

test('PRO契約中は利用中の案内と管理リンクを表示し、料金例を見ても登録や課金前の案内は出さない', async () => {
  await firebase.seedUser({ plan: 'pro' });
  render(
    <BrowserApp>
      <PricingCards />
    </BrowserApp>,
  );
  expect((await screen.findByRole<HTMLAnchorElement>('link', { name: 'プランを管理する' })).pathname).toBe('/profile');
  expect(screen.getByRole('heading', { name: 'PROプランをご利用中です' })).toBeTruthy();
  expect(screen.getByText('料金例')).toBeTruthy();
  expect(screen.getByText('¥3000 年払い')).toBeTruthy();
  await click(button('月ごと'));
  expect(screen.getByText('月払い')).toBeTruthy();
  expect(screen.queryByText(/課金前に/)).toBeNull();
  expect(screen.queryByRole('button', { name: /PROプランをはじめる/ })).toBeNull();
});

const avatarFile = async (type: string) => {
  const canvas = document.createElement('canvas');
  canvas.width = 120;
  canvas.height = 60;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'blue';
  ctx.fillRect(0, 0, 120, 60);
  ctx.fillStyle = 'red';
  ctx.fillRect(30, 0, 60, 60);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type));
  return new File([blob!], 'avatar', { type });
};
const upload = (file: File) => {
  const input = screen.getByLabelText<HTMLInputElement>('アバター画像');
  const data = new DataTransfer();
  data.items.add(file);
  input.files = data.files;
  fireEvent.change(input);
};
const dropAvatar = (file: File) => {
  const dataTransfer = new DataTransfer();
  dataTransfer.items.add(file);
  const event = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer });
  fireEvent(screen.getByLabelText('アバター画像を変更'), event);
  expect(event.defaultPrevented).toBe(true);
};

const saveAvatar = async (file: File, select = upload) => {
  const displayed = () => button('ユーザーメニュー').querySelector('img')?.src;
  const before = displayed();
  select(file);
  // 保存完了と購読中のプロフィールへの反映は別々に届く。
  await waitFor(() => {
    expect(displayed()).toContain('avatars%2F' + firebase.uid() + '%2Favatar-');
    expect(displayed()).not.toBe(before);
    expect(screen.getByLabelText<HTMLInputElement>('アバター画像').disabled).toBe(false);
  });
  const url = (await read('users/' + firebase.uid()))?.avatarUrl;
  expect(url).toBe(displayed());
  return ref(getFirebaseStorage(), url);
};

test('初回ログインで顧客登録の通信が途切れても、表示名と外部URLから取り込んだ画像が残る', async () => {
  const auth = getFirebaseAuth();
  const url = URL.createObjectURL(await avatarFile('image/png'));
  let customerStatus: number | undefined;
  const requests = new PerformanceObserver((entries) => {
    const request = entries.getEntriesByName(location.origin + '/api/stripe/create-customer')[0];
    if (request instanceof PerformanceResourceTiming) customerStatus = request.responseStatus;
  });
  try {
    requests.observe({ type: 'resource' });
    await commands.blockCustomerCreation(true);
    await updateProfile(auth.currentUser!, { photoURL: url, displayName: ' 冒険者 ' });
    render(
      <BrowserApp>
        <AuthWidget />
        <ProfilePage />
      </BrowserApp>,
    );
    await screen.findByRole('button', { name: 'ユーザーメニュー' });
    // 応答を受け取れなかったことを確認し、顧客登録の失敗を次のテストに持ち越さない。
    await waitFor(() => expect(customerStatus).toBe(0));
    expect(nameInput().value).toBe('冒険者');
    const profile = await read('users/' + firebase.uid());
    expect(profile).toMatchObject({ name: '冒険者', stripeCustomerId: '' });
    const saved = profile?.avatarUrl;
    expect(saved).toContain('avatars%2F' + firebase.uid() + '%2Favatar-');
    await waitFor(() => expect(button('ユーザーメニュー').querySelector('img')?.src).toBe(saved));
  } finally {
    requests.disconnect();
    URL.revokeObjectURL(url);
    await commands.blockCustomerCreation(false);
  }
});
test.each(['image/png', 'image/jpeg', 'image/webp'])(
  'アバター %s を中央から正方形に切り抜いて保存し、メニューから参照できる',
  async (type) => {
    await mount();
    const avatar = await saveAvatar(await avatarFile(type), type === 'image/webp' ? dropAvatar : upload);
    expect(await getMetadata(avatar)).toMatchObject({ contentType: type, size: expect.any(Number) });
    const blob = await getBlob(avatar);
    expect(blob.size).toBeLessThanOrEqual(1024 * 1024);
    const image = await createImageBitmap(blob);
    expect([image.width, image.height]).toEqual([512, 512]);
    const ctx = document.createElement('canvas').getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    image.close();
    const [red, , blue] = ctx.getImageData(30, 30, 1, 1).data;
    expect(red).toBeGreaterThan(240);
    expect(blue).toBeLessThan(15);
    await click(button('ユーザーメニュー'));
    expect(screen.getByRole('dialog').querySelector('img')?.src).toBe(await getDownloadURL(avatar));
  },
);

test.each([
  ['image/gif', /対応していない画像形式/],
  ['image/jpeg', /画像の読み込みに失敗/],
] as const)('アバターの形式が非対応または壊れていれば保存せず、再選択できる (%s)', async (type, message) => {
  await mount();
  const file = new File(['invalid'], 'avatar.jpg', { type });
  upload(file);
  await expectNotice(message);
  expect(screen.getByLabelText<HTMLInputElement>('アバター画像').disabled).toBe(false);
  expect(await firebase.storagePaths('avatars/' + firebase.uid())).toEqual([]);
  expect((await read('users/' + firebase.uid()))?.avatarUrl).toBe('');
});

test('アバターの登録を拒否されたときは保存済みのプロフィールを保ち、同じ画像を選び直せる', async () => {
  await mount({ name: '更新前' });
  const path = 'users/' + firebase.uid();
  const file = await avatarFile('image/png');
  await withRestrictedFirestore('readOwnUser', async () => {
    upload(file);
    await expectNotice(/アバターのアップロードに失敗しました.*時間をおいて再度お試しください。/);
    expect(screen.getByLabelText<HTMLInputElement>('アバター画像').disabled).toBe(false);
    expect(await read(path)).toMatchObject({ avatarUrl: '', name: '更新前' });
  });
  await saveAvatar(file);
});

test('Firestoreがアバターの変更を拒否しても、保存済みのURLで元の画像を読み直せる', async () => {
  const uid = firebase.uid();
  const avatarUrl = await uploadAvatarFromFileToStorage(getFirebaseStorage(), uid, await avatarFile('image/png'));
  const download = async () => {
    const response = await fetch(avatarUrl, { cache: 'no-store' });
    expect(response.ok).toBe(true);
    return response.blob();
  };
  const before = await download();
  await mount({ avatarUrl });
  await withRestrictedFirestore('readOwnUser', async () => {
    upload(await avatarFile('image/jpeg'));
    await expectNotice(/アバターのアップロードに失敗しました/);
    expect((await read('users/' + uid))?.avatarUrl).toBe(avatarUrl);
  });
  const after = await download();
  expect(after.type).toBe(before.type);
  expect(new Uint8Array(await after.arrayBuffer())).toEqual(new Uint8Array(await before.arrayBuffer()));
  expect(await firebase.storagePaths('avatars/' + uid)).toHaveLength(2);
});

test('旧パスのアバターから2回変更すると、プロフィールと解析の作成者に最新の画像だけが残る', async () => {
  const uid = firebase.uid();
  const legacy = ref(getFirebaseStorage(), `avatars/${uid}/avatar`);
  await uploadBytes(legacy, await avatarFile('image/png'));
  const avatarUrl = await getDownloadURL(legacy);
  const analysis = analysisDoc('existing', uid);
  await firebase.seed('analyses/existing', { ...analysis, owner: { ...analysis.owner, avatarUrl } });
  await mount({ avatarUrl, analysisCount: 1 });
  const paths = new Set([legacy.fullPath]);
  for (const type of ['image/jpeg', 'image/webp']) {
    const saved = await saveAvatar(await avatarFile(type));
    expect(paths.has(saved.fullPath)).toBe(false);
    paths.add(saved.fullPath);
    expect((await getMetadata(saved)).contentType).toBe(type);
    expect((await read('analyses/existing'))?.owner.avatarUrl).toBe(await getDownloadURL(saved));
    expect(await firebase.storagePaths('avatars/' + uid)).toEqual([saved.fullPath]);
  }
});

test('旧画像の削除だけ通信が途切れても、アバターの変更は成功して両方の画像を読める', async () => {
  const uid = firebase.uid();
  const storage = getFirebaseStorage();
  const avatarUrl = await uploadAvatarFromFileToStorage(storage, uid, await avatarFile('image/png'));
  await mount({ avatarUrl });
  window.dataLayer = [];
  await withStorageDisconnected('DELETE', undefined, async () => {
    const saved = await saveAvatar(await avatarFile('image/jpeg'));
    expect((await getMetadata(saved)).contentType).toBe('image/jpeg');
    expect((await getMetadata(ref(storage, avatarUrl))).contentType).toBe('image/png');
    expect(screen.queryByText(/アバターのアップロードに失敗しました/)).toBeNull();
    expect(window.dataLayer.map((entry) => Array.from(entry as IArguments))).toContainEqual([
      'event',
      'update_profile',
      { field: 'avatar' },
    ]);
  });
});

test('画像保存後の旧画像の削除中にログアウトしたら、保存結果を残して利用者の更新を計測しない', async () => {
  const auth = getFirebaseAuth();
  const user = auth.currentUser!;
  const avatarUrl = await uploadAvatarFromFileToStorage(getFirebaseStorage(), user.uid, await avatarFile('image/png'));
  const me = { ...userDoc({ id: user.uid, avatarUrl }), plan: 'free' as const };
  await firebase.seedUser(me);
  render(<ProfileSettingsSection me={me} email="" />);
  window.dataLayer = [];
  await withStorageDisconnected('DELETE', undefined, async () => {
    upload(await avatarFile('image/jpeg'));
    const input = screen.getByLabelText<HTMLInputElement>('アバター画像');
    await waitFor(async () => expect((await read('users/' + user.uid))?.avatarUrl).not.toBe(avatarUrl));
    expect(input.disabled).toBe(true);
    await signOutWithGuard(auth);
    await waitFor(() => expect(input.disabled).toBe(false), { timeout: 5000 });
  });
  expect(window.dataLayer).toEqual([]);
  await auth.updateCurrentUser(user);
  expect((await read('users/' + user.uid))?.avatarUrl).toContain('avatars%2F' + user.uid + '%2Favatar-');
  expect(await firebase.storagePaths('avatars/' + user.uid)).toHaveLength(2);
});

test('認証に必要なSDKを取得できないときはエラーを表示し、再試行できる', async () => {
  await getFirebaseAuth().signOut();
  render(
    <BrowserApp>
      <ProfilePage />
    </BrowserApp>,
  );
  const login = await screen.findByRole<HTMLButtonElement>('button', { name: 'Google でログイン' });
  await click(login);
  await expectNotice('ログインに失敗しました');
  expect(getFirebaseAuth().currentUser).toBeNull();
  expect(login.disabled).toBe(false);
});

test('アカウントの形式が不正でも課金や編集を開始せず、メニューでログアウトでき、文書の修復後は復帰する', async () => {
  const uid = firebase.uid();
  await mountAccount({ id: 'wrong-id' });
  await expectNotice('アカウント情報を取得できませんでした');
  expect(screen.queryByRole('textbox', { name: '表示名' })).toBeNull();
  expect(screen.queryByText('現在のプラン')).toBeNull();
  expect(screen.getByText('アカウント情報を表示できません。')).toBeTruthy();
  await click(button('ユーザーメニュー'));
  expect(await screen.findByText('ユーザー')).toBeTruthy();
  expect(button('ログアウト').disabled).toBe(false);
  fireEvent.keyDown(document, { key: 'Escape' });
  fireEvent.click(button('再試行'));
  await expectNotice('アカウント情報を取得できませんでした');
  expect(await read('users/' + uid)).toMatchObject({ id: 'wrong-id' });
  await act(async () => firebase.seedUser({ name: '修正後' }));
  await waitFor(() => expect(nameInput().value).toBe('修正後'));
  expect(screen.queryByRole('button', { name: '再試行' })).toBeNull();
  expect(screen.getByText('現在のプラン')).toBeTruthy();
});

test('アカウントの読み取り拒否を受けたら編集と課金を止め、アクセス権が戻った後に手動で読み直せる', async () => {
  await firebase.seedUser({ name: '登録済み', plan: 'pro' });
  await withRestrictedFirestore('none', async () => {
    render(
      <BrowserApp>
        <ProfilePage />
      </BrowserApp>,
    );
    await expectNotice('アカウント情報を取得できませんでした');
    expect(screen.queryByLabelText('表示名')).toBeNull();
    expect(screen.queryByText('現在のプラン')).toBeNull();
  });
  await click(button('再試行'));
  await screen.findByRole('button', { name: /サブスクリプション管理/ });
  expect(nameInput().value).toBe('登録済み');
  expect(screen.queryByRole('button', { name: '再試行' })).toBeNull();
});

test.each([
  ['表示名', 'name'],
  ['アバター', 'avatar'],
])('%sの保存中に画面を離れても本人の変更は完了し、移動先に通知を出さない', async (_, field) => {
  const uid = firebase.uid();
  const storage = getFirebaseStorage();
  const avatarUrl = await uploadAvatarFromFileToStorage(storage, uid, await avatarFile('image/png'));
  await mount({ name: '変更前', avatarUrl });
  window.dataLayer = [];
  if (field === 'name') {
    changeName('変更後');
    fireEvent.click(save());
  } else {
    upload(await avatarFile('image/jpeg'));
  }
  expect(screen.getByLabelText<HTMLInputElement>('アバター画像').disabled).toBe(true);
  cleanup();
  render(<BrowserApp />);
  await waitFor(() =>
    expect(window.dataLayer.map((entry) => Array.from(entry as IArguments))).toContainEqual([
      'event',
      'update_profile',
      { field },
    ]),
  );
  const profile = await read('users/' + uid);
  expect(profile?.name).toBe(field === 'name' ? '変更後' : '変更前');
  const avatar = ref(storage, profile?.avatarUrl);
  expect((await getMetadata(avatar)).contentType).toBe(field === 'avatar' ? 'image/jpeg' : 'image/png');
  expect(await firebase.storagePaths('avatars/' + uid)).toEqual([avatar.fullPath]);
  expect(screen.queryAllByText('表示名が更新されました')).toHaveLength(0);
});

test.each(['編集中', '表示名の保存中', 'アバターの保存中'])(
  '%sに別のアカウントに切り替えたら、前の入力や保存通知を持ち込まない',
  async (stage) => {
    const auth = getFirebaseAuth();
    const previous = auth.currentUser!;
    await signOutWithGuard(auth);
    const { user: next } = await signInAnonymously(auth);
    const avatarRequest = Promise.withResolvers<void>();
    const requests = new PerformanceObserver((list) => {
      if (list.getEntries().some(({ name }) => name.includes(encodeURIComponent('avatars/' + previous.uid + '/'))))
        avatarRequest.resolve();
    });
    try {
      await firebase.seedUser({ name: '切替後', plan: 'pro' });
      await auth.updateCurrentUser(previous);
      await mount({ name: '切替前' });
      window.dataLayer = [];
      changeName('切替前の下書き');
      if (stage === '表示名の保存中') fireEvent.click(save());
      if (stage === 'アバターの保存中') {
        requests.observe({ type: 'resource' });
        upload(await avatarFile('image/png'));
      }
      expect(screen.getByLabelText<HTMLInputElement>('アバター画像').disabled).toBe(stage !== '編集中');
      await act(async () => auth.updateCurrentUser(next));
      await screen.findByRole('button', { name: /サブスクリプション管理/ });
      if (stage === 'アバターの保存中') await avatarRequest.promise;
      expect(nameInput().value).toBe('切替後');
      expect(save().disabled).toBe(true);
      await act(async () => {
        expect(await read('users/' + next.uid)).toMatchObject({ name: '切替後', avatarUrl: '' });
      });
      expect(
        screen.queryAllByText(/表示名が更新されました|表示名の更新に失敗しました|アバターのアップロードに失敗しました/),
      ).toHaveLength(0);
      expect(window.dataLayer).toEqual([]);
    } finally {
      requests.disconnect();
      cleanup();
      await deleteUser(previous);
      await deleteUser(next);
    }
  },
);

test('ログアウト処理に失敗したら案内を出し、成功するまで認証と入力内容を維持する', async () => {
  await mount();
  changeName('編集中');
  const auth = getFirebaseAuth();
  const unregister = beforeAuthStateChanged(auth, (user) => {
    if (user === null) throw new Error('ログアウトを中断');
  });
  try {
    window.dataLayer = [];
    await click(button('ユーザーメニュー'));
    await click(button('ログアウト'));
    await expectNotice('ログアウトできませんでした');
    expect(nameInput().value).toBe('編集中');
    expect(auth.currentUser).not.toBeNull();
    expect(window.dataLayer).toEqual([]);
  } finally {
    unregister();
  }
  if (!screen.queryByRole('button', { name: 'ログアウト' })) await click(button('ユーザーメニュー'));
  await click(button('ログアウト'));
  await waitFor(() => expect(auth.currentUser).toBeNull());
});

test('外部のアイコンを取得して保存し、JPGの別名は実際のJPEG形式で記録する', async () => {
  const uid = firebase.uid();
  const storage = getFirebaseStorage();
  const source = await avatarFile('image/jpeg');
  const url = URL.createObjectURL(source);
  try {
    const saved = await uploadAvatarFromUrlToStorage(storage, uid, url);
    expect(saved).toContain('avatars%2F' + uid + '%2Favatar-');
  } finally {
    URL.revokeObjectURL(url);
  }
  const file = new File([source], 'avatar.jpg', { type: 'image/jpg' });
  const saved = await uploadAvatarFromFileToStorage(storage, uid, file);
  const blob = await getBlob(ref(storage, saved));
  expect(blob.type).toBe('image/jpeg');
  expect(new Uint8Array(await blob.slice(0, 3).arrayBuffer())).toEqual(new Uint8Array([255, 216, 255]));
});

test('圧縮後も1MiBを超える透過PNGはWebPへ再圧縮し、実際の形式を記録する', async () => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const context = canvas.getContext('2d')!;
  const image = context.createImageData(512, 512);
  const pixels = new Uint8Array(image.data.buffer);
  for (let i = 0; i < pixels.length; i += 65536) crypto.getRandomValues(pixels.subarray(i, i + 65536));
  context.putImageData(image, 0, 0);
  const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  expect(png!.size).toBeGreaterThan(1024 * 1024);
  const storage = getFirebaseStorage();
  const uid = firebase.uid();
  const saved = await uploadAvatarFromFileToStorage(
    storage,
    uid,
    new File([png!], 'avatar.png', { type: 'image/png' }),
  );
  const blob = await getBlob(ref(storage, saved));
  expect(blob.size).toBeLessThanOrEqual(1024 * 1024);
  expect(blob.type).toBe('image/webp');
  expect(await blob.slice(8, 12).text()).toBe('WEBP');
});
