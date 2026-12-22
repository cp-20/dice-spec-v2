import { clientEnv, testEnv } from '@/shared/lib/env';

// SNS に渡す画像の取得にも Storage Rules を適用するため、ダウンロードトークンを付けない。
export const storageObjectUrl = (path: string) => {
  const emulator = testEnv?.emulators;
  const origin = emulator
    ? `http://${emulator.storageHost}:${emulator.storagePort}`
    : 'https://firebasestorage.googleapis.com';
  return `${origin}/v0/b/${clientEnv.firebaseStorageBucket}/o/${encodeURIComponent(path)}`;
};

export const firestoreDocumentUrl = (path: string) => {
  const emulator = testEnv?.emulators;
  const origin = emulator
    ? `http://${emulator.firestoreHost}:${emulator.firestorePort}`
    : 'https://firestore.googleapis.com';
  return `${origin}/v1/projects/${clientEnv.firebaseProjectId}/databases/${clientEnv.firebaseFirestoreDatabaseId}/documents/${path}`;
};
