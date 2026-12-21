import { act, renderHook } from '@testing-library/react';
import { Provider } from 'jotai';

import { useSimpleDiceInput } from './useSimpleDiceInput';
import { useSimpleDiceOutput } from './useSimpleDiceOutput';
import { useSimpleDiceRoll } from './useSimpleDiceRoll';

const useSimpleDice = () => ({ input: useSimpleDiceInput(), output: useSimpleDiceOutput(), ...useSimpleDiceRoll() });

test('入力・プリセットの個数と面数、出目の合計、結果表示、履歴が一致する', () => {
  const { result } = renderHook(useSimpleDice, { wrapper: Provider });
  const checkResult = (count: number, faces: number) => {
    const output = result.current.output.latestOutput!;
    const [roll] = output.result;
    expect(roll.dice).toBe(String(faces));
    expect(roll.result).toHaveLength(count);
    expect(roll.result.every((n) => Number.isInteger(n) && n >= 1 && n <= faces)).toBe(true);
    const sum = roll.result.reduce((a, b) => a + b, 0);
    expect(output.sum).toBe(sum);
    expect(output.resultStr).toBe(`${count}D${faces} => ${sum}[${roll.result.join(', ')}] => ${sum}`);
    return { key: output.key, resultStr: output.resultStr };
  };
  expect(result.current.output.latestOutput).toBeNull();
  act(() => result.current.input.changeFaces(2));
  act(() => result.current.input.rollInput());
  const first = checkResult(1, 2);
  act(() => result.current.input.roll({ count: 2, faces: 6 }));
  const second = checkResult(2, 6);
  expect(result.current.input.input).toEqual({ count: 2, faces: 6 });
  act(() => result.current.input.changeCount(1000));
  act(() => result.current.input.changeFaces(2000));
  expect(result.current.input.input).toEqual({ count: 999, faces: 1000 });
  act(() => result.current.input.rollInput());
  const third = checkResult(999, 1000);
  act(() => result.current.input.changeCount(-999));
  act(() => result.current.input.changeFaces(1));
  expect(result.current.input.input).toEqual({ count: 1, faces: 2 });
  act(() => result.current.input.rollInput());
  const fourth = checkResult(1, 2);
  expect(new Set([first, second, third, fourth].map((entry) => entry.key)).size).toBe(4);
  // 過去の999個分の出目も全文を残し、アニメーション用の数値配列は最新分だけにする。
  expect(result.current.output.history).toEqual([third, second, first]);
});

test('個数が正のダイスだけを合算し、対象がなければ履歴を増やさない', () => {
  const { result } = renderHook(useSimpleDice, { wrapper: Provider });
  act(() => result.current.simpleDiceRoll({ 2: 0, 6: -1 }));
  expect(result.current.output.history).toHaveLength(0);
  act(() => result.current.simpleDiceRoll({ 2: 1, 4: 0, 6: 1 }));
  const output = result.current.output.latestOutput!;
  const [a, b] = output.result.map((roll) => roll.result[0]);
  expect(output.sum).toBe(a + b);
  expect(output.resultStr).toBe(`1D2 + 1D6 => ${a}[${a}] + ${b}[${b}] => ${a + b}`);
});
