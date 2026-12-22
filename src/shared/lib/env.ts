export const requiredEnv = (name: string, value: string | undefined) => {
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
};

// ビルドで値に置き換わるのは process.env.変数名 と書いた箇所だけなので、変数名を渡して読む形にはできない。
export const clientEnv = {
  get firebaseApiKey() {
    return requiredEnv('NEXT_PUBLIC_FIREBASE_API_KEY', process.env.NEXT_PUBLIC_FIREBASE_API_KEY);
  },
  get firebaseAuthDomain() {
    return requiredEnv('NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN', process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN);
  },
  get firebaseProjectId() {
    return requiredEnv('NEXT_PUBLIC_FIREBASE_PROJECT_ID', process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID);
  },
  get firebaseStorageBucket() {
    return requiredEnv('NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET', process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET);
  },
  get firebaseAppId() {
    return requiredEnv('NEXT_PUBLIC_FIREBASE_APP_ID', process.env.NEXT_PUBLIC_FIREBASE_APP_ID);
  },
  get firebaseFirestoreDatabaseId() {
    return requiredEnv(
      'NEXT_PUBLIC_FIREBASE_FIRESTORE_DATABASE_ID',
      process.env.NEXT_PUBLIC_FIREBASE_FIRESTORE_DATABASE_ID,
    );
  },
  get googleAnalyticsId() {
    return requiredEnv('NEXT_PUBLIC_GOOGLE_ANALYTICS_ID', process.env.NEXT_PUBLIC_GOOGLE_ANALYTICS_ID);
  },
  get googleSiteVerification() {
    return process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION;
  },
  get discordWebhookUrl() {
    return requiredEnv('NEXT_PUBLIC_DISCORD_WEBHOOK_URL', process.env.NEXT_PUBLIC_DISCORD_WEBHOOK_URL);
  },
};

const createTestEnv = () => ({
  get servicesPort() {
    return process.env.NODE_ENV === 'test' ? process.env.TEST_SERVICES_PORT : undefined;
  },
  get emulators() {
    if (process.env.NEXT_PUBLIC_FIREBASE_USE_EMULATORS !== 'true') return undefined;

    return {
      authUrl: requiredEnv(
        'NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL',
        process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL,
      ),
      firestoreHost: requiredEnv(
        'NEXT_PUBLIC_FIREBASE_FIRESTORE_EMULATOR_HOST',
        process.env.NEXT_PUBLIC_FIREBASE_FIRESTORE_EMULATOR_HOST,
      ),
      firestorePort: Number(
        requiredEnv(
          'NEXT_PUBLIC_FIREBASE_FIRESTORE_EMULATOR_PORT',
          process.env.NEXT_PUBLIC_FIREBASE_FIRESTORE_EMULATOR_PORT,
        ),
      ),
      storageHost: '127.0.0.1',
      storagePort: Number(
        process.env.NEXT_PUBLIC_FIREBASE_STORAGE_EMULATOR_PORT ??
          process.env.TEST_FIREBASE_STORAGE_EMULATOR_PORT ??
          9199,
      ),
    };
  },
});

// テスト時のみ使うので、Emulatorを有効にしない本番ビルドのコードから削られるようにする
export const testEnv =
  process.env.NODE_ENV !== 'production' || process.env.NEXT_PUBLIC_FIREBASE_USE_EMULATORS === 'true'
    ? createTestEnv()
    : undefined;
