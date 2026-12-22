import { FirebaseError } from 'firebase/app';
import {
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
  AuthErrorCodes,
} from 'firebase/auth';
import { atom, useAtomValue } from 'jotai';
import { withAtomEffect } from 'jotai-effect';

import { sendGoogleAnalyticsEvent } from '@/shared/lib/googleAnalytics';
import { captureClientException } from '@/shared/lib/sentryClient';

import { getFirebaseAuth } from './auth';
import { signOutWithGuard } from './signOut';

export const isExpectedSignInCancellation = (error: unknown) =>
  error instanceof FirebaseError &&
  (error.code === AuthErrorCodes.POPUP_CLOSED_BY_USER ||
    error.code === AuthErrorCodes.EXPIRED_POPUP_REQUEST ||
    error.code === AuthErrorCodes.USER_CANCELLED);

// SDK は Google のスクリプトを読み込めなかったときも auth/internal-error を返し、読み込みの error イベントだけを添える。
export const isSignInNetworkFailure = (error: unknown) =>
  error instanceof FirebaseError &&
  (error.code === AuthErrorCodes.NETWORK_REQUEST_FAILED || error.customData instanceof Event);

// 未確定とログアウトを区別し、どちらの値を購読しても同じ認証通知で一度に確定させる。
const authStateAtom = withAtomEffect(atom<User | null | undefined>(undefined), (_, set) =>
  onAuthStateChanged(getFirebaseAuth(), (user) => set(authStateAtom, user)),
);

export const authUserAtom = atom((get) => get(authStateAtom) ?? null);
export const authUserLoadingAtom = atom((get) => get(authStateAtom) === undefined);

const signInWithGoogle = async () => {
  const provider = new GoogleAuthProvider();
  try {
    await signInWithPopup(getFirebaseAuth(), provider, browserPopupRedirectResolver);
    sendGoogleAnalyticsEvent('login', { method: 'Google' });
  } catch (err) {
    if (isExpectedSignInCancellation(err)) {
      sendGoogleAnalyticsEvent('login_error', { method: 'Google', reason: 'cancelled' });
      return;
    }
    if (isSignInNetworkFailure(err)) {
      sendGoogleAnalyticsEvent('login_error', { method: 'Google', reason: 'network' });
    } else {
      captureClientException(err);
    }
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
    signInWithGoogle,
    signOut: signOutUser,
  };
};
