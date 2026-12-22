import type { DiceResultSummary } from '@/features/log-analysis/model';
import { round } from '@/shared/lib/round';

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
