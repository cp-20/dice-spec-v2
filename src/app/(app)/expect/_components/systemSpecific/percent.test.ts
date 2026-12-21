import { calculateDoubleCross3rdExplodingDice } from '@/features/dice-expectation/system-specific';

import { detailedPercent, percent } from './percent';

test('0〜100%の全境界で、ちょうど中間だけを偶数側に丸め、前後は近い方を選ぶ', () => {
  for (let i = 0; i < 1000; i++) {
    const halfway = (i + 0.5) / 1000;
    expect([halfway - 1e-9, halfway, halfway + 1e-9].map(percent)).toEqual([
      i / 10,
      (i % 2 === 0 ? i : i + 1) / 10,
      (i + 1) / 10,
    ]);
  }
});

// 小数を経由せず、0.1%単位で商と余りを比較する。
const exactPercent = (count: bigint, total: bigint) => {
  const scaled = count * BigInt(1000);
  const lower = Number(scaled / total);
  const twice = (scaled % total) * BigInt(2);
  const up = twice > total || (twice === total && lower % 2 === 1);
  return (lower + Number(up)) / 10;
};

test('ダブルクロスの達成率と1%以上の各出目は、整数で数えた組み合わせの割合を偶数丸めした表示になる', () => {
  const diceCounts = import.meta.env.MODE === 'stress' ? Array.from({ length: 40 }, (_, i) => i + 1) : [1, 2, 4, 40];
  for (const dice of diceCounts) {
    for (let critical = 2; critical <= 10; critical++) {
      const result = calculateDoubleCross3rdExplodingDice(dice, critical, 0);
      expect(result.rows.some(({ probability }) => probability > 0)).toBe(true);
      // 目標に必要な回数だけ各ダイスを振る。1個も届かない組み合わせだけが失敗。
      const hits = (goal: number) => {
        const rounds = Math.floor((goal - 1) / 10);
        const last = Math.min(critical, goal - rounds * 10);
        const paths = BigInt(10) ** BigInt(rounds + 1);
        const successes = BigInt(11 - critical) ** BigInt(rounds) * BigInt(11 - last);
        const total = paths ** BigInt(dice);
        return { count: total - (paths - successes) ** BigInt(dice), total };
      };
      const goals = Array.from({ length: result.range.max + 1 }, (_, i) => i + 1);
      const exact = goals.map(hits);
      expect(
        goals.map((goal) => percent(result.chanceAtLeast(goal))),
        `${dice}個 C値${critical}`,
      ).toEqual(exact.map(({ count, total }) => exactPercent(count, total)));
      for (const row of result.rows) {
        if (row.probability < 0.01) continue;
        const a = exact[Number(row.label) - 1];
        const b = exact[Number(row.label)];
        expect(detailedPercent(row.probability)).toBe(
          exactPercent(a.count * b.total - b.count * a.total, a.total * b.total),
        );
      }
    }
  }
});
