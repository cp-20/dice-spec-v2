import { FirebaseError } from 'firebase/app';
import {
  deleteObject,
  type FirebaseStorage,
  getBytes,
  getMetadata,
  type StorageReference,
  ref,
  type SettableMetadata,
  updateMetadata,
  uploadBytes,
  uploadString,
  UploadResult,
} from 'firebase/storage';

export const uploadBufferToStorage = async (
  storage: FirebaseStorage,
  path: string,
  content: ArrayBuffer,
  metadata?: SettableMetadata,
): Promise<UploadResult> => {
  const storageRef = ref(storage, path);
  const result = await uploadBytes(storageRef, content, metadata);
  return result;
};

export const uploadDataUrlToStorage = async (
  storage: FirebaseStorage,
  path: string,
  dataUrl: string,
  metadata?: SettableMetadata,
): Promise<UploadResult> => {
  const storageRef = ref(storage, path);
  const result = await uploadString(storageRef, dataUrl, 'data_url', metadata);
  return result;
};

export const uploadTextToStorage = async (
  storage: FirebaseStorage,
  path: string,
  content: string,
  metadata?: SettableMetadata,
): Promise<UploadResult> => {
  const storageRef = ref(storage, path);
  const result = await uploadString(storageRef, content, 'raw', {
    contentType: 'text/plain; charset=utf-8',
    ...metadata,
  });
  return result;
};

export const downloadTextFromStorage = async (storage: FirebaseStorage, path: string): Promise<string> => {
  const storageRef = ref(storage, path);
  const bytes = await getBytes(storageRef);
  return new TextDecoder().decode(bytes);
};

// メタデータを使った権限判定は対象が消えていても拒否される。読み取りでも不存在を
// 確認できた場合だけ object-not-found とし、他の利用者のファイルは拒否のまま扱う。
const checkMissingFile = async (file: StorageReference, error: unknown): Promise<never> => {
  if (error instanceof FirebaseError && error.code === 'storage/unauthorized') await getMetadata(file);
  throw error;
};

export const deleteFromStorage = async (storage: FirebaseStorage, path: string) => {
  const storageRef = ref(storage, path);
  await deleteObject(storageRef).catch((error) => checkMissingFile(storageRef, error));
};

export const updateStorageMetadata = async (storage: FirebaseStorage, path: string, metadata: SettableMetadata) => {
  const storageRef = ref(storage, path);
  await updateMetadata(storageRef, metadata).catch((error) => checkMissingFile(storageRef, error));
};
