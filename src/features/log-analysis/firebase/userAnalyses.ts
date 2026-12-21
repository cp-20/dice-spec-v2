import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { atom } from 'jotai';
import { withAtomEffect } from 'jotai-effect';
import { atomFamily } from 'jotai-family';

import { FIREBASE_COLLECTIONS } from '@/shared/lib/firebase/collections';
import { getFirebaseFirestore } from '@/shared/lib/firebase/firestore';
import { authUserAtom } from '@/shared/lib/firebase/useFirebaseAuth';

import { type AnalysisDocument, parseAnalysisSnapshot } from './schema';

type AnalysesAtom = {
  analyses: AnalysisDocument[];
  loading: boolean;
  error: Error | null;
};

const internalUserAnalysesAtomFamily = atomFamily((uid: string | null | undefined) =>
  withAtomEffect(atom<AnalysesAtom>({ analyses: [], loading: true, error: null }), (_, set) => {
    const firestore = getFirebaseFirestore();

    if (!uid) {
      set(internalUserAnalysesAtomFamily(uid), { analyses: [], loading: false, error: null });
      return;
    }

    const analysesQuery = query(collection(firestore, FIREBASE_COLLECTIONS.analyses), where('ownerUid', '==', uid));

    return onSnapshot(
      analysesQuery,
      (snapshot) => {
        let hasInvalidDocument = false;
        const data = snapshot.docs.flatMap((docSnap) => {
          const parsed = parseAnalysisSnapshot(docSnap);
          if (parsed) return [parsed];
          hasInvalidDocument = true;
          return [];
        });
        set(internalUserAnalysesAtomFamily(uid), {
          analyses: data,
          loading: false,
          error: hasInvalidDocument ? new Error('Invalid analysis document') : null,
        });
      },
      (error) => {
        set(internalUserAnalysesAtomFamily(uid), {
          analyses: [],
          loading: false,
          error: new Error(error.message, { cause: error }),
        });
      },
    );
  }),
);

export const myAnalysesStateAtom = atom((get) => get(internalUserAnalysesAtomFamily(get(authUserAtom)?.uid)));
export const myAnalysesAtom = atom((get) => get(myAnalysesStateAtom).analyses);
