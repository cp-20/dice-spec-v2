import { channel } from 'node:diagnostics_channel';

import { getBytes, getMetadata, ref, uploadString } from 'firebase/storage';

import { storageObjectUrl } from '@/shared/lib/firebase/publicUrl';
import { getFirebaseStorage } from '@/shared/lib/firebase/storage/client';
import { analysisFilePrefixes, storagePaths } from '@/shared/lib/firebase/storage/paths';
import { setupFirebaseIntegration } from '@/test/firebase';

import { openAnalysisFiles, parseArguments } from './analysis-file-store';
import { cleanupAnalysisFiles } from './cleanup-analysis-files';
import { migrateAnalysisImages } from './migrate-analysis-images';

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
  const images = [id, ...paths].map((key) => storagePaths.getAnalysisOgImagePath(uid, key));
  const originals = [id, ...paths].map((key) => storagePaths.getAnalysisRecordsPath(uid, key));
  const share = storagePaths.getSharedImagePath('analyze-logs', 's'.repeat(32));
  const image = async (path: string) =>
    uploadString(ref(storage, path), 'AA==', 'base64', {
      contentType: 'image/png',
      customMetadata: { visibilityLevel: 'private' },
    });
  await Promise.all([
    ...images.map(image),
    ...originals.map(uploadRecords),
    uploadString(ref(storage, share), 'AA==', 'base64', { contentType: 'image/png' }),
    firebase.seedLegacyOgImage('legacy-format', uid),
    firebase.seedLegacyOgImage(id, uid),
    firebase.seedLegacyOgImage(paths[1]!, uid),
  ]);
  const tomorrow = Date.now() + 25 * 3600000;
  const run = (apply: boolean, now: number) =>
    Array.fromAsync(cleanupAnalysisFiles({ target: 'emulator', apply }, now, 2));
  expect(await run(true, Date.now())).toEqual([]);
  const oldOrphan = 'analysis-og-images/' + paths[1];
  const expected = [...images.slice(1), ...originals.slice(1), oldOrphan].sort();
  expect((await run(false, tomorrow)).sort()).toEqual(expected);
  expect(await firebase.storagePaths('analysis-og-images')).toHaveLength(9);
  await firebase.seed('analyses/' + paths[0], { ownerUid: uid });
  expect((await run(true, tomorrow)).sort()).toEqual([...images.slice(2), ...originals.slice(2), oldOrphan].sort());
  expect((await firebase.storagePaths('analysis-records/' + uid)).sort()).toEqual(originals.slice(0, 2).sort());
  expect((await firebase.storagePaths('analysis-og-images')).sort()).toEqual(
    [...images.slice(0, 2), 'analysis-og-images/legacy-format', 'analysis-og-images/' + id].sort(),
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

const migrate = (apply: boolean) => Array.fromAsync(migrateAnalysisImages({ target: 'emulator', apply }, 2));

test('旧画像の移行は事前確認では書き込まず、公開範囲と内容を保ったまま途中から再開できる', async () => {
  const uid = firebase.uid();
  const images = ['public', 'unlisted', 'private'].map((visibilityLevel, i) => ({
    id: String(i).repeat(20),
    visibilityLevel,
  }));
  for (const { id, visibilityLevel } of images) {
    await firebase.seed('analyses/' + id, { ownerUid: uid, visibilityLevel });
    await firebase.seedLegacyOgImage(id, uid, visibilityLevel);
  }
  const original = images.map(({ id }) => 'analysis-og-images/' + id);
  expect(await migrate(false)).toEqual(original.map((path) => ({ path, status: '移行候補' })));
  expect(await firebase.storagePaths('analysis-og-images')).toEqual(original);

  const files = await Array.fromAsync(openAnalysisFiles('emulator').pages(analysisFilePrefixes.ogImages, 2));
  const source = files[0]![0]!;
  performance.clearResourceTimings();
  const partial = migrateAnalysisImages({ target: 'emulator', apply: true }, 2);
  // Emulatorは省略したContent-Typeも引き継ぐため、コピー要求の本文も確認する。
  const sent = channel('undici:request:bodyChunkSent');
  const chunks: Uint8Array[] = [];
  const recordCopy = (message: unknown) => {
    const { request, chunk } = message as { request: { path: string }; chunk: Uint8Array };
    if (request.path.includes('/copyTo/')) chunks.push(chunk);
  };
  sent.subscribe(recordCopy);
  try {
    expect((await partial.next()).value).toEqual({ path: original[0], status: '移行済み' });
  } finally {
    sent.unsubscribe(recordCopy);
    await partial.return(undefined);
  }
  expect(JSON.parse(Buffer.concat(chunks).toString())).toMatchObject({ contentType: 'image/png' });
  // Emulatorは世代の条件を評価しない。実際のリクエストで、移行先の新規作成と移行元の世代を確認する。
  const requests = performance.getEntriesByType('resource').map(({ name }) => new URL(name));
  const copy = requests.find(({ pathname }) => pathname.includes('/copyTo/'));
  expect(copy?.searchParams.get('ifGenerationMatch')).toBe('0');
  expect(copy?.searchParams.get('ifSourceGenerationMatch')).toBe(source.generation);
  expect(copy?.searchParams.get('ifSourceMetagenerationMatch')).toBe(source.metageneration);
  const deletion = requests.find(({ pathname }) => pathname.endsWith('/o/' + encodeURIComponent(source.name)));
  expect(deletion?.searchParams.get('ifGenerationMatch')).toBe(source.generation);
  expect(deletion?.searchParams.get('ifMetagenerationMatch')).toBe(source.metageneration);
  const first = ref(getFirebaseStorage(), storagePaths.getAnalysisOgImagePath(uid, images[0]!.id));
  const generation = (await getMetadata(first)).generation;
  expect(await migrate(true)).toEqual(original.slice(1).map((path) => ({ path, status: '移行済み' })));
  expect(await migrate(true)).toEqual([]);
  expect((await getMetadata(first)).generation).toBe(generation);
  expect((await firebase.storagePaths('analysis-og-images')).sort()).toEqual(
    images.map(({ id }) => storagePaths.getAnalysisOgImagePath(uid, id)),
  );
  for (const { id, visibilityLevel } of images) {
    const file = ref(getFirebaseStorage(), storagePaths.getAnalysisOgImagePath(uid, id));
    expect(new Uint8Array(await getBytes(file))).toEqual(new Uint8Array([0]));
    expect(await getMetadata(file)).toMatchObject({
      contentType: 'image/png',
      cacheControl: 'private, no-store',
      customMetadata: { visibilityLevel },
    });
    const response = await fetch(storageObjectUrl(file.fullPath) + '?alt=media');
    await response.body?.cancel();
    expect(response.status).toBe(visibilityLevel === 'private' ? 403 : 200);
    expect(await firebase.exists('analyses/' + id)).toBe(true);
  }
});

test('所有者・公開範囲の不一致、本体なし、既存の別画像を区別し、上書きや削除をしない', async () => {
  const uid = firebase.uid();
  const analysisId = (key: string) => key.repeat(20);
  const [other, missing] = [analysisId('a'), analysisId('b')];
  const [exists, closed, opened] = [analysisId('c'), analysisId('d'), analysisId('e')];
  for (const id of [other, exists]) await firebase.seed('analyses/' + id, { ownerUid: uid, visibilityLevel: 'public' });
  await firebase.seedLegacyOgImage(other, 'other');
  await firebase.seedLegacyOgImage(missing, uid);
  await firebase.seedLegacyOgImage(exists, uid);
  await firebase.seed('analyses/' + closed, { ownerUid: uid, visibilityLevel: 'private' });
  await firebase.seedLegacyOgImage(closed, uid, 'public');
  await firebase.seed('analyses/' + opened, { ownerUid: uid, visibilityLevel: 'public' });
  await firebase.seedLegacyOgImage(opened, uid, 'private');
  const destination = ref(getFirebaseStorage(), storagePaths.getAnalysisOgImagePath(uid, exists));
  const { metadata } = await uploadString(destination, 'AQ==', 'base64', {
    contentType: 'image/png',
    customMetadata: { visibilityLevel: 'public' },
  });
  const before = await firebase.storagePaths('analysis-og-images');
  const plan = await migrate(false);
  expect(plan).toEqual([
    { path: 'analysis-og-images/' + other, status: '所有者不一致' },
    { path: 'analysis-og-images/' + missing, status: '解析なし' },
    { path: 'analysis-og-images/' + exists, status: '移行先不一致' },
    { path: 'analysis-og-images/' + closed, status: '公開範囲不一致' },
    { path: 'analysis-og-images/' + opened, status: '公開範囲不一致' },
  ]);
  expect(await migrate(true)).toEqual(plan);
  expect(await firebase.storagePaths('analysis-og-images')).toEqual(before);
  expect((await getMetadata(destination)).generation).toBe(metadata.generation);
});

test('コピー直後の中断から再開すると、同じ内容と公開範囲を確認して旧画像だけを削除する', async () => {
  const uid = firebase.uid();
  const id = 'R'.repeat(20);
  await firebase.seed('analyses/' + id, { ownerUid: uid, visibilityLevel: 'unlisted' });
  await firebase.seedLegacyOgImage(id, uid, 'unlisted');
  const destination = ref(getFirebaseStorage(), storagePaths.getAnalysisOgImagePath(uid, id));
  const { metadata } = await uploadString(destination, 'AA==', 'base64', {
    contentType: 'image/png',
    cacheControl: 'private, no-store',
    customMetadata: { visibilityLevel: 'unlisted' },
  });
  expect(await migrate(false)).toEqual([{ path: 'analysis-og-images/' + id, status: '旧画像の削除候補' }]);
  expect(await migrate(true)).toEqual([{ path: 'analysis-og-images/' + id, status: '移行済み' }]);
  expect((await getMetadata(destination)).generation).toBe(metadata.generation);
  expect(await firebase.storagePaths('analysis-og-images')).toEqual([destination.fullPath]);
  expect(await migrate(false)).toEqual([]);
});
