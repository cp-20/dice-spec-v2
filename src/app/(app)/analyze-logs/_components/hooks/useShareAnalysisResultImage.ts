import { nanoid } from 'nanoid';
import { useCallback, useTransition } from 'react';

import type { DiceResultForCharacter } from '@/features/log-analysis/model';
import { toast } from '@/shared/components/ui/use-toast';
import { getFirebaseStorage } from '@/shared/lib/firebase/storage/client';
import { SHARED_IMAGE_SCOPES } from '@/shared/lib/firebase/storage/paths';
import { uploadSharedImageToStorage } from '@/shared/lib/firebase/storage/sharedImages';
import { sendGoogleAnalyticsEvent } from '@/shared/lib/googleAnalytics';
import { round } from '@/shared/lib/round';
import { captureClientException } from '@/shared/lib/sentryClient';

import { formatAnalysisStats } from '../formatAnalysisStats';
import { encodeOgImageId } from '../og';
import { getShareUrl, type ShareDestination } from '../shareUrl';

export const useShareAnalysisResultImage = () => {
  const [isSharingImage, startTransition] = useTransition();
  const storage = getFirebaseStorage();

  const shareImage = useCallback(
    (
      destination: ShareDestination,
      summary: DiceResultForCharacter['summary'],
      image: string,
      onCompleted: () => void,
    ) => {
      const { average, successRate, diceRollCount } = formatAnalysisStats(summary);
      const deviationScoreStr = round(summary.deviationScore, 2);
      const successRateStr = successRate === undefined ? '-' : `${successRate}%`;
      const text = `▼あなたのダイス結果を分析した結果▼

平均: ${average}
ダイス偏差値: ${deviationScoreStr}
成功率: ${successRateStr}
ダイスを振った回数: ${diceRollCount}回

#ダイススペック
`;

      startTransition(async () => {
        try {
          const imageId = nanoid(32);
          await uploadSharedImageToStorage(storage, SHARED_IMAGE_SCOPES['analyze-logs'], imageId, image);
          const url = `https://dicespec.app/analyze-logs?ogp=${encodeOgImageId(imageId)}`;
          sendGoogleAnalyticsEvent('shareImage', { destination });
          window.open(getShareUrl(destination, text, url), '_blank', 'noopener,noreferrer');

          onCompleted();
        } catch (err) {
          sendGoogleAnalyticsEvent('shareImageFailed');
          console.error(err);
          captureClientException(err);

          toast({
            title: '画像のシェアに失敗しました',
            description: '画像の生成またはアップロードに失敗しました。時間をおいて再度お試しください。',
            variant: 'destructive',
          });
        }
      });
    },
    [storage],
  );

  return { isSharingImage, shareImage };
};
