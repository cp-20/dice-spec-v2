import { atom } from 'jotai';
import { withAtomEffect } from 'jotai-effect';
import { atomFamily } from 'jotai-family';

import { asError } from '@/shared/lib/clientException';
import { getFirebaseStorage } from '@/shared/lib/firebase/storage/client';
import { authUserAtom } from '@/shared/lib/firebase/useFirebaseAuth';

import { downloadAnalysisRecordsFromStorage } from './analysisRecordsStorage';
import { canReadAnalysisRecords } from './privacy';
import type { AnalysisRecordsDocument } from './schema';
import { analysisAtomFamily } from './singleAnalysis';

type RecordsState = {
  records: AnalysisRecordsDocument | null;
  loading: boolean;
  error: Error | null;
};

const initialState: RecordsState = { records: null, loading: true, error: null };

export const analysisRecordsAtomFamily = atomFamily((id: string | undefined) => {
  const state = atom(initialState);
  const readVersion = atom(0);
  // 同じ解析の原文は不変。タイトル・日付の更新だけでは読み直さない。
  const readableOwner = atom((get) => {
    const { analysis } = get(analysisAtomFamily(id));
    return analysis && (analysis.ownerUid === get(authUserAtom)?.uid || canReadAnalysisRecords(analysis))
      ? analysis.ownerUid
      : null;
  });
  const subscribed = withAtomEffect(state, (get, set) => {
    // 本体の通知とファイルの公開は同時とは限らない。再試行時にも現在の閲覧権限を確認する。
    get(readVersion);
    // 公開中でもアカウントをまたいで読み込み済みの原文を使い回さない。
    get(authUserAtom);
    const ownerUid = get(readableOwner);
    if (ownerUid === null || !id) {
      const { loading, error } = get(analysisAtomFamily(id));
      set(state, { records: null, loading, error });
      return;
    }
    set(state, initialState);
    let active = true;
    downloadAnalysisRecordsFromStorage(getFirebaseStorage(), ownerUid, id).then(
      (records) => {
        if (active) set(state, { records, loading: false, error: null });
      },
      (reason: unknown) => {
        if (active)
          set(state, {
            records: null,
            loading: false,
            error: asError(reason, 'Failed to load analysis records'),
          });
      },
    );
    return () => {
      // 認証変更・非公開化・画面離脱の前に開始された読み取りは、完了しても表示しない。
      active = false;
      set(state, initialState);
    };
  });
  return atom(
    (get) => get(subscribed),
    (_get, set) => set(readVersion, (version) => version + 1),
  );
});
