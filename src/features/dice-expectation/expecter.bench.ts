import assert from 'node:assert/strict';

import { bench, run } from 'mitata';

import { diceExpecter } from './expecter';

// 入力エラーへの変更で計算が速く見えないよう、計測前に処理結果を確認する。
for (const expression of [
  '1d100 + 1d100',
  '1d1000 + 1d1000',
  '1d1000 - 1d1000',
  '11d100 - (11d100 - 1d100)',
  '1d100 * 1d100',
  '(1d100 / 2) - (1d100 / 2)',
  '1d3/10+1/10<=0.3',
  '1d6',
  '1d6 + 1d6 + 3',
  '1d6 * 1d6 * 2 + 5',
  '3d6 + 1d100 + 1',
  '6 - 1d6',
  '3 + 5d >= 15',
  '3 + 5d <= 14',
  '1d6 >= 8',
  '100d100',
  '400d6',
]) {
  assert.equal(diceExpecter(expression).success, true, expression);
  bench(expression, () => void diceExpecter(expression));
}

for (const [label, expression, limit] of [
  ['出目の上限で打ち切り', '1d1000 * 1d1000', 'outcomes'],
  ['組み合わせの上限で打ち切り', '1d1000 + 1d1001', 'work'],
] as const) {
  const result = diceExpecter(expression);
  assert(!result.success && result.limit === limit, label);
  bench(label, () => void diceExpecter(expression));
}

await run();
