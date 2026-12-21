import { act, renderHook, waitFor } from '@testing-library/react';
import { createStore, Provider } from 'jotai';
import type { ReactNode } from 'react';

import * as bcdice from '@/shared/lib/bcdice/loader';

import { gameSystemAtom, systemIdAtom, useGameSystem } from './useGameSystem';

const diceBot = await bcdice.loadGameSystem('DiceBot');
const cthulhu = await bcdice.loadGameSystem('Cthulhu7th');
const swordWorld = await bcdice.loadGameSystem('SwordWorld2.5');
const setup = async () => {
  const store = createStore();
  const hook = renderHook(useGameSystem, {
    wrapper: ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>,
  });
  await waitFor(() => expect(hook.result.current.selection.status).toBe('ready'));
  return { ...hook, store };
};

afterEach(() => localStorage.clear());

describe('選択中のゲームシステム', () => {
  test('選択UIに依存せず初期ロードし、再マウントでもエンジンを保持する', async () => {
    const { result, store, unmount } = await setup();
    expect(result.current.selection.engine).toBe(diceBot);
    unmount();
    const again = renderHook(useGameSystem, {
      wrapper: ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>,
    });
    expect(again.result.current.selection).toEqual({ system: 'DiceBot', status: 'ready', engine: diceBot });
  });

  test('同じシステムの再選択で読込済み状態を破棄しない', async () => {
    const { result } = await setup();
    const selected = result.current.selection;
    act(() => result.current.setSystem('DiceBot'));
    expect(result.current.selection).toBe(selected);
  });

  test('読み込み中の同じ選択を重ねても、進行中の読み込みをやり直さない', async () => {
    const { result } = await setup();
    act(() => result.current.setSystem('Cthulhu7th'));
    const selected = result.current.selection;
    expect(selected.status).toBe('loading');
    act(() => result.current.setSystem('Cthulhu7th'));
    expect(result.current.selection).toBe(selected);
    await waitFor(() => expect(result.current.selection.engine).toBe(cthulhu));
  });

  test.each(['Cthulhu7th', 'MissingSystem'])('先行する %s の読込結果で新しい選択を上書きしない', async (first) => {
    const { result, store } = await setup();
    const states: string[] = [];
    const unsubscribe = store.sub(gameSystemAtom, () => {
      const value = store.get(gameSystemAtom);
      if (value.status !== 'loading') states.push(value.system);
    });
    try {
      act(() => store.set(systemIdAtom, first));
      act(() => result.current.setSystem('SwordWorld2.5'));
      await waitFor(() =>
        expect(result.current.selection).toEqual({ system: 'SwordWorld2.5', status: 'ready', engine: swordWorld }),
      );
      expect(states).toEqual(['SwordWorld2.5']);
    } finally {
      unsubscribe();
    }
  });

  test('未収録の選択を無視し、読み込み失敗後は別のシステムで復旧できる', async () => {
    const { result, store } = await setup();
    act(() => result.current.setSystem('MissingSystem'));
    expect(result.current.selection.engine).toBe(diceBot);
    act(() => store.set(systemIdAtom, 'MissingSystem'));
    await waitFor(() => expect(result.current.selection.status).toBe('error'));
    expect(result.current.selection.engine).toBeNull();
    act(() => result.current.setSystem('DiceBot'));
    await waitFor(() => expect(result.current.selection.engine).toBe(diceBot));
  });
});
