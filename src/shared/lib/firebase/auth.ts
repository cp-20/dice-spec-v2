import {
  type Auth,
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  connectAuthEmulator,
  indexedDBLocalPersistence,
  initializeAuth,
  signInWithEmailAndPassword,
} from 'firebase/auth';

import { testEnv } from '@/shared/lib/env';

import { connectEmulatorOnce, getFirebaseApp } from './client';

declare global {
  interface Window {
    __diceSpecFirebaseEmulatorSignIn?: (email: string, password: string) => Promise<void>;
  }
}

// getAuthと同じ優先順でログインを復元する。ポップアップ用の依存は、使う画面でだけ準備する。
const authOptions = { persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence] };

export const getFirebaseAuth = () => {
  const auth = initializeAuth(getFirebaseApp(), authOptions);
  if (testEnv) {
    connectEmulatorOnce(auth, ({ authUrl }) => {
      connectAuthEmulator(auth, authUrl, { disableWarnings: true });
      if (typeof window !== 'undefined') {
        window.__diceSpecFirebaseEmulatorSignIn = async (email, password) => {
          await signInWithEmailAndPassword(auth, email, password);
        };
      }
    });
  }
  return auth;
};

type PopupResolver = { _initialize: (auth: Auth) => Promise<unknown> };

// Safariは、クリックの後に通信を待ってから開いた認証画面を遮断する。
export const preparePopupSignIn = async () => {
  const auth: Auth & { _popupRedirectResolver?: PopupResolver | null } = getFirebaseAuth();
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 初期化した後に認証画面だけを準備する公開APIがSDKにない。
  const Resolver = browserPopupRedirectResolver as new () => PopupResolver;
  auth._popupRedirectResolver ??= new Resolver();
  await auth._popupRedirectResolver._initialize(auth);
};
