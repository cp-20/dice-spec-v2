import { act, renderHook } from '@testing-library/react';
import { Provider, useAtomValue, useSetAtom } from 'jotai';

import { addQuickInputAtom, quickInputItemsAtom, toggleFavoriteAtom } from './quickInput';

const openQuickInput = () =>
  renderHook(
    () => ({
      items: useAtomValue(quickInputItemsAtom),
      roll: useSetAtom(addQuickInputAtom),
      toggle: useSetAtom(toggleFavoriteAtom),
    }),
    { wrapper: Provider },
  );

const historyKey = 'quick-input-items';
const item = (command: string, isFavorite = false) => ({ command, isFavorite });
const defaults = [item('1d6', true), item('1d100', true)];

afterEach(() => localStorage.clear());

test('初回は1d6と1d100をお気に入りに表示し、端末にはまだ書き込まない', () => {
  const { result } = openQuickInput();
  expect(result.current.items).toEqual(defaults);
  expect(localStorage.getItem(historyKey)).toBeNull();
});

test('再描画前の連続ロールでも、コマンドを取りこぼさず重複させずに永続化する', () => {
  const { result } = openQuickInput();
  act(() => {
    result.current.roll('2d6');
    result.current.roll('3d6');
    result.current.roll('2d6');
  });
  expect(result.current.items).toEqual([...defaults, item('2d6'), item('3d6')]);
  expect(JSON.parse(localStorage.getItem(historyKey)!)).toEqual(result.current.items);
  act(() => {
    result.current.toggle('3d6');
    result.current.roll('3d6');
  });
  expect(result.current.items).toEqual([item('3d6', true), ...defaults, item('2d6')]);
});

test('再描画前に星を2回押すと元に戻り、他のお気に入りには影響しない', () => {
  const { result } = openQuickInput();
  act(() => {
    result.current.toggle('1d6');
    result.current.toggle('1d6');
  });
  expect(result.current.items).toEqual(defaults);
  expect(JSON.parse(localStorage.getItem(historyKey)!)).toEqual(defaults);
});

test('初めて使ったコマンドはお気に入りのすぐ後ろに入る', () => {
  const { result } = openQuickInput();
  act(() => result.current.roll('1d20'));
  expect(result.current.items).toEqual([...defaults, item('1d20')]);
});

test('履歴を振り直すとお気に入りのすぐ後ろに移り、そのほかの履歴は順番を保つ', () => {
  const { result } = openQuickInput();
  act(() => result.current.roll('1d20'));
  act(() => result.current.roll('1d10'));
  expect(result.current.items).toEqual([...defaults, item('1d10'), item('1d20')]);
  act(() => result.current.roll('1d20'));
  expect(result.current.items).toEqual([...defaults, item('1d20'), item('1d10')]);
});

test('お気に入りを振り直しても登録順を保ち、通常の履歴には入らない', () => {
  const { result } = openQuickInput();
  for (const command of ['1d6', '1d100']) {
    act(() => result.current.roll(command));
    expect(result.current.items).toEqual(defaults);
  }
});

test('お気に入りへの登録と解除では、移動先の先頭に保存する', () => {
  const { result } = openQuickInput();
  act(() => result.current.toggle('1d6'));
  expect(result.current.items).toEqual([item('1d100', true), item('1d6')]);
  act(() => result.current.roll('1d20'));
  act(() => result.current.toggle('1d20'));
  expect(result.current.items).toEqual([item('1d20', true), item('1d100', true), item('1d6')]);
  act(() => result.current.toggle('1d20'));
  expect(result.current.items).toEqual([item('1d100', true), item('1d20'), item('1d6')]);
  act(() => result.current.toggle('1d6'));
  expect(result.current.items).toEqual([...defaults, item('1d20')]);
});

const history = Array.from({ length: 115 }, (_, i) => item('2D' + (120 - i)));
const favorites = Array.from({ length: 120 }, (_, i) => item('1D' + (120 - i), true));

test('旧データを読むだけでは書き換えず、次のロールでお気に入り全件と新しい履歴100件だけを同じキーに保存する', () => {
  const raw = JSON.stringify([...favorites, ...history]);
  localStorage.setItem(historyKey, raw);
  const { result, unmount } = openQuickInput();
  expect(result.current.items).toEqual([...favorites, ...history.slice(0, 100)]);
  expect(localStorage.getItem(historyKey)).toBe(raw);
  act(() => result.current.roll('3D6'));
  const next = [...favorites, item('3D6'), ...history.slice(0, 99)];
  expect(result.current.items).toEqual(next);
  expect(JSON.parse(localStorage.getItem(historyKey)!)).toEqual(next);
  expect(localStorage.length).toBe(1);
  unmount();
  const again = openQuickInput();
  expect(again.result.current.items).toEqual(next);
  act(() => again.result.current.roll('3D6'));
  expect(again.result.current.items).toEqual(next);
});

test('お気に入り解除を契機に移行し、解除したコマンドを履歴の先頭に戻す', () => {
  localStorage.setItem(historyKey, JSON.stringify([...favorites, ...history]));
  const { result } = openQuickInput();
  const removed = item(favorites[0]!.command);
  act(() => result.current.toggle(removed.command));
  expect(JSON.parse(localStorage.getItem(historyKey)!)).toEqual([
    ...favorites.slice(1),
    removed,
    ...history.slice(0, 99),
  ]);
  act(() => result.current.toggle(history[0]!.command));
  expect(result.current.items).toEqual([
    { ...history[0], isFavorite: true },
    ...favorites.slice(1),
    removed,
    ...history.slice(1, 99),
  ]);
});

test('破損した行を除外し、重複はお気に入りを優先する。表記の異なるコマンドは勝手に統合しない', () => {
  const raw = JSON.stringify([
    item('command'),
    null,
    item('1d6'),
    { command: 'invalid' },
    item('1D6'),
    item('1d6'),
    item('command', true),
    item('command', true),
  ]);
  localStorage.setItem(historyKey, raw);
  const { result } = openQuickInput();
  expect(result.current.items).toEqual([item('command', true), item('1d6'), item('1D6')]);
  expect(localStorage.getItem(historyKey)).toBe(raw);
  act(() => result.current.roll('command'));
  expect(JSON.parse(localStorage.getItem(historyKey)!)).toEqual(result.current.items);
});

test.each(['{', 'null', '{}'])(
  '保存データ全体を解釈できないときは初期値で表示し、入力操作まで元の内容を保つ (%s)',
  (raw) => {
    localStorage.setItem(historyKey, raw);
    const { result } = openQuickInput();
    expect(result.current.items).toEqual([item('1d6', true), item('1d100', true)]);
    expect(localStorage.getItem(historyKey)).toBe(raw);
  },
);

test('移行時に最初にお気に入りを登録すると、空いた履歴の枠に101件目が入る', () => {
  localStorage.setItem(historyKey, JSON.stringify([...favorites, ...history]));
  const { result } = openQuickInput();
  const favorite = item(history[0]!.command, true);
  act(() => result.current.toggle(favorite.command));
  const migrated = [favorite, ...favorites, ...history.slice(1, 101)];
  expect(result.current.items).toEqual(migrated);
  expect(JSON.parse(localStorage.getItem(historyKey)!)).toEqual(migrated);
});
