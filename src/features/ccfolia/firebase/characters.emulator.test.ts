import { waitFor } from '@testing-library/react';
import { doc, getDocFromServer, Timestamp } from 'firebase/firestore';
import { atom, createStore } from 'jotai';

import {
  CCFOLIA_CHARACTER_PAGE_SIZE,
  createDefaultCcfoliaEditorCharacter,
  toCcfoliaCharacterData,
} from '@/features/ccfolia/model';
import { getFirebaseAuth } from '@/shared/lib/firebase/auth';
import { getFirebaseFirestore } from '@/shared/lib/firebase/firestore';
import { signOutWithGuard } from '@/shared/lib/firebase/signOut';
import { authUserAtom } from '@/shared/lib/firebase/useFirebaseAuth';
import { setupFirebaseIntegration, withRestrictedFirestore } from '@/test/firebase';

import { createCcfoliaCharacterQueryAtom, createCcfoliaCharactersQueryAtoms } from './characters';
import { CcfoliaCharacterConflictError, CcfoliaCharacterNotFoundError } from './errors';
import { createCcfoliaCharacterAtom, deleteCcfoliaCharacterAtom, updateCcfoliaCharacterAtom } from './mutations';
import { updateCcfoliaCharacter } from './writes';

const firebase = setupFirebaseIntegration();
const createdAt = Timestamp.fromMillis(1_000);
const characterData = toCcfoliaCharacterData({ ...createDefaultCcfoliaEditorCharacter(), name: '更新前' });
const characterDocument = (id: string, updatedAt = Timestamp.fromMillis(2_000)) => ({
  ...characterData,
  id,
  schemaVersion: 1,
  revision: 3,
  createdAt,
  updatedAt,
  clipboardExtensions: { secret: true },
});
const path = (id: string) => `users/${firebase.uid()}/ccfoliaCharacters/${id}`;
const readCharacter = async (id: string) => (await getDocFromServer(doc(getFirebaseFirestore(), path(id)))).data();

beforeEach(async () => {
  await firebase.seed(path('character-1'), characterDocument('character-1'));
});

test('更新を保存・再取得し、作成日時とrevisionを保持して省略フィールドを削除する', async () => {
  const nextData = { ...characterData, name: '更新後' };
  expect(
    await updateCcfoliaCharacter(firebase.uid(), {
      characterId: 'character-1',
      expectedRevision: 3,
      data: nextData,
    }),
  ).toBe(4);

  const saved = await readCharacter('character-1');
  expect(saved).toEqual({
    ...nextData,
    id: 'character-1',
    schemaVersion: 1,
    revision: 4,
    createdAt,
    updatedAt: expect.any(Timestamp),
  });
  expect(saved!.updatedAt.toMillis()).toBeGreaterThan(2_000);
});

test('上書きの再送で次の版の内容が一致すれば、版や更新日時を変えずに成功する', async () => {
  const data = { ...characterData, name: '探索者', clipboardExtensions: { secret: true, angle: 30 } };
  const input = { characterId: 'character-1', expectedRevision: 3, data };
  await updateCcfoliaCharacter(firebase.uid(), input);
  const saved = await readCharacter(input.characterId);
  await expect(
    updateCcfoliaCharacter(firebase.uid(), {
      ...input,
      data: { ...data, clipboardExtensions: { angle: 30, secret: true } },
    }),
  ).resolves.toBe(4);
  expect(await readCharacter(input.characterId)).toEqual(saved);

  for (const different of [
    { ...data, status: data.status.toReversed() },
    { ...data, clipboardExtensions: { angle: 30, secret: false } },
    { ...characterData, name: data.name },
  ]) {
    await expect(updateCcfoliaCharacter(firebase.uid(), { ...input, data: different })).rejects.toBeInstanceOf(
      CcfoliaCharacterConflictError,
    );
  }
  expect(await readCharacter(input.characterId)).toEqual(saved);
});

test('同じ内容の同時保存はどちらも成功し、版は1つだけ進む', async () => {
  const save = () =>
    updateCcfoliaCharacter(firebase.uid(), { characterId: 'character-1', expectedRevision: 3, data: characterData });
  expect(await Promise.all([save(), save()])).toEqual([4, 4]);
  expect(await readCharacter('character-1')).toMatchObject({ ...characterData, revision: 4 });
});

test('2版以上進んでいる場合は同じ内容でも競合とする', async () => {
  const input = { characterId: 'character-1', expectedRevision: 3, data: characterData };
  await updateCcfoliaCharacter(firebase.uid(), input);
  await updateCcfoliaCharacter(firebase.uid(), { ...input, expectedRevision: 4 });
  await expect(updateCcfoliaCharacter(firebase.uid(), input)).rejects.toBeInstanceOf(CcfoliaCharacterConflictError);
  expect(await readCharacter(input.characterId)).toMatchObject({ ...characterData, revision: 5 });
});

test('同じ版からの異なる内容の並行更新では一方だけを保存する', async () => {
  const results = await Promise.allSettled(
    ['更新A', '更新B'].map((name) =>
      updateCcfoliaCharacter(firebase.uid(), {
        characterId: 'character-1',
        expectedRevision: 3,
        data: { ...characterData, name },
      }),
    ),
  );
  expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
  expect(results.filter((result) => result.status === 'rejected')).toEqual([
    { status: 'rejected', reason: expect.any(CcfoliaCharacterConflictError) },
  ]);
  const winner = results.findIndex((result) => result.status === 'fulfilled');
  expect(await readCharacter('character-1')).toMatchObject({ revision: 4, name: ['更新A', '更新B'][winner] });
});

test('古いrevisionでの更新は競合として拒否し、保存済みの内容を保持する', async () => {
  await updateCcfoliaCharacter(firebase.uid(), {
    characterId: 'character-1',
    expectedRevision: 3,
    data: { ...characterData, name: '先行更新' },
  });
  await expect(
    updateCcfoliaCharacter(firebase.uid(), {
      characterId: 'character-1',
      expectedRevision: 3,
      data: { ...characterData, name: '古い更新' },
    }),
  ).rejects.toBeInstanceOf(CcfoliaCharacterConflictError);
  expect(await readCharacter('character-1')).toMatchObject({ revision: 4, name: '先行更新' });
});

test('存在しない文書の更新で新規文書を作らない', async () => {
  await expect(
    updateCcfoliaCharacter(firebase.uid(), {
      characterId: 'missing',
      expectedRevision: 3,
      data: characterData,
    }),
  ).rejects.toBeInstanceOf(CcfoliaCharacterNotFoundError);
  expect(await readCharacter('missing')).toBeUndefined();
});

test('保存内容に起因する権限エラーを版の競合と誤判定しない', async () => {
  await expect(
    updateCcfoliaCharacter(firebase.uid(), {
      characterId: 'character-1',
      expectedRevision: 3,
      data: { ...characterData, name: '' },
    }),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  expect(await readCharacter('character-1')).toMatchObject({ revision: 3, name: '更新前' });
});

test('他の利用者の文書はRulesで更新を拒否する', async () => {
  const otherPath = 'users/other-user/ccfoliaCharacters/character-1';
  await firebase.seed(otherPath, characterDocument('character-1'));
  await expect(
    updateCcfoliaCharacter('other-user', {
      characterId: 'character-1',
      expectedRevision: 3,
      data: characterData,
    }),
  ).rejects.toMatchObject({ code: 'permission-denied' });
});

test('一覧のソート・追加ページ取得・更新の購読を実データで検証する', async () => {
  const ids = Array.from({ length: CCFOLIA_CHARACTER_PAGE_SIZE }, (_, index) => `page-${index}`);
  await Promise.all(
    ids.map((id, index) => firebase.seed(path(id), characterDocument(id, Timestamp.fromMillis(3_000 + index)))),
  );
  const query = createCcfoliaCharactersQueryAtoms(atom({ uid: firebase.uid() }));
  const store = createStore();
  const unsubscribe = store.sub(query.charactersAtom, () => undefined);
  try {
    await waitFor(() =>
      expect(store.get(query.charactersAtom).characters.map(({ id }) => id)).toEqual([...ids].reverse()),
    );
    expect(store.get(query.charactersAtom).hasMore).toBe(true);
    await store.set(query.loadMoreAtom);
    expect(store.get(query.charactersAtom).characters.map(({ id }) => id)).toEqual(
      [...ids].reverse().concat('character-1'),
    );
    expect(store.get(query.charactersAtom).hasMore).toBe(false);

    await updateCcfoliaCharacter(firebase.uid(), {
      characterId: 'character-1',
      expectedRevision: 3,
      data: { ...characterData, name: '最新' },
    });
    await waitFor(() =>
      expect(store.get(query.charactersAtom).characters[0]).toMatchObject({
        id: 'character-1',
        name: '最新',
        revision: 4,
      }),
    );
    expect(store.get(query.charactersAtom).characters).toHaveLength(CCFOLIA_CHARACTER_PAGE_SIZE);
  } finally {
    unsubscribe();
  }
});

test('追加ページの不正な保存データはエラーにし、読込中のままにしない', async () => {
  await firebase.seed(path('broken'), { schemaVersion: 999, updatedAt: Timestamp.fromMillis(0) });
  await Promise.all(
    Array.from({ length: CCFOLIA_CHARACTER_PAGE_SIZE - 1 }, (_, index) => {
      const id = `page-${index}`;
      return firebase.seed(path(id), characterDocument(id));
    }),
  );
  const query = createCcfoliaCharactersQueryAtoms(atom({ uid: firebase.uid() }));
  const store = createStore();
  const unsubscribe = store.sub(query.charactersAtom, () => undefined);
  try {
    await waitFor(() => expect(store.get(query.charactersAtom).characters).toHaveLength(CCFOLIA_CHARACTER_PAGE_SIZE));
    await store.set(query.loadMoreAtom);
    expect(store.get(query.charactersAtom)).toMatchObject({ loadingMore: false, error: expect.any(Error) });
    expect(store.get(query.charactersAtom).characters).toHaveLength(CCFOLIA_CHARACTER_PAGE_SIZE);
  } finally {
    unsubscribe();
  }
});

test('先頭ページの購読が変わった後の追加取得で、エラーやログアウトを上書きしない', async () => {
  const uid = firebase.uid();
  const owner = atom<{ uid: string } | null>({ uid });
  const query = createCcfoliaCharactersQueryAtoms(owner);
  const store = createStore();
  const state = () => store.get(query.charactersAtom);
  const ids = Array.from({ length: CCFOLIA_CHARACTER_PAGE_SIZE }, (_, index) => `page-${index}`);
  await Promise.all(
    ids.map((id, index) => firebase.seed(path(id), characterDocument(id, Timestamp.fromMillis(3000 + index)))),
  );
  const unsubscribe = store.sub(query.charactersAtom, () => undefined);
  try {
    await waitFor(() => expect(state().hasMore).toBe(true));
    const loading = store.set(query.loadMoreAtom);
    expect(state().loadingMore).toBe(true);
    await store.set(query.loadMoreAtom);
    store.set(owner, { uid: 'other-user' });
    expect(state().characters).toEqual([]);
    await loading;
    await waitFor(() => expect(state().error).toMatchObject({ code: 'permission-denied' }));
    expect(state()).toMatchObject({ characters: [], loading: false, loadingMore: false, hasMore: false });

    store.set(owner, { uid });
    await waitFor(() => expect(state().hasMore).toBe(true));
    const next = store.set(query.loadMoreAtom);
    store.set(owner, null);
    await next;
    await store.set(query.loadMoreAtom);
    expect(state()).toMatchObject({ characters: [], loading: false, loadingMore: false, error: null, hasMore: false });
  } finally {
    unsubscribe();
  }
});

test('文書のIDがパスと異なる場合は一覧と個別購読で拒否し、修正後は購読を再開する', async () => {
  const owner = atom({ uid: firebase.uid() });
  const id = atom<string | null>('broken');
  const query = createCcfoliaCharactersQueryAtoms(owner);
  const single = createCcfoliaCharacterQueryAtom(owner, id);
  const store = createStore();
  const list = () => store.get(query.charactersAtom);
  const current = () => store.get(single);
  await firebase.seed(path('broken'), characterDocument('different'));
  const unsubscribers = [store.sub(single, () => undefined), store.sub(query.charactersAtom, () => undefined)];
  try {
    await waitFor(() => {
      expect(list().error?.message).toMatch(/ID does not match/);
      expect(current().error?.message).toMatch(/ID does not match/);
    });
    expect(list()).toMatchObject({ loading: false, characters: [], loadingMore: false, hasMore: false });
    expect(current()).toMatchObject({ loading: false, character: null, exists: null });
    await expect(
      updateCcfoliaCharacter(firebase.uid(), {
        characterId: 'broken',
        expectedRevision: 3,
        data: characterData,
      }),
    ).rejects.toThrow(/ID does not match/);
    expect(await readCharacter('broken')).toMatchObject({ id: 'different', revision: 3 });
    await firebase.seed(path('broken'), characterDocument('broken'));
    await waitFor(() => {
      expect(current()).toMatchObject({ exists: true, error: null, character: { id: 'broken' } });
      expect(list().characters).toHaveLength(2);
    });
    store.set(id, 'missing');
    expect(current().character).toBeNull();
    await waitFor(() => expect(current().exists).toBe(false));
    store.set(id, 'character-1');
    store.set(id, 'broken');
    await waitFor(() => expect(current().character?.id).toBe('broken'));
    store.set(id, null);
    expect(current()).toMatchObject({ character: null, exists: null, loading: false, error: null });
  } finally {
    unsubscribers.forEach((unsubscribe) => unsubscribe());
  }
});

test('認証状態から新規保存・削除を実行し、文書と保存件数を一緒に更新する', async () => {
  await firebase.seed(`users/${firebase.uid()}`, {
    id: firebase.uid(),
    name: '利用者',
    plan: 'free',
    createdAt,
    updatedAt: createdAt,
    stripeCustomerId: '',
    stripeSubscriptionId: '',
    ccfoliaCharacterCount: 1,
    ccfoliaCharacterCountSyncCharacterId: null,
  });
  const store = createStore();
  const unsubscribe = store.sub(authUserAtom, () => undefined);
  const readCount = async () =>
    (await getDocFromServer(doc(getFirebaseFirestore(), `users/${firebase.uid()}`))).data()?.ccfoliaCharacterCount;
  try {
    await waitFor(() => expect(store.get(authUserAtom)?.uid).toBe(firebase.uid()));
    const characterId = await store.set(createCcfoliaCharacterAtom, characterData);
    expect(await readCharacter(characterId)).toMatchObject({ ...characterData, id: characterId, revision: 1 });
    expect(await readCount()).toBe(2);
    await store.set(deleteCcfoliaCharacterAtom, { characterId, expectedRevision: 1 });
    expect(await readCharacter(characterId)).toBeUndefined();
    expect(await readCount()).toBe(1);
  } finally {
    unsubscribe();
  }
});

test('ログアウト後に残っていた保存・更新・削除の操作は拒否し、元の文書を残す', async () => {
  const store = createStore();
  const unsubscribe = store.sub(authUserAtom, () => undefined);
  const version = { characterId: 'character-1', expectedRevision: 3 };
  const original = path(version.characterId);
  try {
    await waitFor(() => expect(store.get(authUserAtom)?.uid).toBe(firebase.uid()));
    await signOutWithGuard(getFirebaseAuth());
    await waitFor(() => expect(store.get(authUserAtom)).toBeNull());
    await expect(store.set(createCcfoliaCharacterAtom, characterData)).rejects.toThrow(/Sign-in is required/);
    await expect(store.set(updateCcfoliaCharacterAtom, { ...version, data: characterData })).rejects.toThrow(
      /Sign-in is required/,
    );
    await expect(store.set(deleteCcfoliaCharacterAtom, version)).rejects.toThrow(/Sign-in is required/);
    expect(await firebase.exists(original)).toBe(true);
  } finally {
    unsubscribe();
  }
});

test('保存件数が未設定の利用者が初めて保存し、再取得して削除しても他の項目を維持する', async () => {
  const id = firebase.uid();
  const user = 'users/' + id;
  await firebase.remove(path('character-1'));
  const legacy = {
    id,
    name: '利用者',
    plan: 'free',
    createdAt,
    updatedAt: createdAt,
    stripeCustomerId: 'cus_existing',
    stripeSubscriptionId: '',
  };
  await firebase.seed(user, legacy);
  const readUser = async () => (await getDocFromServer(doc(getFirebaseFirestore(), user))).data();
  const store = createStore();
  const unsubscribe = store.sub(authUserAtom, () => undefined);
  try {
    await waitFor(() => expect(store.get(authUserAtom)?.uid).toBe(id));
    for (const access of ['readOwnUser', 'none'] as const) {
      await withRestrictedFirestore(access, async () => {
        await expect(store.set(createCcfoliaCharacterAtom, characterData)).rejects.toMatchObject({
          code: 'permission-denied',
        });
      });
      expect(await readUser()).toEqual(legacy);
    }
    const characterId = await store.set(createCcfoliaCharacterAtom, characterData);
    expect(await readCharacter(characterId)).toMatchObject({ name: characterData.name, revision: 1 });
    expect(await readUser()).toMatchObject({ ...legacy, updatedAt: expect.any(Timestamp), ccfoliaCharacterCount: 1 });
    await store.set(deleteCcfoliaCharacterAtom, { characterId, expectedRevision: 1 });
    expect(await readCharacter(characterId)).toBeUndefined();
    expect(await readUser()).toMatchObject({ ...legacy, updatedAt: expect.any(Timestamp), ccfoliaCharacterCount: 0 });
  } finally {
    unsubscribe();
  }
});

test('最終ページがちょうど1ページ分の場合、追加取得の失敗後も一覧を残し、再試行で末尾を確定する', async () => {
  const owner = atom<{ uid: string } | null>({ uid: firebase.uid() });
  const query = createCcfoliaCharactersQueryAtoms(owner);
  const store = createStore();
  const state = () => store.get(query.charactersAtom);
  await firebase.seedMany(
    Array.from({ length: CCFOLIA_CHARACTER_PAGE_SIZE - 1 }, (_, i) => ({
      path: path('id-' + i),
      data: characterDocument('id-' + i),
    })),
  );
  const unsubscribe = store.sub(query.charactersAtom, () => undefined);
  try {
    await waitFor(() => expect(state().hasMore).toBe(true));
    const firstPage = state().characters;
    await withRestrictedFirestore('none', async () => {
      await store.set(query.loadMoreAtom);
      expect(state()).toMatchObject({
        characters: firstPage,
        loadingMore: false,
        hasMore: true,
        error: { code: 'permission-denied' },
      });
      const pending = store.set(query.loadMoreAtom);
      store.set(owner, null);
      await pending;
      expect(state()).toMatchObject({ characters: [], loadingMore: false, hasMore: false, error: null });
    });
    store.set(owner, { uid: firebase.uid() });
    await waitFor(() => expect(state().hasMore).toBe(true));
    await store.set(query.loadMoreAtom);
    expect(state()).toMatchObject({ characters: firstPage, loadingMore: false, hasMore: false, error: null });
  } finally {
    unsubscribe();
  }
});
