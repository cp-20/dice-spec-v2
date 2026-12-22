import { FirebaseError } from 'firebase/app';
import {
  collection,
  doc,
  type DocumentReference,
  type DocumentSnapshot,
  type Transaction,
  increment,
  runTransaction,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import * as v from 'valibot';

import {
  CCFOLIA_CHARACTER_SCHEMA_VERSION,
  CCFOLIA_CHARACTER_SAVE_LIMIT_FREE,
  type CcfoliaCharacterData,
  ccfoliaCharacterDataSchema,
} from '@/features/ccfolia/model';
import { FIREBASE_COLLECTIONS } from '@/shared/lib/firebase/collections';
import { getFirebaseFirestore } from '@/shared/lib/firebase/firestore';

import { CcfoliaCharacterConflictError, CcfoliaCharacterLimitError, CcfoliaCharacterNotFoundError } from './errors';
import {
  type CcfoliaCharacterDocument,
  type NewCcfoliaCharacterDocument,
  parseCcfoliaCharacterDocument,
} from './schema';

const readAfterPermissionDenied = (ref: DocumentReference, error: unknown) => {
  if (!(error instanceof FirebaseError) || error.code !== 'permission-denied') throw error;
  return runTransaction(ref.firestore, (transaction) => transaction.get(ref)).catch(() => {
    throw error;
  });
};

export const createCcfoliaCharacter = async (uid: string, data: CcfoliaCharacterData) => {
  const firestore = getFirebaseFirestore();
  const characterRef = doc(
    collection(firestore, FIREBASE_COLLECTIONS.users, uid, FIREBASE_COLLECTIONS.ccfoliaCharacters),
  );
  const userRef = doc(firestore, FIREBASE_COLLECTIONS.users, uid);
  const document: NewCcfoliaCharacterDocument = {
    ...data,
    id: characterRef.id,
    schemaVersion: CCFOLIA_CHARACTER_SCHEMA_VERSION,
    revision: 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(firestore);
  batch.set(characterRef, document);
  batch.update(userRef, {
    ccfoliaCharacterCount: increment(1),
    ccfoliaCharacterCountSyncCharacterId: characterRef.id,
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    // 別タブが最後の無料枠を先に使った場合は、権限エラーではなく保存上限として表示する。
    const latestData = (await readAfterPermissionDenied(userRef, error)).data();
    if (
      latestData?.plan !== 'pro' &&
      typeof latestData?.ccfoliaCharacterCount === 'number' &&
      latestData.ccfoliaCharacterCount >= CCFOLIA_CHARACTER_SAVE_LIMIT_FREE
    ) {
      throw new CcfoliaCharacterLimitError();
    }
    throw error;
  }
  return characterRef.id;
};

export type CharacterVersion = {
  characterId: string;
  expectedRevision: number;
};

export type UpdateCcfoliaCharacter = CharacterVersion & { data: CcfoliaCharacterData };

// 保存スキーマで管理用の項目を除き、オブジェクトのキー順だけをそろえる。
const characterContents = (data: CcfoliaCharacterData) => JSON.stringify(v.parse(ccfoliaCharacterDataSchema, data));

const getWriteTarget = (snapshot: DocumentSnapshot, input: CharacterVersion | UpdateCcfoliaCharacter) => {
  if (!snapshot.exists()) throw new CcfoliaCharacterNotFoundError();
  const current = parseCcfoliaCharacterDocument(snapshot.data(), snapshot.id);
  if (current.revision === input.expectedRevision) return current;
  if (
    'data' in input &&
    current.revision === input.expectedRevision + 1 &&
    characterContents(current) === characterContents(input.data)
  ) {
    return null;
  }
  throw new CcfoliaCharacterConflictError();
};

const changeCharacter = async (
  uid: string,
  input: CharacterVersion | UpdateCcfoliaCharacter,
  change: (transaction: Transaction, ref: DocumentReference, current: CcfoliaCharacterDocument) => void,
) => {
  const firestore = getFirebaseFirestore();
  const ref = doc(
    firestore,
    FIREBASE_COLLECTIONS.users,
    uid,
    FIREBASE_COLLECTIONS.ccfoliaCharacters,
    input.characterId,
  );
  try {
    await runTransaction(firestore, async (transaction) => {
      const current = getWriteTarget(await transaction.get(ref), input);
      if (current) change(transaction, ref, current);
    });
  } catch (error) {
    // 同時更新時、トランザクションの再試行より先に Rules の版チェックで拒否されることがある。
    // 最新版を読めない場合や版が変わっていない場合は、元の権限エラーを維持する。
    const latest = await readAfterPermissionDenied(ref, error);
    if (getWriteTarget(latest, input)) throw error;
  }
};

export const updateCcfoliaCharacter = async (uid: string, input: UpdateCcfoliaCharacter) => {
  const nextRevision = input.expectedRevision + 1;
  await changeCharacter(uid, input, (transaction, ref, current) => {
    transaction.set(ref, {
      ...input.data,
      id: input.characterId,
      schemaVersion: CCFOLIA_CHARACTER_SCHEMA_VERSION,
      revision: nextRevision,
      createdAt: current.createdAt,
      updatedAt: serverTimestamp(),
    });
  });
  return nextRevision;
};

export const deleteCcfoliaCharacter = async (uid: string, input: CharacterVersion) => {
  const userRef = doc(getFirebaseFirestore(), FIREBASE_COLLECTIONS.users, uid);
  await changeCharacter(uid, input, (transaction, ref) => {
    transaction.delete(ref);
    transaction.update(userRef, {
      ccfoliaCharacterCount: increment(-1),
      ccfoliaCharacterCountSyncCharacterId: input.characterId,
      updatedAt: serverTimestamp(),
    });
  });
};
