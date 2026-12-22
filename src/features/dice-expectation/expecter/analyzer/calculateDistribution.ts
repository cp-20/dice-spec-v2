import type { DiceExpression } from '../type';
import { CalculationLimitError, MAX_OUTCOMES } from './limits';

export type DiceGroup = DiceExpression & { negativeCount: number };

export const diceOutcomeCount = ({ num, kind, faces }: DiceExpression) => {
  const size = kind === 'normal' ? num * (faces - 1) + 1 : faces;
  if (size > MAX_OUTCOMES) throw new CalculationLimitError('outcomes');
  return size;
};

export const calculateDiceDistribution = (expression: DiceGroup): Map<bigint, number> => {
  const { num, kind, faces, negativeCount } = expression;
  const size = diceOutcomeCount(expression);

  if (kind === 'bonus' || kind === 'penalty') {
    const result = new Map<bigint, number>();
    for (let i = 0; i < faces; i++) {
      const key = kind === 'bonus' ? i + 1 : faces - i;
      // 確率にしてから累乗し、大きな個数でも Infinity 同士の除算を避ける。
      result.set(BigInt(key), ((i + 1) / faces) ** num - (i / faces) ** num);
    }
    return result;
  }

  let previous = Array<number>(size).fill(0);
  let current = num === 1 ? [] : Array<number>(size).fill(0);
  for (let i = 0; i < faces; i++) {
    previous[i] = 1.0 / faces;
  }
  for (let i = 1; i < num; i++) {
    // 和の分布は左右対称。中央までだけ畳み込み、右端の微小な確率が引き算の誤差で負になるのを防ぐ。
    const last = (i + 1) * (faces - 1);
    let sum = 0;
    for (let j = 0; j <= last / 2; j++) {
      sum += previous[j]!;
      if (j >= faces) sum -= previous[j - faces]!;
      current[j] = current[last - j] = sum / faces;
    }
    [previous, current] = [current, previous];
  }

  // N面ダイスは出目を裏返しても同じ分布になる。-dN は dN - (N + 1) と等価。
  const min = num - negativeCount * (faces + 1);
  const result = new Map<bigint, number>();
  for (let i = 0; i < size; i++) {
    result.set(BigInt(min + i), previous[i]!);
  }
  return result;
};
