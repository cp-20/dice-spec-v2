import { useAtomValue } from 'jotai';
import type { FC } from 'react';

import { usePublicAnalyses } from '@/features/log-analysis/firebase/publicAnalyses';
import { Button } from '@/shared/components/ui/button';

import { AnalysisCard } from './AnalysisCard';
import { selectedSystemAtom, sortOptionAtom } from './atoms';

export const PublicAnalysisList: FC = () => {
  const selectedSystem = useAtomValue(selectedSystemAtom);
  const sortOption = useAtomValue(sortOptionAtom);

  const { analyses, loading, hasMore, error, loadMore, retry } = usePublicAnalyses({
    systemId: selectedSystem,
    sortBy: sortOption,
    pageSize: 9,
  });

  if (!loading && !error && !hasMore && analyses.length === 0) {
    return <div className="text-slate-500 text-sm py-8 text-center">検索結果が見つかりませんでした</div>;
  }

  return (
    <div className="flex flex-col gap-2" aria-busy={loading}>
      {analyses.map((analysis) => (
        <AnalysisCard key={analysis.id} analysis={analysis} />
      ))}
      {error ? (
        <div className="flex flex-col items-center gap-3 py-8 text-center">
          <div className="text-red-600 text-sm" role="alert">
            解析結果を取得できませんでした
          </div>
          <Button onClick={retry} variant="outline" size="sm">
            再試行
          </Button>
        </div>
      ) : loading ? (
        <div className="text-slate-500 text-sm py-8 text-center">読み込み中...</div>
      ) : (
        hasMore && (
          <div className="py-8 text-center">
            <Button onClick={loadMore} variant="outline" size="sm">
              もっと見る
            </Button>
          </div>
        )
      )}
    </div>
  );
};
