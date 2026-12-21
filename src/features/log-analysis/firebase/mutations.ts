import { FirebaseError } from 'firebase/app';
import {
  collection,
  doc,
  getDocFromServer,
  runTransaction,
  increment,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { useCallback, useState } from 'react';

import { ALL_CHARACTER_ID, type DiceResultForCharacter } from '@/features/log-analysis/model';
import { FIREBASE_COLLECTIONS } from '@/shared/lib/firebase/collections';
import { getFirebaseFirestore } from '@/shared/lib/firebase/firestore';
import { getFirebaseStorage } from '@/shared/lib/firebase/storage/client';
import { useFirebaseAuth } from '@/shared/lib/firebase/useFirebaseAuth';

import {
  deleteAnalysisOgImageFromStorage,
  updateAnalysisOgImageMetadataInStorage,
  uploadAnalysisOgImageToStorage,
} from './analysisOgImagesStorage';
import {
  deleteAnalysisRecordsFromStorage,
  updateAnalysisRecordsMetadataInStorage,
  uploadAnalysisRecordsToStorage,
} from './analysisRecordsStorage';
import { type AnalysisFileIssue, analysisFilesToSync, canReadAnalysisRecords } from './privacy';
import { useInvalidatePublicAnalysesCache } from './publicAnalyses';
import {
  parseAnalysisSnapshot,
  type AnalysisDocument,
  type AnalysisVisibilityLevel,
  type NewAnalysisDocument,
} from './schema';

export type SaveAnalysisPayload = Omit<
  NewAnalysisDocument,
  'id' | 'createdAt' | 'updatedAt' | 'characterResults' | 'primaryDeviationScore'
> & {
  characterResults: DiceResultForCharacter[];
};

type SyncAnalysisOgImageParams = {
  id: string;
  title: string;
  ownerUid: string;
  visibilityLevel: AnalysisVisibilityLevel;
  allCharacterResult?: Pick<DiceResultForCharacter, 'summary'>;
};

export type GenerateAnalysisOgImage = (
  result: Pick<DiceResultForCharacter, 'summary'>,
  title: string,
) => Promise<string>;

const isMissingAnalysisFile = (error: unknown) =>
  error instanceof FirebaseError && error.code === 'storage/object-not-found';

const ignoreMissingFile = (error: unknown) => {
  if (!isMissingAnalysisFile(error)) throw error;
};

const useSyncAnalysisOgImage = (generateOgImage: GenerateAnalysisOgImage) => {
  const storage = getFirebaseStorage();

  return useCallback(
    async (params: SyncAnalysisOgImageParams) => {
      if (params.allCharacterResult) {
        const ogImageDataUrl = await generateOgImage(params.allCharacterResult, params.title);
        await uploadAnalysisOgImageToStorage(storage, params.id, ogImageDataUrl, {
          ownerUid: params.ownerUid,
          visibilityLevel: params.visibilityLevel,
        });
        return;
      }

      await updateAnalysisOgImageMetadataInStorage(storage, params.id, {
        ownerUid: params.ownerUid,
        visibilityLevel: params.visibilityLevel,
      }).catch(ignoreMissingFile);
    },
    [generateOgImage, storage],
  );
};

export const useSaveAnalysis = (generateOgImage: GenerateAnalysisOgImage) => {
  const firestore = getFirebaseFirestore();
  const storage = getFirebaseStorage();
  const [saving, setSaving] = useState(false);
  const syncAnalysisOgImage = useSyncAnalysisOgImage(generateOgImage);
  const invalidatePublicAnalysesCache = useInvalidatePublicAnalysesCache();

  const saveAnalysis = useCallback(
    async (payload: SaveAnalysisPayload) => {
      setSaving(true);
      try {
        const batch = writeBatch(firestore);
        const newDoc = doc(collection(firestore, FIREBASE_COLLECTIONS.analyses));

        const { characterResults, ...restPayload } = payload;

        const allCharacterResult = characterResults[0];
        if (allCharacterResult?.id !== ALL_CHARACTER_ID) {
          throw new Error('All character result is required to save analysis');
        }
        const primaryDeviationScore = allCharacterResult.summary.deviationScore;

        const newDocData: NewAnalysisDocument = {
          ...restPayload,
          characterResults: characterResults.map((result) => ({
            id: result.id,
            name: result.name,
            summary: result.summary,
            summaryRecords: result.results.map((record) => ({
              evaluation: record.evaluation,
              results: record.results,
              target: record.target,
              skillName: record.skillName,
              evaluationStatus: record.evaluationStatus,
            })),
          })),
          primaryDeviationScore,
          id: newDoc.id,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };

        batch.set(newDoc, newDocData);

        const analysisRecordsContent = {
          characterRecords: payload.characterResults.map((result) => ({
            characterId: result.id,
            records: result.results,
          })),
        };

        await uploadAnalysisRecordsToStorage(storage, payload.ownerUid, newDoc.id, analysisRecordsContent, {
          visibilityLevel: payload.visibilityLevel,
          showRecordDetails: payload.showRecordDetails,
        });

        const userRef = doc(firestore, FIREBASE_COLLECTIONS.users, payload.ownerUid);
        batch.set(
          userRef,
          {
            analysisCount: increment(1),
            analysisCountSyncAnalysisId: newDoc.id,
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );

        try {
          await batch.commit();
        } catch (error) {
          try {
            await deleteAnalysisRecordsFromStorage(storage, payload.ownerUid, newDoc.id);
          } catch (cleanupError) {
            throw new AggregateError([error, cleanupError], 'Failed to save analysis and clean up its records');
          }
          throw error;
        }

        // 後続の非公開化・削除を上書きしないよう画像処理の完了を待つ。再生成できる画像の失敗では保存を取り消さない。
        await syncAnalysisOgImage({
          id: newDoc.id,
          title: payload.title,
          ownerUid: payload.ownerUid,
          visibilityLevel: payload.visibilityLevel,
          allCharacterResult,
        }).catch((error) => console.error('Failed to sync analysis OG image', error));

        invalidatePublicAnalysesCache();

        return newDoc.id;
      } finally {
        setSaving(false);
      }
    },
    [firestore, invalidatePublicAnalysesCache, storage, syncAnalysisOgImage],
  );

  return { saveAnalysis, saving };
};

export type UpdateAnalysisPayload = Partial<
  Pick<AnalysisDocument, 'title' | 'visibilityLevel' | 'showRecordDetails' | 'sessionDate'>
>;

export const useUpdateAnalysis = (generateOgImage: GenerateAnalysisOgImage) => {
  const firestore = getFirebaseFirestore();
  const storage = getFirebaseStorage();
  const [updating, setUpdating] = useState(false);
  const syncAnalysisOgImage = useSyncAnalysisOgImage(generateOgImage);
  const invalidatePublicAnalysesCache = useInvalidatePublicAnalysesCache();

  const updateAnalysis = useCallback(
    async (
      id: string,
      changes: UpdateAnalysisPayload | 'retryFiles',
      pending?: readonly AnalysisFileIssue[],
    ): Promise<AnalysisFileIssue[]> => {
      setUpdating(true);
      try {
        const analysisRef = doc(firestore, FIREBASE_COLLECTIONS.analyses, id);
        // Firestoreを正とする。再試行では編集中の値を書き戻さず、別の端末での変更も含む最新の設定を読む。
        const { previous, saved } =
          changes === 'retryFiles'
            ? { previous: undefined, saved: parseAnalysisSnapshot(await getDocFromServer(analysisRef)) }
            : await runTransaction(firestore, async (transaction) => {
                const before = parseAnalysisSnapshot(await transaction.get(analysisRef));
                if (!before) throw new Error('Invalid or missing analysis');
                transaction.update(analysisRef, { ...changes, updatedAt: serverTimestamp() });
                return { previous: before, saved: { ...before, ...changes } };
              });
        if (!saved) throw new Error('Invalid or missing analysis');
        if (previous) invalidatePublicAnalysesCache();

        const files = analysisFilesToSync(previous, saved, pending);
        // 片方の失敗でももう一方を更新し、保存済みの設定を巻き戻さない。
        const [records, image] = await Promise.allSettled([
          files.records && updateAnalysisRecordsMetadataInStorage(storage, saved.ownerUid, id, saved),
          files.image &&
            syncAnalysisOgImage({
              id,
              title: saved.title,
              ownerUid: saved.ownerUid,
              visibilityLevel: saved.visibilityLevel,
              allCharacterResult: files.regenerateImage ? saved.characterResults[0] : undefined,
            }),
        ]);
        const issues: AnalysisFileIssue[] = [];
        if (records.status === 'rejected') {
          if (isMissingAnalysisFile(records.reason)) {
            if (canReadAnalysisRecords(saved)) issues.push('missingRecords');
          } else {
            console.error('Failed to sync analysis records', records.reason);
            issues.push('records');
          }
        }
        if (image.status === 'rejected') {
          console.error('Failed to sync analysis OG image', image.reason);
          issues.push('image');
        }
        return issues;
      } finally {
        setUpdating(false);
      }
    },
    [firestore, invalidatePublicAnalysesCache, storage, syncAnalysisOgImage],
  );

  return { updateAnalysis, updating };
};

export const useDeleteAnalysis = () => {
  const firestore = getFirebaseFirestore();
  const storage = getFirebaseStorage();
  const { authUser } = useFirebaseAuth();
  const [deleting, setDeleting] = useState(false);
  const invalidatePublicAnalysesCache = useInvalidatePublicAnalysesCache();

  const deleteAnalysis = useCallback(
    async (id: string) => {
      if (!authUser) throw new Error('Sign in to delete an analysis');

      setDeleting(true);
      try {
        // 先に公開を止める。本体の削除に失敗した場合も原文と画像を残して再試行できるようにする。
        const analysisRef = doc(firestore, FIREBASE_COLLECTIONS.analyses, id);
        await updateDoc(analysisRef, {
          visibilityLevel: 'private',
          showRecordDetails: false,
          updatedAt: serverTimestamp(),
        });
        invalidatePublicAnalysesCache();

        const closed = await Promise.allSettled([
          updateAnalysisRecordsMetadataInStorage(storage, authUser.uid, id, {
            visibilityLevel: 'private',
            showRecordDetails: false,
          }).catch(ignoreMissingFile),
          updateAnalysisOgImageMetadataInStorage(storage, id, {
            visibilityLevel: 'private',
            ownerUid: authUser.uid,
          }).catch(ignoreMissingFile),
        ]);
        const batch = writeBatch(firestore);
        batch.delete(analysisRef);

        const userRef = doc(firestore, FIREBASE_COLLECTIONS.users, authUser.uid);
        batch.set(
          userRef,
          {
            analysisCount: increment(-1),
            analysisCountSyncAnalysisId: id,
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );

        await batch.commit();

        // 件数と本体は確定済み。残ったファイルは後から回収できる。
        const cleanup = await Promise.allSettled([
          deleteAnalysisRecordsFromStorage(storage, authUser.uid, id).catch(ignoreMissingFile),
          deleteAnalysisOgImageFromStorage(storage, id).catch(ignoreMissingFile),
        ]);
        const mayRemainPublic = cleanup.some(
          (result, index) => result.status === 'rejected' && closed[index].status === 'rejected',
        );
        return { mayRemainPublic };
      } finally {
        setDeleting(false);
      }
    },
    [authUser, firestore, invalidatePublicAnalysesCache, storage],
  );

  return { deleteAnalysis, deleting };
};
