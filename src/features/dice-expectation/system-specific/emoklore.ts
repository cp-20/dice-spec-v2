import { clamp } from './utils';

const labels = ['ファンブル', '失敗', '成功', 'ダブル', 'トリプル', 'ミラクル', 'カタストロフ'];

export const calculateEmokloreSuccessDistribution = (dice: number, target: number) => {
  const diceCount = Math.trunc(dice);
  // 10は常に-1、1は常に+2。残りの8面は目標値以下なら+1、それ以外は0。
  const normalSuccess = clamp(Math.trunc(target), 1, 9) - 1;
  const faces = [1, 8 - normalSuccess, normalSuccess, 1];
  let counts = [1];
  for (let die = 0; die < diceCount; die++) {
    // 先頭がその時点での最小成功数。ダイス1個につき最小が1下がり、最大が2上がる。
    const next = Array<number>(counts.length + 3).fill(0);
    for (let i = 0; i < counts.length; i++) {
      for (let j = 0; j < faces.length; j++) {
        next[i + j] += counts[i] * faces[j];
      }
    }
    counts = next;
  }

  const levels = Array<number>(labels.length).fill(0);
  for (let i = 0; i < counts.length; i++) {
    const score = i - diceCount;
    levels[clamp(score + 1, 0, levels.length - 1)] += counts[i];
  }
  const total = 10 ** diceCount;
  return {
    rows: labels.map((label, level) => ({ label, probability: levels[level] / total })),
    chance: levels.slice(2).reduce((sum, count) => sum + count, 0) / total,
    mean: (diceCount * (normalSuccess + 1)) / 10,
    range: { min: -diceCount, max: 2 * diceCount },
  };
};
