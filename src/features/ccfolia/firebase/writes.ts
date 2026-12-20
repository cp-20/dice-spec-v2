import { FirebaseError } from 'firebase/app';
import {
  collection,
  doc,
  type DocumentReference,
  type DocumentSnapshot,
  type Transaction,
  getDocFromServer,
  increment,
  runTransaction,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';

import {
  CCFOLIA_CHARACTER_SCHEMA_VERSION,
  CCFOLIA_CHARACTER_SAVE_LIMIT_FREE,
  type CcfoliaCharacterData,
} from '@/features/ccfolia/model';
import { FIREBASE_COLLECTIONS } from '@/shared/lib/firebase/collections';
import { getFirebaseFirestore } from '@/shared/lib/firebase/firestore';

import { CcfoliaCharacterConflictError, CcfoliaCharacterLimitError, CcfoliaCharacterNotFoundError } from './errors';
import {
  type CcfoliaCharacterDocument,
  type NewCcfoliaCharacterDocument,
  parseCcfoliaCharacterDocument,
} from './schema';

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
    if (error instanceof FirebaseError && error.code === 'permission-denied') {
      const latestUser = await getDocFromServer(userRef).catch(() => null);
      const latestData = latestUser?.data();
      if (
        latestData?.plan !== 'pro' &&
        typeof latestData?.ccfoliaCharacterCount === 'number' &&
        latestData.ccfoliaCharacterCount >= CCFOLIA_CHARACTER_SAVE_LIMIT_FREE
      ) {
        throw new CcfoliaCharacterLimitError();
      }
    }
    throw error;
  }
  return characterRef.id;
};

export type CharacterVersion = {
  characterId: string;
  expectedRevision: number;
};

const requireVersion = (snapshot: DocumentSnapshot, expectedRevision: number) => {
  if (!snapshot.exists()) throw new CcfoliaCharacterNotFoundError();
  const current = parseCcfoliaCharacterDocument(snapshot.data(), snapshot.id);
  if (current.revision !== expectedRevision) throw new CcfoliaCharacterConflictError();
  return current;
};

const changeCharacter = async <T>(
  uid: string,
  { characterId, expectedRevision }: CharacterVersion,
  change: (transaction: Transaction, ref: DocumentReference, current: CcfoliaCharacterDocument) => T,
): Promise<T> => {
  const firestore = getFirebaseFirestore();
  const ref = doc(firestore, FIREBASE_COLLECTIONS.users, uid, FIREBASE_COLLECTIONS.ccfoliaCharacters, characterId);
  try {
    return await runTransaction(firestore, async (transaction) => {
      const current = requireVersion(await transaction.get(ref), expectedRevision);
      return change(transaction, ref, current);
    });
  } catch (error) {
    // 同時更新時、トランザクションの再試行より先に Rules の版チェックで拒否されることがある。
    // 最新版を読めない場合や版が変わっていない場合は、元の権限エラーを維持する。
    if (error instanceof FirebaseError && error.code === 'permission-denied') {
      const latest = await getDocFromServer(ref).catch(() => null);
      if (latest) requireVersion(latest, expectedRevision);
    }
    throw error;
  }
};

export type UpdateCcfoliaCharacter = CharacterVersion & { data: CcfoliaCharacterData };

export const updateCcfoliaCharacter = (uid: string, input: UpdateCcfoliaCharacter) =>
  changeCharacter(uid, input, (transaction, ref, current) => {
    const nextRevision = current.revision + 1;
    transaction.set(ref, {
      ...input.data,
      id: input.characterId,
      schemaVersion: CCFOLIA_CHARACTER_SCHEMA_VERSION,
      revision: nextRevision,
      createdAt: current.createdAt,
      updatedAt: serverTimestamp(),
    });
    return nextRevision;
  });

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
