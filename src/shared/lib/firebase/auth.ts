import {
  browserLocalPersistence,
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

// getAuthと同じ優先順でログインを復元する。ポップアップ用の依存はログイン操作にだけ渡す。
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
