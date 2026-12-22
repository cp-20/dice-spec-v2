type EnvScope = 'build' | 'runtime' | 'client';

type EnvReaders = {
  [scope in EnvScope]: Record<string, () => string | undefined>;
};

// 変数名と公開範囲はこの表から型で制限する。ビルド時に置換できるよう環境変数を直接参照する。
const envReaders = {
  build: {
    NODE_ENV: () => process.env.NODE_ENV,
    SENTRY_AUTH_TOKEN: () => process.env.SENTRY_AUTH_TOKEN,
    SENTRY_RELEASE: () => process.env.SENTRY_RELEASE,
    CI: () => process.env.CI,
  },
  runtime: {
    APP_ORIGIN: () => process.env.APP_ORIGIN,
    STRIPE_SECRET_KEY: () => process.env.STRIPE_SECRET_KEY,
    STRIPE_WEBHOOK_SECRET: () => process.env.STRIPE_WEBHOOK_SECRET,
    STRIPE_PRICE_ID_PRO_MONTHLY: () => process.env.STRIPE_PRICE_ID_PRO_MONTHLY,
    STRIPE_PRICE_ID_PRO_YEARLY: () => process.env.STRIPE_PRICE_ID_PRO_YEARLY,
    STRIPE_DISCORD_WEBHOOK_URL: () => process.env.STRIPE_DISCORD_WEBHOOK_URL,
    STRIPE_AUDIT_DISCORD_WEBHOOK_URL: () => process.env.STRIPE_AUDIT_DISCORD_WEBHOOK_URL,
    FIREBASE_PROJECT_ID: () => process.env.FIREBASE_PROJECT_ID,
    FIREBASE_FIRESTORE_DATABASE_ID: () => process.env.FIREBASE_FIRESTORE_DATABASE_ID,
    FIREBASE_WEB_API_KEY: () => process.env.FIREBASE_WEB_API_KEY,
    FIREBASE_STORAGE_BUCKET: () => process.env.FIREBASE_STORAGE_BUCKET,
    FIREBASE_CLIENT_EMAIL: () => process.env.FIREBASE_CLIENT_EMAIL,
    FIREBASE_PRIVATE_KEY: () => process.env.FIREBASE_PRIVATE_KEY,
    FIRESTORE_EMULATOR_HOST: () => process.env.FIRESTORE_EMULATOR_HOST,
  },
  client: {
    NEXT_PUBLIC_FIREBASE_API_KEY: () => process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: () => process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: () => process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: () => process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    NEXT_PUBLIC_FIREBASE_APP_ID: () => process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
    NEXT_PUBLIC_FIREBASE_FIRESTORE_DATABASE_ID: () => process.env.NEXT_PUBLIC_FIREBASE_FIRESTORE_DATABASE_ID,
    NEXT_PUBLIC_GOOGLE_ANALYTICS_ID: () => process.env.NEXT_PUBLIC_GOOGLE_ANALYTICS_ID,
    NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION: () => process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION,
    NEXT_PUBLIC_DISCORD_WEBHOOK_URL: () => process.env.NEXT_PUBLIC_DISCORD_WEBHOOK_URL,
  },
} satisfies EnvReaders;

type EnvKeyMap = {
  [scope in EnvScope]: Extract<keyof (typeof envReaders)[scope], string>;
};

const optionalEnv = <S extends EnvScope>(key: EnvKeyMap[S], scope: S): string | undefined => {
  const readers: { [scope in EnvScope]: Record<EnvKeyMap[scope], () => string | undefined> } = envReaders;
  return readers[scope][key]();
};

const requiredEnv = <S extends EnvScope>(key: EnvKeyMap[S], scope: S): string => {
  const value = optionalEnv(key, scope);
  if (!value) {
    throw new Error(`[env:${scope}] Missing required environment variable: ${key}`);
  }
  return value;
};

export const buildEnv = {
  get nodeEnv(): string {
    return requiredEnv('NODE_ENV', 'build');
  },
  get sentryAuthToken(): string | undefined {
    return optionalEnv('SENTRY_AUTH_TOKEN', 'build');
  },
  /** ブラウザでは undefined になる。 */
  get sentryRelease(): string | undefined {
    return optionalEnv('SENTRY_RELEASE', 'build');
  },
  get ci(): string | undefined {
    return optionalEnv('CI', 'build');
  },
};

export const clientEnv = {
  get firebaseApiKey(): string {
    return requiredEnv('NEXT_PUBLIC_FIREBASE_API_KEY', 'client');
  },
  get firebaseAuthDomain(): string {
    return requiredEnv('NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN', 'client');
  },
  get firebaseProjectId(): string {
    return requiredEnv('NEXT_PUBLIC_FIREBASE_PROJECT_ID', 'client');
  },
  get firebaseStorageBucket(): string {
    return requiredEnv('NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET', 'client');
  },
  get firebaseAppId(): string {
    return requiredEnv('NEXT_PUBLIC_FIREBASE_APP_ID', 'client');
  },
  get firebaseFirestoreDatabaseId(): string {
    return requiredEnv('NEXT_PUBLIC_FIREBASE_FIRESTORE_DATABASE_ID', 'client');
  },
  get googleAnalyticsId(): string {
    return requiredEnv('NEXT_PUBLIC_GOOGLE_ANALYTICS_ID', 'client');
  },
  get googleSiteVerification(): string | undefined {
    return optionalEnv('NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION', 'client');
  },
  get discordWebhookUrl(): string {
    return requiredEnv('NEXT_PUBLIC_DISCORD_WEBHOOK_URL', 'client');
  },
};

const createTestEnv = () => {
  const requiredTestEnv = (name: string, value: string | undefined): string => {
    if (!value) throw new Error(`[env:test] Missing required environment variable: ${name}`);
    return value;
  };

  return {
    get servicesPort() {
      return process.env.NODE_ENV === 'test' ? process.env.TEST_SERVICES_PORT : undefined;
    },
    get emulators() {
      if (process.env.NEXT_PUBLIC_FIREBASE_USE_EMULATORS !== 'true') return undefined;

      return {
        authUrl: requiredTestEnv(
          'NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL',
          process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL,
        ),
        firestoreHost: requiredTestEnv(
          'NEXT_PUBLIC_FIREBASE_FIRESTORE_EMULATOR_HOST',
          process.env.NEXT_PUBLIC_FIREBASE_FIRESTORE_EMULATOR_HOST,
        ),
        // テストで管理する設定値なので、接続に必要な数値変換だけを行う。
        firestorePort: Number.parseInt(
          requiredTestEnv(
            'NEXT_PUBLIC_FIREBASE_FIRESTORE_EMULATOR_PORT',
            process.env.NEXT_PUBLIC_FIREBASE_FIRESTORE_EMULATOR_PORT,
          ),
          10,
        ),
        storageHost: '127.0.0.1',
        storagePort: Number(
          process.env.NEXT_PUBLIC_FIREBASE_STORAGE_EMULATOR_PORT ??
            process.env.TEST_FIREBASE_STORAGE_EMULATOR_PORT ??
            9199,
        ),
      };
    },
  };
};

// テスト時のみ使うので、Emulatorを有効にしない本番ビルドのコードから削られるようにする
export const testEnv =
  process.env.NODE_ENV !== 'production' || process.env.NEXT_PUBLIC_FIREBASE_USE_EMULATORS === 'true'
    ? createTestEnv()
    : undefined;

export const runtimeEnv = {
  get appOrigin(): string {
    return requiredEnv('APP_ORIGIN', 'runtime');
  },
  stripe: {
    get secretKey(): string {
      return requiredEnv('STRIPE_SECRET_KEY', 'runtime');
    },
    get webhookSecret(): string {
      return requiredEnv('STRIPE_WEBHOOK_SECRET', 'runtime');
    },
    get priceIdProMonthly(): string {
      return requiredEnv('STRIPE_PRICE_ID_PRO_MONTHLY', 'runtime');
    },
    get priceIdProYearly(): string {
      return requiredEnv('STRIPE_PRICE_ID_PRO_YEARLY', 'runtime');
    },
    get discordWebhookUrl(): string {
      if (testEnv?.servicesPort) return `http://127.0.0.1:${testEnv.servicesPort}/discord/notification`;
      return requiredEnv('STRIPE_DISCORD_WEBHOOK_URL', 'runtime');
    },
    get auditDiscordWebhookUrl(): string {
      if (testEnv?.servicesPort) return `http://127.0.0.1:${testEnv.servicesPort}/discord/audit`;
      const value = requiredEnv('STRIPE_AUDIT_DISCORD_WEBHOOK_URL', 'runtime');
      if (new URL(value).protocol !== 'https:') {
        throw new Error('[env:runtime] STRIPE_AUDIT_DISCORD_WEBHOOK_URL must use HTTPS.');
      }
      return value;
    },
  },
  firebase: {
    get emulatorHost(): string | undefined {
      return testEnv?.emulators ? optionalEnv('FIRESTORE_EMULATOR_HOST', 'runtime') : undefined;
    },
    get projectId(): string {
      return requiredEnv('FIREBASE_PROJECT_ID', 'runtime');
    },
    get firestoreDatabaseId(): string {
      return requiredEnv('FIREBASE_FIRESTORE_DATABASE_ID', 'runtime');
    },
    get webApiKey(): string {
      return requiredEnv('FIREBASE_WEB_API_KEY', 'runtime');
    },
    get storageBucket(): string {
      return requiredEnv('FIREBASE_STORAGE_BUCKET', 'runtime');
    },
    get clientEmail(): string | undefined {
      return optionalEnv('FIREBASE_CLIENT_EMAIL', 'runtime');
    },
    get privateKey(): string | undefined {
      return optionalEnv('FIREBASE_PRIVATE_KEY', 'runtime');
    },
  },
};

export const mixedEnv = {
  get firestoreDocumentsUrl(): string {
    const emulator = testEnv?.emulators;
    const origin = emulator
      ? `http://${emulator.firestoreHost}:${emulator.firestorePort}`
      : 'https://firestore.googleapis.com';
    const project = optionalEnv('NEXT_PUBLIC_FIREBASE_PROJECT_ID', 'client') ?? runtimeEnv.firebase.projectId;
    const database =
      optionalEnv('NEXT_PUBLIC_FIREBASE_FIRESTORE_DATABASE_ID', 'client') ?? runtimeEnv.firebase.firestoreDatabaseId;
    return `${origin}/v1/projects/${project}/databases/${database}/documents`;
  },
  get firebaseStorageBucket(): string {
    return (
      optionalEnv('NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET', 'client') ?? requiredEnv('FIREBASE_STORAGE_BUCKET', 'runtime')
    );
  },
};
