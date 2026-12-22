import { IconTimeline } from '@tabler/icons-react';
import type { NextPage } from 'next';

import { AnalyzeLogsErrorAlert } from '@/features/log-analysis/AnalyzeLogsErrorAlert';
import { CharacterSelect } from '@/features/log-analysis/CharacterSelect';
import { DeferredAnalysisSections } from '@/features/log-analysis/DeferredAnalysisSections';
import { GameSystemSelect } from '@/features/log-analysis/GameSystemSelect';
import { LogAnalysisGuide } from '@/features/log-analysis/LogAnalysisGuide';
import { LogTabSelect } from '@/features/log-analysis/LogTabSelect';
import { decodeOgImageId } from '@/features/log-analysis/og';
import { UploadLogFileButton } from '@/features/log-analysis/UploadLogFileButton';
import { PageDescriptionContainer, PageDescriptionText } from '@/shared/components/elements/PageDescription';
import { PageTitle } from '@/shared/components/elements/PageTitle';
import { clientEnv } from '@/shared/lib/env';
import { storageObjectUrl } from '@/shared/lib/firebase/publicUrl';
import { SHARED_IMAGE_SCOPES, storagePaths } from '@/shared/lib/firebase/storage/paths';
import { type MetadataGenerator, metadataHelper, viewportGenerator } from '@/shared/lib/metadataGenerator';

const getOgImageUrl = (ogp: string | string[] | undefined) => {
  if (typeof ogp !== 'string') return undefined;

  const legacyPrefix = `https://firebasestorage.googleapis.com/v0/b/${clientEnv.firebaseStorageBucket}/o/`;
  if (ogp.startsWith(legacyPrefix) && ogp.length > legacyPrefix.length) return ogp;

  const decodedId = decodeOgImageId(ogp);
  if (decodedId !== null) {
    const path = storagePaths.getSharedImagePath(SHARED_IMAGE_SCOPES['analyze-logs'], decodedId);
    return `${storageObjectUrl(path)}?alt=media`;
  }

  return undefined;
};

export const generateMetadata: MetadataGenerator = async (props) => {
  const searchParams = await props.searchParams;
  const title = 'ココフォリアのログ解析・出目集計';
  const description = 'ココフォリアのログから、キャラクターごとの出目の平均・成功率・グラフを確認できます。';
  const ogp = getOgImageUrl(searchParams.ogp);

  const metadata = metadataHelper({
    title,
    description,
    path: '/analyze-logs',
    ogp,
  });

  return metadata;
};

export const viewport = viewportGenerator();

const AnalyzeLogsPage: NextPage = () => (
  <div className="space-y-12">
    <div>
      <PageTitle icon={IconTimeline}>ココフォリアのログ解析・出目集計</PageTitle>
      <PageDescriptionContainer>
        <PageDescriptionText>
          ココフォリアのログから、キャラクターごとの出目の平均・成功率・グラフを確認できます。
        </PageDescriptionText>
        <LogAnalysisGuide />
      </PageDescriptionContainer>
    </div>

    <div className="space-y-4 @container">
      <UploadLogFileButton />
      <LogTabSelect />
      <div className="grid grid-cols-2 gap-4 @max-md:grid-cols-1">
        <GameSystemSelect />
        <CharacterSelect />
      </div>
    </div>

    <div>
      <AnalyzeLogsErrorAlert />
    </div>

    <DeferredAnalysisSections />
  </div>
);

export default AnalyzeLogsPage;
