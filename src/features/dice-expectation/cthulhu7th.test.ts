import { calculateCthulhu7thOpposedRoll, calculateCthulhu7thRoll } from './system-specific';

const enumerateRolls = (bonusPenaltyDice: number) => {
  const counts = Array<number>(101).fill(0);
  const diceCount = Math.abs(bonusPenaltyDice) + 1;
  const combinations = 10 ** diceCount;
  for (let combination = 0; combination < combinations; combination++) {
    const tens = Array.from({ length: diceCount }, (_, i) => Math.floor(combination / 10 ** i) % 10);
    for (let ones = 0; ones < 10; ones++) {
      // 十の位ではなく出目全体を比べる。00 と 0 の組は 100 として扱う。
      const candidates = tens.map((digit) => digit * 10 + ones || 100);
      counts[bonusPenaltyDice >= 0 ? Math.min(...candidates) : Math.max(...candidates)]++;
    }
  }
  return { counts, total: combinations * 10 };
};

const levelOf = (roll: number, target: number) => {
  if (roll === 1) return 4;
  if (roll * 5 <= target) return 3;
  if (roll * 2 <= target) return 2;
  if (roll <= target) return 1;
  return 0;
};

const modifiers = [-2, -1, 0, 1, 2];
const rolls = new Map(modifiers.map((modifier) => [modifier, enumerateRolls(modifier)]));

test('全技能値・補正の成功度と平均値が出目の列挙と一致する', () => {
  for (const modifier of modifiers) {
    const { counts, total } = rolls.get(modifier)!;
    for (let target = 1; target <= 100; target++) {
      const levels = Array<number>(5).fill(0);
      let sum = 0;
      for (let roll = 1; roll <= 100; roll++) {
        levels[levelOf(roll, target)] += counts[roll];
        sum += roll * counts[roll];
      }
      const result = calculateCthulhu7thRoll(target, modifier);
      expect(result.rows.map((row) => row.probability)).toEqual(levels.map((n) => n / total));
      expect(result.mean).toBe(sum / total);
      expect(result.chance).toBe((total - levels[0]) / total);
      expect(result.range).toEqual({ min: 1, max: 100 });
    }
  }
});

test('対抗ロールの勝敗と引き分けが全出目の比較と一致する', () => {
  for (const [activeTarget, passiveTarget] of [
    [1, 1],
    [5, 10],
    [49, 50],
    [60, 50],
    [50, 60],
    [100, 100],
    [99, 100],
  ]) {
    for (const activeModifier of modifiers) {
      for (const passiveModifier of modifiers) {
        const active = rolls.get(activeModifier)!;
        const passive = rolls.get(passiveModifier)!;
        const outcomes = [0, 0, 0];
        for (let activeRoll = 1; activeRoll <= 100; activeRoll++) {
          for (let passiveRoll = 1; passiveRoll <= 100; passiveRoll++) {
            const activeLevel = levelOf(activeRoll, activeTarget);
            const passiveLevel = levelOf(passiveRoll, passiveTarget);
            let outcome = Math.sign(passiveLevel - activeLevel);
            if (outcome === 0 && activeLevel > 0) outcome = Math.sign(passiveTarget - activeTarget);
            outcomes[outcome + 1] += active.counts[activeRoll] * passive.counts[passiveRoll];
          }
        }
        const result = calculateCthulhu7thOpposedRoll(activeTarget, passiveTarget, activeModifier, passiveModifier);
        const total = active.total * passive.total;
        expect(result.rows.map((row) => row.probability)).toEqual(outcomes.map((n) => n / total));
        expect(result.chance).toBe(outcomes[0] / total);
      }
    }
  }
});

test.each([-3, 3, 0.5])('非対応の補正 %s を拒否する', (modifier) => {
  expect(() => calculateCthulhu7thRoll(60, modifier)).toThrow(RangeError);
  expect(() => calculateCthulhu7thOpposedRoll(60, 50, modifier, 0)).toThrow(RangeError);
  expect(() => calculateCthulhu7thOpposedRoll(60, 50, 0, modifier)).toThrow(RangeError);
});
