import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { signInAnonymously } from 'firebase/auth';
import { Timestamp } from 'firebase/firestore';

import { PublicAnalysisList } from '@/features/log-analysis/ui/list/PublicAnalysisList';
import { getFirebaseAuth } from '@/shared/lib/firebase/auth';
import { signOutWithGuard } from '@/shared/lib/firebase/signOut';
import { savedAnalysis } from '@/test/analysis';
import { click, selectOption } from '@/test/browserActions';
import { BrowserApp } from '@/test/BrowserApp';
import { setupFirebaseIntegration } from '@/test/firebase';

import AnalysisListPage from './page';

const firebase = setupFirebaseIntegration();
const mount = () =>
  render(
    <BrowserApp>
      <AnalysisListPage />
    </BrowserApp>,
  );
const select = (name: string, value: string | RegExp) => selectOption(screen.getByRole('combobox', { name }), value);
const titles = () => screen.queryAllByRole('heading', { level: 3 }).map((element) => element.textContent);
const tab = (name: string) => click(screen.getByRole('tab', { name }));
const item = (id: string, day: number, overall: number, individual?: number, owner = firebase.uid()) => {
  const data = savedAnalysis(id, owner, {
    sessionDate: Timestamp.fromDate(new Date(Date.UTC(2026, 4, day))),
    primaryDeviationScore: overall,
  });
  data.characterResults[0]!.summary.deviationScore = overall;
  if (individual === undefined) data.characterResults.splice(1, 1);
  else data.characterResults[1]!.summary.deviationScore = individual;
  return { path: 'analyses/' + id, data };
};

afterEach(cleanup);

test('選択キャラが最後の解析と一緒に消えたら全体に戻り、同名キャラが再登場しても絞り込みは戻らない', async () => {
  await firebase.seedMany([item('選択対象', 2, 22, 90), item('別の卓', 1, 70)]);
  mount();
  await waitFor(() => expect(titles()).toEqual(['選択対象', '別の卓']));
  await select('並び替え', '偏差値が高い順');
  await select('キャラクター', '探索者 (1)');
  expect(titles()).toEqual(['選択対象']);
  await firebase.remove('analyses/選択対象');
  await waitFor(() => expect(titles()).toEqual(['別の卓']));
  const picker = () => screen.getByRole('combobox', { name: 'キャラクター' });
  expect(picker().textContent).toContain('[ALL]');
  await firebase.seedMany([item('新しい卓', 3, 20, 99)]);
  await waitFor(() => expect(titles()).toEqual(['別の卓', '新しい卓']));
  expect(picker().textContent).toContain('[ALL]');
  await select('キャラクター', '探索者 (1)');
  expect(titles()).toEqual(['新しい卓']);
});

test('表示するキャラの偏差値で並べ、全体選択と公開一覧は全体の偏差値で並べる', async () => {
  await firebase.seedMany([
    item('A', 2, 22, 90),
    item('B', 1, 85, 35),
    item('C', 3, 64),
    item('D', 4, 50, 60, 'another'),
  ]);
  mount();
  await waitFor(() => expect(titles()).toEqual(['C', 'A', 'B']));
  await select('並び替え', '古い順');
  expect(titles()).toEqual(['B', 'A', 'C']);
  await select('並び替え', '偏差値が高い順');
  expect(titles()).toEqual(['B', 'C', 'A']);
  await select('キャラクター', '探索者 (2)');
  await tab('自分の解析結果');
  expect(titles()).toEqual(['A', 'B']);
  const first = screen.getByRole('link', { name: /^A / });
  expect(first.getAttribute('href')).toBe('/analyze-logs/A');
  expect(within(first).getByText('90')).toBeTruthy();
  expect(within(first).getByText('2026年5月2日')).toBeTruthy();
  await select('並び替え', '偏差値が低い順');
  expect(titles()).toEqual(['B', 'A']);
  await select('ゲームシステム', 'シノビガミ');
  expect(screen.getByText('検索結果が見つかりませんでした')).toBeTruthy();
  await tab('公開されている解析結果');
  await waitFor(() => expect(titles()).toEqual(['D', 'C', 'A', 'B']));
  expect(screen.queryByRole('combobox', { name: 'キャラクター' })).toBeNull();
  await select('並び替え', '偏差値が低い順');
  await waitFor(() => expect(titles()).toEqual(['A', 'D', 'C', 'B']));
  await select('ゲームシステム', 'シノビガミ');
  expect(await screen.findByText('検索結果が見つかりませんでした')).toBeTruthy();
  await tab('自分の解析結果');
  await waitFor(() => expect(titles()).toEqual(['C', 'A', 'B']));
  expect(screen.getByRole('combobox', { name: 'キャラクター' }).textContent).toContain('[ALL]');
});

test('自分の一覧は非公開も含め、公開一覧は公開の9件ずつを表示する', async () => {
  const privateEntry = item('非公開', 12, 23);
  const unlisted = item('限定公開', 11, 23);
  await firebase.seedMany([
    { ...privateEntry, data: { ...privateEntry.data, visibilityLevel: 'private' } },
    { ...unlisted, data: { ...unlisted.data, visibilityLevel: 'unlisted' } },
    ...Array.from({ length: 10 }, (_, i) => item('公開' + (i + 1), i + 1, 23, undefined, 'other')),
  ]);
  mount();
  await waitFor(() => expect(titles()).toEqual(['非公開', '限定公開']));
  await tab('公開されている解析結果');
  await waitFor(() => expect(titles()).toHaveLength(9));
  expect(titles()[0]).toBe('公開10');
  await click(screen.getByRole('button', { name: 'もっと見る' }));
  await waitFor(() => expect(titles()).toHaveLength(10));
  expect(titles().at(-1)).toBe('公開1');
  expect(screen.queryByRole('button', { name: 'もっと見る' })).toBeNull();
  await act(async () => signOutWithGuard(getFirebaseAuth()));
  expect(screen.getByText('この機能を利用するにはログインが必要です')).toBeTruthy();
  expect(titles()).toEqual([]);
});

test('不正な文書だけで1ページ埋まっても、次の有効な公開解析へ進める', async () => {
  const invalid = Array.from({ length: 9 }, (_, i) => {
    const entry = item('invalid' + i, i + 2, 50, undefined, 'other');
    return { ...entry, data: { ...entry.data, characterResults: [] } };
  });
  await firebase.seedMany([item('有効', 1, 60, undefined, 'other'), ...invalid]);
  mount();
  expect(await screen.findByText('解析結果がありません')).toBeTruthy();
  await tab('公開されている解析結果');
  await click(await screen.findByRole('button', { name: 'もっと見る' }));
  expect(await screen.findByRole('heading', { name: '有効' })).toBeTruthy();
});

test('公開一覧の取得に失敗しても再試行で表示する', async () => {
  await firebase.seedMany([item('もう一度', 1, 50)]);
  await signOutWithGuard(getFirebaseAuth());
  render(
    <BrowserApp>
      <PublicAnalysisList />
    </BrowserApp>,
  );
  expect(await screen.findByText('解析結果を取得できませんでした')).toBeTruthy();
  await signInAnonymously(getFirebaseAuth());
  await click(screen.getByRole('button', { name: '再試行' }));
  expect(await screen.findByRole('heading', { name: 'もう一度' })).toBeTruthy();
});

test('壊れた文書が混ざっていても有効な解析を残し、取得できなかったことを伝える', async () => {
  await firebase.seedMany([item('読める', 1, 52), { path: 'analyses/invalid', data: { ownerUid: firebase.uid() } }]);
  mount();
  expect(await screen.findByRole('alert')).toHaveProperty('textContent', '一部の解析結果を読み込めませんでした');
  expect(titles()).toEqual(['読める']);
  await act(async () => firebase.remove('analyses/読める'));
  await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('解析結果を読み込めませんでした'));
  expect(screen.queryByText('解析結果がありません')).toBeNull();
});
