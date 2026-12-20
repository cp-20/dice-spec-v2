import type { Operator } from '../type';
import { CalculationLimitError, MAX_OUTCOMES } from './limits';

const one = BigInt(1);

// 出目は比較の境界を正確に扱うため共通分母を持つ有理数とし、確率は浮動小数点で持つ。
export type RationalDistribution = {
  denominator: bigint;
  numerators: Map<bigint, number>;
};

const gcd = (a: bigint, b: bigint) => {
  while (b) [a, b] = [b, a % b];
  return a < 0 ? -a : a;
};

const checkFinite = (n: bigint) => {
  if (!Number.isFinite(Number(n))) throw new RangeError('result is not finite');
  return n;
};

export const decimalTarget = (target: string) => {
  const [integer, decimal = ''] = target.split('.');
  let digits = decimal.length;
  while (decimal[digits - 1] === '0') digits--;
  const fraction = decimal.slice(0, digits);
  // 末尾が0でない小数第n位を表す分母は約分後も2^n以上。2^1024はNumberの範囲を超える。
  if (fraction.length >= 1024) throw new RangeError('target is too precise');
  const denominator = BigInt(10) ** BigInt(fraction.length);
  const numerator = BigInt(integer + fraction);
  const factor = gcd(denominator, numerator);
  return { numerator: checkFinite(numerator / factor), denominator: checkFinite(denominator / factor) };
};

const reduce = (numerators: Map<bigint, number>, denominator: bigint): RationalDistribution => {
  let factor = denominator;
  for (const n of numerators.keys()) {
    if (factor === one) break;
    factor = gcd(factor, n);
  }
  const reduced = new Map<bigint, number>();
  for (const [n, probability] of numerators) reduced.set(checkFinite(n / factor), probability);
  return { numerators: reduced, denominator: checkFinite(denominator / factor) };
};

const reciprocal = ({ numerators, denominator }: RationalDistribution): RationalDistribution => {
  if (numerators.size !== 1) throw new RangeError('cannot divide by dice roll');
  const divisor = numerators.keys().next().value;
  if (!divisor) throw new RangeError('division by zero');
  return divisor < 0
    ? { denominator: -divisor, numerators: new Map([[-denominator, 1]]) }
    : { denominator: divisor, numerators: new Map([[denominator, 1]]) };
};

export const combineDistributions = (
  operator: Operator,
  left: RationalDistribution,
  operand: RationalDistribution,
): RationalDistribution => {
  const right = operator === '/' ? reciprocal(operand) : operand;
  const multiply = operator === '*' || operator === '/';
  // 足し引きだけ通分する。どの演算も共通分母は左右の分母の積になり、最後にまとめて約分できる。
  const leftScale = multiply ? one : right.denominator;
  const rightScale = multiply ? one : operator === '-' ? -left.denominator : left.denominator;
  const terms = Array.from(right.numerators, ([n, p]) => [n * rightScale, p] as const);
  const result = new Map<bigint, number>();
  for (const [n, probability] of left.numerators) {
    const x = n * leftScale;
    for (const [y, chance] of terms) {
      const key = multiply ? x * y : x + y;
      result.set(key, (result.get(key) ?? 0) + probability * chance);
      if (result.size > MAX_OUTCOMES) throw new CalculationLimitError('outcomes');
    }
  }
  return reduce(result, left.denominator * right.denominator);
};
