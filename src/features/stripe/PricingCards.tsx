'use client';

import { IconCheck, IconLoader2 } from '@tabler/icons-react';
import { useAtomValue } from 'jotai';
import { type MouseEvent, useState } from 'react';

import { AccountReadError } from '@/features/account/AccountReadError';
import { accountAtom } from '@/features/account/accountStore';
import { CCFOLIA_CHARACTER_SAVE_LIMIT_FREE } from '@/features/ccfolia/model';
import { SAVE_ANALYSIS_LIMIT_FREE } from '@/features/log-analysis/model';
import { createCheckoutSession } from '@/features/stripe/api';
import { type BillingInterval, PRO_PRICE_JPY } from '@/features/stripe/contract';
import { CustomLink } from '@/shared/components/elements/CustomLink';
import { GoogleSignIn } from '@/shared/components/elements/GoogleSignIn';
import { Button } from '@/shared/components/ui/button';
import { useFirebaseAuth } from '@/shared/lib/firebase/useFirebaseAuth';

import { useBillingNavigation } from './ui/useBillingNavigation';

const MONTHLY_PRICE = PRO_PRICE_JPY.monthly;
const YEARLY_PRICE = PRO_PRICE_JPY.yearly;
const yearlyMonthlyEquivalent = Math.floor(YEARLY_PRICE / 12);
const yearlyDiscountPercentage = Math.floor(((MONTHLY_PRICE - yearlyMonthlyEquivalent) / MONTHLY_PRICE) * 100);
const yearlyOriginalPrice = MONTHLY_PRICE * 12;
const yearlySaving = yearlyOriginalPrice - YEARLY_PRICE;

const proFeatures = [
  { label: 'ログ解析で技能ごとの', benefit: '成功率をすべて表示' },
  { label: 'ログ解析の結果を', benefit: '無制限に保存', note: `無料は${SAVE_ANALYSIS_LIMIT_FREE}件まで` },
  {
    label: 'ココフォリアのキャラクターを',
    benefit: '無制限に保存',
    note: `無料は${CCFOLIA_CHARACTER_SAVE_LIMIT_FREE}件まで`,
  },
];

export const PricingCards = () => {
  const { authUser } = useFirebaseAuth();
  const account = useAtomValue(accountAtom);
  const me = account.status === 'ready' ? account.me : undefined;
  const isPro = me?.plan === 'pro';
  const [interval, setInterval] = useState<BillingInterval>('yearly');
  const { loading, open } = useBillingNavigation(me?.id);

  const handleUpgrade = (event: MouseEvent<HTMLButtonElement>) => {
    const value = PRO_PRICE_JPY[interval];
    open(event.currentTarget, {
      createSession: () => createCheckoutSession({ interval }),
      event: 'begin_checkout',
      parameters: {
        currency: 'JPY',
        value,
        items: [{ item_id: `pro_${interval}`, item_name: 'Pro', price: value, quantity: 1 }],
      },
      errorTitle: 'アップグレードに失敗しました',
    });
  };

  return (
    <div className="@container w-full max-w-lg mx-auto space-y-4 wrap-anywhere">
      <div className="text-center">
        <h2 className="text-2xl font-bold break-keep text-slate-900">
          {isPro ? (
            <>
              PROプランを
              <wbr />
              ご利用中です
            </>
          ) : (
            <>
              アップ
              <wbr />
              グレードで
              <wbr />
              より便利に
            </>
          )}
        </h2>
        {isPro && (
          <CustomLink
            href="/profile"
            className="inline-flex max-w-full min-h-11 items-center text-sm font-semibold text-blue-700 underline underline-offset-4 hover:text-blue-900"
          >
            プランを管理する
          </CustomLink>
        )}
      </div>

      <div className="mx-auto grid w-full max-w-56 grid-cols-2 rounded-lg border border-slate-200 bg-slate-100 p-1">
        {(['monthly', 'yearly'] as const).map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => setInterval(value)}
            aria-pressed={interval === value}
            disabled={loading}
            className="relative rounded-md px-1 py-3 text-sm font-semibold text-slate-600 hover:text-slate-900 aria-pressed:bg-white aria-pressed:text-slate-900 aria-pressed:shadow-sm"
          >
            {value === 'monthly' ? '月ごと' : '年ごと'}
            {value === 'yearly' && (
              <span className="absolute -right-2 -top-2 rounded-full bg-blue-600 px-2 py-0.5 text-[10px] font-bold text-white">
                -{yearlyDiscountPercentage}%
              </span>
            )}
          </button>
        ))}
      </div>

      <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm @md:space-y-5 @md:p-6">
        <div
          className="flex flex-wrap items-start justify-between gap-3 tabular-nums"
          aria-live="polite"
          aria-atomic="true"
        >
          <div className="space-y-2">
            <div className="inline-flex items-center rounded-full bg-blue-100 px-2.5 py-1 text-xs font-bold text-blue-700">
              {isPro ? '料金例' : 'PRO'}
            </div>
            <div className="flex flex-wrap items-end gap-1">
              <span className="text-4xl font-bold leading-none text-slate-900">
                ¥{interval === 'monthly' ? MONTHLY_PRICE : yearlyMonthlyEquivalent}
              </span>
              <span className="pb-1 text-sm text-slate-600">/月</span>
            </div>
          </div>

          <div className="grid min-h-13 w-26 max-w-full content-center rounded-md bg-slate-100 px-3 py-2 text-right text-xs text-slate-700">
            <div className="font-semibold">{interval === 'monthly' ? '月払い' : `¥${YEARLY_PRICE} 年払い`}</div>
            {interval === 'yearly' && (
              <div className="mt-1 font-medium text-slate-600">
                <span className="mr-1 line-through">¥{yearlyOriginalPrice}</span>
                <span className="text-blue-700">-¥{yearlySaving}</span>
              </div>
            )}
          </div>
        </div>

        <ul className="space-y-2.5 text-sm @md:text-base">
          {proFeatures.map((feature) => (
            <li key={feature.label} className="flex items-start gap-2 @md:gap-3 @md:rounded-lg @md:bg-slate-50 @md:p-3">
              <div className="shrink-0 rounded-full bg-blue-100 p-0.5 @md:mt-0.5 @md:p-1">
                <IconCheck className="size-4 text-blue-700" />
              </div>
              <div className="font-medium text-slate-900 text-balance">
                <span className="inline-block max-w-full">{feature.label}</span>
                <span className="inline-block max-w-full">{feature.benefit}</span>
                {feature.note && (
                  <>
                    {' '}
                    <span className="inline-block max-w-full text-xs font-normal text-slate-600 @md:text-base">
                      ({feature.note})
                    </span>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>

        {!isPro && (
          <>
            {account.status === 'failed' ? (
              <AccountReadError message="アカウント情報を取得できないため、申し込めません。" />
            ) : authUser ? (
              <Button
                onClick={handleUpgrade}
                disabled={loading || !me}
                className="w-full h-auto min-h-12 px-3 py-2 whitespace-normal text-base font-semibold rounded-full bg-blue-600 hover:bg-blue-700 active:bg-blue-800"
                size="lg"
              >
                {loading ? (
                  <>
                    <IconLoader2 className="size-5 animate-spin" />
                    <span>処理中</span>
                  </>
                ) : (
                  <>
                    <span>PROプランをはじめる</span>
                    <span aria-hidden="true">→</span>
                  </>
                )}
              </Button>
            ) : (
              <div className="flex flex-col items-center gap-2 pt-2">
                <p className="text-center text-sm break-keep text-slate-600">
                  ログインすると
                  <wbr />
                  PROプランに登録できます
                </p>
                <GoogleSignIn fullWidth />
              </div>
            )}

            <p className="text-center text-xs leading-relaxed text-balance text-slate-500">
              課金前に
              <CustomLink
                href="/specified-commercial-transactions"
                className="inline-block max-w-full underline underline-offset-2 hover:text-slate-700"
              >
                特定商取引法に基づく表記
              </CustomLink>
              をご確認ください。
            </p>
          </>
        )}
      </div>
    </div>
  );
};
