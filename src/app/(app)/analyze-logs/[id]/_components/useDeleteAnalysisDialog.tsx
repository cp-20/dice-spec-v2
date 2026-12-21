'use client';

import { IconLoader2 } from '@tabler/icons-react';
import { useRouter } from 'next/navigation';
import { type ReactElement, useState, useTransition } from 'react';

import { useDeleteAnalysis } from '@/features/log-analysis/firebase/mutations';
import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogTrigger } from '@/shared/components/ui/dialog';
import { toast } from '@/shared/components/ui/use-toast';
import { getFirebaseAuth } from '@/shared/lib/firebase/auth';
import { sendGoogleAnalyticsEvent } from '@/shared/lib/googleAnalytics';
import { captureClientException } from '@/shared/lib/sentryClient';

export const useDeleteAnalysisDialog = (analysisId: string) => {
  const [isOpen, setIsOpen] = useState(false);
  const [deleting, startDelete] = useTransition();
  const deleteAnalysis = useDeleteAnalysis();
  const router = useRouter();

  const handleDelete = () =>
    startDelete(async () => {
      const page = window.location.pathname;
      const auth = getFirebaseAuth();
      const owner = auth.currentUser?.uid;
      try {
        const { mayRemainPublic } = await deleteAnalysis(analysisId);
        sendGoogleAnalyticsEvent('delete_analysis');
        if (auth.currentUser?.uid !== owner) return;
        if (mayRemainPublic) {
          toast({
            title: '解析結果は削除しましたが、一部のファイルが残っています',
            description: 'ファイルのURLから引き続き閲覧できる場合があります。',
            variant: 'destructive',
          });
        }
        // 削除が画面に反映されるとボタン自体は消えるので、操作開始時のページと照合する。
        if (window.location.pathname === page) router.push('/analyze-logs/list');
      } catch (error) {
        setIsOpen(false);
        console.error(error);
        captureClientException(error);
        if (auth.currentUser?.uid !== owner) return;
        toast({
          title: '解析結果を削除できませんでした',
          description: '公開設定を確認し、もう一度削除してください。',
          variant: 'destructive',
        });
      }
    });

  const close = () => setIsOpen(false);

  const render = (trigger: ReactElement) => (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent
        title="解析結果を削除"
        description="先に解析結果を非公開にします。削除後は元に戻せません。削除しますか？"
      >
        <DialogFooter>
          <Button variant="outline" onClick={close} disabled={deleting}>
            キャンセル
          </Button>
          <Button variant="destructive" onClick={handleDelete} disabled={deleting}>
            {deleting ? (
              <>
                <IconLoader2 className="size-4 animate-spin" />
                <span>削除中</span>
              </>
            ) : (
              <>削除</>
            )}{' '}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  return { render, deleting };
};
