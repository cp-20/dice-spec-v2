import {
  convertToFirestoreDocument,
  convertFromFirestoreDocument,
  type FirestoreResponse,
  type FirestoreConfig,
  getFirestoreBasePath,
  getFirestoreToken,
} from 'firebase-rest-firestore';

import { clientEnv, runtimeEnv, testEnv } from '@/shared/lib/env';
import { FIREBASE_COLLECTIONS } from '@/shared/lib/firebase/collections';

export const getFirestoreConfig = (): FirestoreConfig => {
  if (testEnv?.emulators) {
    // 管理用プロキシの設定漏れで実サービスに接続せず、クライアントと同じプロジェクトを使う。
    const emulatorHost = runtimeEnv.firebase.emulatorHost;
    if (!emulatorHost) throw new Error('Missing FIRESTORE_EMULATOR_HOST');
    const projectId = clientEnv.firebaseProjectId;
    if (!projectId.startsWith('demo-')) throw new Error('Emulator requires a demo project');
    const emulator = new URL(`http://${emulatorHost}`);
    return {
      projectId,
      databaseId: clientEnv.firebaseFirestoreDatabaseId,
      clientEmail: '',
      privateKey: '',
      useEmulator: true,
      emulatorHost: emulator.hostname,
      // サーバーは管理権限を付ける E2E プロキシ、ブラウザは Rules を適用する Emulator に直接接続する。
      emulatorPort: Number(emulator.port),
    };
  }

  const { projectId, firestoreDatabaseId: databaseId, clientEmail, privateKey } = runtimeEnv.firebase;
  if (!clientEmail || !privateKey) {
    throw new Error('Missing Firestore REST configuration in environment variables');
  }

  return {
    projectId,
    databaseId,
    clientEmail,
    privateKey: privateKey.replace(/\\n/g, '\n'),
  };
};

const firestore = async () => {
  const config = getFirestoreConfig();
  const base = getFirestoreBasePath(config.projectId, config.databaseId, config);
  const headers = { 'Content-Type': 'application/json', authorization: `Bearer ${await getFirestoreToken(config)}` };
  return { base, headers };
};

const readDocument = async (collection: string, id: string) => {
  const { base, headers } = await firestore();
  const response = await fetch(`${base}/${collection}/${encodeURIComponent(id)}`, { headers });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Failed to read billing document (${response.status})`);
  return (await response.json()) as FirestoreResponse;
};

export const getUserById = async (userId: string) => {
  const snapshot = await readDocument(FIREBASE_COLLECTIONS.users, userId);
  if (!snapshot) return null;
  const { plan, stripeSubscriptionId, stripeCustomerId } = convertFromFirestoreDocument(snapshot);
  return { plan, stripeSubscriptionId, stripeCustomerId, updateTime: snapshot.updateTime };
};

export const getSubscriptionUser = async (userId: string) => {
  const user = await getUserById(userId);
  if (!user?.updateTime) throw new Error('User not found');
  return { ...user, updateTime: user.updateTime };
};

export const getStripeCustomerIdByUserId = async (userId: string) => {
  const value = (await getUserById(userId))?.stripeCustomerId;
  return typeof value === 'string' && value.length > 0 ? value : undefined;
};

type BillingUpdate =
  | { stripeCustomerId: string }
  | { plan: 'free' | 'pro'; stripeSubscriptionId: string; updatedAt: Date };

export const updateUserById = async (userId: string, data: BillingUpdate) => {
  // SDK の update は読んだ文書全体を書き戻すため、並行する顧客作成やプロフィール変更が消える。
  // 存在確認と対象フィールドだけの変更を1回の書き込みで行う。
  const { base, headers } = await firestore();
  const url = new URL(`${base}/${FIREBASE_COLLECTIONS.users}/${encodeURIComponent(userId)}`);
  url.searchParams.set('currentDocument.exists', 'true');
  for (const field of Object.keys(data)) url.searchParams.append('updateMask.fieldPaths', field);
  const response = await fetch(url, {
    method: 'PATCH',
    headers,
    body: JSON.stringify(convertToFirestoreDocument(data)),
  });
  if (response.status === 404) throw new Error('User not found');
  if (!response.ok) throw new Error(`Failed to update billing fields (${response.status})`);
};

export type SubscriptionChange = {
  userId: string;
  updateTime: string;
  plan: 'free' | 'pro';
  stripeSubscriptionId: string;
};

export const hasProcessedEvent = async (eventId: string) =>
  (await readDocument(FIREBASE_COLLECTIONS.stripeWebhookEvents, eventId)) !== null;

// 同時配信でもプラン変更と処理済み記録を一度に確定する。先に読み取った別の契約で上書きしない。
export const commitWebhookEvent = async (eventId: string, change?: SubscriptionChange) => {
  const { base, headers } = await firestore();
  const documents = new URL(base).pathname.slice('/v1/'.length);
  const receipt = {
    update: { name: `${documents}/${FIREBASE_COLLECTIONS.stripeWebhookEvents}/${eventId}`, fields: {} },
    updateTransforms: [{ fieldPath: 'processedAt', setToServerValue: 'REQUEST_TIME' }],
    currentDocument: { exists: false },
  };
  const writes = change
    ? [
        receipt,
        {
          update: {
            name: `${documents}/${FIREBASE_COLLECTIONS.users}/${change.userId}`,
            ...convertToFirestoreDocument({ plan: change.plan, stripeSubscriptionId: change.stripeSubscriptionId }),
          },
          updateMask: { fieldPaths: ['plan', 'stripeSubscriptionId'] },
          updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
          currentDocument: { updateTime: change.updateTime },
        },
      ]
    : [receipt];

  const response = await fetch(base + ':commit', { method: 'POST', headers, body: JSON.stringify({ writes }) });
  if (response.ok) return true;
  // 文書が競合した場合は、実際に同じIDの確定を確認できた場合だけ成功として応答する。
  if (await hasProcessedEvent(eventId)) return false;
  throw new Error(`Failed to commit Stripe event (${response.status})`);
};
