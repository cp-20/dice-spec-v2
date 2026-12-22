'use client';

import { IconLoader2, IconSettings, IconSparkles } from '@tabler/icons-react';
import type { MouseEvent } from 'react';

import type { UserDocument } from '@/features/account/schema';
import { createPortalSession } from '@/features/stripe/api';
import { ContainerSection } from '@/shared/components/elements/ContainerSection';
import { Button } from '@/shared/components/ui/button';
import { toast } from '@/shared/components/ui/use-toast';

import { PricingCards } from './PricingCards';
import { useBillingNavigation } from './ui/useBillingNavigation';
import { useCheckoutCompletion } from './ui/useCheckoutCompletion';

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

    open(event.currentTarget, { createSession: createPortalSession, event: 'open_billing_portal', errorTitle });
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
      <div className="@container space-y-4">
        <div className="flex flex-col gap-4 @xl:flex-row @xl:items-center @xl:justify-between @xl:p-4">
          <div className="flex flex-wrap items-center gap-2">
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

          {me.plan === 'pro' && (
            <div className="flex min-w-0 flex-col gap-2 @xl:items-end">
              <Button
                onClick={handleOpenPortal}
                disabled={managingSubscription}
                variant="outline"
                className="min-h-11 max-w-full px-3 whitespace-normal"
              >
                {managingSubscription ? (
                  <>
                    <IconLoader2 className="size-4 animate-spin" />
                    <span>読み込み中</span>
                  </>
                ) : (
                  <>
                    <IconSettings className="hidden size-4 shrink-0 @3xs:block" />
                    <span className="text-balance wrap-anywhere">サブスクリプション管理</span>
                  </>
                )}
              </Button>
              <p className="text-xs text-slate-600">プランの変更・解約はStripeで行います。</p>
            </div>
          )}
        </div>

        {me.plan === 'free' && (!status || status === 'unavailable') && <PricingCards />}
      </div>
    </ContainerSection>
  );
};
