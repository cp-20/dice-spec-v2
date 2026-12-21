import { randomUUID } from 'node:crypto';

import type { UserDocument } from '@/features/user/firebase/schema';
import { e2eFirebaseEnv, testProjectId } from '@/test/firebaseConfig';

import { test as base } from './app';

const {
  NEXT_PUBLIC_FIREBASE_FIRESTORE_DATABASE_ID: databaseId,
  NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL: authOrigin,
  NEXT_PUBLIC_FIREBASE_FIRESTORE_EMULATOR_HOST: host,
  NEXT_PUBLIC_FIREBASE_FIRESTORE_EMULATOR_PORT: port,
} = e2eFirebaseEnv;
const firestoreOrigin = `http://${host}:${port}`;
// `/` は認証を必要としないため、E2E用にAuthを常時起動せず、認証を利用するCCFOLIA画面でログインする。
const appPath = '/ccfolia';

type FirestoreValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { nullValue: null }
  | { timestampValue: string }
  | { arrayValue: { values?: FirestoreValue[] } }
  | { mapValue: { fields: Record<string, FirestoreValue> } };

type FirestoreDocument = {
  name: string;
};

export type SeedCharacter = {
  id: string;
  name: string;
  revision?: number;
  memo?: string;
  commands?: string;
  color?: string;
};

export type FirebaseE2eUser = {
  uid: string;
  email: string;
  seedCharacters: (characters: SeedCharacter[]) => Promise<void>;
  setPlan: (plan: UserDocument['plan']) => Promise<void>;
  signIn: () => Promise<void>;
};

const ownerHeaders = {
  Authorization: 'Bearer owner',
  'Content-Type': 'application/json',
};

export const firestoreDocumentUrl = (documentPath: string) =>
  `${firestoreOrigin}/v1/projects/${testProjectId}/databases/${databaseId}/documents/${documentPath}`;

const requestJson = async <T>(url: string, init?: RequestInit): Promise<T> => {
  const response = await fetch(url, init);
  if (!response.ok) {
    throw new Error(`E2E Firebase request failed: ${response.status} ${await response.text()}`);
  }
  return (await response.json()) as T;
};

const patchDocument = async (documentPath: string, fields: Record<string, FirestoreValue>) => {
  await requestJson(firestoreDocumentUrl(documentPath), {
    method: 'PATCH',
    headers: ownerHeaders,
    body: JSON.stringify({ fields }),
  });
};

const deleteDocument = async (documentName: string) => {
  const response = await fetch(`${firestoreOrigin}/v1/${documentName}`, {
    method: 'DELETE',
    headers: ownerHeaders,
  });
  if (!response.ok && response.status !== 404) {
    throw new Error(`E2E Firebase document delete failed: ${response.status} ${await response.text()}`);
  }
};

const userFields = (uid: string): Record<string, FirestoreValue> => {
  const now = new Date().toISOString();
  return {
    id: { stringValue: uid },
    name: { stringValue: `E2E User ${uid.slice(0, 8)}` },
    plan: { stringValue: 'free' },
    createdAt: { timestampValue: now },
    updatedAt: { timestampValue: now },
    stripeCustomerId: { stringValue: `cus_e2e_${uid}` },
    stripeSubscriptionId: { stringValue: '' },
    analysisCount: { integerValue: '0' },
    analysisCountSyncAnalysisId: { nullValue: null },
    ccfoliaCharacterCount: { integerValue: '0' },
    ccfoliaCharacterCountSyncCharacterId: { nullValue: null },
  };
};

const characterFields = (character: SeedCharacter): Record<string, FirestoreValue> => {
  const now = new Date().toISOString();
  return {
    id: { stringValue: character.id },
    schemaVersion: { integerValue: '1' },
    revision: { integerValue: String(character.revision ?? 1) },
    name: { stringValue: character.name },
    memo: { stringValue: character.memo ?? '' },
    initiative: { nullValue: null },
    externalUrl: { stringValue: '' },
    status: {
      arrayValue: {
        values: [
          {
            mapValue: {
              fields: {
                label: { stringValue: 'HP' },
                value: { integerValue: '10' },
                max: { integerValue: '10' },
              },
            },
          },
        ],
      },
    },
    params: { arrayValue: {} },
    color: { stringValue: character.color ?? '#888888' },
    commands: { stringValue: character.commands ?? '' },
    createdAt: { timestampValue: now },
    updatedAt: { timestampValue: now },
  };
};

const listCharacterDocuments = async (uid: string): Promise<FirestoreDocument[]> => {
  const response = await fetch(`${firestoreDocumentUrl(`users/${uid}/ccfoliaCharacters`)}?pageSize=1000`, {
    headers: ownerHeaders,
  });
  if (response.status === 404) return [];
  if (!response.ok) {
    throw new Error(`E2E Firebase document list failed: ${response.status} ${await response.text()}`);
  }
  const body = (await response.json()) as { documents?: FirestoreDocument[] };
  return body.documents ?? [];
};

const seedCharactersForUser = async (uid: string, characters: SeedCharacter[]) => {
  const existingDocuments = await listCharacterDocuments(uid);
  await Promise.all(existingDocuments.map(({ name }) => deleteDocument(name)));
  await Promise.all(
    characters.map((character) =>
      patchDocument(`users/${uid}/ccfoliaCharacters/${character.id}`, characterFields(character)),
    ),
  );
  await patchDocument(
    `users/${uid}?updateMask.fieldPaths=ccfoliaCharacterCount&updateMask.fieldPaths=ccfoliaCharacterCountSyncCharacterId`,
    {
      ccfoliaCharacterCount: { integerValue: String(characters.length) },
      ccfoliaCharacterCountSyncCharacterId: { nullValue: null },
    },
  );
};

const createAuthUser = async (email: string, password: string): Promise<string> => {
  const response = await requestJson<{ localId: string }>(
    `${authOrigin}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=${e2eFirebaseEnv.NEXT_PUBLIC_FIREBASE_API_KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        password,
        returnSecureToken: true,
      }),
    },
  );
  return response.localId;
};

// 同じワーカーで繰り返しても保存件数や解析結果を別のテストに引き継がない。
export const test = base.extend<{ firebaseUser: FirebaseE2eUser }>({
  firebaseUser: async ({ page }, use) => {
    const email = `dice-spec-e2e-${randomUUID()}@dicespec.test`;
    const password = randomUUID();
    // 未ログインでの初期表示とテスト利用者の準備は独立している。両方が終わってからログインする。
    const account = createAuthUser(email, password).then(async (uid) => {
      await patchDocument(`users/${uid}`, userFields(uid));
      return uid;
    });
    const signIn = async () => {
      await Promise.all([page.goto(appPath), account]);
      await page.waitForFunction(() => typeof window.__diceSpecFirebaseEmulatorSignIn === 'function');
      await page.evaluate(
        async ({ email, password }) => {
          await window.__diceSpecFirebaseEmulatorSignIn?.(email, password);
        },
        { email, password },
      );
      await page.getByRole('button', { name: 'アカウントに新規保存' }).waitFor();
    };

    await signIn();
    const uid = await account;
    await use({
      uid,
      email,
      signIn,
      seedCharacters: (characters) => seedCharactersForUser(uid, characters),
      setPlan: (plan) => patchDocument(`users/${uid}?updateMask.fieldPaths=plan`, { plan: { stringValue: plan } }),
    });
  },
});

export { expect } from './app';
