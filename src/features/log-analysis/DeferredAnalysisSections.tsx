'use client';

import { IconChevronsRight } from '@tabler/icons-react';

import { loadOnDemand } from '@/shared/components/elements/loadOnDemand';

import { DiceLogListView } from './ui/DiceLogListView';
import { useCharacterLogAnalysis, useLogAnalysisSystem, useShowAnalysisSavePanel } from './ui/hooks/useLogAnalysis';
import { LogAnalysisRankingChartView } from './ui/LogAnalysisRankingChartView';
import { LogAnalysisStatsView } from './ui/LogAnalysisStatsView';

const DeferredLogAnalysisCharts = loadOnDemand(
  'グラフ',
  () => import('./ui/LogAnalysisChartsView').then((mod) => mod.LogAnalysisChartsView),
  { loading: <div className="h-75" /> },
);

const DeferredAnalysisSavePanel = loadOnDemand('保存欄', () =>
  import('./ui/AnalysisSavePanel').then((mod) => mod.AnalysisSavePanel),
);
const DeferredDiceLogSummary = loadOnDemand('技能サマリー', () =>
  import('./ui/DiceLogSummary').then((mod) => mod.DiceLogSummaryView),
);
const DeferredLogAnalysisShareButton = loadOnDemand('シェア機能', () =>
  import('./ui/LogAnalysisShareButton').then((mod) => mod.LogAnalysisShareButton),
);

export const DeferredAnalysisSections = () => {
  const { system } = useLogAnalysisSystem();
  const result = useCharacterLogAnalysis();
  if (!useShowAnalysisSavePanel()) return null;

  return (
    <div className="space-y-4">
      {result && (
        <>
          <div className="grid place-content-center">
            <IconChevronsRight className="rotate-90" size="64" />
          </div>
          <div className="grid grid-cols-2">
            <LogAnalysisStatsView result={result} />
            <LogAnalysisRankingChartView score={result.summary.deviationScore} />
          </div>
          <DeferredLogAnalysisShareButton result={result} />
        </>
      )}
      <DeferredAnalysisSavePanel />
      {result && system && (
        <div className="space-y-12">
          <DeferredLogAnalysisCharts system={system} records={result.results} />
          <DeferredDiceLogSummary results={result.results} />
          <DiceLogListView results={result.results} />
        </div>
      )}
    </div>
  );
};
