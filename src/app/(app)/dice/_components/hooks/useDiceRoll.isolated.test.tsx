import { act, renderHook, waitFor } from '@testing-library/react';
import { createStore, Provider, useAtomValue } from 'jotai';
import type { ReactNode } from 'react';
import * as v from 'valibot';

import * as bcdice from '@/shared/lib/bcdice/loader';

import { AdvancedSettingsFormSchema } from '../advancedSettingsSchema';
import { diceLogVariant, diceLogsAtom } from './diceLogs';
import { quickInputItemsAtom } from './quickInput';
import { useDiceRoll } from './useDiceRoll';
import { gameSystemAtom } from './useGameSystem';

const diceBot = await bcdice.loadGameSystem('DiceBot');
const setup = () => {
  const store = createStore();
  store.set(gameSystemAtom, { system: 'DiceBot', status: 'ready', engine: diceBot });
  const hook = renderHook(
    () => ({
      first: useDiceRoll(),
      second: useDiceRoll(),
      logs: useAtomValue(diceLogsAtom),
      quick: useAtomValue(quickInputItemsAtom),
    }),
    { wrapper: ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider> },
  );
  return { ...hook, store };
};

afterEach(() => localStorage.clear());

describe('ローカルのダイス操作', () => {
  test('実エンジンで同期ロールし、呼び出しごとにログを一件だけ追加する', () => {
    const { result } = setup();
    act(() => {
      expect(result.current.first.diceRoll('1D1').result?.text).toBe('(1D1) ＞ 1');
      expect(result.current.second.diceRoll('1D1').result?.text).toBe('(1D1) ＞ 1');
    });
    expect(result.current.logs).toHaveLength(2);
    expect(result.current.logs.every((log) => log.system === 'DiceBot' && log.log === '(1D1) ＞ 1')).toBe(true);
    expect(result.current.first.disabled).toBe(false);
    expect(result.current.quick.filter((item) => item.command === '1D1')).toHaveLength(1);
  });

  test('書式には合うが評価できないコマンドは、ログにもクイック入力にも残さない', () => {
    const { result } = setup();
    const before = result.current.quick.length;
    act(() => {
      expect(result.current.first.diceRoll('2D6+')).toEqual({
        result: null,
        error: '式を判定できませんでした。数値や演算子を確認してください',
      });
    });
    expect(result.current.logs).toHaveLength(0);
    expect(result.current.quick).toHaveLength(before);
  });

  test.each([
    'C(1/0)',
    'sC(1/0)',
    'x2 C(1/0)',
    'x0 1D6',
    'x101 1D6',
    'x2 x3 1D6',
    'x2 1D6+',
    '2TY21',
    '2R6>=1',
    '2U6',
    'choice[' + Array(101).fill('a').join(',') + ']',
  ])('エンジンが説明だけを返すコマンドエラー %s では履歴を変更しない', (command) => {
    const { result } = setup();
    expect(diceBot.eval(command)?.rands).toEqual([]);
    const before = result.current.quick;
    act(() => expect(result.current.first.diceRoll(command).result).toBeNull());
    expect(result.current.logs).toEqual([]);
    expect(result.current.quick).toEqual(before);
  });

  test.each([
    ['Cthulhu7th', 'CC(101)<=50'],
    ['Cthulhu7th:Korean', 'CC(-101)<=50'],
    ['Cthulhu7th:ChineseTraditional', 'CC(101)<=50'],
    ['DoubleCross', '3DX1'],
    ['DoubleCross:Korean', 'x2 3DX1'],
    ['SwordWorld2.5', 'k110[10]'],
    ['SwordWorld2.5', 'k30@1'],
    ['SwordWorld2.5:SimplifiedChinese', 'k110[10]'],
    ['SwordWorld2.5:SimplifiedChinese', 'k30@1'],
  ])('ゲーム固有の入力範囲エラーも履歴に残さない (%s %s)', async (system, command) => {
    expect(bcdice.gameSystemsById.has(system)).toBe(true);
    const engine = await bcdice.loadGameSystem(system);
    const { result, store } = setup();
    act(() => store.set(gameSystemAtom, { system, status: 'ready', engine }));
    expect(engine.eval(command)?.rands).toEqual([]);
    act(() => expect(result.current.first.diceRoll(command).result).toBeNull());
    expect(result.current.logs).toEqual([]);
    expect(result.current.quick.some((item) => item.command === command)).toBe(false);
  });

  test('出目のない繰り返し計算や自動失敗、エラー文を選ぶCHOICEも判定結果に残す', async () => {
    const engine = await bcdice.loadGameSystem('DoubleCross');
    const { result, store } = setup();
    act(() => store.set(gameSystemAtom, { system: 'DoubleCross', status: 'ready', engine }));
    const message = 'ゼロ除算が発生したため計算できませんでした';
    const choice = 'choice[' + message + ',' + message + ']';
    act(() => {
      expect(result.current.first.diceRoll('x2 C(1+2)').result?.rands).toEqual([]);
      expect(result.current.first.diceRoll('0DX@7').result?.rands).toEqual([]);
      expect(result.current.first.diceRoll(choice).result?.rands).toHaveLength(1);
    });
    expect(result.current.logs.map((item) => item.log)).toEqual([
      expect.stringContaining(' ＞ ' + message),
      '(0DX7) ＞ 自動失敗',
      '#1\nc(1+2) ＞ 3\n\n#2\nc(1+2) ＞ 3',
    ]);
    expect(result.current.quick.map((item) => item.command)).toEqual(
      expect.arrayContaining([choice, '0DX@7', 'x2 C(1+2)']),
    );
  });

  test('韓国語版の出目を伴わない自動失敗も通常の失敗として履歴に残す', async () => {
    const system = 'DoubleCross:Korean';
    const engine = await bcdice.loadGameSystem(system);
    const { result, store } = setup();
    act(() => store.set(gameSystemAtom, { system, status: 'ready', engine }));
    act(() => expect(result.current.first.diceRoll('0DX@7').result).toMatchObject({ rands: [], failure: true }));
    expect(result.current.logs).toMatchObject([{ system, variant: 'failed', log: '(0DX7) ＞ 자동실패' }]);
    expect(result.current.quick).toContainEqual({ command: '0DX@7', isFavorite: false });
  });

  test.each([
    ['1D1', 'default'],
    ['1D1>=1', 'success'],
    ['1D1>=2', 'failed'],
  ] as const)('実エンジンの判定 %s をログの表示 %s に反映する', (command, variant) => {
    const { result } = setup();
    act(() => {
      result.current.first.diceRoll(command);
    });
    expect(result.current.logs[0].variant).toBe(variant);
  });

  test('クリティカル・成功・失敗・ファンブルの全組合せで成功を優先し、判定なしを区別する', () => {
    for (let mask = 0; mask < 16; mask++) {
      const flags = {
        critical: Boolean(mask & 1),
        success: Boolean(mask & 2),
        failure: Boolean(mask & 4),
        fumble: Boolean(mask & 8),
      };
      const expected = mask % 4 !== 0 ? 'success' : mask === 0 ? 'default' : 'failed';
      expect(diceLogVariant(flags)).toBe(expected);
    }
  });

  test('クトゥルフの実エンジンが返す判定と出目を履歴へ反映する', async () => {
    const engine = await bcdice.loadGameSystem('Cthulhu');
    const { result, store } = setup();
    act(() => store.set(gameSystemAtom, { system: 'Cthulhu', status: 'ready', engine }));
    act(() => {
      result.current.first.diceRoll('CCB<=50');
    });
    const log = result.current.logs[0];
    const roll = Number(log.log.split('＞')[1]);
    expect(roll).toBeGreaterThanOrEqual(1);
    expect(roll).toBeLessThanOrEqual(100);
    expect(log).toMatchObject({ system: 'Cthulhu', variant: roll <= 50 ? 'success' : 'failed' });
  });

  test('選択直後から旧エンジンでのロールを抑止し、失敗中もログを増やさない', async () => {
    const { result, store } = setup();
    act(() => {
      store.set(gameSystemAtom, { system: 'MissingSystem', status: 'loading', engine: null });
      expect(result.current.first.diceRoll('1D6').result).toBeNull();
    });
    expect(result.current.first.disabled).toBe(true);
    await waitFor(() => expect(store.get(gameSystemAtom).status).toBe('error'));
    expect(result.current.first.diceRoll('1D6').result).toBeNull();
    expect(result.current.logs).toEqual([]);
    expect(result.current.quick).toHaveLength(2);
  });

  test('無効コマンド・評価不能の後も正常なロールを実行できる', () => {
    const { result } = setup();
    act(() => {
      expect(result.current.first.diceRoll('invalid').result).toBeNull();
      expect(result.current.first.diceRoll('1D6+').result).toBeNull();
    });
    expect(result.current.logs).toEqual([]);
    act(() => {
      expect(result.current.first.diceRoll('1D1').result?.text).toBe('(1D1) ＞ 1');
    });
    expect(result.current.logs).toHaveLength(1);
  });

  test('一度に振るダイスが多すぎるときは具体的な理由を返し、次の操作を受け付ける', () => {
    const { result } = setup();
    act(() => {
      expect(result.current.first.diceRoll('10001D6')).toEqual({
        result: null,
        error: '一度に振るダイスの数が多すぎます',
      });
      expect(result.current.first.diceRoll('1D1').result?.text).toBe('(1D1) ＞ 1');
    });
    expect(result.current.logs).toHaveLength(1);
  });

  test('旧 endpoint 設定が残っていても音量・ヘルプ設定を保持する', () => {
    expect(
      v.parse(AdvancedSettingsFormSchema, {
        showHelp: false,
        playSound: true,
        volume: 25,
        bcdiceApiEndpoint: 'old-invalid-endpoint',
      }),
    ).toEqual({ showHelp: false, playSound: true, volume: 25 });
  });
});
