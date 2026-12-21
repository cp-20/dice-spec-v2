import e2e from '../../firebase/firebase-e2e.json' with { type: 'json' };
import integration from '../../firebase/firebase-integration.json' with { type: 'json' };
import stripe from '../../firebase/firebase-stripe-e2e.json' with { type: 'json' };

export const integrationProjectId = 'demo-dice-spec-integration';
export const testProjectId = process.env.TEST_FIREBASE_PROJECT_ID ?? 'demo-dice-spec-v2';

const firebaseEnv = (
  projectId: string,
  { emulators, firestore }: typeof integration | typeof e2e | typeof stripe,
  overrides: Partial<NodeJS.ProcessEnv> = {},
) => ({
  NEXT_PUBLIC_FIREBASE_API_KEY: overrides.TEST_FIREBASE_API_KEY ?? 'test-api-key',
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: overrides.TEST_FIREBASE_AUTH_DOMAIN ?? `${projectId}.firebaseapp.com`,
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: projectId,
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: overrides.TEST_FIREBASE_STORAGE_BUCKET ?? `${projectId}.appspot.com`,
  NEXT_PUBLIC_FIREBASE_APP_ID: overrides.TEST_FIREBASE_APP_ID ?? 'test-app-id',
  NEXT_PUBLIC_FIREBASE_FIRESTORE_DATABASE_ID: 'database' in firestore ? firestore.database : '(default)',
  NEXT_PUBLIC_FIREBASE_USE_EMULATORS: 'true',
  NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL: `http://${emulators.auth.host}:${overrides.TEST_FIREBASE_AUTH_EMULATOR_PORT ?? emulators.auth.port}`,
  NEXT_PUBLIC_FIREBASE_FIRESTORE_EMULATOR_HOST: emulators.firestore.host,
  NEXT_PUBLIC_FIREBASE_FIRESTORE_EMULATOR_PORT:
    overrides.TEST_FIREBASE_FIRESTORE_E2E_PORT ?? String(emulators.firestore.port),
  NEXT_PUBLIC_FIREBASE_STORAGE_EMULATOR_PORT:
    overrides.TEST_FIREBASE_STORAGE_EMULATOR_PORT ?? String(emulators.storage.port),
});

// 結合テストはファイルごとに文書、Rules、バケットを分離し、E2E用の環境変数を引き継がない。
export const firebaseTestEnv = (projectId = 'demo-dice-' + crypto.randomUUID().slice(0, 18)) =>
  firebaseEnv(projectId, integration);

export const e2eFirebaseEnv = firebaseEnv(testProjectId, process.env.STRIPE_E2E === 'true' ? stripe : e2e, process.env);
export const testBucket = e2eFirebaseEnv.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
