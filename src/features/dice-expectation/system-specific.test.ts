import {
  calculateCthulhu6thOpposedRoll,
  calculateCthulhu7thOpposedRoll,
  calculateCthulhu7thRoll,
  calculateDoubleCross3rdExplodingDice,
  calculateEmokloreSuccessDistribution,
} from './system-specific';

const sum = (values: number[]) => values.reduce((acc, value) => acc + value, 0);

describe('systemSpecificExpecter', () => {
  test('クトゥルフ神話TRPGの対抗ロールを抵抗表で計算する', () => {
    expect(calculateCthulhu6thOpposedRoll(10, 10).chance).toBeCloseTo(0.5, 10);
    expect(calculateCthulhu6thOpposedRoll(12, 10).chance).toBeCloseTo(0.6, 10);
    expect(calculateCthulhu6thOpposedRoll(1, 20).chance).toBeCloseTo(0.05, 10);
    expect(calculateCthulhu6thOpposedRoll(20, 1).chance).toBeCloseTo(0.95, 10);
  });

  test('新クトゥルフ神話TRPGのボーナス・ペナルティダイス分布を計算する', () => {
    const normal = calculateCthulhu7thRoll(50, 0);
    const bonus = calculateCthulhu7thRoll(50, 1);
    const penalty = calculateCthulhu7thRoll(50, -1);

    expect(sum(normal.rows.map((row) => row.probability))).toBeCloseTo(1, 8);
    expect(normal.chance).toBeCloseTo(0.5);
    expect(bonus.chance).toBeGreaterThan(normal.chance);
    expect(penalty.chance).toBeLessThan(normal.chance);
  });

  test('新クトゥルフ神話TRPGの対抗ロールで勝敗と引き分けを計算する', () => {
    const result = calculateCthulhu7thOpposedRoll(60, 50, 0, 0);

    expect(sum(result.rows.map((row) => row.probability))).toBeCloseTo(1, 8);
    expect(result.rows.map((row) => row.label)).toEqual(['能動側の勝利', '引き分け', '受動側の勝利']);
    expect(result.chance).toBeGreaterThan(0.5);
  });

  test('エモクロアTRPGの成功度分布を計算する', () => {
    const result = calculateEmokloreSuccessDistribution(1, 7);

    expect(sum(result.rows.map((row) => row.probability))).toBeCloseTo(1, 8);
    expect(result.rows.find((row) => row.label === 'ファンブル')?.probability).toBeCloseTo(0.1);
    expect(result.rows.find((row) => row.label === 'ダブル')?.probability).toBeCloseTo(0.1);
    expect(result.rows.find((row) => row.label === 'カタストロフ')?.probability).toBe(0);
    expect(result.chance).toBeCloseTo(0.7);
  });

  test('ダブルクロス3rdのexploding diceを計算する', () => {
    const result = calculateDoubleCross3rdExplodingDice(1, 10, 0);

    expect(sum(result.rows.map((row) => row.probability))).toBeCloseTo(1, 4);
    expect(result.rows.find((row) => row.label === '1')?.probability).toBeCloseTo(0.1);
    expect(result.rows.find((row) => row.label === '9')?.probability).toBeCloseTo(0.1);
    expect(result.rows.find((row) => row.label === '10')).toBeUndefined();
    expect(result.rows.find((row) => row.label === '11')?.probability).toBeCloseTo(0.01);
    expect(result.rows.every((row) => row.probability >= 0.00001)).toBe(true);
    expect(result.rows.find((row) => row.label === '41')?.probability).toBeCloseTo(0.00001);
    expect(result.rows.find((row) => row.label === '51')).toBeUndefined();
  });

  test.each([
    [5, 10],
    [10, 5],
    [40, 7],
    [8, 2],
  ])('ダブルクロス3rdの %idx@%i は確率の合計がほぼ1になる', (diceCount, criticalValue) => {
    const result = calculateDoubleCross3rdExplodingDice(diceCount, criticalValue, 0);

    expect(sum(result.rows.map((row) => row.probability))).toBeCloseTo(1, 3);
  });

  test('ダブルクロス3rdの平均達成値は振り足しをすべて含む', () => {
    // ダイス1個では、クリティカル回数が幾何分布、最後の出目が一様分布になる。
    expect(calculateDoubleCross3rdExplodingDice(1, 8, 2).mean).toBeCloseTo(2 + (10 * 0.3) / 0.7 + 4, 9);
    // シミュレーションで確認した値。
    expect(calculateDoubleCross3rdExplodingDice(5, 10, 0).mean).toBeCloseTo(11.487, 3);
    expect(calculateDoubleCross3rdExplodingDice(10, 5, 0).mean).toBeCloseTo(54.997, 3);
  });
});
