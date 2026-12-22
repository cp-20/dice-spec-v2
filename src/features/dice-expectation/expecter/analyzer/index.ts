import type { DiceAST, ExpectResult } from '../type';
import { decimalTarget } from './rationalDistribution';
import { resolveExpression } from './resolveExpression';

type Outcome = { key: bigint; value: number; probability: number };

const statistics = (outcomes: Outcome[]) => {
  const min = outcomes[0]!.value;
  const max = outcomes.at(-1)!.value;
  // 両端を組にして中心からの差を足すと、対称な分布では正負の丸め誤差も打ち消せる。
  const center = min / 2 + max / 2;
  let offset = 0;
  let total = 0;
  const contribution = ({ value, probability }: Outcome) => (value - center) * probability;
  for (let i = 0, j = outcomes.length - 1; i <= j; i++, j--) {
    const left = outcomes[i]!;
    const right = outcomes[j]!;
    offset += contribution(left) + (i === j ? 0 : contribution(right));
    total += left.probability + (i === j ? 0 : right.probability);
  }
  const mean = center + offset / total;
  const variance = outcomes.reduce((sum, { value, probability }) => sum + (value - mean) ** 2 * probability, 0) / total;
  if (!Number.isFinite(variance)) throw new RangeError('result is not finite');

  const edge = (start: number, step: number) => {
    let probability = 0;
    for (let i = start; ; i += step) {
      const outcome = outcomes[i]!;
      probability += outcome.probability;
      if (probability + Number.EPSILON >= 0.025) return outcome.value;
    }
  };
  return {
    mean,
    variance,
    range: { min, max },
    SD: Math.sqrt(variance),
    CI: { min: edge(0, 1), max: edge(outcomes.length - 1, -1) },
  };
};

export const analyzeDiceExpression = (ast: DiceAST): ExpectResult => {
  const { denominator, numerators } = resolveExpression(ast.type === 'comparing' ? ast.expression : ast);
  const scale = Number(denominator);
  const distribution: Record<string, number> = {};
  const outcomes = Array.from(numerators, ([key, probability]) => {
    const value = Number(key) / scale;
    if (distribution[value] !== undefined) throw new RangeError('outcomes are too close to display');
    distribution[value] = probability;
    return { key, value, probability };
  }).sort((a, b) => a.value - b.value);
  const result = { distribution, ...statistics(outcomes) };
  if (ast.type !== 'comparing') return { ...result, withTarget: false };

  const { sign, target } = ast;
  const threshold = decimalTarget(target);
  const right = threshold.numerator * denominator;
  const matches = outcomes.filter(({ key }) => {
    const left = key * threshold.denominator;
    return sign === '>=' ? left >= right : left <= right;
  });
  const chance =
    matches.length === outcomes.length
      ? 1
      : Math.min(
          1,
          matches.reduce((sum, item) => sum + item.probability, 0),
        );
  const boundary = sign === '>=' ? matches[0] : matches.at(-1);
  return {
    ...result,
    withTarget: true,
    chance,
    target: { sign, text: target, boundary: boundary?.value ?? null },
  };
};
