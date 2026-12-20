import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';

import { clientEnv, testEnv } from '@/shared/lib/env';

import { connectEmulatorOnce, getFirebaseApp } from './client';

export const getFirebaseFirestore = () => {
  const firestore = getFirestore(getFirebaseApp(), clientEnv.firebaseFirestoreDatabaseId);
  if (testEnv) {
    connectEmulatorOnce(firestore, ({ firestoreHost, firestorePort }) =>
      connectFirestoreEmulator(firestore, firestoreHost, firestorePort),
    );
  }
  return firestore;
};
