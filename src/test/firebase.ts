import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { cleanup } from '@testing-library/react';
import { deleteApp, getApp } from 'firebase/app';
import { deleteUser, signInAnonymously } from 'firebase/auth';
import { doc, type DocumentData, getDocFromServer, terminate } from 'firebase/firestore';

import { clientEnv } from '@/shared/lib/env';
import { getFirebaseAuth } from '@/shared/lib/firebase/auth';
import { getFirebaseFirestore } from '@/shared/lib/firebase/firestore';

import config from '../../firebase/firebase-integration.json';
import firestoreRules from '../../firebase/firestore.rules?raw';
import { clearStorage } from '../../firebase/test/clear-storage';
import { userDoc } from '../../firebase/test/firestore-fixtures';

export const initializeFirebaseTestEnvironment = (rules = firestoreRules) => {
  const { firestore, storage } = config.emulators;
  const projectId = clientEnv.firebaseProjectId;
  if (!projectId.startsWith('demo-') || process.env.NEXT_PUBLIC_FIREBASE_USE_EMULATORS !== 'true') {
    throw new Error('Firebase Integration は demo プロジェクトの Emulator 専用です');
  }
  // CLI が起動時に設定する既定プロジェクトと同じ Rules を、分離したプロジェクトにも適用する。
  return initializeTestEnvironment({ projectId, firestore: { ...firestore, rules }, storage });
};

// 失敗時の動作を試す間だけ、テストファイル専用のプロジェクトに厳しい権限を設定する。
export const withRestrictedFirestore = async (access: 'readOwnUser' | 'none', run: () => Promise<void>) => {
  const allow = access === 'readOwnUser' ? 'allow get: if request.auth.uid == uid;' : 'allow read, write: if false;';
  const rules =
    "rules_version = '2'; service cloud.firestore { match /databases/{db}/documents/users/{uid} { " + allow + ' } }';
  await (await initializeFirebaseTestEnvironment(rules)).cleanup();
  try {
    await run();
  } finally {
    await (await initializeFirebaseTestEnvironment()).cleanup();
  }
};

export const waitForSubscription = async (path: string) =>
  // oxlint-disable-next-line dice/read-saved -- 購読中の文書では、再接続した購読がサーバーと同期するまで待てる。
  (await getDocFromServer(doc(getFirebaseFirestore(), path))).data();

export const setupFirebaseIntegration = () => {
  let environment: RulesTestEnvironment;
  beforeAll(async () => {
    environment = await initializeFirebaseTestEnvironment();
  });

  beforeEach(async () => {
    await signInAnonymously(getFirebaseAuth());
  });

  afterEach(async () => {
    // サインアウトの通知より先にUIの購読を解除する。
    cleanup();
    const user = getFirebaseAuth().currentUser;
    if (user) await deleteUser(user);
    await Promise.all([
      environment.clearFirestore(),
      clearStorage(environment, `gs://${clientEnv.firebaseStorageBucket}`),
    ]);
  });

  afterAll(async () => {
    await terminate(getFirebaseFirestore());
    await deleteApp(getApp());
    await environment?.cleanup();
  });

  const read = async (path: string) => {
    let data: DocumentData | undefined;
    await environment.withSecurityRulesDisabled(async (context) => {
      data = (await context.firestore().doc(path).get()).data();
    });
    return data;
  };

  return {
    uid: () => getFirebaseAuth().currentUser!.uid,
    storageFor: (uid: string) =>
      environment.authenticatedContext(uid).storage(`gs://${clientEnv.firebaseStorageBucket}`),
    seedLegacyOgImage: (id: string, ownerUid: string, visibilityLevel = 'public') =>
      environment.withSecurityRulesDisabled(async (context) => {
        const storage = context.storage(`gs://${clientEnv.firebaseStorageBucket}`);
        await storage.ref('analysis-og-images/' + id).putString('AA==', 'base64', {
          contentType: 'image/png',
          customMetadata: { ownerUid, visibilityLevel },
        });
      }),
    storagePaths: async (prefix: string) => {
      const paths: string[] = [];
      await environment.withSecurityRulesDisabled(async (context) => {
        const storage = context.storage(`gs://${clientEnv.firebaseStorageBucket}`);
        const collect = async (path: string) => {
          const { items, prefixes } = await storage.ref(path).listAll();
          paths.push(...items.map((item) => item.fullPath));
          for (const subdirectory of prefixes) await collect(subdirectory.fullPath);
        };
        await collect(prefix);
      });
      return paths;
    },
    seedUser: (overrides: Record<string, unknown> = {}) => {
      const id = getFirebaseAuth().currentUser!.uid;
      return environment.withSecurityRulesDisabled(async (context) => {
        await context
          .firestore()
          .doc(`users/${id}`)
          .set(userDoc({ id, stripeCustomerId: 'cus_existing', avatarUrl: '', ...overrides }));
      });
    },
    read,
    exists: async (path: string) => (await read(path)) !== undefined,
    remove: (path: string) =>
      environment.withSecurityRulesDisabled(async (context) => {
        await context.firestore().doc(path).delete();
      }),
    // 同期通信で画面の処理を止め、別の接続の変更が確定しても購読にはまだ届いていない状態を作る。
    updateUnnoticed: (path: string, fields: Record<string, string | boolean>) => {
      const { host, port } = config.emulators.firestore;
      const mask = Object.keys(fields).map((name) => 'updateMask.fieldPaths=' + name);
      const request = new XMLHttpRequest();
      request.open(
        'PATCH',
        `http://${host}:${port}/v1/projects/${clientEnv.firebaseProjectId}/databases/(default)/documents/${path}?${mask.join('&')}`,
        false,
      );
      request.setRequestHeader('Authorization', 'Bearer owner');
      request.send(
        JSON.stringify({
          fields: Object.fromEntries(
            Object.entries(fields).map(([name, value]) => [
              name,
              typeof value === 'string' ? { stringValue: value } : { booleanValue: value },
            ]),
          ),
        }),
      );
      expect(request.status).toBe(200);
    },
    // 多数の文書を別々の Firebase アプリから書くとブラウザの同時接続数を使い切るため、一括で確定する。
    seedMany: (documents: { path: string; data: Record<string, unknown> }[]) =>
      environment.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        const batch = db.batch();
        for (const { path, data } of documents) batch.set(db.doc(path), data);
        await batch.commit();
      }),
    seed: (path: string, data: Record<string, unknown>) =>
      environment.withSecurityRulesDisabled(async (context) => {
        await context.firestore().doc(path).set(data);
      }),
  };
};
