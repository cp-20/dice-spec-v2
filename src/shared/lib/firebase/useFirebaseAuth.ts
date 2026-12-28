import { FirebaseError } from 'firebase/app';
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, type User, AuthErrorCodes } from 'firebase/auth';
import { atom, useAtomValue } from 'jotai';
import { withAtomEffect } from 'jotai-effect';

import { sendGoogleAnalyticsEvent } from '@/shared/lib/googleAnalytics';
import { captureClientException } from '@/shared/lib/sentryClient';

import { getFirebaseAuth, preparePopupSignIn } from './auth';
import { signOutWithGuard } from './signOut';

export const isExpectedSignInCancellation = (error: unknown) =>
  error instanceof FirebaseError &&
  (error.code === AuthErrorCodes.POPUP_CLOSED_BY_USER ||
    error.code === AuthErrorCodes.EXPIRED_POPUP_REQUEST ||
    error.code === AuthErrorCodes.USER_CANCELLED);

const authStateAtom = withAtomEffect(atom<User | null | undefined>(undefined), (_, set) =>
  onAuthStateChanged(getFirebaseAuth(), (user) => set(authStateAtom, user)),
);

export const authUserAtom = atom((get) => get(authStateAtom) ?? null);
export const authUserLoadingAtom = atom((get) => get(authStateAtom) === undefined);

export const signInReadyAtom = withAtomEffect(atom(false), (get, set) => {
  if (get(authStateAtom) !== null) return;
  set(signInReadyAtom, false);
  const ready = () => set(signInReadyAtom, true);
  // 準備に失敗しても、ログイン操作でもう一度準備し、失敗をそこで伝える。
  preparePopupSignIn().then(ready, ready);
});

export const signInWithGoogle = async () => {
  const provider = new GoogleAuthProvider();
  try {
    await signInWithPopup(getFirebaseAuth(), provider);
    sendGoogleAnalyticsEvent('login', { method: 'Google' });
  } catch (err) {
    if (isExpectedSignInCancellation(err)) {
      sendGoogleAnalyticsEvent('login_error', { method: 'Google', reason: 'cancelled' });
      return;
    }
    captureClientException(err);
    throw err;
  }
};

const signOutUser = async () => {
  try {
    if (await signOutWithGuard(getFirebaseAuth())) sendGoogleAnalyticsEvent('logout');
  } catch (err) {
    captureClientException(err);
    throw err;
  }
};

export const useFirebaseAuth = () => {
  return {
    authUser: useAtomValue(authUserAtom),
    loading: useAtomValue(authUserLoadingAtom),
    signOut: signOutUser,
  };
};
