'use client';

import {
  IconCheck,
  IconChevronRight,
  IconList,
  IconLoader2,
  IconLock,
  IconLockOpen,
  IconSparkles,
} from '@tabler/icons-react';
import { Timestamp } from 'firebase/firestore';
import { useRouter } from 'next/navigation';
import type { FC, MouseEventHandler } from 'react';
import { startTransition, useActionState, useState } from 'react';

import { ContainerSection } from '@/app/(app)/_components/ContainerSection';
import { useMeStore } from '@/features/account/firebase/accountStore';
import { type SaveAnalysisPayload, useSaveAnalysis } from '@/features/log-analysis/firebase/mutations';
import type { AnalysisVisibilityLevel } from '@/features/log-analysis/firebase/schema';
import { SAVE_ANALYSIS_LIMIT_FREE } from '@/features/log-analysis/model';
import { toPublicUser } from '@/features/user/firebase/schema';
import { CustomLink } from '@/shared/components/elements/CustomLink';
import { GoogleSignInAgreement } from '@/shared/components/elements/GoogleSignInAgreement';
import { GoogleSignInButton } from '@/shared/components/elements/GoogleSignInButton';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import { toast } from '@/shared/components/ui/use-toast';
import { useFirebaseAuth } from '@/shared/lib/firebase/useFirebaseAuth';
import { sendGoogleAnalyticsEvent } from '@/shared/lib/googleAnalytics';
import { captureClientException } from '@/shared/lib/sentryClient';

import { generateAnalysisOgImage } from './generateAnalysisOgImage';
import { useLogAnalysis, useLogFiles } from './hooks/useLogAnalysis';
import { RecordVisibilityField } from './RecordVisibilityField';

// ココフォリアのログは「ルーム名[タブ名].html」の形で出力されるため、ルーム名を保存タイトルの初期値にする。
export const titleFromLogFileName = (name: string) =>
  name
    .replace(/\.[^.]+$/, '')
    .replace(/\[[^\]]*\]$/, '')
    .trim();

const saveBenefits = [
  'あとからいつでも見返せる',
  'URLで仲間に共有できる',
  `無料で${SAVE_ANALYSIS_LIMIT_FREE}件まで保存できる`,
];

const formatDate = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const AnalysisSavePanel: FC = () => {
  const { logFiles, sessionId } = useLogFiles();
  const ownerUid = useFirebaseAuth().authUser?.uid;
  const firstFile = logFiles[0].name;
  // 追加時は入力を保ち、別の卓や所有者にタイトルや公開範囲を引き継がない。
  return <AnalysisSaveForm key={JSON.stringify([sessionId, ownerUid])} ownerUid={ownerUid} firstFile={firstFile} />;
};

const AnalysisSaveForm: FC<{ firstFile: string; ownerUid?: string }> = ({ firstFile, ownerUid }) => {
  const visibilityOptions: Array<{ value: AnalysisVisibilityLevel; label: string; icon: typeof IconLock }> = [
    { value: 'private', label: '非公開', icon: IconLock },
    { value: 'unlisted', label: '限定公開', icon: IconSparkles },
    { value: 'public', label: '公開', icon: IconLockOpen },
  ];

  const router = useRouter();
  const { system, result } = useLogAnalysis();
  const saveAnalysis = useSaveAnalysis(generateAnalysisOgImage);
  const { me } = useMeStore();

  const [visibility, setVisibility] = useState<AnalysisVisibilityLevel>('private');
  const [editedTitle, setEditedTitle] = useState<string | null>(null);
  const title = editedTitle ?? titleFromLogFileName(firstFile);
  const [showRecordDetails, setShowRecordDetails] = useState(true);
  const [sessionDate, setSessionDate] = useState(() => formatDate(new Date()));

  const isPro = me?.plan === 'pro';
  // 上限は Rules と同じく users の保存件数で判定する。解析の一覧は読み込み中や取得失敗のとき 0 件に見える。
  const savedCount = me?.analysisCount ?? 0;
  const limitReached = !isPro && savedCount >= SAVE_ANALYSIS_LIMIT_FREE;
  const sessionDateValue = new Date(sessionDate);

  // 保存中も、成功して遷移を待つ間も、同じ解析を二重に送れない。
  const [saved, submit, pending] = useActionState(
    async (_saved: boolean, { button, payload }: { button: HTMLButtonElement; payload: SaveAnalysisPayload }) => {
      try {
        const analysisId = await saveAnalysis(payload);
        sendGoogleAnalyticsEvent('save_analysis', {
          visibility: payload.visibilityLevel,
          show_record_details: payload.showRecordDetails,
          plan: payload.owner.plan,
        });
        // 別の卓を開いたり画面を離れたりした後で、前の保存先へ移動しない。
        if (button.isConnected) router.push(`/analyze-logs/${analysisId}`);
        return true;
      } catch (err) {
        console.error(err);
        captureClientException(err);
        if (button.isConnected) {
          toast({
            title: '保存に失敗しました',
            description: '保存中にエラーが発生しました。時間をおいて再度お試しください。',
            variant: 'destructive',
          });
        }
        return false;
      }
    },
    false,
  );
  const saving = pending || saved;
  const canSave =
    ownerUid !== undefined &&
    me?.id === ownerUid &&
    result?.type === 'success' &&
    system !== null &&
    !limitReached &&
    !saving &&
    !Number.isNaN(sessionDateValue.getTime()) &&
    title.trim() !== '';

  const handleSave: MouseEventHandler<HTMLButtonElement> | undefined = canSave
    ? ({ currentTarget: button }) => {
        const payload: SaveAnalysisPayload = {
          title: title.trim(),
          ownerUid,
          owner: toPublicUser(me),
          systemId: system,
          showRecordDetails,
          characterResults: result.results,
          visibilityLevel: visibility,
          sessionDate: Timestamp.fromDate(sessionDateValue),
        };

        startTransition(() => submit({ button, payload }));
      }
    : undefined;

  return (
    <ContainerSection label="保存と公開" className="space-y-4">
      {!ownerUid ? (
        <div className="flex flex-col items-center justify-center py-8 space-y-4">
          <div className="space-y-3">
            <p className="text-center font-semibold">ログインすると解析結果を保存できます</p>
            <ul className="space-y-1 text-sm text-slate-600">
              {saveBenefits.map((benefit) => (
                <li key={benefit} className="flex items-center gap-2">
                  <IconCheck className="size-4 text-slate-500" aria-hidden />
                  {benefit}
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-col gap-2 items-center">
            <GoogleSignInButton size="md" />
            <GoogleSignInAgreement />
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="grid gap-3 lg:grid-cols-[1fr_200px_150px]">
            <div className="space-y-1">
              <label htmlFor="analysis-title" className="block text-xs font-semibold text-slate-500">
                タイトル
              </label>
              <Input
                id="analysis-title"
                value={title}
                onChange={(event) => setEditedTitle(event.target.value)}
                placeholder="シナリオ名など"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="analysis-visibility" className="block text-xs font-semibold text-slate-500">
                公開範囲
              </label>
              <Select value={visibility} onValueChange={(value) => setVisibility(value as AnalysisVisibilityLevel)}>
                <SelectTrigger id="analysis-visibility">
                  <SelectValue placeholder="公開範囲" />
                </SelectTrigger>
                <SelectContent>
                  {visibilityOptions.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      <span className="inline-flex items-center gap-2">
                        <option.icon className="size-4" />
                        {option.label}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label htmlFor="analysis-date" className="block text-xs font-semibold text-slate-500">
                セッション日
              </label>
              <Input
                id="analysis-date"
                type="date"
                value={sessionDate}
                onChange={(event) => setSessionDate(event.target.value)}
              />
            </div>
          </div>

          <RecordVisibilityField checked={showRecordDetails} onChange={setShowRecordDetails} />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-500">
              {!isPro &&
                `フリープランでは最大${SAVE_ANALYSIS_LIMIT_FREE}件まで保存できます (現在${savedCount}件保存中)`}
            </div>
            <Button onClick={handleSave} disabled={!canSave}>
              {saving ? (
                <>
                  <IconLoader2 className="size-4 animate-spin" />
                  <span>保存中</span>
                </>
              ) : (
                '保存する'
              )}
            </Button>
          </div>

          <Button asChild variant="outline" className="w-full">
            <CustomLink href="/analyze-logs/list">
              <IconList className="size-4" />
              <span>保存した解析結果の一覧を見る</span>
              <IconChevronRight className="size-4" />
            </CustomLink>
          </Button>

          {limitReached && (
            <div className="rounded-md border border-blue-200 bg-blue-50/50 p-4 space-y-3 mt-4">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-blue-800">保存件数の上限に達しました</p>
                <p className="text-xs text-blue-800">PROプランにアップグレードすると無制限に保存できるようになります</p>
              </div>
              <Button
                asChild
                className="w-full border border-blue-400 bg-blue-100 text-blue-700 hover:border-blue-500 hover:bg-blue-200 hover:text-blue-800"
              >
                <CustomLink
                  href="/pricing"
                  onClick={() =>
                    sendGoogleAnalyticsEvent('select_promotion', {
                      promotion_id: 'pro',
                      creative_slot: 'analysis_save_limit',
                    })
                  }
                >
                  <IconSparkles className="size-4" />
                  <span>PROプランにアップグレード</span>
                  <IconChevronRight className="size-4" />
                </CustomLink>
              </Button>
            </div>
          )}
        </div>
      )}
    </ContainerSection>
  );
};
