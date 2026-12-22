'use client';

import { IconLoader2, IconLock, IconLockOpen, IconSparkles } from '@tabler/icons-react';
import { Timestamp } from 'firebase/firestore';
import { type ReactElement, startTransition, useActionState, useState } from 'react';
import * as v from 'valibot';

import { type UpdateAnalysisPayload, useUpdateAnalysis } from '@/features/log-analysis/firebase/mutations';
import type { AnalysisFileIssue } from '@/features/log-analysis/firebase/privacy';
import {
  type AnalysisDocument,
  type AnalysisVisibilityLevel,
  analysisVisibilityLevelSchema,
} from '@/features/log-analysis/firebase/schema';
import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogTrigger } from '@/shared/components/ui/dialog';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import { toast } from '@/shared/components/ui/use-toast';
import { getFirebaseAuth } from '@/shared/lib/firebase/auth';
import { sendGoogleAnalyticsEvent } from '@/shared/lib/googleAnalytics';
import { captureClientException } from '@/shared/lib/sentryClient';

import { generateAnalysisOgImage } from '../../_components/generateAnalysisOgImage';
import { RecordVisibilityField } from '../../_components/RecordVisibilityField';

interface VisibilityOption {
  value: AnalysisVisibilityLevel;
  label: string;
  icon: typeof IconLock;
}

const visibilityOptions: VisibilityOption[] = [
  { value: 'private', label: '非公開 (自分のみ)', icon: IconLock },
  { value: 'unlisted', label: '限定公開 (リンクを知っている人のみ)', icon: IconSparkles },
  { value: 'public', label: '公開 (一覧に表示)', icon: IconLockOpen },
];

type EditDraft = Partial<
  Pick<AnalysisDocument, 'title' | 'visibilityLevel' | 'showRecordDetails'> & { sessionDate: string }
>;

export const useEditAnalysisDialog = (analysis: AnalysisDocument) => {
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState<EditDraft>({});
  const updateAnalysis = useUpdateAnalysis(generateAnalysisOgImage);

  // 変更していない欄は常に最新の文書に従い、保存時も上書きしない。
  const title = draft.title ?? analysis.title;
  const visibility = draft.visibilityLevel ?? analysis.visibilityLevel;
  const showRecordDetails = draft.showRecordDetails ?? analysis.showRecordDetails;
  const analysisSessionDate = analysis.sessionDate.toDate().toISOString().split('T')[0];
  const sessionDate = draft.sessionDate ?? analysisSessionDate;
  const sessionDateValue = new Date(sessionDate);
  const validDate = !Number.isNaN(sessionDateValue.getTime());
  const changes: UpdateAnalysisPayload = {};
  if (title.trim() !== analysis.title) changes.title = title.trim();
  if (visibility !== analysis.visibilityLevel) changes.visibilityLevel = visibility;
  if (showRecordDetails !== analysis.showRecordDetails) changes.showRecordDetails = showRecordDetails;
  if (validDate && sessionDate !== analysisSessionDate) changes.sessionDate = Timestamp.fromDate(sessionDateValue);
  const isDirty = Object.keys(changes).length > 0 || !validDate;

  // 通知はダイアログと違ってログアウト後の画面にも残る。
  const notifyOwner = (notice: Parameters<typeof toast>[0]) => {
    if (getFirebaseAuth().currentUser?.uid === analysis.ownerUid) toast(notice);
  };

  const [issues, submit, updating] = useActionState(async (previous: AnalysisFileIssue[], retryFiles: boolean) => {
    try {
      const problems = await updateAnalysis(analysis.id, retryFiles ? 'retryFiles' : changes, previous);
      if (!retryFiles) {
        startTransition(() => setDraft({}));
        sendGoogleAnalyticsEvent('update_analysis', { visibility });
      }
      if (!problems.length) {
        if (retryFiles && isDirty) {
          notifyOwner({ title: '保存済みの設定をファイルに反映しました' });
        } else {
          startTransition(() => setIsOpen(false));
        }
      }
      return problems;
    } catch (error) {
      console.error(error);
      captureClientException(error);
      notifyOwner({
        title: retryFiles ? '保存済みの設定を取得できませんでした' : '解析結果を更新できませんでした',
        variant: 'destructive',
      });
      return previous;
    }
  }, []);
  const canSave = isDirty && validDate && title.trim().length > 0 && !updating;
  const save = (retryFiles: boolean) => startTransition(() => submit(retryFiles));

  const changeOpen = (open: boolean) => {
    if (open) setDraft({});
    setIsOpen(open);
  };

  const close = () => setIsOpen(false);

  const retry = (
    <Button type="button" variant="outline" disabled={updating} onClick={() => save(true)}>
      ファイルへの反映を再試行
    </Button>
  );

  const render = (trigger: ReactElement) => (
    <Dialog open={isOpen} onOpenChange={changeOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent title="解析結果を編集" description="タイトルと公開設定を変更できます">
        <fieldset disabled={updating} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="edit-title">タイトル</Label>
            <Input
              id="edit-title"
              value={title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              placeholder="タイトルを入力"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="edit-visibility">公開設定</Label>
            <Select
              value={visibility}
              onValueChange={(value) =>
                setDraft({ ...draft, visibilityLevel: v.parse(analysisVisibilityLevelSchema, value) })
              }
            >
              <SelectTrigger id="edit-visibility">
                <SelectValue />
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
          <div className="space-y-2">
            <Label htmlFor="edit-sessionDate">セッション日</Label>
            <Input
              id="edit-sessionDate"
              type="date"
              value={sessionDate}
              onChange={(e) => setDraft({ ...draft, sessionDate: e.target.value })}
            />
          </div>
          <RecordVisibilityField
            checked={showRecordDetails}
            onChange={(value) => setDraft({ ...draft, showRecordDetails: value })}
          />
        </fieldset>
        {issues.length > 0 ? (
          <div className="space-y-2 text-sm">
            <div role="alert">
              <p>解析結果の設定は保存済みです。</p>
              {issues.includes('records') && <p>原文に公開設定を反映できませんでした。</p>}
              {issues.includes('missingRecords') && <p>原文ファイルが見つかりません。</p>}
              {issues.includes('image') && <p>共有画像を更新できませんでした。</p>}
              {issues.some((issue) => issue !== 'missingRecords') && (
                <p>ファイルのURLから、変更前の公開範囲で閲覧できる場合があります。</p>
              )}
            </div>
            {retry}
          </div>
        ) : (
          <details className="text-sm">
            <summary className="cursor-pointer">保存した公開設定がファイルに反映されない場合</summary>
            <p className="my-2">保存済みの設定で原文の公開範囲と共有画像を更新します。編集中の変更は保存しません。</p>
            {retry}
          </details>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={close} disabled={updating}>
            キャンセル
          </Button>
          <Button onClick={() => save(false)} disabled={!canSave}>
            {updating ? (
              <>
                <IconLoader2 className="size-4 animate-spin" />
                <span>保存中</span>
              </>
            ) : (
              <>保存</>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  return { render, updating };
};
