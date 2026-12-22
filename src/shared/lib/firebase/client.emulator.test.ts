import { deleteApp, getApps, initializeApp } from 'firebase/app';
import { createUserWithEmailAndPassword, deleteUser, signOut } from 'firebase/auth';
import { doc, getDocFromServer, terminate } from 'firebase/firestore';
import { getMetadata, ref } from 'firebase/storage';

import { clientEnv, testEnv } from '@/shared/lib/env';
import { initializeFirebaseTestEnvironment } from '@/test/firebase';

import { getFirebaseAuth } from './auth';
import { getFirebaseFirestore } from './firestore';
import { getFirebaseStorage } from './storage/client';
import { storagePaths } from './storage/paths';

const emulators = testEnv?.emulators;
if (!emulators || !clientEnv.firebaseProjectId.startsWith('demo-')) throw new Error('Emulator 専用です');

const { hostname, port } = new URL(emulators.authUrl);
const expectedAuth = { protocol: 'http', host: hostname, port: Number(port), options: { disableWarnings: true } };

beforeAll(async () => {
  const environment = await initializeFirebaseTestEnvironment();
  return () => environment.cleanup();
});

afterEach(async () => {
  for (const app of getApps()) await deleteApp(app);
  delete window.__diceSpecFirebaseEmulatorSignIn;
});

test('別名のアプリが先にあっても、各サービスは同じ既定アプリを初期化する', () => {
  const named = initializeApp({ projectId: clientEnv.firebaseProjectId }, 'other');
  const auth = getFirebaseAuth();
  expect(auth.app).not.toBe(named);
  expect(getFirebaseFirestore().app).toBe(auth.app);
  expect(getFirebaseStorage().app).toBe(auth.app);
  expect(getApps()).toHaveLength(2);
});

test('アプリを作り直したら全サービスを接続し直し、E2E用のログインも新しい認証先を使う', async () => {
  const email = `${crypto.randomUUID()}@example.invalid`;
  const password = crypto.randomUUID();
  const original = getFirebaseAuth();
  expect(original.emulatorConfig).toEqual(expectedAuth);
  const { user } = await createUserWithEmailAndPassword(original, email, password);
  await signOut(original);
  await terminate(getFirebaseFirestore());
  getFirebaseStorage();
  await deleteApp(original.app);

  const auth = getFirebaseAuth();
  expect(auth).not.toBe(original);
  expect(auth.emulatorConfig).toEqual(expectedAuth);
  await window.__diceSpecFirebaseEmulatorSignIn!(email, password);
  expect(auth.currentUser?.uid).toBe(user.uid);
  const db = getFirebaseFirestore();
  const storage = getFirebaseStorage();
  try {
    // oxlint-disable-next-line dice/read-saved -- 作り直したアプリの認証でRulesを通ることを確かめる。
    expect((await getDocFromServer(doc(db, 'users', user.uid))).exists()).toBe(false);
    // oxlint-disable-next-line dice/read-saved -- 他の利用者の文書がRulesに拒否されることを確かめる。
    await expect(getDocFromServer(doc(db, 'users', 'another-user'))).rejects.toMatchObject({
      code: 'permission-denied',
    });
    await expect(getMetadata(ref(storage, storagePaths.getAvatarPath(user.uid, 'avatar')))).rejects.toMatchObject({
      code: 'storage/object-not-found',
    });
    expect(getFirebaseAuth()).toBe(auth);
    expect(getFirebaseFirestore()).toBe(db);
    expect(getFirebaseStorage()).toBe(storage);
  } finally {
    await terminate(db);
    await deleteUser(auth.currentUser!);
  }
});
