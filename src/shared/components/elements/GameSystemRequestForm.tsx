'use client';

import { useId, useState, useTransition } from 'react';

import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { toast } from '@/shared/components/ui/use-toast';
import { captureClientException } from '@/shared/lib/sentryClient';
import { sendGameSystemRequest } from '@/shared/lib/webhook';

export const GameSystemRequestForm = ({
  hideHeader,
  onSubmitted,
}: {
  hideHeader?: boolean;
  onSubmitted?: () => void;
}) => {
  const id = useId();
  const [sending, startSending] = useTransition();
  const [system, setSystem] = useState('');
  const supported = /(CoC|クトゥルフ|エモクロア|シノビガミ|ネクロニカ|ソード[・･]?ワールド|SW2\.5)/i.test(system);
  const disabled = sending || !system.trim();

  const submitHandler = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (disabled) return;
    const form = e.currentTarget;
    // ダイアログを開き直すとファイル欄は空になる。送信時点で選択中のファイルだけを使う。
    const logFile = new FormData(form).get('logFile');
    startSending(async () => {
      try {
        await sendGameSystemRequest({
          system: system.trim(),
          logFile: logFile instanceof File && logFile.name ? logFile : null,
        });
        // 送信中に開き直したダイアログの入力や添付は残す。
        if (form.isConnected) {
          form.reset();
          setSystem('');
          onSubmitted?.();
        }
        toast({
          title: 'リクエストを送信しました！',
          description: 'リクエストありがとうございます！',
          variant: 'default',
        });
      } catch (err) {
        console.error(err);
        captureClientException(err);
        toast({
          title: 'リクエストの送信に失敗しました',
          variant: 'destructive',
        });
      }
    });
  };

  return (
    <form onSubmit={submitHandler}>
      {!hideHeader && <div className="text-lg font-bold">他ゲームシステム対応をリクエスト</div>}
      <div className="grid grid-cols-1 gap-4 pb-4">
        <div className="space-y-4">
          <div className="space-y-1">
            <Label htmlFor={id + '-system'}>ゲームシステム名</Label>
            <Input
              id={id + '-system'}
              value={system}
              onChange={(e) => setSystem(e.currentTarget.value)}
              required
              disabled={sending}
            />
            {supported && <p className="text-sm text-slate-600">このゲームシステムは今すぐ使えます</p>}
          </div>
          <div className="space-y-1">
            <Label htmlFor={id + '-file'}>ログファイル (任意)</Label>
            <Input
              id={id + '-file'}
              type="file"
              accept="text/html"
              name="logFile"
              disabled={sending}
              aria-describedby={id + '-description'}
            />
            <p id={id + '-description'} className="text-xs text-slate-500">
              添付したログは原文のまま運営に送信されます。個人情報などを除いてから添付してください。
            </p>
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
