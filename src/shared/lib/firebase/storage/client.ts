import { connectStorageEmulator, getStorage } from 'firebase/storage';

import { testEnv } from '@/shared/lib/env';

import { connectEmulatorOnce, getFirebaseApp } from '../client';

export const getFirebaseStorage = () => {
  const storage = getStorage(getFirebaseApp());
  if (testEnv) {
    connectEmulatorOnce(storage, ({ storageHost, storagePort }) =>
      connectStorageEmulator(storage, storageHost, storagePort),
    );
  }
  return storage;
};
