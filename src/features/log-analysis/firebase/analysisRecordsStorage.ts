import type { FirebaseStorage } from 'firebase/storage';
import * as v from 'valibot';

import { storagePaths } from '@/shared/lib/firebase/storage/paths';
import {
  deleteFromStorage,
  downloadTextFromStorage,
  updateStorageMetadata,
  uploadTextToStorage,
} from '@/shared/lib/firebase/storage/upload';

import { analysisRecordsContentSchema, type AnalysisRecordsDocument, type AnalysisVisibilityLevel } from './schema';

interface AnalysisRecordsMetadata {
  visibilityLevel: AnalysisVisibilityLevel;
  showRecordDetails: boolean;
}

export const uploadAnalysisRecordsToStorage = async (
  storage: FirebaseStorage,
  ownerUid: string,
  analysisId: string,
  content: AnalysisRecordsDocument,
  metadata: AnalysisRecordsMetadata,
) => {
  const storagePath = storagePaths.getAnalysisRecordsPath(ownerUid, analysisId);
  await uploadTextToStorage(storage, storagePath, JSON.stringify(content), {
    contentType: 'application/json; charset=utf-8',
    cacheControl: 'private, no-store',
    customMetadata: {
      visibilityLevel: metadata.visibilityLevel,
      showRecordDetails: String(metadata.showRecordDetails),
    },
  });
};

export const downloadAnalysisRecordsFromStorage = async (
  storage: FirebaseStorage,
  ownerUid: string,
  analysisId: string,
) => {
  const storagePath = storagePaths.getAnalysisRecordsPath(ownerUid, analysisId);
  // ログイン状態や公開範囲の変更をまたいで原文を共有しない。購読中の保持は状態管理側で行う。
  const json = await downloadTextFromStorage(storage, storagePath);
  return v.parse(analysisRecordsContentSchema, JSON.parse(json) as unknown);
};

export const deleteAnalysisRecordsFromStorage = async (
  storage: FirebaseStorage,
  ownerUid: string,
  analysisId: string,
) => {
  const storagePath = storagePaths.getAnalysisRecordsPath(ownerUid, analysisId);
  await deleteFromStorage(storage, storagePath);
};

export const updateAnalysisRecordsMetadataInStorage = async (
  storage: FirebaseStorage,
  ownerUid: string,
  analysisId: string,
  metadata: AnalysisRecordsMetadata,
) => {
  const storagePath = storagePaths.getAnalysisRecordsPath(ownerUid, analysisId);
  await updateStorageMetadata(storage, storagePath, {
    cacheControl: 'private, no-store',
    customMetadata: {
      visibilityLevel: metadata.visibilityLevel,
      showRecordDetails: String(metadata.showRecordDetails),
    },
  });
};
