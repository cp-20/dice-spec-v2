import { IconChevronDown, IconLoader } from '@tabler/icons-react';
import { useEffect, useState } from 'react';

import type { DiceResultForCharacter } from '@/features/log-analysis/model';
import { Button } from '@/shared/components/ui/button';
import { DialogContent } from '@/shared/components/ui/dialog';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/components/ui/popover';
import { observePromise } from '@/shared/lib/observePromise';
import { captureClientException } from '@/shared/lib/sentryClient';

import { generateAnalysisOgImage } from './generateAnalysisOgImage';
import { useShareAnalysisResultImage } from './hooks/useShareAnalysisResultImage';
import { useShareDestination } from './hooks/useShareDestination';
import type { ShareDestination } from './shareUrl';

type Preview = {
  result: DiceResultForCharacter;
  title: string;
  image: string | null;
};

const usePreview = (result: DiceResultForCharacter, title: string) => {
  const [preview, setPreview] = useState<Preview>();
  // oxlint-disable-next-line dice/no-effect -- 入力が止まった後に画像を生成し、入力変更や画面を閉じたときにタイマーと受信を止める。
  useEffect(() => {
    let stop: (() => void) | undefined;
    const timeout = window.setTimeout(() => {
      stop = observePromise(
        generateAnalysisOgImage(result, title),
        (image) => setPreview({ result, title, image }),
        (error) => {
          captureClientException(error);
          setPreview({ result, title, image: null });
        },
      );
    }, 300);
    return () => {
      window.clearTimeout(timeout);
      stop?.();
    };
  }, [result, title]);
  // 入力直後から再生成完了まで、前の画像で投稿できないようにする。
  return preview?.result === result && preview.title === title ? preview.image : undefined;
};

type Props = {
  result: DiceResultForCharacter;
  onClose: () => void;
};

export const AnalysisShareDialog = (props: Props) => (
  <DialogContent
    className="sm:max-w-2xl"
    title="解析結果をシェア"
    description="シェアすると、シナリオ名と集計結果を含む画像が公開されます。ログの原文は含まれません。"
  >
    <AnalysisShareForm {...props} />
  </DialogContent>
);

const AnalysisShareForm = ({ result, onClose }: Props) => {
  const [destination, setDestination] = useShareDestination();
  const otherDestination = destination === 'X' ? 'Bluesky' : 'X';
  const [scenarioName, setScenarioName] = useState('');
  const image = usePreview(result, scenarioName);
  const { isSharingImage, shareImage } = useShareAnalysisResultImage();
  const disabled = isSharingImage || !image;
  const share = (target: ShareDestination) =>
    disabled
      ? undefined
      : () => {
          setDestination(target);
          shareImage(target, result.summary, image, onClose);
        };

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Label htmlFor="scenario-name">シナリオ名 (任意)</Label>
        <Input
          id="scenario-name"
          value={scenarioName}
          onChange={(e) => setScenarioName(e.target.value)}
          disabled={isSharingImage}
        />
      </div>
      {image === undefined ? (
        <output className="grid place-content-center w-full aspect-1200/630 bg-slate-100 border-slate-200 border rounded">
          画像を生成中
        </output>
      ) : image === null ? (
        <p role="alert">画像を生成できませんでした。画面を開き直して再度お試しください。</p>
      ) : (
        // oxlint-disable-next-line nextjs/no-img-element -- ブラウザで生成したPNGを表示する
        <img
          src={image}
          alt="解析結果シェア画像のプレビュー"
          width={1200}
          height={630}
          className="w-full bg-slate-100 border-slate-200 border rounded"
        />
      )}
      <div className="flex">
        <Button className="flex-1 rounded-r-none" onClick={share(destination)} disabled={disabled}>
          {isSharingImage && <IconLoader className="animate-spin size-5" />}
          {destination}でシェア
        </Button>
        <Popover>
          <PopoverTrigger asChild>
            <Button
              className="min-h-11 min-w-11 rounded-l-none border-l border-primary-foreground/30 px-3"
              disabled={disabled}
              aria-label="ほかのシェア先"
            >
              <IconChevronDown className="size-4" aria-hidden="true" />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-56 p-1">
            <Button
              variant="ghost"
              className="w-full justify-start"
              disabled={disabled}
              onClick={share(otherDestination)}
            >
              {otherDestination}でシェア
            </Button>
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
};
