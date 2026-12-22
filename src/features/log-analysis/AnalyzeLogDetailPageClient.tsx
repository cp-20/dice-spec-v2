'use client';

import { IconFileOff, IconLoader2 } from '@tabler/icons-react';
import { useAtomValue, useSetAtom } from 'jotai';
import { useParams } from 'next/navigation';
import { useMemo } from 'react';

import { canReadAnalysisRecords } from '@/features/log-analysis/firebase/privacy';
import { analysisAtomFamily } from '@/features/log-analysis/firebase/singleAnalysis';
import { ContainerSection } from '@/shared/components/elements/ContainerSection';
import { CustomLink } from '@/shared/components/elements/CustomLink';
import { buttonClass } from '@/shared/components/ui/button';
import { authUserAtom } from '@/shared/lib/firebase/useFirebaseAuth';

import { createCharacterSelection } from './ui/characterSelection';
import { CharacterSelectView } from './ui/CharacterSelectView';
import { AnalysisHeader } from './ui/detail/AnalysisHeader';
import { AnalysisRecordsView } from './ui/detail/AnalysisLogView';
import { CharacterStats } from './ui/detail/CharacterStats';

const AnalyzeLogDetailPageClient = () => {
  const id = useParams<{ id: string }>()?.id;
  const source = analysisAtomFamily(id);
  const { analysis, loading, error } = useAtomValue(source);
  const user = useAtomValue(authUserAtom);
  const selection = useMemo(() => createCharacterSelection((get) => get(source).analysis?.characterResults), [source]);
  const result = useAtomValue(selection.selectedResultAtom);
  const select = useSetAtom(selection.selectedCharacterIdAtom);

  if (loading) {
    return (
      <div className="space-y-8">
        <AnalysisHeader />
        <div className="flex items-center justify-center py-12">
          <IconLoader2 className="size-8 animate-spin text-slate-400" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <ContainerSection>
        <div className="py-12 text-center text-red-600">解析結果を読み込めませんでした</div>
      </ContainerSection>
    );
  }

  if (!analysis || !result) {
    return (
      <div className="space-y-8">
        <ContainerSection>
          <div className="flex flex-col items-center justify-center py-12 space-y-4">
            <IconFileOff className="size-12 text-slate-400" />
            <div className="text-center space-y-2">
              <p className="text-lg font-medium text-slate-700">この解析は見つかりませんでした</p>
              <p className="text-sm text-slate-500">指定された解析が存在しないか、削除された可能性があります</p>
            </div>
            <CustomLink href="/analyze-logs/list" className={buttonClass({ variant: 'outline' })}>
              解析一覧に戻る
            </CustomLink>
          </div>
        </ContainerSection>
      </div>
    );
  }

  const isOwner = user?.uid === analysis.ownerUid;
  return (
    <div className="space-y-8">
      <AnalysisHeader analysis={analysis} isOwner={isOwner} />
      <CharacterSelectView
        enabled
        characters={analysis.characterResults}
        characterId={result.id}
        setCharacterId={select}
      />
      <CharacterStats system={analysis.systemId} result={result} />
      <AnalysisRecordsView
        analysisId={analysis.id}
        characterId={result.id}
        canViewRecords={isOwner || canReadAnalysisRecords(analysis)}
      />
    </div>
  );
};

export default AnalyzeLogDetailPageClient;
