'use client';

import { useId, useState, useTransition } from 'react';

import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Textarea } from '@/shared/components/ui/textarea';
import { toast } from '@/shared/components/ui/use-toast';
import { sendGoogleAnalyticsEvent } from '@/shared/lib/googleAnalytics';
import { captureClientException } from '@/shared/lib/sentryClient';
import { sendFeedback } from '@/shared/lib/webhook';

export const FeedbackForm = ({ hideHeader, onSubmitted }: { hideHeader?: boolean; onSubmitted?: () => void }) => {
  const id = useId();
  const [feedback, setFeedback] = useState('');
  const [sending, startSending] = useTransition();
  const disabled = sending || !feedback.trim();

  const feedbackSubmitHandler = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (disabled) return;
    const form = e.currentTarget;
    const name = new FormData(form).get('name') as string;
    startSending(async () => {
      try {
        await sendFeedback({
          name: name.trim(),
          feedback: feedback.trim(),
        });
        toast({
          title: 'フィードバックを送信しました！',
          description: 'フィードバックを送信していただきありがとうございます！',
          variant: 'default',
        });
        sendGoogleAnalyticsEvent('submit_feedback');
        // 送信中に閉じて開き直した別のダイアログを閉じない。
        if (form.isConnected) {
          form.reset();
          setFeedback('');
          onSubmitted?.();
        }
      } catch (err) {
        console.error('Failed to send feedback', err);
        captureClientException(err);
        toast({
          title: 'フィードバックの送信に失敗しました',
          variant: 'destructive',
        });
      }
    });
  };

  return (
    <form onSubmit={feedbackSubmitHandler}>
      {!hideHeader && (
        <div>
          <div className="text-lg font-bold">フィードバック</div>
          <div className="text-sm text-slate-500 mt-1 mb-2">
            「ここをこういう風に改善して欲しい！」「なんかバグった」「この機能が欲しい！」といったフィードバックをお寄せください
            (なるべく具体的に書いてもらえると嬉しいです！)
          </div>
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 pb-4">
        <div className="space-y-6">
          <div className="flex flex-col gap-2">
            <Label htmlFor={id + '-name'}>名前 (任意)</Label>
            <Input id={id + '-name'} name="name" disabled={sending} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={id + '-feedback'}>フィードバック</Label>
            <Textarea
              id={id + '-feedback'}
              value={feedback}
              disabled={sending}
              onChange={(e) => setFeedback(e.currentTarget.value)}
              required
              className="field-sizing-content"
            />
          </div>
        </div>
      </div>
      <div className="flex justify-end">
        <Button type="submit" disabled={disabled}>
          送信
        </Button>
      </div>
    </form>
  );
};
