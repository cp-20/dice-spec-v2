import type { DiceResultSummary } from '@/features/log-analysis/model';
import { round } from '@/shared/lib/round';

// 評価回数の記録がない既存データは保存済みの成功率を使う。評価対象が0件のときだけ成功率を省く。
export function formatAnalysisStats(summary: DiceResultSummary) {
  const { evaluatedRollCount, diceRollCount, diceCount } = summary;
  return {
    average: round(summary.average, 2),
    successRate: evaluatedRollCount === 0 ? undefined : round(summary.successRate, 2),
    evaluatedRollCountLabel:
      evaluatedRollCount && evaluatedRollCount !== diceRollCount ? `${evaluatedRollCount}回を評価` : undefined,
    diceRollCount,
    diceCountLabel: diceCount !== diceRollCount ? `${diceCount}個` : undefined,
  };
}
