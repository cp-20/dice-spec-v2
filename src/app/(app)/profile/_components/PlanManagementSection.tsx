'use client';

import { IconLoader2, IconSettings, IconSparkles } from '@tabler/icons-react';
import type { MouseEvent } from 'react';

import { ContainerSection } from '@/app/(app)/_components/ContainerSection';
import { createPortalSession } from '@/features/stripe/api';
import type { UserDocument } from '@/features/user/firebase/schema';
import { Button } from '@/shared/components/ui/button';
import { toast } from '@/shared/components/ui/use-toast';

import { PricingCards } from './PricingCards';
import { useBillingNavigation } from './useBillingNavigation';
import { useCheckoutCompletion } from './useCheckoutCompletion';

const statusMessages = {
  checking: '決済状況を確認しています',
  pending: '決済の確定と契約への反映を待っています。しばらくしてから再確認してください。',
  unavailable: 'このアカウントの決済を確認できませんでした',
  confirmed: 'PROプランへの登録が完了しました',
  error: '決済状況を取得できませんでした',
};

export const PlanManagementSection = ({ me }: { me: UserDocument }) => {
  const { status, retry } = useCheckoutCompletion(me);
  const canRetry = status === 'pending' || status === 'error';
  const { loading: managingSubscription, open } = useBillingNavigation(me.id);

  const handleOpenPortal = (event: MouseEvent<HTMLButtonElement>) => {
    const errorTitle = 'サブスクリプション管理に失敗しました';
    if (!me.stripeCustomerId) {
      toast({
        title: errorTitle,
        description: '契約情報が見つかりませんでした',
        variant: 'destructive',
      });
      return;
    }

    void open(event.currentTarget, { createSession: createPortalSession, event: 'open_billing_portal', errorTitle });
  };

  return (
    <ContainerSection label="プラン管理" className="space-y-6">
      {status && (
        <div className="space-y-2">
          <output className="block text-sm text-slate-700">{statusMessages[status]}</output>
          {canRetry && (
            <Button variant="outline" onClick={retry}>
              決済状況を再確認する
            </Button>
          )}
        </div>
      )}
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-4 p-4 rounded-lg">
          <div className="flex items-start gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium">現在のプラン</span>
                {me.plan === 'pro' ? (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 bg-indigo-100 px-2 py-1 rounded-full">
                    <IconSparkles className="size-3" />
                    PRO
                  </span>
                ) : (
                  <span className="text-xs font-medium text-slate-600 bg-slate-200 px-2 py-1 rounded-full">フリー</span>
                )}
              </div>
            </div>
          </div>

          {me.plan === 'pro' && (
            <div className="flex flex-col items-end gap-2">
              <Button
                onClick={handleOpenPortal}
                disabled={managingSubscription}
                variant="outline"
                size="sm"
                className="px-3"
              >
                {managingSubscription ? (
                  <>
                    <IconLoader2 className="size-4 animate-spin" />
                    <span>読み込み中</span>
                  </>
                ) : (
                  <>
                    <IconSettings className="size-4" />
                    <span>Stripeでサブスクリプションを管理する</span>
                  </>
                )}
              </Button>
              <p className="text-xs text-slate-600">
                外部サイト (Stripe) へ移動します。プラン変更や解約は遷移先で行えます。
              </p>
            </div>
          )}
        </div>

        {me.plan === 'free' && (!status || status === 'unavailable') && <PricingCards />}
      </div>
    </ContainerSection>
  );
};
