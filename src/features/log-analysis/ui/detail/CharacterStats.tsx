import type { AnalysisDocument } from '@/features/log-analysis/firebase/schema';
import { LogAnalysisChartsView } from '@/features/log-analysis/ui/LogAnalysisChartsView';
import { LogAnalysisRankingChartView } from '@/features/log-analysis/ui/LogAnalysisRankingChartView';
import { LogAnalysisStatsView } from '@/features/log-analysis/ui/LogAnalysisStatsView';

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
