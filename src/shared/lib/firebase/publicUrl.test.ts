import { setEnv } from '@/test/env';

import { firestoreDocumentUrl, storageObjectUrl } from './publicUrl';

test('通常環境では公開設定のプロジェクトの文書とファイルを指し、ファイル名の記号をエスケープする', () => {
  setEnv({
    NEXT_PUBLIC_FIREBASE_USE_EMULATORS: 'false',
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: 'client-project',
    NEXT_PUBLIC_FIREBASE_FIRESTORE_DATABASE_ID: 'client-database',
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: 'client-bucket',
  });
  expect(firestoreDocumentUrl('analyses/id')).toBe(
    'https://firestore.googleapis.com/v1/projects/client-project/databases/client-database/documents/analyses/id',
  );
  expect(storageObjectUrl('共有/画像?#.png')).toBe(
    'https://firebasestorage.googleapis.com/v0/b/client-bucket/o/%E5%85%B1%E6%9C%89%2F%E7%94%BB%E5%83%8F%3F%23.png',
  );
});
