import { useState } from 'react';

import { toast } from '@/shared/components/ui/use-toast';
import { getFirebaseAuth } from '@/shared/lib/firebase/auth';
import { sendEventBeforeNavigation } from '@/shared/lib/googleAnalytics';
import { captureClientException } from '@/shared/lib/sentryClient';

type BillingDestination = {
  createSession: () => Promise<{ url: string }>;
  event: 'begin_checkout' | 'open_billing_portal';
  parameters?: Record<string, unknown>;
  errorTitle: string;
};

export const useBillingNavigation = (userId: string | undefined) => {
  const [loading, setLoading] = useState(false);
  const open = async (
    button: HTMLButtonElement,
    { createSession, event, parameters = {}, errorTitle }: BillingDestination,
  ) => {
    // セッション作成中や計測待ちに画面やアカウントが変わったら、元の利用者専用のURLを開かない。
    const isCurrent = () => button.isConnected && getFirebaseAuth().currentUser?.uid === userId;
    if (!userId || !isCurrent()) return;

    setLoading(true);
    try {
      const { url } = await createSession();
      if (!url) throw new Error('Stripe session URL not found');
      sendEventBeforeNavigation(event, parameters, () => {
        setLoading(false);
        if (isCurrent()) window.location.href = url;
      });
    } catch (error) {
      setLoading(false);
      captureClientException(error);
      if (isCurrent()) toast({ title: errorTitle, description: 'もう一度お試しください', variant: 'destructive' });
    }
  };
  return { loading, open };
};
