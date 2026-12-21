import { calculateDoubleCross3rdExplodingDice, calculateEmokloreSuccessDistribution } from '.';

test('エモクロアのダイス数と目標値は整数部分で計算する', () => {
  expect(calculateEmokloreSuccessDistribution(2.5, 7.9)).toEqual(calculateEmokloreSuccessDistribution(2, 7));
});

test('エモクロアの成功数と成功度は3個の全出目を数えた結果と一致する', () => {
  const labels = ['ファンブル', '失敗', '成功', 'ダブル', 'トリプル', 'ミラクル', 'カタストロフ'];
  for (let target = 1; target <= 10; target++) {
    const counts = Array<number>(7).fill(0);
    let sum = 0;
    for (let n = 0; n < 1000; n++) {
      const dice = [n % 10, Math.floor(n / 10) % 10, Math.floor(n / 100)];
      // 0は10の目。1は成功数2、10は目標値にかかわらず-1。
      const score =
        dice.filter((x) => x !== 0 && x <= target).length +
        dice.filter((x) => x === 1).length -
        dice.filter((x) => x === 0).length;
      counts[Math.min(6, Math.max(0, score + 1))]++;
      sum += score;
    }
    const result = calculateEmokloreSuccessDistribution(3, target);
    expect(result.rows).toEqual(
      labels.map((label, i) => ({ label, probability: expect.closeTo(counts[i] / 1000, 12) })),
    );
    expect(result.chance).toBeCloseTo(1 - (counts[0] + counts[1]) / 1000, 12);
    expect(result.mean).toBeCloseTo(sum / 1000, 12);
    expect(result.range).toEqual({ min: -3, max: 6 });
  }
});

test('エモクロアは1〜20個の全技能値で、各出目の組み合わせを整数で数えた成功率・成功度・平均に一致する', () => {
  for (let target = 1; target <= 10; target++) {
    let counts = new Map([[0, BigInt(1)]]);
    for (let dice = 1; dice <= 20; dice++) {
      const next = new Map<number, bigint>();
      for (const [score, count] of counts) {
        for (let roll = 1; roll <= 10; roll++) {
          const value = score + (roll === 10 ? -1 : roll === 1 ? 2 : roll <= target ? 1 : 0);
          next.set(value, (next.get(value) ?? BigInt(0)) + count);
        }
      }
      counts = next;
      const levels = Array<bigint>(7).fill(BigInt(0));
      let sum = BigInt(0);
      let successes = BigInt(0);
      for (const [score, count] of counts) {
        levels[score < 0 ? 0 : score >= 5 ? 6 : score + 1] += count;
        if (score > 0) successes += count;
        sum += BigInt(score) * count;
      }
      const result = calculateEmokloreSuccessDistribution(dice, target);
      const total = 10 ** dice;
      expect(result.rows.map((row) => row.probability)).toEqual(
        levels.map((count) => expect.closeTo(Number(count) / total, 13)),
      );
      expect(result.chance).toBeCloseTo(Number(successes) / total, 13);
      expect(result.mean).toBeCloseTo(Number(sum) / total, 13);
      expect(result.range).toEqual({ min: -dice, max: dice * 2 });
    }
  }
});

test.each([0, -1, 1.5])('ダブルクロスのダイス数 %i は正の整数ではない', (count) => {
  expect(() => calculateDoubleCross3rdExplodingDice(count, 8, 0)).toThrow(RangeError);
});

test('ダブルクロスは表示する出目の外でも達成率を計算し、目標値と同じ出目を成功に含める', () => {
  const result = calculateDoubleCross3rdExplodingDice(1, 10, -3);
  expect(result.range).toEqual({ min: -2, max: 46 });
  expect(result.chanceAtLeast(-3)).toBe(1);
  expect(result.chanceAtLeast(-2)).toBe(1);
  expect(result.chanceAtLeast(6)).toBeCloseTo(0.2, 14);
  expect(result.chanceAtLeast(7)).toBeCloseTo(0.1, 14);
  expect(result.chanceAtLeast(8)).toBeCloseTo(0.1, 14);
  expect(result.chanceAtLeast(48)).toBeCloseTo(0.00001, 14);
  expect(result.chanceAtLeast(98)).toBeCloseTo(1e-10, 18);
  expect(calculateDoubleCross3rdExplodingDice(40, 2, 0).chanceAtLeast(1)).toBe(1);
});

test.each([2, 5, 8, 10])('ダブルクロス2個、C値%iの2回目までの達成率と分布を全出目で検算する', (critical) => {
  const result = calculateDoubleCross3rdExplodingDice(2, critical, 0);
  const scores: number[] = [];
  for (let a = 1; a <= 10; a++) {
    for (let b = 1; b <= 10; b++) {
      for (let c = 1; c <= 10; c++) {
        for (let d = 1; d <= 10; d++) {
          const reroll = [a >= critical ? c : 0, b >= critical ? d : 0];
          const best = Math.max(...reroll);
          scores.push(!best ? Math.max(a, b) : best < critical ? 10 + best : 21);
        }
      }
    }
  }
  for (let t = 1; t <= 21; t++) {
    expect(result.chanceAtLeast(t)).toBeCloseTo(scores.filter((s) => s >= t).length / scores.length, 12);
  }
  for (let t = 1; t <= 20; t++) {
    const probability = result.rows.find((row) => row.label === String(t))?.probability ?? 0;
    expect(probability).toBeCloseTo(scores.filter((s) => s === t).length / scores.length, 12);
  }
});

test('ダブルクロスの平均は表示閾値に依存せず、修正値だけ平行移動する', () => {
  for (let critical = 2; critical <= 10; critical++) {
    const q = (11 - critical) / 10;
    const expected = (10 * q) / (1 - q) + critical / 2;
    expect(calculateDoubleCross3rdExplodingDice(1, critical, -5).mean).toBeCloseTo(expected - 5, 10);
  }
});
