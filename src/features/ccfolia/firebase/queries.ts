import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  startAfter,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from 'firebase/firestore';

import { FIREBASE_COLLECTIONS } from '@/shared/lib/firebase/collections';
import { getFirebaseFirestore } from '@/shared/lib/firebase/firestore';

import { CCFOLIA_CHARACTER_PAGE_SIZE } from '../model';
import { type CcfoliaCharacterDocument, parseCcfoliaCharacterDocument } from './schema';

const characters = (uid: string) =>
  collection(getFirebaseFirestore(), FIREBASE_COLLECTIONS.users, uid, FIREBASE_COLLECTIONS.ccfoliaCharacters);

const page = (uid: string, cursor?: QueryDocumentSnapshot) =>
  query(
    characters(uid),
    orderBy('updatedAt', 'desc'),
    ...(cursor ? [startAfter(cursor)] : []),
    limit(CCFOLIA_CHARACTER_PAGE_SIZE),
  );

const parseDocument = (document: QueryDocumentSnapshot) =>
  parseCcfoliaCharacterDocument(document.data({ serverTimestamps: 'estimate' }), document.id);

const parsePage = (snapshot: QuerySnapshot) => ({
  characters: snapshot.docs.map(parseDocument),
  cursor: snapshot.docs.at(-1) ?? null,
  hasMore: snapshot.size === CCFOLIA_CHARACTER_PAGE_SIZE,
});

export const getNextPage = async (uid: string, cursor: QueryDocumentSnapshot) =>
  // oxlint-disable-next-line dice/read-saved -- 一覧の表示にだけ使う。
  parsePage(await getDocs(page(uid, cursor)));

export const watchFirstPage = (
  uid: string,
  publish: (result: ReturnType<typeof parsePage>) => void,
  fail: (error: unknown) => void,
) =>
  onSnapshot(
    page(uid),
    (snapshot) => {
      try {
        publish(parsePage(snapshot));
      } catch (error) {
        fail(error);
      }
    },
    fail,
  );

export const watchCharacter = (
  uid: string,
  id: string,
  publish: (character: CcfoliaCharacterDocument | null) => void,
  fail: (error: unknown) => void,
) =>
  onSnapshot(
    doc(characters(uid), id),
    (snapshot) => {
      try {
        publish(snapshot.exists() ? parseDocument(snapshot) : null);
      } catch (error) {
        fail(error);
      }
    },
    fail,
  );
