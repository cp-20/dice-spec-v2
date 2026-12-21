import { initializeApp } from 'firebase/app';

import { clientEnv, testEnv } from '@/shared/lib/env';

// 同じ設定での初期化は既存の既定アプリを返す。別名アプリの有無には依存しない。
export const getFirebaseApp = () =>
  initializeApp({
    apiKey: clientEnv.firebaseApiKey,
    authDomain: clientEnv.firebaseAuthDomain,
    projectId: clientEnv.firebaseProjectId,
    storageBucket: clientEnv.firebaseStorageBucket,
    appId: clientEnv.firebaseAppId,
  });

const getEmulators = () => testEnv?.emulators;

// 開発時のモジュール再読み込みをまたいで同じインスタンスへの二重接続を防ぐ。
export const connectEmulatorOnce = (
  service: object,
  connect: (config: NonNullable<ReturnType<typeof getEmulators>>) => void,
) => {
  const config = getEmulators();
  if (!config) return;
  const state = globalThis as typeof globalThis & { __diceSpecEmulatorConnections?: WeakSet<object> };
  const connections = (state.__diceSpecEmulatorConnections ??= new WeakSet());
  if (connections.has(service)) return;
  connect(config);
  connections.add(service);
};
