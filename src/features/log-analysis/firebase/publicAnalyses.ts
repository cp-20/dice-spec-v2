import {
  collection,
  type DocumentData,
  type Firestore,
  getDocs,
  limit,
  orderBy,
  type QueryConstraint,
  type QueryDocumentSnapshot,
  query,
  startAfter,
  where,
} from 'firebase/firestore';
import { atom, useAtom, useSetAtom } from 'jotai';
import { withAtomEffect } from 'jotai-effect';
import { atomFamily } from 'jotai-family';

import { asError } from '@/shared/lib/clientException';
import { FIREBASE_COLLECTIONS } from '@/shared/lib/firebase/collections';
import { getFirebaseFirestore } from '@/shared/lib/firebase/firestore';
import { captureClientException } from '@/shared/lib/sentryClient';

import { ALL_SYSTEM_ID, type AnalysisSort, type AnalysisSystemFilter } from '../query';
import {
  initialPageProgress,
  markPageFailed,
  markPageLoaded,
  requestNextPage,
  resetLoadedPages,
  retryPage,
  shouldFetchPage,
  type PageProgress,
} from './pageProgress';
import { type AnalysisDocument, parseAnalysisSnapshot } from './schema';

export type PublicAnalysesQueryParams = {
  systemId: AnalysisSystemFilter;
  sortBy: AnalysisSort;
  pageSize: number;
};

const publicAnalysesInvalidationTokenAtom = atom(0);
const invalidatePublicAnalysesCacheAtom = atom(null, (_get, set) => {
  set(publicAnalysesInvalidationTokenAtom, (prev) => prev + 1);
});

const queryKey = (params: PublicAnalysesQueryParams) => `${params.systemId}_${params.sortBy}_${params.pageSize}`;

const orderByConstraint = (sortBy: AnalysisSort): QueryConstraint => {
  switch (sortBy) {
    case 'deviationScoreDesc':
      return orderBy('primaryDeviationScore', 'desc');
    case 'deviationScoreAsc':
      return orderBy('primaryDeviationScore', 'asc');
    case 'newest':
      return orderBy('sessionDate', 'desc');
    case 'oldest':
      return orderBy('sessionDate', 'asc');
  }
};

const buildQuery = (
  firestore: Firestore,
  params: PublicAnalysesQueryParams,
  cursor: QueryDocumentSnapshot<DocumentData> | null,
) => {
  const constraints: QueryConstraint[] = [where('visibilityLevel', '==', 'public')];
  if (params.systemId !== ALL_SYSTEM_ID) constraints.push(where('systemId', '==', params.systemId));
  constraints.push(orderByConstraint(params.sortBy));
  if (cursor) constraints.push(startAfter(cursor));
  constraints.push(limit(params.pageSize));
  return query(collection(firestore, FIREBASE_COLLECTIONS.analyses), ...constraints);
};

type PublicAnalysesState = {
  analyses: AnalysisDocument[];
  progress: PageProgress;
  cursor: QueryDocumentSnapshot<DocumentData> | null;
  version: number;
  loading: boolean;
  error: Error | null;
};

const publicAnalysesAtom = atomFamily(
  (params: PublicAnalysesQueryParams) => {
    const state = atom<PublicAnalysesState>({
      analyses: [],
      progress: initialPageProgress(),
      cursor: null,
      version: -1,
      loading: false,
      error: null,
    });

    const load = atom(null, async (get, set, action: 'open' | 'loadMore' | 'retry') => {
      const previous = get(state);
      const version = get(publicAnalysesInvalidationTokenAtom);
      const refresh = version !== previous.version;
      if (!refresh && (previous.loading || action === 'open')) return;
      const progress = refresh
        ? resetLoadedPages(previous.progress)
        : action === 'retry'
          ? retryPage(previous.progress)
          : requestNextPage(previous.progress);
      if (!shouldFetchPage(progress)) return;

      const pending: PublicAnalysesState = {
        analyses: refresh ? [] : previous.analyses,
        progress,
        cursor: refresh ? null : previous.cursor,
        loading: true,
        error: null,
        version,
      };
      set(state, pending);
      let page = pending;
      try {
        // 途中の結果を次の取得のトリガーにせず、表示済みのページ数まで順番に読み直す。
        while (shouldFetchPage(page.progress)) {
          // oxlint-disable-next-line dice/read-saved -- 一覧の表示にだけ使う。
          const snapshot = await getDocs(buildQuery(getFirebaseFirestore(), params, page.cursor));
          if (get(state) !== pending) return;
          const analyses = snapshot.docs.flatMap((document) => {
            const parsed = parseAnalysisSnapshot(document);
            if (parsed) return [parsed];
            captureClientException(new Error(`Invalid public analysis document: ${document.id}`));
            return [];
          });
          page = {
            ...page,
            analyses: [...page.analyses, ...analyses],
            progress: markPageLoaded(page.progress, snapshot.size === params.pageSize),
            cursor: snapshot.docs.at(-1) ?? null,
          };
        }
        set(state, { ...page, loading: false });
      } catch (error) {
        if (get(state) !== pending) return;
        set(state, {
          ...page,
          loading: false,
          progress: markPageFailed(page.progress),
          error: asError(error, 'Failed to fetch public analyses'),
        });
      }
    });

    return withAtomEffect(
      atom(
        (get) => get(state),
        (_get, set, action: 'loadMore' | 'retry') => {
          void set(load, action);
        },
      ),
      (get, set) => {
        get(publicAnalysesInvalidationTokenAtom);
        void set(load, 'open');
      },
    );
  },
  (a, b) => queryKey(a) === queryKey(b),
);

export const usePublicAnalyses = (params: PublicAnalysesQueryParams) => {
  const [state, dispatch] = useAtom(publicAnalysesAtom(params));
  return {
    analyses: state.analyses,
    loading: state.loading,
    error: state.error,
    hasMore: state.progress.hasMore,
    loadMore: () => dispatch('loadMore'),
    retry: () => dispatch('retry'),
  };
};

export const useInvalidatePublicAnalysesCache = () => useSetAtom(invalidatePublicAnalysesCacheAtom);
