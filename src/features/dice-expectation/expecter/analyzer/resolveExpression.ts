import type { Expression, Operator } from '../type';
import { calculateDiceDistribution, type DiceGroup, diceOutcomeCount } from './calculateDistribution';
import { CalculationLimitError, MAX_PAIRS } from './limits';
import { combineDistributions, type RationalDistribution } from './rationalDistribution';

type Value = DiceGroup | RationalDistribution;

const exceedsDiceLimit = (num: number, faces: number) => num * num * faces > MAX_PAIRS;
const outcomeCount = (value: Value) => ('kind' in value ? diceOutcomeCount(value) : value.numerators.size);
const distribution = (value: Value): RationalDistribution =>
  'denominator' in value ? value : { denominator: BigInt(1), numerators: calculateDiceDistribution(value) };

// 結合の深さに依存せず、分布を一度の後順走査で求める。
export const resolveExpression = (expression: Expression): RationalDistribution => {
  let pairs = 0;
  const pending: (Expression | Operator)[] = [expression];
  const values: Value[] = [];
  while (pending.length) {
    const node = pending.pop()!;
    if (typeof node === 'string') {
      const right = values.pop()!;
      const left = values.pop()!;
      if (
        (node === '+' || node === '-') &&
        'kind' in left &&
        left.kind === 'normal' &&
        'kind' in right &&
        right.kind === 'normal' &&
        left.faces === right.faces &&
        !exceedsDiceLimit(left.num + right.num, left.faces)
      ) {
        // 右辺を引くときは括弧内の正負がすべて入れ替わる。分布を作るのはまとめ終えた後だけ。
        const negative = node === '+' ? right.negativeCount : right.num - right.negativeCount;
        values.push({ ...left, num: left.num + right.num, negativeCount: left.negativeCount + negative });
        continue;
      }
      pairs += outcomeCount(left) * outcomeCount(right);
      if (pairs > MAX_PAIRS) throw new CalculationLimitError('work');
      values.push(combineDistributions(node, distribution(left), distribution(right)));
    } else if (node.type === 'operation') {
      pending.push(node.operator, node.right, node.left);
    } else if (node.type === 'dice') {
      if (node.num <= 0 || node.faces <= 0) throw new RangeError('invalid dice roll');
      if (exceedsDiceLimit(node.num, node.faces)) throw new CalculationLimitError('work');
      values.push({ ...node, negativeCount: 0 });
    } else {
      values.push({ denominator: BigInt(1), numerators: new Map([[node.value, 1]]) });
    }
  }
  return distribution(values[0]);
};
