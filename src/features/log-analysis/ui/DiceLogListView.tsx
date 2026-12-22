'use client';

import { type FC, memo, useState, useTransition } from 'react';

import { ContainerSection } from '@/shared/components/elements/ContainerSection';
import { Button } from '@/shared/components/ui/button';
import { cn } from '@/shared/lib/shadcn-utils';

const PAGE_SIZE = 100;

interface LogResult {
  evaluationStatus: string;
  fullStr: string;
}

interface DiceLogListViewProps {
  results: LogResult[];
}

export const DiceLogListView: FC<DiceLogListViewProps> = ({ results }) => {
  // oxlint-disable-next-line dice/no-state-copy -- 同じ件数でも集計対象が変われば先頭に戻すため、配列の同一性を記録する。
  const [pagination, setPagination] = useState({ results, count: PAGE_SIZE });
  const [loadingMore, startTransition] = useTransition();
  if (pagination.results !== results) setPagination({ results, count: PAGE_SIZE });
  const visibleCount = pagination.count;

  return (
    <ContainerSection label="ダイスログ">
      {results.length > 0 ? (
        <div className="space-y-4">
          <div className="space-y-1">
            {results.slice(0, visibleCount).map((log, index) => (
              <DiceLog key={index} log={log} />
            ))}
          </div>
          {visibleCount < results.length && (
            <Button
              variant="outline"
              size="sm"
              disabled={loadingMore}
              onClick={() => startTransition(() => setPagination({ results, count: visibleCount + PAGE_SIZE }))}
            >
              もっと見る
            </Button>
          )}
        </div>
      ) : (
        <div className="text-sm text-slate-500">ログは保存されていません</div>
      )}
    </ContainerSection>
  );
};

const DiceLog = memo(function DiceLog({ log }: { log: LogResult }) {
  const color =
    log.evaluationStatus === 'success'
      ? 'text-blue-500'
      : log.evaluationStatus === 'failure'
        ? 'text-red-600'
        : 'text-slate-500';
  return <div className={cn('wrap-anywhere text-sm', color)}>{log.fullStr}</div>;
});
