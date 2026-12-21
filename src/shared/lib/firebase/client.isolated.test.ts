import { deleteApp } from 'firebase/app';

import { getFirebaseAuth } from './auth';

test('接続先の環境変数が残っていてもエミュレータが無効なら認証先を切り替えない', async () => {
  Object.assign(process.env, {
    NEXT_PUBLIC_FIREBASE_USE_EMULATORS: 'false',
    NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL: 'http://127.0.0.1:9099',
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: 'demo-local',
    NEXT_PUBLIC_FIREBASE_APP_ID: 'local',
    NEXT_PUBLIC_FIREBASE_API_KEY: 'local',
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: 'demo-local.invalid',
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: 'demo-local.invalid',
  });
  const auth = getFirebaseAuth();
  try {
    expect(auth.emulatorConfig).toBeNull();
    await auth.authStateReady();
    expect(auth.currentUser).toBeNull();
  } finally {
    await deleteApp(auth.app);
  }
});
