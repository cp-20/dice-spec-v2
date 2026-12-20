import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { signInAnonymously } from 'firebase/auth';
import { doc, getDocFromServer, Timestamp } from 'firebase/firestore';
import { deleteObject, getMetadata, getBytes, ref, listAll } from 'firebase/storage';
import { Provider } from 'jotai';

import { downloadAnalysisRecordsFromStorage } from '@/features/log-analysis/firebase/analysisRecordsStorage';
import { useSaveAnalysis, useUpdateAnalysis, useDeleteAnalysis } from '@/features/log-analysis/firebase/mutations';
import { parseAnalysisDocument } from '@/features/log-analysis/firebase/schema';
import { getFirebaseAuth } from '@/shared/lib/firebase/auth';
import { getFirebaseFirestore } from '@/shared/lib/firebase/firestore';
import { signOutWithGuard } from '@/shared/lib/firebase/signOut';
import { getFirebaseStorage } from '@/shared/lib/firebase/storage/client';
import { storagePaths } from '@/shared/lib/firebase/storage/paths';
import { useFirebaseAuth } from '@/shared/lib/firebase/useFirebaseAuth';
import { analysisPayload, messages, savedAnalysis } from '@/test/analysis';
import { setupFirebaseIntegration } from '@/test/firebase';
import { withStorageDisconnected } from '@/test/storageNetwork';

import { generateAnalysisOgImage } from '../generateAnalysisOgImage';

const firebase = setupFirebaseIntegration();
const mount = async () => {
  const hook = renderHook(
    () => ({
      ...useSaveAnalysis(generateAnalysisOgImage),
      ...useUpdateAnalysis(generateAnalysisOgImage),
      ...useDeleteAnalysis(),
      currentUser: useFirebaseAuth().authUser,
    }),
    { wrapper: Provider },
  );
  await waitFor(() => expect(hook.result.current.currentUser?.uid).toBe(firebase.uid()));
  return hook;
};
const read = async (id: string) => (await getDocFromServer(doc(getFirebaseFirestore(), 'analyses', id))).data();
const count = async () =>
  (await getDocFromServer(doc(getFirebaseFirestore(), 'users', firebase.uid()))).data()!.analysisCount;
const recordsRef = (uid: string, id: string) => ref(getFirebaseStorage(), storagePaths.getAnalysisRecordsPath(uid, id));
const imageRef = (id: string) => ref(getFirebaseStorage(), storagePaths.getAnalysisOgImagePath(id));
const waitForImage = async (id: string, visibilityLevel: string) => {
  await waitFor(
    async () => expect((await getMetadata(imageRef(id))).customMetadata).toMatchObject({ visibilityLevel }),
    { timeout: 5000, interval: 100 },
  );
};

beforeEach(async () => firebase.seedUser());
afterEach(cleanup);

test('原文を閉じた公開解析では、第三者は各出目の集計用データだけ取得できる。所有者の履歴をログアウト後に再利用しない', async () => {
  const { result } = await mount();
  const uid = firebase.uid();
  const payload = await analysisPayload(uid);
  const id = await act(async () => result.current.saveAnalysis(payload));
  expect(await count()).toBe(1);
  expect(result.current.saving).toBe(false);
  await waitForImage(id, 'public');
  const image = await createImageBitmap(new Blob([await getBytes(imageRef(id))], { type: 'image/png' }));
  expect([image.width, image.height]).toEqual([1200, 630]);
  image.close();
  expect((await getMetadata(recordsRef(uid, id))).customMetadata).toMatchObject({
    visibilityLevel: 'public',
    showRecordDetails: 'false',
  });
  const records = await downloadAnalysisRecordsFromStorage(getFirebaseStorage(), uid, id);
  expect(records.characterRecords[0].records.map(({ fullStr }) => fullStr)).toEqual(
    messages.map((message) => '[メイン] ' + message),
  );
  await act(async () => {
    await signOutWithGuard(getFirebaseAuth());
    await signInAnonymously(getFirebaseAuth());
  });
  const publicDoc = await read(id);
  const parsed = parseAnalysisDocument(publicDoc);
  expect(parsed?.characterResults[0].summaryRecords).toMatchObject([
    { results: [45], evaluationStatus: 'success', skillName: '聞き耳', target: 60 },
    { results: [95], evaluationStatus: 'failure', skillName: '目星', target: 30 },
  ]);
  expect(JSON.stringify(publicDoc)).not.toContain('fullStr');
  expect(JSON.stringify(publicDoc)).not.toContain(messages[0]);
  await expect(getBytes(recordsRef(uid, id))).rejects.toMatchObject({ code: 'storage/unauthorized' });
  await expect(downloadAnalysisRecordsFromStorage(getFirebaseStorage(), uid, id)).rejects.toMatchObject({
    code: 'storage/unauthorized',
  });
});

test('限定公開・非公開と原文の公開を切り替え、改題・日付変更・削除を保存先すべてに反映する', async () => {
  const { result } = await mount();
  const uid = firebase.uid();
  const id = await act(async () =>
    result.current.saveAnalysis({
      ...(await analysisPayload(uid)),
      visibilityLevel: 'unlisted',
      showRecordDetails: true,
    }),
  );
  await waitForImage(id, 'unlisted');
  const original = (await getMetadata(imageRef(id))).generation;
  const checkRecords = async (visibilityLevel: string, showRecordDetails: boolean) => {
    expect(await read(id)).toMatchObject({ visibilityLevel, showRecordDetails });
    expect((await getMetadata(recordsRef(uid, id))).customMetadata).toMatchObject({
      visibilityLevel,
      showRecordDetails: String(showRecordDetails),
    });
  };
  await checkRecords('unlisted', true);
  await act(async () => result.current.updateAnalysis(id, { visibilityLevel: 'private' }));
  await checkRecords('private', true);
  await waitForImage(id, 'private');
  await act(async () => result.current.updateAnalysis(id, { showRecordDetails: false }));
  await checkRecords('private', false);
  await act(async () =>
    result.current.updateAnalysis(id, { title: '改題', visibilityLevel: 'public', showRecordDetails: true }),
  );
  await checkRecords('public', true);
  await waitForImage(id, 'public');
  expect((await getMetadata(imageRef(id))).generation).not.toEqual(original);
  const sessionDate = Timestamp.fromMillis(1730000000000);
  await act(async () => result.current.updateAnalysis(id, { sessionDate }));
  expect(await read(id)).toMatchObject({ title: '改題', sessionDate });
  expect(result.current.updating).toBe(false);
  await act(async () => result.current.deleteAnalysis(id));
  expect(result.current.deleting).toBe(false);
  expect(await count()).toBe(0);
  await expect(read(id)).rejects.toMatchObject({ code: 'permission-denied' });
  await expect(getMetadata(recordsRef(uid, id))).rejects.toMatchObject({ code: 'storage/object-not-found' });
  expect(await firebase.storagePaths('analysis-og-images')).not.toContain(imageRef(id).fullPath);
});

test('無料枠の上限で保存を拒否された場合は原文のアップロードを巻き戻し、件数も増やさない', async () => {
  await firebase.seedUser({ analysisCount: 3 });
  const { result } = await mount();
  const payload = await analysisPayload(firebase.uid());
  await act(async () => {
    await expect(result.current.saveAnalysis({ ...payload, showRecordDetails: true })).rejects.toMatchObject({
      code: 'permission-denied',
    });
  });
  expect(await firebase.storagePaths('analysis-records/' + firebase.uid())).toEqual([]);
  expect(await firebase.storagePaths('analysis-og-images')).toEqual([]);
  expect(await count()).toBe(3);
  expect(result.current.saving).toBe(false);
});

test('全体集計が欠けた解析は保存前に拒否する', async () => {
  const { result } = await mount();
  const payload = await analysisPayload(firebase.uid());
  await act(async () => {
    await expect(
      result.current.saveAnalysis({ ...payload, characterResults: payload.characterResults.slice(1) }),
    ).rejects.toThrow('All character result');
  });
  expect(await count()).toBe(0);
  expect(result.current.saving).toBe(false);
});

test('共有画像が欠けていても非公開に変更でき、解析本体と原文を削除できる', async () => {
  const { result } = await mount();
  const uid = firebase.uid();
  const id = await act(async () => result.current.saveAnalysis(await analysisPayload(uid)));
  await waitForImage(id, 'public');
  await deleteObject(imageRef(id));
  await act(async () => result.current.updateAnalysis(id, { visibilityLevel: 'private' }));
  expect((await read(id))?.visibilityLevel).toBe('private');
  await act(async () => result.current.deleteAnalysis(id));
  expect(await count()).toBe(0);
  expect(await firebase.storagePaths('analysis-records/' + uid)).toEqual([]);
});

test('保存完了直後に非公開に切り替えても、遅れて公開画像が書き込まれない', async () => {
  const { result } = await mount();
  const payload = await analysisPayload(firebase.uid());
  const id = await act(async () => {
    const saved = await result.current.saveAnalysis(payload);
    await result.current.updateAnalysis(saved, { visibilityLevel: 'private' });
    return saved;
  });
  await waitForImage(id, 'private');
  await act(async () => {
    await signOutWithGuard(getFirebaseAuth());
  });
  await expect(getBytes(imageRef(id))).rejects.toMatchObject({ code: 'storage/unauthorized' });
});

test('全体集計が先頭にない場合は保存先に書き込まない', async () => {
  const { result } = await mount();
  const payload = await analysisPayload(firebase.uid());
  await act(async () => {
    await expect(
      result.current.saveAnalysis({ ...payload, characterResults: [...payload.characterResults].reverse() }),
    ).rejects.toThrow('All character result');
  });
  expect(await firebase.storagePaths('analysis-records/' + firebase.uid())).toEqual([]);
});

test('既に原文がない解析も、件数と画像を残さずに削除できる', async () => {
  const { result } = await mount();
  const uid = firebase.uid();
  const id = await act(async () => result.current.saveAnalysis(await analysisPayload(uid)));
  await deleteObject(recordsRef(uid, id));
  await act(async () => result.current.deleteAnalysis(id));
  expect(await count()).toBe(0);
  expect(await firebase.storagePaths('analysis-og-images')).toEqual([]);
});

test('原文ファイルがなくても本体の設定を保存し、原文が必要な場合だけ欠損を通知する', async () => {
  const id = 'no-records';
  await firebase.seed('analyses/' + id, savedAnalysis(id, firebase.uid(), { showRecordDetails: true }));
  const { result } = await mount();
  await act(async () => result.current.updateAnalysis(id, { visibilityLevel: 'private' }));
  expect(await read(id)).toMatchObject({ visibilityLevel: 'private', showRecordDetails: true });
  await act(async () => {
    await expect(result.current.updateAnalysis(id, { visibilityLevel: 'unlisted' })).resolves.toEqual([
      'missingRecords',
    ]);
  });
  expect(await read(id)).toMatchObject({ visibilityLevel: 'unlisted', showRecordDetails: true });
  await act(async () =>
    result.current.updateAnalysis(id, { visibilityLevel: 'unlisted', showRecordDetails: false, title: '再掲' }),
  );
  expect(await read(id)).toMatchObject({ visibilityLevel: 'unlisted', title: '再掲', showRecordDetails: false });
  await waitForImage(id, 'unlisted');
});

test('不正な解析の更新と、ログアウト後の削除はファイル操作前に拒否する', async () => {
  const id = 'invalid';
  await firebase.seed('analyses/' + id, savedAnalysis(id, firebase.uid(), { title: 42 }));
  const { result } = await mount();
  await act(async () => {
    await expect(result.current.updateAnalysis(id, { title: '更新' })).rejects.toThrow('Invalid or missing analysis');
  });
  expect(result.current.updating).toBe(false);
  await act(async () => {
    await signOutWithGuard(getFirebaseAuth());
  });
  await act(async () => {
    await expect(result.current.deleteAnalysis(id)).rejects.toThrow('Sign in to delete an analysis');
  });
  expect(result.current.deleting).toBe(false);
  expect(await read(id)).toMatchObject({ title: 42, visibilityLevel: 'public' });
});

test('本体の保存と原文の後片付けがともに失敗した場合、公開指定の原文はパスを知っていても一覧取得できない', async () => {
  await firebase.seedUser({ analysisCount: 3 });
  const { result } = await mount();
  const owner = firebase.uid();
  const prefix = 'analysis-records/' + owner;
  const payload = await analysisPayload(owner);
  await withStorageDisconnected('DELETE', 'analysis-records', async () => {
    await act(async () => {
      await expect(result.current.saveAnalysis({ ...payload, showRecordDetails: true })).rejects.toMatchObject({
        errors: [
          expect.objectContaining({ code: 'permission-denied' }),
          expect.objectContaining({ code: 'storage/retry-limit-exceeded' }),
        ],
      });
    });
  });
  expect(result.current.saving).toBe(false);
  expect(await count()).toBe(3);
  const paths = await firebase.storagePaths(prefix);
  expect(paths).toHaveLength(1);
  const id = paths[0].split('/').at(-1)!;
  expect(id).toMatch(/^[a-zA-Z0-9]{20}$/);
  expect(await firebase.exists('analyses/' + id)).toBe(false);
  const storage = getFirebaseStorage();
  await expect(listAll(ref(storage, prefix))).rejects.toMatchObject({ code: 'storage/unauthorized' });
  await act(async () => signOutWithGuard(getFirebaseAuth()));
  await expect(listAll(ref(storage, prefix))).rejects.toMatchObject({ code: 'storage/unauthorized' });
  const original = await downloadAnalysisRecordsFromStorage(storage, owner, id);
  expect(original.characterRecords[0].records[0].fullStr).toContain(messages[0]);
});

test('本体削除後にファイルの削除だけが失敗しても件数と本体は確定し、原文・画像は非公開のままになる', async () => {
  const { result } = await mount();
  const owner = firebase.uid();
  const id = await act(async () =>
    result.current.saveAnalysis({ ...(await analysisPayload(owner)), showRecordDetails: true }),
  );
  await withStorageDisconnected('DELETE', undefined, async () => {
    await act(async () => result.current.deleteAnalysis(id));
  });
  expect(result.current.deleting).toBe(false);
  expect(await count()).toBe(0);
  expect(await firebase.exists('analyses/' + id)).toBe(false);
  const files = [recordsRef(owner, id), imageRef(id)];
  for (const file of files) expect((await getMetadata(file)).customMetadata?.visibilityLevel).toBe('private');
  await act(async () => signOutWithGuard(getFirebaseAuth()));
  for (const file of files) await expect(getBytes(file)).rejects.toMatchObject({ code: 'storage/unauthorized' });
});

test('画像の送信だけが失敗しても解析本体と原文は保存し、改題後は新しい画像を作り直す', async () => {
  const { result } = await mount();
  const owner = firebase.uid();
  let id = '';
  await withStorageDisconnected('POST', 'analysis-og-images', async () => {
    id = await act(async () => result.current.saveAnalysis(await analysisPayload(owner)));
    await act(async () => {
      await expect(result.current.updateAnalysis(id, { title: '改題後' })).resolves.toEqual(['image']);
    });
  });
  expect(await count()).toBe(1);
  expect((await read(id))?.title).toBe('改題後');
  expect((await getBytes(recordsRef(owner, id))).byteLength).toBeGreaterThan(0);
  expect(await firebase.storagePaths('analysis-og-images')).toEqual([]);
  await act(async () => result.current.updateAnalysis(id, { title: '再送' }));
  expect((await getMetadata(imageRef(id))).contentType).toBe('image/png');
});

test('非公開化のファイル更新に失敗しても解析本体と件数の削除を確定し、ファイル削除を試みる', async () => {
  const { result } = await mount();
  const uid = firebase.uid();
  const id = await act(async () =>
    result.current.saveAnalysis({ ...(await analysisPayload(uid)), showRecordDetails: true }),
  );
  await withStorageDisconnected('PATCH', undefined, async () => {
    await act(async () => result.current.deleteAnalysis(id));
  });
  expect(await count()).toBe(0);
  expect(await firebase.exists('analyses/' + id)).toBe(false);
  expect(await firebase.storagePaths('analysis-records/' + uid)).toEqual([]);
  expect(await firebase.storagePaths('analysis-og-images')).toEqual([]);
});
