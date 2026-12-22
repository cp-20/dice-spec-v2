import { ref, uploadString } from 'firebase/storage';

import { canReadAnalysisRecords } from '@/features/log-analysis/firebase/privacy';
import { getFirebaseStorage } from '@/shared/lib/firebase/storage/client';
import { analysisFilePrefixes, storagePaths } from '@/shared/lib/firebase/storage/paths';
import { storageObjectUrl } from '@/shared/lib/firebase/storage/publicUrl';
import { setupFirebaseIntegration } from '@/test/firebase';

import { openAnalysisFiles } from './analysis-file-store';
import { restrictAnalysisFiles } from './restrict-analysis-files';

const firebase = setupFirebaseIntegration();
const settings = (['private', 'unlisted', 'public'] as const).flatMap((visibilityLevel) =>
  [false, true].map((showRecordDetails) => ({ visibilityLevel, showRecordDetails })),
);
type Settings = (typeof settings)[number];

const uploadRecords = (path: string, { visibilityLevel, showRecordDetails }: Settings) =>
  uploadString(ref(getFirebaseStorage(), path), '{}', 'raw', {
    contentType: 'application/json',
    customMetadata: { visibilityLevel, showRecordDetails: String(showRecordDetails) },
  });
const uploadImage = (path: string, { visibilityLevel }: Settings) =>
  uploadString(ref(getFirebaseStorage(), path), 'AA==', 'base64', {
    contentType: 'image/png',
    customMetadata: { visibilityLevel },
  });
const isReadable = async (path: string) => {
  const response = await fetch(storageObjectUrl(path) + '?alt=media');
  await response.body?.cancel();
  return response.ok;
};
const run = (apply: boolean, pageSize?: number) =>
  Array.fromAsync(restrictAnalysisFiles({ target: 'emulator', apply }, pageSize));
const versions = async () => {
  const { pages } = openAnalysisFiles('emulator');
  const files = await Promise.all(
    Object.values(analysisFilePrefixes).map(async (prefix) => (await Array.fromAsync(pages(prefix, 100))).flat()),
  );
  return new Map(
    files.flat().map(({ name, generation, metageneration }) => [name, { generation, metageneration }] as const),
  );
};
const changes = () =>
  performance
    .getEntriesByType('resource')
    .map(({ name }) => new URL(name))
    .filter(({ searchParams }) => searchParams.has('ifMetagenerationMatch'));
const published: Settings = { visibilityLevel: 'public', showRecordDetails: true };

test('全設定の組み合わせで、第三者が設定に反して読めるファイルだけを広いと判定し、明示した場合だけ非公開にする', async () => {
  const uid = firebase.uid();
  const analyses = settings
    .flatMap((saved) => settings.map((metadata) => ({ saved, metadata })))
    .map((pair, i) => ({ ...pair, id: String(i).padStart(20, '0') }));
  await firebase.seedMany(
    analyses.map(({ id, saved }) => ({ path: 'analyses/' + id, data: { ownerUid: uid, title: '秘密', ...saved } })),
  );
  const files = [
    ...analyses.map(({ id, saved, metadata }) => ({
      kind: '原文',
      id,
      path: storagePaths.getAnalysisRecordsPath(uid, id),
      allowed: canReadAnalysisRecords(saved),
      upload: (path: string) => uploadRecords(path, metadata),
    })),
    ...analyses.map(({ id, saved, metadata }) => ({
      kind: '共有画像',
      id,
      path: storagePaths.getAnalysisOgImagePath(uid, id),
      allowed: saved.visibilityLevel !== 'private',
      upload: (path: string) => uploadImage(path, metadata),
    })),
  ];
  await Promise.all(files.map(({ path, upload }) => upload(path)));
  const readable = await Promise.all(files.map(({ path }) => isReadable(path)));
  const exposed = files.filter(({ allowed }, i) => readable[i] && !allowed);
  expect(exposed.filter(({ kind }) => kind === '原文')).toHaveLength(8);
  expect(exposed.filter(({ kind }) => kind === '共有画像')).toHaveLength(8);
  const expected = files.map(({ kind, id, allowed }, i) => ({
    kind,
    id,
    status: readable[i] === allowed ? '一致' : allowed ? '設定より狭い' : '設定より広い',
  }));

  const before = await versions();
  expect(await run(false, 10)).toEqual(expected);
  expect(await versions()).toEqual(before);

  performance.clearResourceTimings();
  expect(await run(true, 10)).toEqual(
    expected.map((file) => (file.status === '設定より広い' ? { ...file, status: '非公開に変更済み' } : file)),
  );
  // Storage Emulator は世代の条件を評価しないため、実際に送ったURLで照合する。
  expect(
    changes().map(({ pathname, searchParams }) => [
      decodeURIComponent(pathname.slice(pathname.lastIndexOf('/') + 1)),
      searchParams.get('ifGenerationMatch'),
      searchParams.get('ifMetagenerationMatch'),
    ]),
  ).toEqual(exposed.map(({ path }) => [path, before.get(path)?.generation, before.get(path)?.metageneration]));
  expect(await Promise.all(exposed.map(({ path }) => isReadable(path)))).not.toContain(true);
  const after = await versions();
  for (const { path } of exposed) {
    expect(after.get(path)?.generation).toBe(before.get(path)?.generation);
    after.delete(path);
    before.delete(path);
  }
  expect(after).toEqual(before);
  expect((await run(false)).map(({ status }) => status)).not.toContain('設定より広い');
});

test('一覧した後に公開へ変わった解析と削除された解析のファイルは変更しない', async () => {
  const uid = firebase.uid();
  const [first, reopened, deleted] = ['A', 'B', 'C'].map((key) => key.repeat(20));
  for (const id of [first, reopened, deleted]) {
    await firebase.seed('analyses/' + id, { ownerUid: uid, visibilityLevel: 'private', showRecordDetails: true });
    await uploadRecords(storagePaths.getAnalysisRecordsPath(uid, id), published);
  }
  const restriction = restrictAnalysisFiles({ target: 'emulator', apply: true });
  expect((await restriction.next()).value).toEqual({ kind: '原文', id: first, status: '非公開に変更済み' });
  await firebase.seed('analyses/' + reopened, { ownerUid: uid, ...published });
  await firebase.remove('analyses/' + deleted);
  expect(await Array.fromAsync(restriction)).toEqual([
    { kind: '原文', id: reopened, status: '一致' },
    { kind: '原文', id: deleted, status: '対象外' },
  ]);
  expect(await isReadable(storagePaths.getAnalysisRecordsPath(uid, first))).toBe(false);
  expect(await isReadable(storagePaths.getAnalysisRecordsPath(uid, reopened))).toBe(true);
  expect(await isReadable(storagePaths.getAnalysisRecordsPath(uid, deleted))).toBe(true);
});

test('公開範囲や原文の表示を読み取れない解析は、公開を許していないものとして扱う', async () => {
  const uid = firebase.uid();
  const analyses = [
    {},
    { visibilityLevel: '公開', showRecordDetails: true },
    { ...published, showRecordDetails: 'true' },
  ];
  const ids = analyses.map((_, i) => String(i).repeat(20));
  for (const [i, id] of ids.entries()) {
    await firebase.seed('analyses/' + id, { ownerUid: uid, ...analyses[i] });
    await uploadRecords(storagePaths.getAnalysisRecordsPath(uid, id), published);
  }
  expect(await run(false)).toEqual(ids.map((id) => ({ kind: '原文', id, status: '設定より広い' })));
});

test('解析がないファイル、別の利用者のファイル、移行前の画像は対象外として数え、変更しない', async () => {
  const uid = firebase.uid();
  const [saved, missing] = ['A', 'B'].map((key) => key.repeat(20));
  await firebase.seed('analyses/' + saved, { ownerUid: uid, visibilityLevel: 'private', showRecordDetails: false });
  await uploadRecords(storagePaths.getAnalysisRecordsPath(uid, missing), published);
  // 一覧の順を固定するため、匿名認証のuidより後に並ぶ名前を使う。
  await firebase
    .storageFor('zzz')
    .ref(storagePaths.getAnalysisRecordsPath('zzz', saved))
    .putString('{}', 'raw', {
      contentType: 'application/json',
      customMetadata: { visibilityLevel: 'public', showRecordDetails: 'true' },
    });
  await firebase.seedLegacyOgImage(saved, uid);
  const before = await versions();
  expect(await run(true)).toEqual([
    { kind: '原文', id: missing, status: '対象外' },
    { kind: '原文', id: saved, status: '対象外' },
    { kind: '共有画像', id: saved, status: '対象外' },
  ]);
  expect(await versions()).toEqual(before);
});
