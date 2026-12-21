import type { FirebaseError } from 'firebase/app';
import { doc, onSnapshot } from 'firebase/firestore';
import { atom } from 'jotai';
import { withAtomEffect } from 'jotai-effect';
import { atomFamily } from 'jotai-family';

import { FIREBASE_COLLECTIONS } from '@/shared/lib/firebase/collections';
import { getFirebaseFirestore } from '@/shared/lib/firebase/firestore';
import { authUserAtom } from '@/shared/lib/firebase/useFirebaseAuth';

import { type AnalysisDocument, parseAnalysisSnapshot } from './schema';

type AnalysisState =
  | { analysis: null; loading: true; error: null }
  | { analysis: AnalysisDocument | null; loading: false; error: null }
  | { analysis: null; loading: false; error: Error };

const loading = { analysis: null, loading: true, error: null } as const;
const missing = { analysis: null, loading: false, error: null } as const;

// 閲覧権限のない文書の存在は明かさず、サービス障害は削除済みとして扱わない。
export const analysisReadFailure = (error: FirebaseError): AnalysisState =>
  error.code === 'permission-denied' || error.code === 'not-found'
    ? missing
    : { analysis: null, loading: false, error: new Error(error.message, { cause: error }) };

export const analysisAtomFamily = atomFamily((id: string | undefined) => {
  const state = atom<AnalysisState>(loading);
  const subscribed = withAtomEffect(state, (get, set) => {
    const firestore = getFirebaseFirestore();
    // 権限エラーで購読が終了するため、ログイン状態が変わったら購読し直す。
    // 未ログインで開いた非公開の解析を、ログイン後に再読み込みなしで表示できるようにする。
    const uid = get(authUserAtom)?.uid;

    if (!id) {
      set(state, missing);
      return;
    }

    // 購読し直す間、ログアウト前に読めていた非公開の解析を表示し続けない。
    set(state, loading);

    const analysisRef = doc(firestore, FIREBASE_COLLECTIONS.analyses, id);
    return onSnapshot(
      analysisRef,
      (snap) => {
        if (!snap.exists()) {
          set(state, missing);
          return;
        }

        const analysisDocument = parseAnalysisSnapshot(snap);
        if (!analysisDocument) {
          set(state, {
            analysis: null,
            loading: false,
            error: new Error('Invalid analysis document'),
          });
          return;
        }

        // 認証し直した直後、前の利用者が取得した非公開文書がキャッシュから届く場合がある。
        const visible = analysisDocument.visibilityLevel !== 'private' || analysisDocument.ownerUid === uid;
        set(state, {
          analysis: visible ? analysisDocument : null,
          loading: false,
          error: null,
        });
      },
      (error) => set(state, analysisReadFailure(error)),
    );
  });
  return atom((get) => get(subscribed));
});
