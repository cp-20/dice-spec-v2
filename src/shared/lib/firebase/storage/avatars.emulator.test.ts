import { getDownloadURL, getMetadata, ref, uploadBytes } from 'firebase/storage';

import { setupFirebaseIntegration } from '@/test/firebase';

import {
  AvatarPreparationError,
  deletePreviousAvatar,
  uploadAvatarFromFileToStorage,
  uploadAvatarFromUrlToStorage,
} from './avatars';
import { getFirebaseStorage } from './client';

const firebase = setupFirebaseIntegration();

test('存在しない画像と読み取れないURLは画像エラーとして扱い、保存しない', async () => {
  const storage = getFirebaseStorage();
  const uid = firebase.uid();
  const missing = `${process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL}/avatars/missing.png`;
  for (const url of [missing, 'http://[']) {
    const error = await uploadAvatarFromUrlToStorage(storage, uid, url).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(AvatarPreparationError);
    expect(error).toMatchObject({ code: 'INVALID_IMAGE' });
  }
  expect(await firebase.storagePaths('avatars/' + uid)).toEqual([]);
});

test('拡張子が画像でも未対応の形式なら保存しない', async () => {
  const file = new File(['icon'], 'avatar.jpg', { type: 'text/plain' });
  await expect(uploadAvatarFromFileToStorage(getFirebaseStorage(), firebase.uid(), file)).rejects.toMatchObject({
    code: 'UNSUPPORTED_FILE_TYPE',
  });
});

test('外部URL、別バケット、別の利用者やアバター以外のファイルは削除しない', async () => {
  const storage = getFirebaseStorage();
  const uid = firebase.uid();
  const avatar = ref(storage, `avatars/${uid}/avatar`);
  const other = ref(storage, `avatars/${uid}/other.png`);
  for (const image of [avatar, other]) await uploadBytes(image, new Uint8Array([1]), { contentType: 'image/png' });
  const url = await getDownloadURL(avatar);
  for (const previous of [
    url.replace(new URL(url).origin, 'https://images.dicespec.test'),
    url.replace(avatar.bucket, 'demo-other.appspot.com'),
    url.replace(uid, 'other-user'),
    await getDownloadURL(other),
  ]) {
    await deletePreviousAvatar(storage, uid, previous);
  }
  expect((await getMetadata(avatar)).size).toBe(1);
  expect((await getMetadata(other)).size).toBe(1);
});
