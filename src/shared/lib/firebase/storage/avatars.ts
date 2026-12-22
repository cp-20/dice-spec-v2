import { deleteObject, type FirebaseStorage, getDownloadURL, ref } from 'firebase/storage';
import { nanoid } from 'nanoid';

import { storageObjectUrl } from '../publicUrl';
import { storagePaths } from './paths';
import { uploadBufferToStorage } from './upload';

const AVATAR_MAX_BYTES = 1 * 1024 * 1024;
const AVATAR_TARGET_SIZE = 512;

const SUPPORTED_AVATAR_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

type AvatarPreparationErrorCode = 'UNSUPPORTED_FILE_TYPE' | 'INVALID_IMAGE' | 'FILE_TOO_LARGE_AFTER_COMPRESSION';

export class AvatarPreparationError extends Error {
  constructor(public readonly code: AvatarPreparationErrorCode) {
    super(code);
  }
}

const encodeAvatar = async (canvas: HTMLCanvasElement, type: string) => {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.92));
  /* v8 ignore if -- @preserve 固定サイズの有効なCanvasでエンコーダーが失敗する場合。実ブラウザでは3形式の画像を再読込して検証する。 */
  if (!blob) throw new Error('Failed to convert image');
  return blob;
};

const prepareAvatar = async (file: File) => {
  if (!SUPPORTED_AVATAR_MIME_TYPES.has(file.type)) {
    throw new AvatarPreparationError('UNSUPPORTED_FILE_TYPE');
  }
  const canvas = document.createElement('canvas');
  const size = AVATAR_TARGET_SIZE;
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context is not available');

  const image = await createImageBitmap(file).catch(() => {
    throw new AvatarPreparationError('INVALID_IMAGE');
  });
  try {
    const side = Math.min(image.width, image.height);
    ctx.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, size, size);
  } finally {
    image.close();
  }

  const type = file.type === 'image/jpg' ? 'image/jpeg' : file.type;
  let blob = await encodeAvatar(canvas, type);
  if (blob.size > AVATAR_MAX_BYTES && blob.type !== 'image/webp') {
    blob = await encodeAvatar(canvas, 'image/webp');
  }
  /* v8 ignore if -- @preserve WebP未対応時にPNGで再出力され、なお1MiBを超える場合。ChromiumではWebP再圧縮後の形式とサイズを検証する。 */
  if (blob.size > AVATAR_MAX_BYTES) {
    throw new AvatarPreparationError('FILE_TOO_LARGE_AFTER_COMPRESSION');
  }
  return blob;
};

export const uploadAvatarFromUrlToStorage = async (
  storage: FirebaseStorage,
  uid: string,
  imageUrl: string,
): Promise<string> => {
  let blob: Blob;
  try {
    const res = await fetch(imageUrl);
    if (!res.ok) throw new Error(res.statusText);
    blob = await res.blob();
  } catch {
    throw new AvatarPreparationError('INVALID_IMAGE');
  }
  return uploadAvatarFromFileToStorage(storage, uid, new File([blob], 'avatar', { type: blob.type }));
};

export const uploadAvatarFromFileToStorage = async (
  storage: FirebaseStorage,
  uid: string,
  file: File,
): Promise<string> => {
  const preparedFile = await prepareAvatar(file);
  const arrayBuffer = await preparedFile.arrayBuffer();
  // Firestore の保存に失敗しても、保存済みの URL から元の画像を読めるようにする。
  const path = storagePaths.getAvatarPath(uid, `avatar-${nanoid()}`);
  const result = await uploadBufferToStorage(storage, path, arrayBuffer, { contentType: preparedFile.type });
  return getDownloadURL(result.ref);
};

export const deletePreviousAvatar = async (storage: FirebaseStorage, uid: string, avatarUrl?: string) => {
  // 本人のディレクトリ直下で、旧形式の avatar と新形式の avatar-{ID} だけを削除する。
  const prefix = storageObjectUrl(storagePaths.getAvatarPath(uid, ''));
  if (!avatarUrl?.startsWith(prefix)) return;
  const fileName = avatarUrl.slice(prefix.length).split('?', 1)[0];
  if (!/^avatar(?:-[\w-]+)?$/.test(fileName)) return;
  await deleteObject(ref(storage, avatarUrl));
};
