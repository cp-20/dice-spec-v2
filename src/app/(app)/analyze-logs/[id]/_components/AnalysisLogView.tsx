import { IconLoader2 } from '@tabler/icons-react';
import { useAtom } from 'jotai';

import { ContainerSection } from '@/app/(app)/_components/ContainerSection';
import { DiceLogListView } from '@/app/(app)/analyze-logs/_components/DiceLogListView';
import { DiceLogSummaryView } from '@/app/(app)/analyze-logs/_components/DiceLogSummary';
import { analysisRecordsAtomFamily } from '@/features/log-analysis/firebase/analysisRecordsStore';
import { Button } from '@/shared/components/ui/button';

type Selection = { analysisId: string; characterId: string };

export const AnalysisRecordsView = ({ canViewRecords, ...selection }: Selection & { canViewRecords: boolean }) => {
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

  return <AnalysisRecordsViewMain {...selection} />;
};

const AnalysisRecordsViewMain = ({ analysisId, characterId }: Selection) => {
  const [{ records: file, loading }, retry] = useAtom(analysisRecordsAtomFamily(analysisId));

  if (loading) {
    return (
      <output className="flex justify-center py-8">
        <span className="sr-only">ダイスログを読み込み中</span>
        <IconLoader2 className="size-6 animate-spin text-slate-400" aria-hidden="true" />
      </output>
    );
  }

  const records = file?.characterRecords.find((entry) => entry.characterId === characterId)?.records;
  if (!records) {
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
