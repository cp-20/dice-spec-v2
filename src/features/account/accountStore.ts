import { atom } from 'jotai';
import { withAtomEffect } from 'jotai-effect';

import { toast } from '@/shared/components/ui/use-toast';
import { authUserAtom, authUserLoadingAtom } from '@/shared/lib/firebase/useFirebaseAuth';
import { observePromise } from '@/shared/lib/observePromise';
import { captureClientException } from '@/shared/lib/sentryClient';

import type { UserDocument } from './schema';

const readVersionAtom = atom(0);
export const retryAccountAtom = atom(null, (_get, set) => set(readVersionAtom, (version) => version + 1));

type Account = { status: 'loading' | 'signedOut' | 'failed' } | { status: 'ready'; me: UserDocument };

const documentAtom = withAtomEffect(
  atom<{ uid?: string; account: Account }>({ account: { status: 'loading' } }),
  (get, set) => {
    get(readVersionAtom);
    const user = get(authUserAtom);
    const uid = user?.uid;
    set(documentAtom, { uid, account: { status: 'loading' } });
    if (!user) return;

    const publish = (me: UserDocument | null) =>
      set(documentAtom, { uid, account: me ? { status: 'ready', me } : { status: 'failed' } });
    const fail = (error: unknown) => {
      publish(null);
      captureClientException(error);
      toast({
        title: 'アカウント情報を取得できませんでした',
        description: '時間をおいて再度お試しください。',
        variant: 'destructive',
      });
    };

    return observePromise(
      import('./firebase/accountSubscription'),
      ({ subscribeToAccount }) => subscribeToAccount(user, publish, fail),
      fail,
    );
  },
);

export const accountAtom = atom((get): Account => {
  const { uid, account } = get(documentAtom);
  if (get(authUserLoadingAtom)) return { status: 'loading' };
  const user = get(authUserAtom);
  if (!user) return { status: 'signedOut' };
  return user.uid === uid ? account : { status: 'loading' };
});
