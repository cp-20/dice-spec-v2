import type { FirebaseStorage } from 'firebase/storage';

import { storagePaths } from '@/shared/lib/firebase/storage/paths';
import { deleteFromStorage, updateStorageMetadata, uploadDataUrlToStorage } from '@/shared/lib/firebase/storage/upload';

import type { AnalysisVisibilityLevel } from './schema';

interface AnalysisOgImageMetadata {
  ownerUid: string;
  visibilityLevel: AnalysisVisibilityLevel;
}

export const uploadAnalysisOgImageToStorage = async (
  storage: FirebaseStorage,
  analysisId: string,
  dataUrl: string,
  metadata: AnalysisOgImageMetadata,
) => {
  const storagePath = storagePaths.getAnalysisOgImagePath(metadata.ownerUid, analysisId);

  await uploadDataUrlToStorage(storage, storagePath, dataUrl, {
    contentType: 'image/png',
    cacheControl: 'private, no-store',
    customMetadata: { visibilityLevel: metadata.visibilityLevel },
  });

  return storagePath;
};

export const updateAnalysisOgImageMetadataInStorage = async (
  storage: FirebaseStorage,
  analysisId: string,
  metadata: AnalysisOgImageMetadata,
) => {
  const storagePath = storagePaths.getAnalysisOgImagePath(metadata.ownerUid, analysisId);
  await updateStorageMetadata(storage, storagePath, {
    cacheControl: 'private, no-store',
    customMetadata: { visibilityLevel: metadata.visibilityLevel },
  });
};

export const deleteAnalysisOgImageFromStorage = async (
  storage: FirebaseStorage,
  ownerUid: string,
  analysisId: string,
) => {
  await deleteFromStorage(storage, storagePaths.getAnalysisOgImagePath(ownerUid, analysisId));
};
