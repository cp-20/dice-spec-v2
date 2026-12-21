import type { FC } from 'react';

import type { DiceResultForCharacter } from '@/features/log-analysis/model';
import { Stats } from '@/shared/components/elements/Stats';

import { formatAnalysisStats } from './formatAnalysisStats';

interface LogAnalysisStatsViewProps {
  result: Pick<DiceResultForCharacter, 'summary'>;
}

export const LogAnalysisStatsView: FC<LogAnalysisStatsViewProps> = ({ result }) => {
  const stats = formatAnalysisStats(result.summary);
  return (
    <div className="@container">
      <div className="flex flex-col gap-4">
        <Stats label="平均" number={stats.average} />
        <Stats label="成功率" number={stats.successRate} unit="%" small={stats.evaluatedRollCountLabel} />
        <Stats label="ダイスを振った回数" number={stats.diceRollCount} unit="回" small={stats.diceCountLabel} />
      </div>
    </div>
  );
};
