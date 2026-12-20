import { useAtom, useAtomValue } from 'jotai';
import { LoaderCircle } from 'lucide-react';
import type { FC } from 'react';

import { ContainerSection } from '@/app/(app)/_components/ContainerSection';
import { DiceLogListView } from '@/app/(app)/analyze-logs/_components/DiceLogListView';
import { DiceLogSummaryView } from '@/app/(app)/analyze-logs/_components/DiceLogSummary';
import { Button } from '@/shared/components/ui/button';

import { canViewRecordsAtom, currentAnalysisRecordsAtom, currentAnalysisRecordsStateAtom } from './atoms';

export const AnalysisRecordsView: FC = () => {
  const canViewRecords = useAtomValue(canViewRecordsAtom);

  if (!canViewRecords) {
    return (
      <div className="space-y-4">
        <ContainerSection label="技能サマリー">
          <div className="text-sm text-slate-500">非公開になっています</div>
        </ContainerSection>

        <ContainerSection label="ダイスログ">
          <div className="text-sm text-slate-500">非公開になっています</div>
        </ContainerSection>
      </div>
    );
  }

  return <AnalysisRecordsViewMain />;
};

const AnalysisRecordsViewMain: FC = () => {
  const records = useAtomValue(currentAnalysisRecordsAtom);
  const [{ loading, error }, retry] = useAtom(currentAnalysisRecordsStateAtom);

  if (loading) {
    return (
      <output className="flex justify-center py-8">
        <span className="sr-only">ダイスログを読み込み中</span>
        <LoaderCircle className="size-6 animate-spin text-slate-400" />
      </output>
    );
  }

  if (error || records === null) {
    return (
      <div className="flex flex-col items-center gap-3 py-8 text-center">
        <div className="text-sm text-red-600" role="alert">
          ダイスログを読み込めませんでした
        </div>
        <Button onClick={retry} variant="outline" size="sm">
          再試行
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <DiceLogSummaryView results={records} />
      <DiceLogListView results={records} />
    </div>
  );
};
