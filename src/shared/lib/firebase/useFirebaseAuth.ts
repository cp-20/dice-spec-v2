import { FirebaseError } from 'firebase/app';
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, type User, AuthErrorCodes } from 'firebase/auth';
import { atom, useAtomValue } from 'jotai';
import { withAtomEffect } from 'jotai-effect';
import { useCallback } from 'react';

import { sendGoogleAnalyticsEvent } from '@/shared/lib/googleAnalytics';
import { captureClientException } from '@/shared/lib/sentryClient';

import { getFirebaseAuth } from './auth';
import { signOutWithGuard } from './signOut';

export const isExpectedSignInCancellation = (error: unknown) =>
  error instanceof FirebaseError &&
  (error.code === AuthErrorCodes.POPUP_CLOSED_BY_USER ||
    error.code === AuthErrorCodes.EXPIRED_POPUP_REQUEST ||
    error.code === AuthErrorCodes.USER_CANCELLED);

// 未確定とログアウトを区別し、どちらの値を購読しても同じ認証通知で一度に確定させる。
const authStateAtom = withAtomEffect(atom<User | null | undefined>(undefined), (_, set) =>
  onAuthStateChanged(getFirebaseAuth(), (user) => set(authStateAtom, user)),
);

export const authUserAtom = atom((get) => get(authStateAtom) ?? null);
export const authUserLoadingAtom = atom((get) => get(authStateAtom) === undefined);

export const useFirebaseAuth = () => {
  const auth = getFirebaseAuth();
  const authUser = useAtomValue(authUserAtom);
  const loading = useAtomValue(authUserLoadingAtom);

  const signInWithGoogle = useCallback(async () => {
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
      sendGoogleAnalyticsEvent('login', { method: 'Google' });
    } catch (err) {
      if (isExpectedSignInCancellation(err)) {
        sendGoogleAnalyticsEvent('login_error', { method: 'Google', reason: 'cancelled' });
        return;
      }
      captureClientException(err);
      throw err;
    }
  }, [auth]);

  const signOutUser = useCallback(async () => {
    try {
      if (await signOutWithGuard(auth)) sendGoogleAnalyticsEvent('logout');
    } catch (err) {
      captureClientException(err);
      throw err;
    }
  }, [auth]);

  return {
    authUser,
    loading,
    signInWithGoogle,
    signOut: signOutUser,
  };
};
