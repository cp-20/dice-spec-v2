import type { FirebaseStorage } from 'firebase/storage';

import { storagePaths, type SharedImageScope } from './paths';
import { uploadDataUrlToStorage } from './upload';

export const uploadSharedImageToStorage = async (
  storage: FirebaseStorage,
  scope: SharedImageScope,
  imageId: string,
  dataUrl: string,
) => {
  const storagePath = storagePaths.getSharedImagePath(scope, imageId);
  await uploadDataUrlToStorage(storage, storagePath, dataUrl);
};
