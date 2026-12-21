import { act, renderHook, waitFor } from '@testing-library/react';
import { signInAnonymously } from 'firebase/auth';
import { Timestamp } from 'firebase/firestore';
import { atom, createStore, Provider, useAtomValue } from 'jotai';

import { getFirebaseAuth } from '@/shared/lib/firebase/auth';
import { signOutWithGuard } from '@/shared/lib/firebase/signOut';
import { savedAnalysis } from '@/test/analysis';
import { setupFirebaseIntegration, withRestrictedFirestore } from '@/test/firebase';

import { ALL_SYSTEM_ID } from '../query';
import { analysisRecordsAtomFamily } from './analysisRecordsStore';
import { usePublicAnalyses, useInvalidatePublicAnalysesCache, type PublicAnalysesQueryParams } from './publicAnalyses';
import { analysisAtomFamily } from './singleAnalysis';
import { myAnalysesStateAtom } from './userAnalyses';

const firebase = setupFirebaseIntegration();
const item = (id: string, time: number, score: number, overrides: Record<string, unknown> = {}) => {
  const data = savedAnalysis(id, firebase.uid(), {
    sessionDate: Timestamp.fromMillis(time),
    primaryDeviationScore: score,
    ...overrides,
  });
  data.characterResults[0].summary.deviationScore = score;
  return { path: 'analyses/' + id, data };
};
const params: PublicAnalysesQueryParams = { systemId: ALL_SYSTEM_ID, sortBy: 'newest', pageSize: 2 };
const ids = (entries: { id: string }[]) => entries.map((entry) => entry.id);
const list = () =>
  renderHook(
    (input: PublicAnalysesQueryParams) => ({
      ...usePublicAnalyses(input),
      invalidate: useInvalidatePublicAnalysesCache(),
    }),
    {
      initialProps: params,
      wrapper: Provider,
    },
  );

test('公開だけを指定順に取り出し、重なりなく次ページへ進み、変更後は要求済みの範囲を全て読み直す', async () => {
  await firebase.seedMany([
    item('a', 1000, 50),
    item('b', 3000, 40, { systemId: 'CoC6th' }),
    item('c', 2000, 70),
    item('d', 5000, 100, { visibilityLevel: 'unlisted' }),
    item('e', 6000, 20, { visibilityLevel: 'private' }),
    item('f', 4000, 10, { ownerUid: 'someone', owner: { ...savedAnalysis('f', 'someone').owner } }),
  ]);
  const { result, rerender } = list();
  await waitFor(() => expect(ids(result.current.analyses)).toEqual(['f', 'b']));
  expect(result.current.hasMore).toBe(true);
  act(() => result.current.loadMore());
  await waitFor(() => expect(ids(result.current.analyses)).toEqual(['f', 'b', 'c', 'a']));
  // 最終ページが満杯のときは、次の空ページまで取得して終端と確定する。
  act(() => result.current.loadMore());
  await waitFor(() => expect(result.current.hasMore).toBe(false));
  await firebase.remove('analyses/f');
  act(() => result.current.invalidate());
  await waitFor(() => expect(ids(result.current.analyses)).toEqual(['b', 'c', 'a']));
  expect(result.current.hasMore).toBe(false);
  for (const [sortBy, expected] of [
    ['oldest', ['a', 'c', 'b']],
    ['newest', ['b', 'c', 'a']],
    ['deviationScoreAsc', ['b', 'a', 'c']],
    ['deviationScoreDesc', ['c', 'a', 'b']],
  ] as const) {
    rerender({ ...params, sortBy, pageSize: 10 });
    await waitFor(() => expect(ids(result.current.analyses)).toEqual(expected));
    expect(result.current.error).toBeNull();
  }
  rerender({ ...params, systemId: 'CoC7th' });
  await waitFor(() => expect(ids(result.current.analyses)).toEqual(['c', 'a']));
  rerender({ ...params, systemId: 'shinobigami' });
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.analyses).toEqual([]);
  expect(result.current.hasMore).toBe(false);
});

test('異常な文書を個別に除いて最後の文書をカーソルに使い、並び順を保つ', async () => {
  await firebase.seedMany([
    item('a', 1, 10),
    item('b', 2, 20, { title: 42 }),
    item('c', 3, 30),
    item('d', 4, 40, { id: 'unrelated' }),
  ]);
  const { result } = list();
  await waitFor(() => expect(ids(result.current.analyses)).toEqual(['c']));
  act(() => result.current.loadMore());
  await waitFor(() => expect(ids(result.current.analyses)).toEqual(['c', 'a']));
});

test('公開一覧の読取拒否後は操作を待ち、再ログイン後の再試行で復旧する', async () => {
  await firebase.seedMany([item('a', 1, 10)]);
  await signOutWithGuard(getFirebaseAuth());
  const { result } = list();
  await waitFor(() => expect(result.current.error).toMatchObject({ code: 'permission-denied' }));
  expect(result.current.analyses).toEqual([]);
  expect(result.current.loading).toBe(false);
  await signInAnonymously(getFirebaseAuth());
  await act(async () => result.current.retry());
  await waitFor(() => expect(ids(result.current.analyses)).toEqual(['a']));
  expect(result.current.error).toBeNull();
});

test('マイ解析には有効な自分のデータのみ表示し、変更・削除・ログアウトに追随する', async () => {
  await firebase.seedMany([
    item('a', 1, 10),
    item('b', 2, 20, { title: 42 }),
    item('c', 3, 30, { visibilityLevel: 'private' }),
    item('d', 4, 40, { id: 'unrelated' }),
    item('e', 5, 50, { ownerUid: 'another' }),
  ]);
  const { result } = renderHook(() => useAtomValue(myAnalysesStateAtom), { wrapper: Provider });
  await waitFor(() => expect(ids(result.current.analyses).sort()).toEqual(['a', 'c']));
  expect(result.current.loading).toBe(false);
  expect(result.current.error?.message).toBe('Invalid analysis document');
  await act(async () => firebase.remove('analyses/c'));
  await waitFor(() => expect(ids(result.current.analyses)).toEqual(['a']));
  await act(async () => {
    await signOutWithGuard(getFirebaseAuth());
  });
  await waitFor(() => expect(result.current).toEqual({ analyses: [], loading: false, error: null }));
});

test('個別表示と原文の読み込みは未選択・不正データ・欠損を区別し、変更後は両方復旧する', async () => {
  const store = createStore();
  const id = atom<string | undefined>(undefined);
  const selection = atom((get) => {
    const current = get(id);
    return { summary: get(analysisAtomFamily(current)), original: get(analysisRecordsAtomFamily(current)) };
  });
  const unsubscribe = store.sub(selection, () => undefined);
  const state = () => store.get(selection);
  try {
    expect(state()).toEqual({
      summary: { analysis: null, loading: false, error: null },
      original: { records: null, loading: false, error: null },
    });
    await firebase.seedMany([item('wrong', 1, 5, { id: 'another' })]);
    store.set(id, 'wrong');
    await waitFor(() => expect(state().summary.error?.message).toContain('Invalid analysis'));
    expect(state().original.error).toBe(state().summary.error);
    await firebase.seedMany([item('wrong', 1, 5)]);
    await waitFor(() => expect(state().summary.analysis?.id).toBe('wrong'));
    await waitFor(() => expect(state().original.error).toMatchObject({ code: 'storage/object-not-found' }));
    await firebase.remove('analyses/wrong');
    await waitFor(() =>
      expect(state()).toEqual({
        summary: { analysis: null, loading: false, error: null },
        original: { records: null, loading: false, error: null },
      }),
    );
  } finally {
    unsubscribe();
  }
});

test('追加取得の途中で一覧を更新しても、最新の並びに重複がなく終端での再要求は無視する', async () => {
  await firebase.seedMany([item('a', 1, 10), item('b', 2, 20), item('c', 3, 30)]);
  const { result } = list();
  await waitFor(() => expect(ids(result.current.analyses)).toEqual(['c', 'b']));
  act(() => {
    result.current.loadMore();
    result.current.loadMore();
    result.current.invalidate();
  });
  await waitFor(() => expect(ids(result.current.analyses)).toEqual(['c', 'b', 'a']));
  expect(result.current.hasMore).toBe(false);
  const loaded = result.current.analyses;
  act(() => result.current.loadMore());
  expect(result.current.analyses).toBe(loaded);
  expect(result.current.loading).toBe(false);
});

test('読み取りを拒否されたマイ解析は空で取得を終了し、公開一覧は古い失敗を破棄して再試行できる', async () => {
  await firebase.seedMany([item('a', 1, 10)]);
  const { result } = list();
  await waitFor(() => expect(ids(result.current.analyses)).toEqual(['a']));
  await withRestrictedFirestore('none', async () => {
    const mine = renderHook(() => useAtomValue(myAnalysesStateAtom), { wrapper: Provider });
    try {
      await waitFor(() => expect(mine.result.current.error?.cause).toMatchObject({ code: 'permission-denied' }));
      expect(mine.result.current).toMatchObject({ loading: false, analyses: [] });
      act(() => {
        result.current.invalidate();
        result.current.invalidate();
      });
      await waitFor(() => expect(result.current.error).toMatchObject({ code: 'permission-denied' }));
      expect(result.current.analyses).toEqual([]);
    } finally {
      mine.unmount();
    }
  });
  act(() => result.current.retry());
  await waitFor(() => expect(ids(result.current.analyses)).toEqual(['a']));
  expect(result.current.error).toBeNull();
});
