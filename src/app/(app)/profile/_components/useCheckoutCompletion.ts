import { useEffect, useState } from 'react';

import { getCheckoutStatus } from '@/features/stripe/api';
import type { CheckoutStatus } from '@/features/stripe/contract';
import type { UserDocument } from '@/features/user/firebase/schema';
import { getFirebaseAuth } from '@/shared/lib/firebase/auth';
import { sendGoogleAnalyticsEvent } from '@/shared/lib/googleAnalytics';

type Completion =
  | { status: Exclude<CheckoutStatus['status'], 'confirmed'> | 'checking' | 'error' }
  | { status: 'confirmed'; sessionId: string; userId: string; subscriptionId: string }
  | { status: null; sessionId: string };

const currentSession = () => new URLSearchParams(window.location.search).get('session_id');

const clearSession = () => {
  const url = new URL(window.location.href);
  url.searchParams.delete('session_id');
  // 過去に発行した戻り先だけに付く。金額と期間はサーバーで確認した値を使う。
  url.searchParams.delete('interval');
  window.history.replaceState(window.history.state, '', url);
};

export const useCheckoutCompletion = (me: UserDocument) => {
  const [completion, setCompletion] = useState<Completion | null>(() =>
    typeof window !== 'undefined' && currentSession() ? { status: 'checking' } : null,
  );
  const [attempt, setAttempt] = useState(0);
  const { id: userId, plan, stripeSubscriptionId: subscriptionId } = me;
  const finished = completion && 'sessionId' in completion ? completion : null;
  if (
    finished?.status === 'confirmed' &&
    (userId !== finished.userId || plan !== 'pro' || subscriptionId !== finished.subscriptionId)
  ) {
    // 同じ契約が再開しても、以前の決済完了を表示しない。
    setCompletion({ status: null, sessionId: finished.sessionId });
  }

  // oxlint-disable-next-line dice/no-effect -- 決済の戻り先URLと契約変更を監視し、Stripeで確認した本人の購入だけを計測する。
  useEffect(() => {
    const sessionId = currentSession();
    if (!sessionId) return;
    if (sessionId === finished?.sessionId) {
      // 計測に失敗してURLに残した決済IDは、契約変更後に再利用しない。
      if (finished.status === null) clearSession();
      return;
    }
    let active = true;
    const stillHere = () => active && getFirebaseAuth().currentUser?.uid === userId && currentSession() === sessionId;
    const check = async () => {
      try {
        const result = await getCheckoutStatus(sessionId);
        if (!stillHere()) return;
        // サーバーでの確認がFirestoreの購読より先に完了することがある。
        if (result.status === 'confirmed') {
          if (plan !== 'pro' || subscriptionId !== result.subscriptionId) {
            setCompletion({ status: 'pending' });
            return;
          }
          setCompletion({ status: 'confirmed', userId, subscriptionId, sessionId });
          const { amount, interval } = result;
          const sent = sendGoogleAnalyticsEvent('purchase', {
            transaction_id: sessionId,
            currency: 'JPY',
            value: amount,
            items: [{ item_id: 'pro_' + interval, item_name: 'Pro', price: amount, quantity: 1 }],
          });
          if (!sent) return;
        } else {
          setCompletion({ status: result.status });
          if (result.status === 'pending') return;
        }
        clearSession();
      } catch {
        if (stillHere()) setCompletion({ status: 'error' });
      }
    };
    void check();
    return () => {
      active = false;
    };
    // Webhookの反映を購読したときも照会し直す。
  }, [attempt, userId, plan, subscriptionId, finished]);

  const retry = () => {
    setCompletion({ status: 'checking' });
    setAttempt((previous) => previous + 1);
  };
  return { status: completion?.status, retry };
};
