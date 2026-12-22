import { useAtomValue } from 'jotai';
import type { FC } from 'react';

import { myAnalysesStateAtom } from '@/features/log-analysis/firebase/userAnalyses';

import { AnalysisCard } from './AnalysisCard';
import { ALL_SYSTEM_ID, filteredAndSortedMyAnalysesAtom, selectedSystemAtom } from './atoms';

export const MyAnalysisList: FC = () => {
  const selectedSystem = useAtomValue(selectedSystemAtom);
  const analyses = useAtomValue(filteredAndSortedMyAnalysesAtom);
  const { loading, error } = useAtomValue(myAnalysesStateAtom);

  if (loading) {
    return <div className="text-slate-500 text-sm py-8 text-center">読み込み中...</div>;
  }

  if (error && analyses.length === 0)
    return (
      <div role="alert" className="text-red-600 text-sm py-8 text-center">
        解析結果を読み込めませんでした
      </div>
    );

  if (analyses.length === 0) {
    return (
      <div className="text-slate-500 text-sm py-8 text-center">
        {selectedSystem !== ALL_SYSTEM_ID ? '検索結果が見つかりませんでした' : '解析結果がありません'}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {error && (
        <div role="alert" className="text-red-600 text-sm">
          一部の解析結果を読み込めませんでした
        </div>
      )}
      {analyses.map(({ analysis, deviationScore }) => (
        <AnalysisCard key={analysis.id} analysis={analysis} deviationScore={deviationScore} />
      ))}
    </div>
  );
};
