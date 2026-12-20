import type { DiceResultSummary, MessageParserResult, SystemStats } from '@/features/log-analysis/model';

export type { DiceResultSummary } from '@/features/log-analysis/model';

export const summarizeResults = (results: MessageParserResult[], stats: SystemStats): DiceResultSummary => {
  const diceRollCount = results.length;
  let diceCount = 0;
  let total = 0;
  let successCount = 0;
  let evaluatedCount = 0;
  for (const { results: dice, evaluationStatus } of results) {
    for (const value of dice) total += value;
    diceCount += dice.length;
    if (evaluationStatus === 'success') successCount++;
    if (evaluationStatus !== 'other') evaluatedCount++;
  }
  const successRate = evaluatedCount === 0 ? 0 : (successCount / evaluatedCount) * 100;
  const average = total / diceCount;
  const SD = Math.sqrt(stats.variance / diceCount);
  const deviationScore = ((stats.better === 'low' ? -1 : 1) * (average - stats.average) * 10) / SD + 50;

  return { successRate, evaluatedRollCount: evaluatedCount, average, diceRollCount, diceCount, deviationScore };
};
