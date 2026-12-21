const MAX_EXTRA_DICE = 2;

const getCthulhu7thSuccessLevel = (roll: number, target: number) => {
  if (roll === 1) return 4;
  if (roll <= Math.floor(target / 5)) return 3;
  if (roll <= Math.floor(target / 2)) return 2;
  if (roll <= target) return 1;
  return 0;
};

const cthulhu7thLabels = ['失敗', 'レギュラー成功', 'ハード成功', 'イクストリーム成功', 'クリティカル'];

const countSuccessLevels = (target: number, bonusPenaltyDice: number) => {
  if (!Number.isInteger(bonusPenaltyDice) || Math.abs(bonusPenaltyDice) > MAX_EXTRA_DICE) {
    throw new RangeError(`bonusPenaltyDice must be an integer between -${MAX_EXTRA_DICE} and ${MAX_EXTRA_DICE}`);
  }
  const diceCount = Math.abs(bonusPenaltyDice) + 1;
  const counts = Array<number>(cthulhu7thLabels.length).fill(0);
  let sum = 0;

  // 一の位が同じ10候補を小さい順に並べる。00は100なので、どの一の位でも1〜10が最小、91〜100が最大。
  for (let rank = 0; rank < 10; rank++) {
    // この順位の出目が最小 (ボーナス) または最大 (ペナルティ) になる組み合わせ数。
    const choices = bonusPenaltyDice >= 0 ? 10 - rank : rank + 1;
    const ways = choices ** diceCount - (choices - 1) ** diceCount;
    for (let roll = rank * 10 + 1; roll <= (rank + 1) * 10; roll++) {
      counts[getCthulhu7thSuccessLevel(roll, target)] += ways;
      sum += roll * ways;
    }
  }
  return { counts, sum, total: 10 ** (diceCount + 1) };
};

export const calculateCthulhu7thRoll = (target: number, bonusPenaltyDice: number) => {
  const { counts, sum, total } = countSuccessLevels(target, bonusPenaltyDice);
  return {
    rows: cthulhu7thLabels.map((label, level) => ({ label, probability: counts[level] / total })),
    chance: (total - counts[0]) / total,
    mean: sum / total,
    range: { min: 1, max: 100 },
  };
};

export const calculateCthulhu7thOpposedRoll = (
  activeTarget: number,
  passiveTarget: number,
  activeBonusPenaltyDice: number,
  passiveBonusPenaltyDice: number,
) => {
  const active = countSuccessLevels(activeTarget, activeBonusPenaltyDice);
  const passive = countSuccessLevels(passiveTarget, passiveBonusPenaltyDice);
  const total = active.total * passive.total;
  let win = 0;
  let draw = 0;
  let lose = 0;

  for (const [activeLevel, activeCount] of active.counts.entries()) {
    for (const [passiveLevel, passiveCount] of passive.counts.entries()) {
      const ways = activeCount * passiveCount;
      // 同じ成功度なら技能値を比較する。双方失敗なら技能値によらず引き分け。
      const difference =
        activeLevel === passiveLevel && activeLevel > 0 ? activeTarget - passiveTarget : activeLevel - passiveLevel;
      if (difference > 0) win += ways;
      else if (difference < 0) lose += ways;
      else draw += ways;
    }
  }

  return {
    rows: [
      { label: '能動側の勝利', probability: win / total },
      { label: '引き分け', probability: draw / total },
      { label: '受動側の勝利', probability: lose / total },
    ],
    chance: win / total,
  };
};
