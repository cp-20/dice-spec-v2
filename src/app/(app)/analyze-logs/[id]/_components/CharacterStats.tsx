import { LogAnalysisChartsView } from '@/app/(app)/analyze-logs/_components/LogAnalysisChartsView';
import { LogAnalysisRankingChartView } from '@/app/(app)/analyze-logs/_components/LogAnalysisRankingChartView';
import type { AnalysisDocument } from '@/features/log-analysis/firebase/schema';

import { LogAnalysisStatsView } from '../../_components/LogAnalysisStatsView';

type Props = {
  system: AnalysisDocument['systemId'];
  result: AnalysisDocument['characterResults'][number];
};

export const CharacterStats = ({ system, result }: Props) => {
  return (
    <div className="space-y-4 @container">
      <div className="grid grid-cols-2 gap-4 @max-md:grid-cols-1">
        <LogAnalysisStatsView result={result} />
        <LogAnalysisRankingChartView score={result.summary.deviationScore} />
      </div>
      <LogAnalysisChartsView system={system} records={result.summaryRecords} />
    </div>
  );
};
