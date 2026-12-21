import { collection, doc, getDocFromServer, getDocsFromServer, query, Timestamp, where } from 'firebase/firestore';

import { getFirebaseFirestore } from '@/shared/lib/firebase/firestore';
import { setupFirebaseIntegration } from '@/test/firebase';

import { ownerSnapshot, seedAnalysis } from '../../../firebase/test/firestore-fixtures';
import { updateProfile } from './updateProfile';

const firebase = setupFirebaseIntegration();
const createdAt = Timestamp.fromMillis(1_000);
const read = async (path: string) => (await getDocFromServer(doc(getFirebaseFirestore(), path))).data();

test('プラン変更前の解析に表示名とプランを反映し、同じ名前で再保存しても解析の更新日時や件数は変わらない', async () => {
  const uid = firebase.uid();
  const user = {
    id: uid,
    name: '変更前',
    plan: 'pro',
    createdAt,
    updatedAt: createdAt,
    stripeCustomerId: 'cus_test',
    stripeSubscriptionId: 'sub_test',
    analysisCount: 1,
    analysisCountSyncAnalysisId: null,
  };
  await firebase.seed(`users/${uid}`, user);
  // 課金サーバーは users.plan だけを書き換えるため、解析の owner には保存時のプランが残る。
  await firebase.seed('analyses/analysis-1', {
    id: 'analysis-1',
    title: 'Session 1',
    ownerUid: uid,
    systemId: 'CoC7th',
    visibilityLevel: 'private',
    showRecordDetails: false,
    characterResults: [{ id: 'all', summary: { deviationScore: 0 } }],
    sessionDate: createdAt,
    createdAt,
    updatedAt: createdAt,
    primaryDeviationScore: 0,
    owner: { id: uid, name: '変更前', plan: 'free', createdAt, updatedAt: createdAt },
  });

  await firebase.seed('analyses/other', { ownerUid: 'someone-else', owner: { name: '別の人' } });
  for (const name of ['  ', '🎲'.repeat(101)]) {
    await expect(updateProfile(getFirebaseFirestore(), uid, { name })).rejects.toThrow('表示名');
  }
  expect(await read(`users/${uid}`)).toMatchObject({ name: '変更前', updatedAt: createdAt });
  await updateProfile(getFirebaseFirestore(), uid, { name: '　変更後  ' });

  const profile = await read(`users/${uid}`);
  expect(profile).toMatchObject({ name: '変更後', plan: 'pro', analysisCount: 1 });
  expect(profile).not.toHaveProperty('avatarUrl');
  const owner = (await read('analyses/analysis-1'))?.owner;
  expect(owner).toMatchObject({ id: uid, name: '変更後', plan: 'pro', createdAt });
  await updateProfile(getFirebaseFirestore(), uid, { name: '変更後' });
  expect((await read('analyses/analysis-1'))?.owner).toEqual(owner);
  expect(await read(`users/${uid}`)).toMatchObject({ name: '変更後', plan: 'pro', analysisCount: 1 });
});

test('別々に開始した表示名と画像の保存は両方とも反映され、解析の作成者も一致する', async () => {
  const id = firebase.uid();
  const firestore = getFirebaseFirestore();
  await firebase.seedUser({ name: '変更前', analysisCount: 1 });
  await firebase.seedMany([seedAnalysis('saved', id)]);
  const name = '変更後';
  const avatarUrl = 'https://example.invalid/new.png';
  await Promise.all([updateProfile(firestore, id, { name }), updateProfile(firestore, id, { avatarUrl })]);
  expect(await read('users/' + id)).toMatchObject({ name, avatarUrl, analysisCount: 1 });
  expect((await read('analyses/saved'))?.owner).toMatchObject({ name, avatarUrl });
});

test('同じ画像欄を続けて更新すると、各保存が実際に置き換えた画像だけを削除対象として返す', async () => {
  const id = firebase.uid();
  const firestore = getFirebaseFirestore();
  const base = 'https://example.invalid/';
  await firebase.seedUser({ avatarUrl: base + 'original', analysisCount: 1 });
  await firebase.seedMany([seedAnalysis('saved', id)]);
  const urls = [base + 'one', base + 'two'];
  const previous = await Promise.all(urls.map((avatarUrl) => updateProfile(firestore, id, { avatarUrl })));
  const current = (await read('users/' + id))?.avatarUrl;
  expect(urls).toContain(current);
  expect((await read('analyses/saved'))?.owner).toMatchObject({ avatarUrl: current });
  expect(previous).toContain(base + 'original');
  expect(previous).toContain(urls.find((url) => url !== current));
  expect(previous).not.toContain(current);
});

test('保存済みのアバターURLで再試行しても、その画像を削除対象にせず、未反映の解析を同期する', async () => {
  const id = firebase.uid();
  const avatarUrl = 'https://example.invalid/current.png';
  await firebase.seedUser({ avatarUrl, analysisCount: 1 });
  await firebase.seedMany([seedAnalysis('saved', id)]);
  const firestore = getFirebaseFirestore();

  expect(await updateProfile(firestore, id, { avatarUrl })).toBeUndefined();
  expect((await read('analyses/saved'))?.owner.avatarUrl).toBe(avatarUrl);
  expect(await updateProfile(firestore, id, { name: '変更後' })).toBeUndefined();
  expect(await read('users/' + id)).toMatchObject({ name: '変更後', avatarUrl });
  expect((await read('analyses/saved'))?.owner).toMatchObject({ name: '変更後', avatarUrl });
});

test('プロフィールの再試行では反映済みの作成者の日時を変えず、未反映分と旧形式だけを同期する', async () => {
  const id = firebase.uid();
  await firebase.seedUser({ name: '変更後', avatarUrl: null, analysisCount: 7 });
  const current = ownerSnapshot({ id, name: '変更後', avatarUrl: null, updatedAt: createdAt });
  const stale = [
    { id: 'old' },
    { name: '旧名' },
    { avatarUrl: 'https://example.invalid/avatar' },
    { plan: 'pro' },
    { createdAt },
    { obsolete: true },
  ];
  await firebase.seedMany([
    seedAnalysis('synced', id, { owner: current }),
    ...stale.map((diff, index) => seedAnalysis('stale-' + index, id, { owner: { ...current, ...diff } })),
  ]);
  await updateProfile(getFirebaseFirestore(), id, { name: '変更後' });
  expect(await read('users/' + id)).toHaveProperty('avatarUrl', null);
  expect((await read('analyses/synced'))?.owner).toEqual(current);
  for (const index of stale.keys()) {
    const owner = (await read('analyses/stale-' + index))?.owner;
    expect(owner).toEqual({
      id,
      name: '変更後',
      plan: 'free',
      createdAt: current.createdAt,
      updatedAt: expect.any(Timestamp),
    });
    expect(owner.updatedAt).not.toEqual(createdAt);
  }
});

test('保存済み解析が500件あっても、複数のバッチにまたがる全件に表示名とプランを反映する', async () => {
  const id = firebase.uid();
  const firestore = getFirebaseFirestore();
  await firebase.seedUser({ plan: 'pro', stripeSubscriptionId: 'sub_existing', analysisCount: 500 });
  await firebase.seedMany(Array.from({ length: 500 }, (_, i) => seedAnalysis('entry-' + i, id)));
  await updateProfile(firestore, id, { name: '全件更新' });
  const all = await getDocsFromServer(query(collection(firestore, 'analyses'), where('ownerUid', '==', id)));
  expect(all.size).toBe(500);
  expect(new Set(all.docs.map((doc) => doc.get('owner.name')))).toEqual(new Set(['全件更新']));
  expect(new Set(all.docs.map((doc) => doc.get('owner.plan')))).toEqual(new Set(['pro']));
  expect(await read('users/' + id)).toMatchObject({ name: '全件更新', analysisCount: 500, plan: 'pro' });
}, 30_000);
