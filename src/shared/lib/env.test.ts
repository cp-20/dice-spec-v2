import { buildEnv, clientEnv, mixedEnv, runtimeEnv, testEnv } from './env';
import { storageObjectUrl } from './firebase/storage/publicUrl';

const setVariable = (name: string, value?: string) => {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
};

const inEnvironment = (settings: Record<string, string | undefined>, check: () => void) => {
  const saved = Object.keys(settings).map((name) => [name, process.env[name]] as const);
  try {
    for (const [name, value] of Object.entries(settings)) setVariable(name, value);
    check();
  } finally {
    for (const [name, value] of saved) setVariable(name, value);
  }
};

test('ビルドの環境名は必須、CIの印とソースマップ用のトークンは任意', () => {
  expect(buildEnv.nodeEnv).toBe('test');
  inEnvironment({ CI: 'true', SENTRY_AUTH_TOKEN: undefined }, () => {
    expect(buildEnv.ci).toBe('true');
    expect(buildEnv.sentryAuthToken).toBeUndefined();
  });
});

test('テスト用サーバーへの接続先は開発環境や本番では使わない', () => {
  for (const mode of ['development', 'production', 'test']) {
    inEnvironment({ NODE_ENV: mode, TEST_SERVICES_PORT: '38444' }, () => {
      expect(testEnv?.servicesPort).toBe(mode === 'test' ? '38444' : undefined);
    });
  }
});

test('同じ用途でも公開設定とサーバーの設定を混ぜず、必須の空文字を変数名付きで拒否する', () => {
  inEnvironment(
    {
      FIREBASE_PROJECT_ID: 'server-project',
      NEXT_PUBLIC_FIREBASE_PROJECT_ID: 'client-project',
      NEXT_PUBLIC_FIREBASE_FIRESTORE_DATABASE_ID: 'client-database',
      FIREBASE_FIRESTORE_DATABASE_ID: 'server-database',
      FIREBASE_WEB_API_KEY: 'server-api-key',
      FIREBASE_STORAGE_BUCKET: 'server-bucket',
      NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: 'client-bucket',
      FIREBASE_CLIENT_EMAIL: 'example@example.invalid',
      FIREBASE_PRIVATE_KEY: 'test-value',
      NEXT_PUBLIC_GOOGLE_ANALYTICS_ID: 'G-TEST',
      NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION: undefined,
      NEXT_PUBLIC_DISCORD_WEBHOOK_URL: '',
      APP_ORIGIN: 'https://example.invalid',
      TEST_SERVICES_PORT: undefined,
      STRIPE_DISCORD_WEBHOOK_URL: 'https://example.invalid/notification',
      STRIPE_AUDIT_DISCORD_WEBHOOK_URL: 'https://example.invalid/audit',
      STRIPE_SECRET_KEY: '',
      STRIPE_WEBHOOK_SECRET: 'fixture-value',
      STRIPE_PRICE_ID_PRO_MONTHLY: 'price_month',
      STRIPE_PRICE_ID_PRO_YEARLY: 'price_year',
      NEXT_PUBLIC_FIREBASE_USE_EMULATORS: undefined,
      FIRESTORE_EMULATOR_HOST: '127.0.0.1:1234',
    },
    () => {
      expect(runtimeEnv.appOrigin).toBe('https://example.invalid');
      expect(runtimeEnv.firebase).toEqual({
        projectId: 'server-project',
        firestoreDatabaseId: 'server-database',
        webApiKey: 'server-api-key',
        storageBucket: 'server-bucket',
        clientEmail: 'example@example.invalid',
        privateKey: 'test-value',
        emulatorHost: undefined,
      });
      expect(clientEnv.firebaseProjectId).toBe('client-project');
      expect(clientEnv.firebaseStorageBucket).toBe('client-bucket');
      expect(mixedEnv.firebaseStorageBucket).toBe('client-bucket');
      expect(mixedEnv.firestoreDocumentsUrl).toBe(
        'https://firestore.googleapis.com/v1/projects/client-project/databases/client-database/documents',
      );
      expect(storageObjectUrl('共有/画像?#.png')).toBe(
        'https://firebasestorage.googleapis.com/v0/b/client-bucket/o/%E5%85%B1%E6%9C%89%2F%E7%94%BB%E5%83%8F%3F%23.png',
      );
      expect(clientEnv.googleAnalyticsId).toBe('G-TEST');
      expect(clientEnv.googleSiteVerification).toBeUndefined();
      expect(() => clientEnv.discordWebhookUrl).toThrow(
        '[env:client] Missing required environment variable: NEXT_PUBLIC_DISCORD_WEBHOOK_URL',
      );
      expect(() => runtimeEnv.stripe.secretKey).toThrow(
        '[env:runtime] Missing required environment variable: STRIPE_SECRET_KEY',
      );
      expect(runtimeEnv.stripe.webhookSecret).toBe('fixture-value');
      expect(runtimeEnv.stripe.priceIdProMonthly).toBe('price_month');
      expect(runtimeEnv.stripe.priceIdProYearly).toBe('price_year');
      expect(runtimeEnv.stripe.discordWebhookUrl).toBe('https://example.invalid/notification');
      expect(runtimeEnv.stripe.auditDiscordWebhookUrl).toBe('https://example.invalid/audit');
      setVariable('STRIPE_AUDIT_DISCORD_WEBHOOK_URL', 'http://example.invalid');
      expect(() => runtimeEnv.stripe.auditDiscordWebhookUrl).toThrow('must use HTTPS');
      setVariable('NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET');
      setVariable('NEXT_PUBLIC_FIREBASE_PROJECT_ID');
      setVariable('NEXT_PUBLIC_FIREBASE_FIRESTORE_DATABASE_ID');
      expect(mixedEnv.firestoreDocumentsUrl).toBe(
        'https://firestore.googleapis.com/v1/projects/server-project/databases/server-database/documents',
      );
      expect(mixedEnv.firebaseStorageBucket).toBe('server-bucket');
    },
  );
});

test('Emulatorは明示的に有効化し、接続情報が足りないときは通常環境へ接続しない', () => {
  const authUrl = 'http://127.0.0.1:11235';
  inEnvironment(
    {
      NEXT_PUBLIC_FIREBASE_USE_EMULATORS: 'false',
      NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL: undefined,
      NEXT_PUBLIC_FIREBASE_FIRESTORE_EMULATOR_HOST: '127.0.0.1',
      NEXT_PUBLIC_FIREBASE_FIRESTORE_EMULATOR_PORT: '11234',
      NEXT_PUBLIC_FIREBASE_STORAGE_EMULATOR_PORT: undefined,
      FIRESTORE_EMULATOR_HOST: '127.0.0.1:11234',
    },
    () => {
      expect(testEnv!.emulators).toBeUndefined();
      expect(runtimeEnv.firebase.emulatorHost).toBeUndefined();
      setVariable('NEXT_PUBLIC_FIREBASE_USE_EMULATORS', 'true');
      expect(() => testEnv!.emulators).toThrow(
        '[env:test] Missing required environment variable: NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL',
      );
      setVariable('NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL', authUrl);
      expect(testEnv!.emulators).toEqual({
        authUrl,
        firestoreHost: '127.0.0.1',
        firestorePort: 11234,
        storageHost: '127.0.0.1',
        storagePort: 9199,
      });
      setVariable('NEXT_PUBLIC_FIREBASE_STORAGE_EMULATOR_PORT', '11236');
      expect(testEnv!.emulators?.storagePort).toBe(11236);
      expect(runtimeEnv.firebase.emulatorHost).toBe('127.0.0.1:11234');
    },
  );
});
