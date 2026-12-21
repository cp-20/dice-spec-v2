import { act, renderHook } from '@testing-library/react';
import { Provider } from 'jotai';

import json from '@/features/log-analysis/ccfolia/fixtures/new.json?raw';

import { ALL_CHARACTER_ID } from '../constants';
import {
  useCharacterSelect,
  useLogAnalysis,
  useLogAnalysisSystem,
  useLogFiles,
  useLogTabSelect,
} from './useLogAnalysis';

const logFile = (name: string) => new File([json], name);

const useAnalysisPage = () => ({
  files: useLogFiles(),
  tabs: useLogTabSelect(),
  system: useLogAnalysisSystem(),
  character: useCharacterSelect(),
  analysis: useLogAnalysis(),
  // 画面では複数の部品が同じ解析結果を読む。
  sameAnalysis: useLogAnalysis(),
});

test('自動判定したシステムと選択を、ログの追加・絞り込み・削除を通して一貫して保つ', async () => {
  window.dataLayer = [];
  const { result } = renderHook(useAnalysisPage, { wrapper: Provider });
  const analyzeEvents = () => window.dataLayer.filter((event) => (event as unknown[])[1] === 'analyzeLogs');

  await act(() => result.current.files.importFiles([logFile('first.json')]));
  expect(result.current.system.system).toBe('CoC7th');
  expect(result.current.analysis.result?.type).toBe('success');
  // 解析結果を読む箇所が複数あっても、計測は1回だけ送る。
  expect(analyzeEvents()).toHaveLength(1);

  // 手動で選んだシステムは、ログを追加しても自動判定で上書きされない。
  act(() => result.current.system.changeSystem('CoC6th'));
  await act(() => result.current.files.importFiles([logFile('second.json')]));
  expect(result.current.files.logFiles).toHaveLength(2);
  expect(result.current.system.system).toBe('CoC6th');

  act(() => result.current.system.changeSystem('CoC7th'));
  act(() => result.current.character.selectCharacter('character-相棒'));
  expect(result.current.character.character).toBe('character-相棒');

  // 選択中のキャラクターの判定がないタブへ絞り込むと、全体の集計へ戻る。
  act(() => result.current.tabs.toggleTab('[info]'));
  expect(result.current.analysis.result?.type).toBe('success');
  expect(result.current.character.character).toBe(ALL_CHARACTER_ID);

  // 選択肢が復活しても、明示的に選ぶまでは全体を表示する。
  act(() => result.current.tabs.toggleTab('[info]'));
  expect(result.current.character.character).toBe(ALL_CHARACTER_ID);
  act(() => result.current.character.selectCharacter('character-相棒'));
  expect(result.current.character.character).toBe('character-相棒');

  act(() => result.current.system.changeSystem('CoC6th'));
  act(() => result.current.files.clearLogs());
  expect(result.current.files.logFiles).toHaveLength(0);
  expect(result.current.system.system).toBeNull();
  expect(result.current.analysis.result).toBeNull();

  // 削除後に読み込んだログは、前回の手動選択やキャラクター選択を引き継がない。
  await act(() => result.current.files.importFiles([logFile('third.json')]));
  expect(result.current.system.system).toBe('CoC7th');
  expect(result.current.character.character).toBe(ALL_CHARACTER_ID);
});

test('ログを追加すると外したタブはそのままで新しいタブだけが選択され、全消去でリセットする', async () => {
  const { result } = renderHook(useAnalysisPage, { wrapper: Provider });
  const add = (tab: string) =>
    act(() =>
      result.current.files.importFiles([
        new File([json.replace('"main"', '"' + tab + '"').replace('メイン', tab)], tab + '.json'),
      ]),
    );
  await act(() => result.current.files.importFiles([logFile('first.json')]));
  act(() => result.current.tabs.toggleTab('[info]'));
  await add('追加');
  expect(result.current.tabs.enabledTabs).toEqual(['[main]', '[追加]']);
  act(() => result.current.tabs.setAllTabsSelected(false));
  await add('後日談');
  expect(result.current.tabs.enabledTabs).toEqual(['[後日談]']);
  act(() => result.current.tabs.setAllTabsSelected(true));
  expect(result.current.tabs.enabledTabs).toEqual(result.current.tabs.tabs);
  act(() => result.current.tabs.toggleTab('[info]'));
  act(() => result.current.files.clearLogs());
  await act(() => result.current.files.importFiles([logFile('next.json')]));
  expect(result.current.tabs.enabledTabs).toEqual(['[main]', '[info]']);
});

test('取込中の別の要求は開始せず、完了後はもう一度取り込める', async () => {
  const { result } = renderHook(useLogFiles, { wrapper: Provider });
  await act(async () => {
    const first = result.current.importFiles([logFile('先.json')]);
    expect(await result.current.importFiles([logFile('同時.json')])).toBeNull();
    expect(await first).toEqual([]);
  });
  expect(result.current.logFiles.map((file) => file.name)).toEqual(['先.json']);
  expect(result.current.isImporting).toBe(false);
  await act(() => result.current.importFiles([logFile('後.json')]));
  expect(result.current.logFiles.map((file) => file.name)).toEqual(['先.json', '後.json']);
});

test('読み取り中に全消去したら、その操作より古い取込結果とエラーを破棄する', async () => {
  const { result } = renderHook(useAnalysisPage, { wrapper: Provider });
  await act(async () => {
    const read = result.current.files.importFiles([logFile('読み取り中.json'), logFile('非対応.txt')]);
    result.current.files.clearLogs();
    expect(await read).toBeNull();
  });
  expect(result.current.files.logFiles).toEqual([]);
  expect(result.current.files.isImporting).toBe(false);
  expect(result.current.analysis.result).toBeNull();
});
