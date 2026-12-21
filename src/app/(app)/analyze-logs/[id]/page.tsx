import { storagePaths } from '@/shared/lib/firebase/storage/paths';
import { storageObjectUrl } from '@/shared/lib/firebase/storage/publicUrl';
import { type MetadataGenerator, metadataHelper, viewportGenerator } from '@/shared/lib/metadataGenerator';

import AnalyzeLogDetailPageClient from './_components/AnalyzeLogDetailPageClient';

const getAnalysisOgpUrl = async (analysisId: string) => {
  const url = storageObjectUrl(storagePaths.getAnalysisOgImagePath(analysisId));

  try {
    // 未生成・非公開のときは既定の画像を使う。本文の表示を長時間待たせない。
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(3000) });
    await response.body?.cancel();
    if (!response.ok) return undefined;
    return `${url}?alt=media`;
  } catch (error) {
    console.error(error);
    return undefined;
  }
};

export const generateMetadata: MetadataGenerator = async (props) => {
  const params = await props.params;
  const analysisId = typeof params.id === 'string' ? params.id : '';

  const title = 'ログ解析';
  const description = 'ココフォリアのログから、キャラクターごとの出目の平均・成功率・グラフを確認できます。';
  const ogp = analysisId ? await getAnalysisOgpUrl(analysisId) : undefined;

  return metadataHelper({
    title,
    description,
    path: `/analyze-logs/${analysisId}`,
    ogp,
  });
};

export const viewport = viewportGenerator();

export default AnalyzeLogDetailPageClient;
