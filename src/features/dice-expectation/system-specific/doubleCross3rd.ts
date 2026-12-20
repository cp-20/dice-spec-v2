import type { DistributionResult } from './types';
import { clamp } from './utils';

const displayThreshold = 0.00001;

export const calculateDoubleCross3rdExplodingDice = (diceCount: number, criticalValue: number, modifier: number) => {
  if (!Number.isInteger(diceCount) || diceCount <= 0) {
    throw new RangeError('diceCount must be a positive integer');
  }
  const criticalChance = (11 - clamp(criticalValue, 2, 10)) / 10;

  // 各ダイスの振り足しは独立。達成値はそれぞれを最後まで振った値の最大値になる。
  // 10点ごとにクリティカルが1回必要で、端数はその目以上かクリティカルで達成できる。
  const survival = (score: number) => {
    const rounds = Math.floor((score - 1) / 10);
    const last = score - rounds * 10;
    const single = criticalChance ** rounds * Math.max(criticalChance, (11 - last) / 10);
    // 1 - (1 - single) ** diceCount を、微小な確率でも桁落ちさせずに求める。
    return -Math.expm1(diceCount * Math.log1p(-single));
  };

  // E[X] = Σ P(X >= k)。表示の閾値とは独立に、浮動小数点で区別できる末尾まで足す。
  const rows: DistributionResult['rows'] = [];
  let mean = 0;
  let chance = 1;
  for (let score = 1; chance > Number.EPSILON; score++) {
    mean += chance;
    const next = survival(score + 1);
    const probability = chance - next;
    // 閾値と等しい出目が差分の丸め誤差だけで消えないようにする。
    if (probability + Number.EPSILON >= displayThreshold) {
      rows.push({ label: String(score + modifier), probability: Math.max(probability, displayThreshold) });
    }
    chance = next;
  }

  return {
    rows,
    mean: mean + modifier,
    range: { min: Number(rows[0].label), max: Number(rows[rows.length - 1].label) },
    chanceAtLeast: (target: number) => survival(Math.max(1, Math.ceil(target - modifier))),
  };
};
