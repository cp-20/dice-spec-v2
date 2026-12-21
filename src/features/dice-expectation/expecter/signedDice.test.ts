import { diceExpecter } from '.';

type Expression = { input: string; counts: Map<number, number> };

// ダイスをまとめず、左右の出目ごとの組み合わせ数を整数で数える。
const combine = (left: Expression, sign: '+' | '-', right: Expression): Expression => {
  const counts = new Map<number, number>();
  for (const [x, m] of left.counts) {
    for (const [y, n] of right.counts) {
      const value = sign === '+' ? x + y : x - y;
      counts.set(value, (counts.get(value) ?? 0) + m * n);
    }
  }
  return { input: `(${left.input}${sign}${right.input})`, counts };
};

// 最後の演算で左右を分ける位置をすべて試し、括弧の付け方を網羅する。
function* expressions(dice: number[]): Generator<Expression> {
  if (dice.length === 1) {
    const faces = dice[0];
    yield { input: `1d${faces}`, counts: new Map(Array.from({ length: faces }, (_, i) => [i + 1, 1])) };
    return;
  }
  for (let i = 1; i < dice.length; i++) {
    for (const left of expressions(dice.slice(0, i))) {
      for (const right of expressions(dice.slice(i))) {
        yield combine(left, '+', right);
        yield combine(left, '-', right);
      }
    }
  }
}

test('すべての符号と括弧の付け方で、各出目の確率と0以下の達成率が組み合わせ数と一致する', () => {
  const cases = [
    [6, 6, 6, 6],
    [6, 6, 10, 10],
  ];
  if (import.meta.env.MODE === 'stress') {
    cases.push(
      [1, 1, 1, 1, 1],
      [2, 2, 2, 2, 2, 2],
      [6, 6, 6, 6, 6, 6],
      [10, 10, 10, 10, 10],
      [100, 100, 100, 100],
      [2, 6, 2, 6, 2],
      [6, 6, 10, 10, 6],
      [4, 4, 4, 4, 8, 8],
    );
  }
  for (const dice of cases) {
    const total = dice.reduce((a, b) => a * b);
    for (const { input, counts } of expressions(dice)) {
      const result = diceExpecter(`${input}<=0`);
      if (!result.success || !result.withTarget) throw new Error(input);
      const below = Array.from(counts).reduce((sum, [value, n]) => sum + (value <= 0 ? n : 0), 0);
      expect(result.chance, input).toBeCloseTo(below / total, 12);
      expect(result.distribution, input).toEqual(
        Object.fromEntries(Array.from(counts, ([value, n]) => [value, expect.closeTo(n / total, 12)])),
      );
    }
  }
});
