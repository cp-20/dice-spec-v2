import { connectAuthEmulator, getAuth, signInWithEmailAndPassword } from 'firebase/auth';

import { testEnv } from '@/shared/lib/env';

import { connectEmulatorOnce, getFirebaseApp } from './client';

declare global {
  interface Window {
    __diceSpecFirebaseEmulatorSignIn?: (email: string, password: string) => Promise<void>;
  }
}

export const getFirebaseAuth = () => {
  const auth = getAuth(getFirebaseApp());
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
