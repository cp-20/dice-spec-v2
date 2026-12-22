import { setEnv } from '@/test/env';

import { clientEnv, testEnv } from './env';

test('必須の値が空なら変数名を示して失敗し、任意の値はなくても失敗しない', () => {
  setEnv({
    NEXT_PUBLIC_GOOGLE_ANALYTICS_ID: 'G-TEST',
    NEXT_PUBLIC_DISCORD_WEBHOOK_URL: '',
    NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION: undefined,
  });
  expect(clientEnv.googleAnalyticsId).toBe('G-TEST');
  expect(() => clientEnv.discordWebhookUrl).toThrow(
    'Missing required environment variable: NEXT_PUBLIC_DISCORD_WEBHOOK_URL',
  );
  expect(clientEnv.googleSiteVerification).toBeUndefined();
});

test('テスト用サーバーへの接続先は開発環境や本番では使わない', () => {
  for (const mode of ['development', 'production', 'test']) {
    setEnv({ NODE_ENV: mode, TEST_SERVICES_PORT: '38444' });
    expect(testEnv?.servicesPort).toBe(mode === 'test' ? '38444' : undefined);
  }
});

test('Emulatorは明示的に有効化し、接続情報が足りないときは通常環境へ接続しない', () => {
  setEnv({
    NEXT_PUBLIC_FIREBASE_USE_EMULATORS: 'false',
    NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL: undefined,
    NEXT_PUBLIC_FIREBASE_FIRESTORE_EMULATOR_HOST: '127.0.0.1',
    NEXT_PUBLIC_FIREBASE_FIRESTORE_EMULATOR_PORT: '11234',
    NEXT_PUBLIC_FIREBASE_STORAGE_EMULATOR_PORT: undefined,
  });
  expect(testEnv!.emulators).toBeUndefined();
  setEnv({ NEXT_PUBLIC_FIREBASE_USE_EMULATORS: 'true' });
  expect(() => testEnv!.emulators).toThrow(
    'Missing required environment variable: NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL',
  );
  const authUrl = 'http://127.0.0.1:11235';
  setEnv({ NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL: authUrl });
  expect(testEnv!.emulators).toEqual({
    authUrl,
    firestoreHost: '127.0.0.1',
    firestorePort: 11234,
    storageHost: '127.0.0.1',
    storagePort: 9199,
  });
  setEnv({ NEXT_PUBLIC_FIREBASE_STORAGE_EMULATOR_PORT: '11236' });
  expect(testEnv!.emulators?.storagePort).toBe(11236);
});
