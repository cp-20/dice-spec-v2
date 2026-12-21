import { firebaseTestEnv } from '@/test/firebaseConfig';

import { getFirebaseLookupUrl } from './auth';
import { getFirestoreConfig } from './billingStore';

const configure = (settings: Record<string, string>) => {
  const saved = Object.keys(settings).map((key) => [key, process.env[key]] as const);
  onTestFinished(() => {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  Object.assign(process.env, settings);
};

const server = {
  FIREBASE_PROJECT_ID: 'server-project',
  FIREBASE_FIRESTORE_DATABASE_ID: 'server-database',
  FIREBASE_WEB_API_KEY: 'test-api-key',
  FIREBASE_CLIENT_EMAIL: 'service@dicespec.test',
  FIREBASE_PRIVATE_KEY: 'first\\nsecond',
};

test('通常環境でサーバー用の認証先とデータベースを選び、鍵の改行を復元する', () => {
  configure({ ...server, NEXT_PUBLIC_FIREBASE_USE_EMULATORS: 'false' });
  expect(getFirebaseLookupUrl()).toBe('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=test-api-key');
  expect(getFirestoreConfig()).toEqual({
    projectId: 'server-project',
    databaseId: 'server-database',
    clientEmail: 'service@dicespec.test',
    privateKey: 'first\nsecond',
  });
});

test.each(['FIREBASE_CLIENT_EMAIL', 'FIREBASE_PRIVATE_KEY'])('%s が空なら接続前に設定エラーにする', (key) => {
  configure({ ...server, NEXT_PUBLIC_FIREBASE_USE_EMULATORS: 'false', [key]: '' });
  expect(getFirestoreConfig).toThrow('Missing Firestore REST configuration');
});

test('Emulatorの管理用接続先を設定し忘れても通常環境の設定に切り替えない', () => {
  const local = firebaseTestEnv();
  configure({ ...server, ...local, FIRESTORE_EMULATOR_HOST: '' });
  expect(getFirebaseLookupUrl()).toBe(
    local.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL +
      '/identitytoolkit.googleapis.com/v1/accounts:lookup?key=test-api-key',
  );
  expect(getFirestoreConfig).toThrow('FIRESTORE_EMULATOR_HOST');
});

test('Emulatorを有効にしてもdemo以外のプロジェクトには書き込まない', () => {
  configure({ ...server, ...firebaseTestEnv('server-project'), FIRESTORE_EMULATOR_HOST: '127.0.0.1:9001' });
  expect(getFirestoreConfig).toThrow('Emulator requires a demo project');
});
