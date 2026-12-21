import { atom, useAtomValue } from 'jotai';
import { withAtomEffect } from 'jotai-effect';

import type { UserDocument } from '@/features/user/firebase/schema';
import { toast } from '@/shared/components/ui/use-toast';
import { authUserAtom, authUserLoadingAtom } from '@/shared/lib/firebase/useFirebaseAuth';
import { captureClientException } from '@/shared/lib/sentryClient';
import { subscribeAfterLoad } from '@/shared/lib/subscribeAfterLoad';

const readVersionAtom = atom(0);
export const retryAccountAtom = atom(null, (_get, set) => set(readVersionAtom, (version) => version + 1));

type Account = { me: UserDocument | null; meLoading: boolean };
const accountAtom = withAtomEffect(atom<Account>({ me: null, meLoading: true }), (get, set) => {
  get(readVersionAtom);
  const user = get(authUserAtom);
  set(accountAtom, { me: null, meLoading: get(authUserLoadingAtom) || user !== null });
  if (!user) return;

  const publish = (me: UserDocument | null) => set(accountAtom, { me, meLoading: false });
  const fail = (error: unknown) => {
    publish(null);
    captureClientException(error);
    toast({
      title: 'アカウント情報を取得できませんでした',
      description: '時間をおいて再度お試しください。',
      variant: 'destructive',
    });
  };

  return subscribeAfterLoad(
    import('./accountSubscription'),
    ({ subscribeToAccount }) => subscribeToAccount(user, publish, fail),
    fail,
  );
});

export const meAtom = atom((get) => get(accountAtom).me);
export const meLoadingAtom = atom((get) => get(accountAtom).meLoading);
export const useMeStore = () => useAtomValue(accountAtom);
