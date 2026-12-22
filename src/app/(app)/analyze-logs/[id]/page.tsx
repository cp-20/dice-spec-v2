import * as v from 'valibot';

import { FIREBASE_COLLECTIONS } from '@/shared/lib/firebase/collections';
import { firestoreDocumentUrl, storageObjectUrl } from '@/shared/lib/firebase/publicUrl';
import { storagePaths } from '@/shared/lib/firebase/storage/paths';
import { type MetadataGenerator, metadataHelper, viewportGenerator } from '@/shared/lib/metadataGenerator';

import AnalyzeLogDetailPageClient from './_components/AnalyzeLogDetailPageClient';

const analysisSchema = v.object({ fields: v.object({ ownerUid: v.object({ stringValue: v.string() }) }) });

const getAnalysisOgpUrl = async (analysisId: string) => {
  try {
    // 未生成・非公開のときは既定の画像を使う。本文の表示を長時間待たせない。
    const options = { cache: 'no-store', signal: AbortSignal.timeout(3000) } as const;
    // 公開・限定公開の解析だけを匿名で読み、画像の所有者を解析本体から決める。
    const document = firestoreDocumentUrl(`${FIREBASE_COLLECTIONS.analyses}/${encodeURIComponent(analysisId)}`);
    const analysis = await fetch(`${document}?mask.fieldPaths=ownerUid`, options);
    if (!analysis.ok) {
      await analysis.body?.cancel();
      return undefined;
    }
    const { fields } = v.parse(analysisSchema, await analysis.json());

    const url = storageObjectUrl(storagePaths.getAnalysisOgImagePath(fields.ownerUid.stringValue, analysisId));
    const response = await fetch(url, options);
    await response.body?.cancel();
    return response.ok ? `${url}?alt=media` : undefined;
  } catch (error) {
    // oxlint-disable-next-line no-console -- 既定の画像で代替できる一時的な失敗なので、Workersのログにだけ残す。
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
