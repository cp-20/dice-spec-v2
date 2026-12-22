'use client';

import { useId, useState, useTransition } from 'react';
import * as v from 'valibot';

import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Textarea } from '@/shared/components/ui/textarea';
import { toast } from '@/shared/components/ui/use-toast';
import { sendGoogleAnalyticsEvent } from '@/shared/lib/googleAnalytics';
import { captureClientException } from '@/shared/lib/sentryClient';
import { sendFeedback } from '@/shared/lib/webhook';

export const feedbackDescription =
  '「ここをこういう風に改善して欲しい！」「なんかバグった」「この機能が欲しい！」といったフィードバックをお寄せください (なるべく具体的に書いてもらえると嬉しいです！)';

export const FeedbackForm = ({ hideHeader, onSubmitted }: { hideHeader?: boolean; onSubmitted?: () => void }) => {
  const id = useId();
  const [feedback, setFeedback] = useState('');
  const [sending, startSending] = useTransition();
  const disabled = sending || !feedback.trim();

  const feedbackSubmitHandler = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (disabled) return;
    const form = e.currentTarget;
    const name = v.parse(v.string(), new FormData(form).get('name'));
    startSending(async () => {
      try {
        await sendFeedback({
          name: name.trim(),
          feedback: feedback.trim(),
        });
        toast({
          title: 'フィードバックを送信しました！',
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
    <form className="flex flex-col gap-4" onSubmit={feedbackSubmitHandler}>
      <div className="flex flex-col gap-2">
        <Label htmlFor={id + '-feedback'} className={hideHeader ? 'sr-only' : 'text-lg font-bold'}>
          フィードバック
        </Label>
        {!hideHeader && <p className="text-sm text-muted-foreground">{feedbackDescription}</p>}
        <Textarea
          id={id + '-feedback'}
          value={feedback}
          disabled={sending}
          onChange={(e) => setFeedback(e.currentTarget.value)}
          required
          className="field-sizing-content min-h-16"
        />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-0 grow basis-36 flex-col gap-2">
          <Label htmlFor={id + '-name'}>名前 (任意)</Label>
          <Input id={id + '-name'} name="name" autoComplete="nickname" disabled={sending} />
        </div>
        <Button type="submit" disabled={disabled} className="ml-auto min-h-10 px-5">
          送信
        </Button>
      </div>
    </form>
  );
};
