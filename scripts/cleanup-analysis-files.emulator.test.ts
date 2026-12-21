import { getMetadata, ref, uploadString } from 'firebase/storage';

import { getFirebaseStorage } from '@/shared/lib/firebase/storage/client';
import { storagePaths } from '@/shared/lib/firebase/storage/paths';
import { setupFirebaseIntegration } from '@/test/firebase';

import { cleanupAnalysisFiles, parseArguments } from './cleanup-analysis-files';

const firebase = setupFirebaseIntegration();
const day = 24 * 60 * 60 * 1000;
const uploadRecords = (path: string) =>
  uploadString(ref(getFirebaseStorage(), path), '{}', 'raw', {
    contentType: 'application/json',
    customMetadata: { visibilityLevel: 'private', showRecordDetails: 'false' },
  });

test('環境は明示し、削除は --apply 指定時だけ許可する', () => {
  expect(parseArguments(['dev'])).toEqual({ target: 'dev', apply: false });
  expect(parseArguments(['prod', '--apply'])).toEqual({ target: 'prod', apply: true });
  for (const args of [[], ['--apply'], ['dev', '--apply', 'prod'], ['production'], ['prod', '--delete']]) {
    expect(() => parseArguments(args)).toThrow('dev|prod');
  }
});

test('解析が存在しない古いファイルだけをページをまたいで列挙し、明示した場合だけ削除する', async () => {
  const storage = getFirebaseStorage();
  const uid = firebase.uid();
  const id = 'A'.repeat(20);
  const paths = Array.from({ length: 5 }, (_, i) => i.toString().repeat(20));
  await firebase.seed('analyses/' + id, { ownerUid: uid });
  const images = [id, ...paths].map((key) => storagePaths.getAnalysisOgImagePath(key));
  const originals = [id, ...paths].map((key) => storagePaths.getAnalysisRecordsPath(uid, key));
  const share = storagePaths.getSharedImagePath('analyze-logs', 's'.repeat(32));
  const image = async (path: string) =>
    uploadString(ref(storage, path), 'AA==', 'base64', {
      contentType: 'image/png',
      customMetadata: { ownerUid: uid, visibilityLevel: 'private' },
    });
  await Promise.all([
    ...images.map(image),
    ...originals.map(uploadRecords),
    uploadString(ref(storage, share), 'AA==', 'base64', { contentType: 'image/png' }),
    image('analysis-og-images/unknown-format'),
  ]);
  const tomorrow = Date.now() + 25 * 3600000;
  const run = (apply: boolean, now: number) =>
    Array.fromAsync(cleanupAnalysisFiles({ target: 'emulator', apply }, now, 2));
  expect(await run(true, Date.now())).toEqual([]);
  const expected = [...images.slice(1), ...originals.slice(1)].sort();
  expect((await run(false, tomorrow)).sort()).toEqual(expected);
  expect(await firebase.storagePaths('analysis-og-images')).toHaveLength(7);
  // 検出後に本体が復旧したものは、実行時の照合で保護する。
  await firebase.seed('analyses/' + paths[0], { ownerUid: uid });
  expect((await run(true, tomorrow)).sort()).toEqual([...images.slice(2), ...originals.slice(2)].sort());
  expect((await firebase.storagePaths('analysis-records/' + uid)).sort()).toEqual(originals.slice(0, 2).sort());
  expect((await firebase.storagePaths('analysis-og-images')).sort()).toEqual(
    [...images.slice(0, 2), 'analysis-og-images/unknown-format'].sort(),
  );
  expect(await getMetadata(ref(storage, share))).toMatchObject({ fullPath: share });
  expect(await run(true, tomorrow)).toEqual([]);
});

test('更新から24時間未満なら残し、24時間ちょうどなら内容と公開設定の世代を指定して削除する', async () => {
  const path = storagePaths.getAnalysisRecordsPath(firebase.uid(), 'U'.repeat(20));
  const { metadata } = await uploadRecords(path);
  const boundary = Date.parse(metadata.updated) + day;
  const run = (now: number) => Array.fromAsync(cleanupAnalysisFiles({ target: 'emulator', apply: true }, now));
  expect(await run(boundary - 1)).toEqual([]);
  expect(await run(boundary)).toEqual([path]);
  // Storage Emulator は削除条件を評価しないため、実際に送ったURLで世代を照合する。
  const deletion = performance
    .getEntriesByType('resource')
    .map(({ name }) => new URL(name))
    .find(({ pathname }) => pathname.endsWith('/o/' + encodeURIComponent(path)));
  expect(deletion?.searchParams.get('ifGenerationMatch')).toBe(metadata.generation);
  expect(deletion?.searchParams.get('ifMetagenerationMatch')).toBe(metadata.metageneration);
});

test('同じページの先頭のファイルを削除した後に本体が復旧したら、後続の原文を削除しない', async () => {
  const uid = firebase.uid();
  const first = storagePaths.getAnalysisRecordsPath(uid, 'A'.repeat(20));
  const restoredId = 'B'.repeat(20);
  const second = storagePaths.getAnalysisRecordsPath(uid, restoredId);
  await Promise.all([uploadRecords(first), uploadRecords(second)]);
  const cleanup = cleanupAnalysisFiles({ target: 'emulator', apply: true }, Date.now() + day);
  expect(await cleanup.next()).toEqual({ value: first, done: false });
  await firebase.seed('analyses/' + restoredId, { ownerUid: uid });
  expect(await Array.fromAsync(cleanup)).toEqual([]);
  expect(await firebase.storagePaths('analysis-records/' + uid)).toEqual([second]);
});
