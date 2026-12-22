import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { disableNetwork, doc, enableNetwork, updateDoc } from 'firebase/firestore';
import { getBytes, getMetadata, ref } from 'firebase/storage';
import { setClientParams } from 'vinext/shims/navigation';
import { userEvent } from 'vitest/browser';

import {
  uploadAnalysisOgImageToStorage,
  updateAnalysisOgImageMetadataInStorage,
} from '@/features/log-analysis/firebase/analysisOgImagesStorage';
import { uploadAnalysisRecordsToStorage } from '@/features/log-analysis/firebase/analysisRecordsStorage';
import { parseAnalysisDocument } from '@/features/log-analysis/firebase/schema';
import { getFirebaseAuth } from '@/shared/lib/firebase/auth';
import { getFirebaseFirestore } from '@/shared/lib/firebase/firestore';
import { signOutWithGuard } from '@/shared/lib/firebase/signOut';
import { getFirebaseStorage } from '@/shared/lib/firebase/storage/client';
import { storagePaths } from '@/shared/lib/firebase/storage/paths';
import { storageObjectUrl } from '@/shared/lib/firebase/storage/publicUrl';
import { analysisResults, savedAnalysis, messages } from '@/test/analysis';
import { click, expectNotice, selectOption } from '@/test/browserActions';
import { BrowserApp } from '@/test/BrowserApp';
import { setupFirebaseIntegration } from '@/test/firebase';
import { withRequestsHeld } from '@/test/heldRequests';
import { withStorageDisconnected } from '@/test/storageNetwork';

import { generateAnalysisOgImage } from '../_components/generateAnalysisOgImage';
import { AnalysisActions } from './_components/AnalysisHeader';
import DetailPage, { generateMetadata } from './page';

const firebase = setupFirebaseIntegration();
const id = 'shared-log';
const mount = (analysisId = id) => {
  setClientParams({ id: analysisId });
  render(
    <BrowserApp>
      <DetailPage />
    </BrowserApp>,
  );
};
const seed = async (
  showRecordDetails = false,
  characterRecords = analysisResults().map(({ id, results }) => ({ characterId: id, records: results })),
) => {
  const owner = firebase.uid();
  await firebase.seedUser({ analysisCount: 1 });
  await firebase.seed('analyses/' + id, savedAnalysis(id, owner, { showRecordDetails }));
  await uploadAnalysisRecordsToStorage(
    getFirebaseStorage(),
    owner,
    id,
    { characterRecords },
    { visibilityLevel: 'public', showRecordDetails },
  );
};
const stat = (label: string) => screen.getByText(label, { selector: 'p,span' }).parentElement!.textContent;
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const logout = () => signOutWithGuard(getFirebaseAuth());

afterEach(() => {
  cleanup();
  setClientParams({});
});

test('原文を非公開にした所有者がログアウトすると、原文や編集ボタンを隠し、公開されたグラフは残す', async () => {
  await seed();
  mount();
  expect(await screen.findByText('[メイン] ' + messages[0])).toBeTruthy();
  expect(button('編集')).toBeTruthy();
  await act(async () => logout());
  expect(await screen.findByText('判定結果の内訳')).toBeTruthy();
  expect(screen.queryByText('[メイン] ' + messages[0])).toBeNull();
  expect(screen.queryByRole('button', { name: '編集' })).toBeNull();
  expect(screen.getAllByText('非公開になっています')).toHaveLength(2);
  expect(stat('成功率')).toContain('50%');
});

test('保存済みの原文が空のキャラでも本体の集計は見られ、別のキャラではその人の原文だけを表示する', async () => {
  const [all, explorer, partner] = analysisResults();
  await seed(false, [
    { characterId: all.id, records: all.results },
    { characterId: explorer.id, records: [] },
    { characterId: partner.id, records: partner.results },
  ]);
  mount();
  await screen.findByText('[メイン] ' + messages[0]);
  const selector = screen.getByRole('combobox', { name: 'キャラを選択' });
  await selectOption(selector, explorer.name);
  expect(stat('成功率')).toContain('100%');
  expect(screen.getByText('ログは保存されていません')).toBeTruthy();
  expect(screen.queryByText('[メイン] ' + messages[0])).toBeNull();
  await selectOption(selector, partner.name);
  expect(screen.getByText('[メイン] ' + messages[1])).toBeTruthy();
  expect(screen.queryByText('ログは保存されていません')).toBeNull();
});

test('ログインせずに原文が公開された解析を閲覧してキャラクター別に切り替え、別の解析では全体集計から表示する', async () => {
  await seed(true);
  await firebase.seed('analyses/second', savedAnalysis('second', firebase.uid()));
  await logout();
  mount();
  expect(await screen.findByText('[メイン] ' + messages[1])).toBeTruthy();
  await selectOption(screen.getByRole('combobox', { name: 'キャラを選択' }), '探索者');
  expect(stat('成功率')).toContain('100%');
  expect(screen.queryByText('[メイン] ' + messages[1])).toBeNull();
  await act(async () => setClientParams({ id: 'second' }));
  expect(await screen.findByRole('heading', { name: 'second' })).toBeTruthy();
  expect(stat('成功率')).toContain('50%');
});

test('編集は保存するまで解析に影響せず、空タイトル・無効な日付・未変更は保存できない', async () => {
  await seed();
  mount();
  fireEvent.click(await screen.findByRole('button', { name: '編集' }));
  const dialog = within(screen.getByRole('dialog', { name: '解析結果を編集' }));
  const save = dialog.getByRole<HTMLButtonElement>('button', { name: '保存' });
  expect(save.disabled).toBe(true);
  const title = dialog.getByLabelText('タイトル');
  const date = dialog.getByLabelText('セッション日');
  fireEvent.change(title, { target: { value: '  ' } });
  expect(save.disabled).toBe(true);
  fireEvent.change(title, { target: { value: '  新しいタイトル  ' } });
  fireEvent.change(date, { target: { value: '' } });
  expect(save.disabled).toBe(true);
  fireEvent.change(date, { target: { value: '2026-12-01' } });
  await selectOption(dialog.getByRole('combobox', { name: '公開設定' }), /限定公開/);
  fireEvent.click(dialog.getByRole('checkbox', { name: 'ダイスログの原文を公開する' }));
  expect(save.disabled).toBe(false);
  fireEvent.click(save);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(screen.getByRole('heading', { name: '新しいタイトル' })).toBeTruthy();
  expect(await firebase.read('analyses/' + id)).toMatchObject({
    title: '新しいタイトル',
    visibilityLevel: 'unlisted',
    showRecordDetails: true,
    sessionDate: { seconds: Date.parse('2026-12-01') / 1000 },
  });
});

test('Escapeやキャンセルで編集・削除を取り消すと、元のボタンに戻り保存済みのタイトルを保つ', async () => {
  await seed();
  mount();
  await click(await screen.findByRole('button', { name: '編集' }));
  fireEvent.change(screen.getByLabelText('タイトル'), { target: { value: '入力中' } });
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(document.activeElement).toBe(button('編集')));
  fireEvent.click(button('編集'));
  expect(screen.getByDisplayValue(id)).toBeTruthy();
  fireEvent.click(button('キャンセル'));
  await waitFor(() => expect(document.activeElement).toBe(button('編集')));
  fireEvent.click(button('削除'));
  expect(screen.getByRole('dialog', { name: '解析結果を削除' })).toBeTruthy();
  fireEvent.click(button('キャンセル'));
  await waitFor(() => expect(document.activeElement).toBe(button('削除')));
  expect(screen.getByRole('heading', { name: id })).toBeTruthy();
});

test('原文だけが欠けたときは統計を保ち、ダイスログ欄で失敗を伝える', async () => {
  await firebase.seed('analyses/' + id, savedAnalysis(id, firebase.uid(), { showRecordDetails: true }));
  await logout();
  mount();
  expect(await screen.findByText('ダイスログを読み込めませんでした')).toBeTruthy();
  expect(stat('成功率')).toContain('50%');
});

test('原文の公開が本体より遅れたとき、閲覧者はキャラを選んだまま原文だけを読み直せる', async () => {
  await seed(false);
  const owner = firebase.uid();
  const records = firebase.storageFor(owner).ref(storagePaths.getAnalysisRecordsPath(owner, id));
  await updateDoc(doc(getFirebaseFirestore(), 'analyses', id), { showRecordDetails: true });
  await logout();
  mount();
  await screen.findByText('ダイスログを読み込めませんでした');
  await selectOption(screen.getByRole('combobox', { name: 'キャラを選択' }), '探索者');
  expect(stat('成功率')).toContain('100%');
  await records.updateMetadata({ customMetadata: { visibilityLevel: 'public', showRecordDetails: 'true' } });
  fireEvent.click(button('再試行'));
  expect(await screen.findByText('[メイン] ' + messages[0])).toBeTruthy();
  expect(screen.queryByText('[メイン] ' + messages[1])).toBeNull();
  expect(screen.queryByRole('button', { name: '再試行' })).toBeNull();
  expect(stat('成功率')).toContain('100%');
});

test('権限のない非公開文書と存在しない文書を同じ表示にし、壊れた公開文書は読込失敗として区別する', async () => {
  await firebase.seed('analyses/private', savedAnalysis('private', firebase.uid(), { visibilityLevel: 'private' }));
  await firebase.seed('analyses/broken', savedAnalysis('broken', firebase.uid(), { characterResults: [] }));
  await logout();
  mount('private');
  expect(await screen.findByText('この解析は見つかりませんでした')).toBeTruthy();
  await act(async () => setClientParams({ id: 'broken' }));
  expect(await screen.findByText('解析結果を読み込めませんでした')).toBeTruthy();
  await act(async () => setClientParams({ id: 'missing' }));
  expect(await screen.findByText('この解析は見つかりませんでした')).toBeTruthy();
  expect(screen.getByRole('link', { name: '解析一覧に戻る' }).getAttribute('href')).toBe('/analyze-logs/list');
});

const metadata = async (params: { id?: string | string[] }) =>
  await generateMetadata({ params: Promise.resolve(params), searchParams: Promise.resolve({}) });
const fallback = 'https://dicespec.app/ogp.png';

test('共有ページは公開中の解析の所有者の画像だけを参照する', async () => {
  const ownerUid = firebase.uid();
  await firebase.seedLegacyOgImage(id, ownerUid);
  const legacyUrl = storageObjectUrl('analysis-og-images/' + id) + '?alt=media';
  expect((await fetch(legacyUrl)).status).toBe(403);
  const other = firebase.storageFor('other').ref(storagePaths.getAnalysisOgImagePath('other', id));
  await other.putString('AA==', 'base64', {
    contentType: 'image/png',
    customMetadata: { visibilityLevel: 'public' },
  });
  expect((await metadata({ id })).openGraph?.images).toBe(fallback);
  await firebase.seed('analyses/' + id, { visibilityLevel: 'public' });
  expect((await metadata({ id })).openGraph?.images).toBe(fallback);
  await firebase.seed('analyses/' + id, savedAnalysis(id, ownerUid));
  expect((await metadata({ id })).openGraph?.images).toBe(fallback);
  await uploadAnalysisOgImageToStorage(getFirebaseStorage(), id, 'data:image/png;base64,AA==', {
    ownerUid,
    visibilityLevel: 'public',
  });
  expect((await metadata({ id })).openGraph?.images).toContain('analysis-og-images%2F' + ownerUid + '%2F' + id);
  await firebase.seed('analyses/' + id, savedAnalysis(id, ownerUid, { visibilityLevel: 'private' }));
  expect((await metadata({ id })).openGraph?.images).toBe(fallback);
});

test('OG 画像は無認証で公開中だけ表示し、非公開に変更したら配布済みの URL からも読めなくなる', async () => {
  const ownerUid = firebase.uid();
  await firebase.seed('analyses/' + id, savedAnalysis(id, ownerUid, { visibilityLevel: 'unlisted' }));
  expect((await metadata({})).openGraph?.images).toEqual(fallback);
  expect((await metadata({ id })).openGraph?.images).toEqual(fallback);
  const image = await act(async () => generateAnalysisOgImage(analysisResults()[0], '共有するシナリオ'));
  const storage = getFirebaseStorage();
  await uploadAnalysisOgImageToStorage(storage, id, image, {
    ownerUid,
    visibilityLevel: 'unlisted',
  });
  await withStorageDisconnected('GET', 'analysis-og-images', async () => {
    expect((await metadata({ id })).openGraph?.images).toBe(fallback);
  });
  const og = await metadata({ id });
  const url = og.openGraph?.images;
  if (typeof url !== 'string') throw new Error('共有画像のURLがありません');
  expect(og.twitter?.images).toBe(url);
  expect(url).toContain('analysis-og-images%2F' + ownerUid + '%2F' + id);
  expect(new URL(url).searchParams.has('token')).toBe(false);
  const response = await fetch(url);
  expect(response.headers.get('Content-Type')).toBe('image/png');
  expect((await response.blob()).size).toBeGreaterThan(1000);
  await updateAnalysisOgImageMetadataInStorage(storage, id, { ownerUid, visibilityLevel: 'private' });
  expect((await metadata({ id })).openGraph?.images).toBe(fallback);
  expect((await fetch(url, { cache: 'no-store' })).status).toBe(403);
});

test('削除を確定すると原文と解析がなくなり一覧へ移動する', async () => {
  const before = location.href;
  try {
    await seed();
    mount();
    fireEvent.click(await screen.findByRole('button', { name: '削除' }));
    const dialog = within(screen.getByRole('dialog', { name: '解析結果を削除' }));
    fireEvent.click(dialog.getByRole('button', { name: '削除' }));
    expect(dialog.getByRole<HTMLButtonElement>('button', { name: '削除中' }).disabled).toBe(true);
    await waitFor(() => expect(location.pathname).toBe('/analyze-logs/list'));
    expect(await firebase.storagePaths('analysis-records/' + firebase.uid())).toEqual([]);
    expect((await firebase.read('users/' + firebase.uid()))?.analysisCount).toBe(0);
  } finally {
    history.replaceState(null, '', before);
  }
});

test('削除待ちで確認を閉じても操作を重ねず、通信が戻っても移動先のページにとどまる', async () => {
  const before = location.href;
  const firestore = getFirebaseFirestore();
  window.dataLayer = [];
  try {
    await seed();
    mount();
    fireEvent.click(await screen.findByRole('button', { name: '削除' }));
    const dialog = within(screen.getByRole('dialog', { name: '解析結果を削除' }));
    await disableNetwork(firestore);
    try {
      fireEvent.click(dialog.getByRole('button', { name: '削除' }));
      fireEvent.keyDown(document, { key: 'Escape' });
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(button('編集').disabled).toBe(true);
      expect(button('削除').disabled).toBe(true);
      cleanup();
      history.pushState(null, '', '/dice');
    } finally {
      await enableNetwork(firestore);
    }
    await waitFor(() =>
      expect(window.dataLayer.map((item) => Array.from(item as IArguments)[1])).toContain('delete_analysis'),
    );
    expect(await firebase.exists('analyses/' + id)).toBe(false);
    expect(location.pathname).toBe('/dice');
  } finally {
    history.replaceState(null, '', before);
  }
});

test('解析を削除し原文を片付けている間にログアウトしたら、前の利用者の一覧へ移動しない', async () => {
  const before = location.href;
  window.dataLayer = [];
  try {
    await seed();
    mount();
    await screen.findByText('[メイン] ' + messages[0]);
    fireEvent.click(button('削除'));
    const dialog = within(screen.getByRole('dialog', { name: '解析結果を削除' }));
    await withRequestsHeld(
      ['DELETE', 'analysis-records%2F'],
      1,
      () => fireEvent.click(dialog.getByRole('button', { name: '削除' })),
      () => act(logout),
    );
    await waitFor(() =>
      expect(window.dataLayer.map((item) => Array.from(item as IArguments)[1])).toContain('delete_analysis'),
    );
    expect(getFirebaseAuth().currentUser).toBeNull();
    expect(await firebase.exists('analyses/' + id)).toBe(false);
    expect(location.href).toBe(before);
  } finally {
    history.replaceState(null, '', before);
  }
});

test('原文がなければ非公開にでき、公開し直すと設定を保存してファイルの欠損を知らせる', async () => {
  await firebase.seedUser({ analysisCount: 1 });
  await firebase.seed('analyses/' + id, savedAnalysis(id, firebase.uid(), { showRecordDetails: true }));
  mount();
  fireEvent.click(await screen.findByRole('button', { name: '編集' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'ダイスログの原文を公開する' }));
  fireEvent.click(button('保存'));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect((await firebase.read('analyses/' + id))?.showRecordDetails).toBe(false);

  fireEvent.click(button('編集'));
  fireEvent.click(screen.getByRole('checkbox', { name: 'ダイスログの原文を公開する' }));
  fireEvent.click(button('保存'));
  await screen.findByText(/原文ファイルが見つかりません/);
  expect((await firebase.read('analyses/' + id))?.showRecordDetails).toBe(true);
  expect(button('保存').disabled).toBe(true);
});

test('解析本体の削除に失敗しても、所有者は原文を失わずに再試行できる', async () => {
  await seed(true);
  const uid = firebase.uid();
  const storage = getFirebaseStorage();
  const records = ref(storage, storagePaths.getAnalysisRecordsPath(uid, id));
  const image = ref(storage, storagePaths.getAnalysisOgImagePath(firebase.uid(), id));
  await uploadAnalysisOgImageToStorage(storage, id, 'data:image/png;base64,AA==', {
    ownerUid: uid,
    visibilityLevel: 'public',
  });
  const content = await getBytes(records);
  await firebase.seedUser({ analysisCount: 0 });
  mount();
  await screen.findByText('[メイン] ' + messages[0]);
  fireEvent.click(await screen.findByRole('button', { name: '削除' }));
  const dialog = within(screen.getByRole('dialog', { name: '解析結果を削除' }));
  fireEvent.click(dialog.getByRole('button', { name: '削除' }));
  expect(await screen.findByText('解析結果を削除できませんでした')).toBeTruthy();
  await expectNotice(/もう一度削除してください/);
  await screen.findByText('[メイン] ' + messages[0]);
  expect((await firebase.read('analyses/' + id))?.visibilityLevel).toBe('private');
  expect(await getBytes(records)).toEqual(content);
  expect((await getMetadata(records)).customMetadata?.visibilityLevel).toBe('private');
  expect((await getMetadata(image)).customMetadata?.visibilityLevel).toBe('private');
  expect((await getBytes(image)).byteLength).toBe(1);

  // 件数を修復した後は再読み込みなしで削除をやり直せる。
  const before = location.href;
  try {
    await act(async () => firebase.seedUser({ analysisCount: 1 }));
    fireEvent.click(await screen.findByRole('button', { name: '削除' }));
    const active = within(await screen.findByRole('dialog', { name: '解析結果を削除' }));
    fireEvent.click(await active.findByRole('button', { name: '削除' }));
    await waitFor(() => expect(location.pathname).toBe('/analyze-logs/list'));
    expect(await firebase.storagePaths('analysis-records/' + uid)).toEqual([]);
    expect(await firebase.storagePaths('analysis-og-images')).toEqual([]);
  } finally {
    history.replaceState(null, '', before);
  }
});

test.each([true, false])(
  '原文の反映に失敗しても本体に保存し、ファイルだけ再試行できる (公開 %s)',
  async (showRecordDetails) => {
    await seed(!showRecordDetails);
    mount();
    await screen.findByText('[メイン] ' + messages[0]);
    fireEvent.click(await screen.findByRole('button', { name: '編集' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'ダイスログの原文を公開する' }));
    fireEvent.change(screen.getByLabelText('タイトル'), { target: { value: '変更した卓' } });
    const records = ref(getFirebaseStorage(), storagePaths.getAnalysisRecordsPath(firebase.uid(), id));
    await withStorageDisconnected('PATCH', 'analysis-records', async () => {
      fireEvent.click(button('保存'));
      await screen.findByText(/原文に公開設定を反映できませんでした/);
    });
    const saved = (await firebase.read('analyses/' + id))!;
    expect(saved).toMatchObject({ title: '変更した卓', showRecordDetails });
    expect(button('保存').disabled).toBe(true);
    expect((await getMetadata(records)).customMetadata?.showRecordDetails).toBe(String(!showRecordDetails));
    expect(screen.getByText(/ファイルのURL/)).toBeTruthy();
    fireEvent.click(button('ファイルへの反映を再試行'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await firebase.read('analyses/' + id)).toEqual(saved);
    expect((await getMetadata(records)).customMetadata?.showRecordDetails).toBe(String(showRecordDetails));
  },
);

test('原文の非公開化に失敗した後、日付だけを保存しても未反映の原文を非公開にする', async () => {
  await seed(true);
  mount();
  await screen.findByText('[メイン] ' + messages[0]);
  fireEvent.click(button('編集'));
  fireEvent.click(screen.getByRole('checkbox', { name: 'ダイスログの原文を公開する' }));
  await withStorageDisconnected('PATCH', 'analysis-records', async () => {
    fireEvent.click(button('保存'));
    await screen.findByText(/原文に公開設定を反映できませんでした/);
  });
  const records = ref(getFirebaseStorage(), storagePaths.getAnalysisRecordsPath(firebase.uid(), id));
  expect((await getMetadata(records)).customMetadata?.showRecordDetails).toBe('true');
  fireEvent.change(screen.getByLabelText('セッション日'), { target: { value: '2026-12-02' } });
  fireEvent.click(button('保存'));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect((await getMetadata(records)).customMetadata?.showRecordDetails).toBe('false');
  expect(await firebase.read('analyses/' + id)).toMatchObject({
    showRecordDetails: false,
    sessionDate: { seconds: Date.parse('2026-12-02') / 1000 },
  });
  expect(await firebase.storagePaths('analysis-og-images')).toEqual([]);
});

// 開いた後で本体の購読状態が変わっても、開始済みの操作が終わるところまで観測する。
const mountActions = async () => {
  await seed(true);
  const loaded = parseAnalysisDocument(await firebase.read('analyses/' + id))!;
  await act(async () => {
    render(
      <BrowserApp>
        <AnalysisActions analysis={loaded} />
      </BrowserApp>,
    );
  });
};

test('編集中に本体が破損したら保存と再反映を止め、入力と元のファイルを保つ', async () => {
  await mountActions();
  fireEvent.click(button('編集'));
  fireEvent.change(screen.getByLabelText('タイトル'), { target: { value: '編集中' } });
  fireEvent.click(screen.getByRole('checkbox', { name: 'ダイスログの原文を公開する' }));
  await firebase.seed('analyses/' + id, savedAnalysis(id, firebase.uid(), { title: null }));
  fireEvent.click(button('保存'));
  await expectNotice('解析結果を更新できませんでした');
  fireEvent.click(screen.getByText('保存した公開設定がファイルに反映されない場合'));
  fireEvent.click(button('ファイルへの反映を再試行'));
  await expectNotice('保存済みの設定を取得できませんでした');
  expect(screen.getByLabelText<HTMLInputElement>('タイトル').value).toBe('編集中');
  expect(button('保存').disabled).toBe(false);
  expect((await firebase.read('analyses/' + id))?.title).toBeNull();
  const records = ref(getFirebaseStorage(), storagePaths.getAnalysisRecordsPath(firebase.uid(), id));
  expect((await getMetadata(records)).customMetadata?.showRecordDetails).toBe('true');
  expect(await firebase.storagePaths('analysis-og-images')).toEqual([]);
});

const fileSettings = async () => {
  const storage = getFirebaseStorage();
  const [records, image] = await Promise.all([
    getMetadata(ref(storage, storagePaths.getAnalysisRecordsPath(firebase.uid(), id))),
    getMetadata(ref(storage, storagePaths.getAnalysisOgImagePath(firebase.uid(), id))),
  ]);
  return { records: records.customMetadata, image: image.customMetadata };
};
const closedFiles = {
  records: { visibilityLevel: 'private', showRecordDetails: 'false' },
  image: { visibilityLevel: 'private' },
};

test('別の端末で非公開にした直後の再反映は、画面が古くても最新の設定を使い本体を上書きしない', async () => {
  await seed(true);
  mount();
  fireEvent.click(await screen.findByRole('button', { name: '編集' }));
  fireEvent.click(screen.getByText('保存した公開設定がファイルに反映されない場合'));
  firebase.updateUnnoticed('analyses/' + id, {
    title: '別の端末で変更',
    visibilityLevel: 'private',
    showRecordDetails: false,
  });
  fireEvent.click(button('ファイルへの反映を再試行'));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(await firebase.read('analyses/' + id)).toMatchObject({
    title: '別の端末で変更',
    visibilityLevel: 'private',
    showRecordDetails: false,
  });
  expect(await fileSettings()).toMatchObject(closedFiles);
});

test.each(['保存', 'ファイルへの反映を再試行'])(
  '「%s」の反映中に別の端末が非公開にしたら、原文と画像を非公開に揃え直す',
  async (name) => {
    await seed(name !== '保存');
    mount();
    fireEvent.click(await screen.findByRole('button', { name: '編集' }));
    if (name === '保存') {
      fireEvent.change(screen.getByLabelText('タイトル'), { target: { value: '改題' } });
      fireEvent.click(screen.getByRole('checkbox', { name: 'ダイスログの原文を公開する' }));
    } else {
      fireEvent.click(screen.getByText('保存した公開設定がファイルに反映されない場合'));
    }
    await withRequestsHeld(
      ['PATCH', 'analysis-records%2F'],
      1,
      () => fireEvent.click(button(name)),
      async () => firebase.updateUnnoticed('analyses/' + id, { visibilityLevel: 'private', showRecordDetails: false }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await firebase.read('analyses/' + id)).toMatchObject({
      visibilityLevel: 'private',
      showRecordDetails: false,
    });
    expect(await fileSettings()).toMatchObject(closedFiles);
  },
);

test('共有画像を作り直している間に別の端末が解析を削除したら、残ったファイルを非公開にする', async () => {
  await mountActions();
  fireEvent.click(button('編集'));
  fireEvent.click(screen.getByText('保存した公開設定がファイルに反映されない場合'));
  await withRequestsHeld(
    ['POST', 'analysis-og-images%2F'],
    1,
    () => fireEvent.click(button('ファイルへの反映を再試行')),
    () => firebase.remove('analyses/' + id),
  );
  await screen.findByText('共有画像を更新できませんでした。');
  expect(await fileSettings()).toMatchObject(closedFiles);
});

test.each(['編集', '削除'])('操作中にログアウトしたときは所有者の%sダイアログを閉じる', async (name) => {
  await seed();
  mount();
  fireEvent.click(await screen.findByRole('button', { name }));
  expect(screen.getByRole('dialog')).toBeTruthy();
  await act(logout);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(screen.queryByRole('button', { name })).toBeNull();
});

test('編集の確定直後にログアウトしたら、書き込み拒否を次の利用者に通知しない', async () => {
  await mountActions();
  fireEvent.click(button('編集'));
  fireEvent.change(screen.getByLabelText('タイトル'), { target: { value: '保存中' } });
  await firebase.remove('analyses/' + id);
  await withRequestsHeld(
    ['POST', ':batchGet'],
    1,
    () => {
      fireEvent.click(button('保存'));
      expect(button('保存中').disabled).toBe(true);
    },
    () => act(logout),
  );
  await waitFor(() => expect(button('保存').disabled).toBe(false));
  expect(await firebase.exists('analyses/' + id)).toBe(false);
  expect(screen.queryAllByText('解析結果を更新できませんでした')).toHaveLength(0);
});

test('削除前の非公開化中にログアウトしたら、本体と原文を残し、削除失敗を次の利用者に通知しない', async () => {
  await mountActions();
  const uid = firebase.uid();
  fireEvent.click(button('削除'));
  await withRequestsHeld(
    ['PATCH', 'analysis-records%2F'],
    1,
    () => fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '削除' })),
    () => act(logout),
  );
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(await firebase.exists('analyses/' + id)).toBe(true);
  expect(screen.queryAllByText('解析結果を削除できませんでした')).toHaveLength(0);
  expect(await firebase.storagePaths('analysis-records/' + uid)).toEqual([
    storagePaths.getAnalysisRecordsPath(uid, id),
  ]);
});

test('改題だけなら原文を再取得せず、読み込み済みの結果を表示し続ける', async () => {
  await seed(true);
  mount();
  const line = '[メイン] ' + messages[0];
  await screen.findByText(line);
  await withStorageDisconnected('GET', 'analysis-records', async () => {
    await act(async () => {
      await firebase.seed(
        'analyses/' + id,
        savedAnalysis(id, firebase.uid(), { title: '改題した卓', showRecordDetails: true }),
      );
    });
    await screen.findByText('改題した卓');
    expect(screen.getByText(line)).toBeTruthy();
  });
});

test('編集中の欄だけを保存し、他の端末で変えた公開設定を上書きしない', async () => {
  await seed(true);
  mount();
  await screen.findByText('[メイン] ' + messages[0]);
  fireEvent.click(button('編集'));
  const title = screen.getByLabelText<HTMLInputElement>('タイトル');
  fireEvent.change(title, { target: { value: '手元で改題' } });
  const analysis = doc(getFirebaseFirestore(), 'analyses', id);
  await act(async () =>
    updateDoc(analysis, { title: '別端末のタイトル', visibilityLevel: 'private', showRecordDetails: false }),
  );
  expect(title.value).toBe('手元で改題');
  expect(screen.getByRole('combobox', { name: '公開設定' }).textContent).toContain('非公開');
  expect(screen.getByRole('checkbox', { name: 'ダイスログの原文を公開する' }).getAttribute('aria-checked')).toBe(
    'false',
  );
  fireEvent.click(button('保存'));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(await firebase.read('analyses/' + id)).toMatchObject({
    title: '手元で改題',
    visibilityLevel: 'private',
    showRecordDetails: false,
  });
});

test('ファイルの再反映中に編集中の内容を捨てず、保存時にだけ反映する', async () => {
  await seed();
  mount();
  await screen.findByText('[メイン] ' + messages[0]);
  fireEvent.click(button('編集'));
  const title = screen.getByLabelText<HTMLInputElement>('タイトル');
  fireEvent.change(title, { target: { value: '未保存' } });
  fireEvent.click(screen.getByText('保存した公開設定がファイルに反映されない場合'));
  fireEvent.click(button('ファイルへの反映を再試行'));
  await expectNotice('保存済みの設定をファイルに反映しました');
  expect(screen.getByLabelText<HTMLInputElement>('タイトル').value).toBe('未保存');
  expect((await firebase.read('analyses/' + id))?.title).toBe(id);
  fireEvent.click(button('保存'));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect((await firebase.read('analyses/' + id))?.title).toBe('未保存');
});

test('原文を非公開にする操作と削除がともに失敗したら、本体の削除を確定してURLから閲覧できる可能性を伝える', async () => {
  await seed(true);
  const before = location.href;
  const owner = firebase.uid();
  try {
    mount();
    await screen.findByText('[メイン] ' + messages[0]);
    fireEvent.click(button('削除'));
    const dialog = within(screen.getByRole('dialog', { name: '解析結果を削除' }));
    await withStorageDisconnected('*', 'analysis-records', async () => {
      fireEvent.click(dialog.getByRole('button', { name: '削除' }));
      await expectNotice(/ファイルのURLから引き続き閲覧できる場合があります/);
    });
    await waitFor(() => expect(location.pathname).toBe('/analyze-logs/list'));
    expect(await firebase.exists('analyses/' + id)).toBe(false);
    expect((await firebase.read('users/' + owner))?.analysisCount).toBe(0);
    const records = ref(getFirebaseStorage(), storagePaths.getAnalysisRecordsPath(owner, id));
    expect((await getMetadata(records)).customMetadata?.showRecordDetails).toBe('true');
  } finally {
    history.replaceState(null, '', before);
  }
});

test('画像が更新できなければ保存済みのタイトルを保ち、同じタイトルで画像を再生成できる', async () => {
  await seed();
  mount();
  await screen.findByText('[メイン] ' + messages[0]);
  fireEvent.click(button('編集'));
  fireEvent.change(screen.getByLabelText('タイトル'), { target: { value: '新しい卓' } });
  await withStorageDisconnected('POST', 'analysis-og-images', async () => {
    fireEvent.click(button('保存'));
    await screen.findByText('共有画像を更新できませんでした。');
  });
  expect((await firebase.read('analyses/' + id))?.title).toBe('新しい卓');
  expect(await firebase.storagePaths('analysis-og-images')).toEqual([]);
  fireEvent.click(button('ファイルへの反映を再試行'));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(await firebase.storagePaths('analysis-og-images')).toEqual([
    storagePaths.getAnalysisOgImagePath(firebase.uid(), id),
  ]);
});

test('原文側に選択したキャラクターがなければ、別の人のログや空の表を出さず集計だけを残す', async () => {
  await seed(true);
  const all = analysisResults()[0];
  await uploadAnalysisRecordsToStorage(
    getFirebaseStorage(),
    firebase.uid(),
    id,
    { characterRecords: [{ characterId: all.id, records: all.results }] },
    { visibilityLevel: 'public', showRecordDetails: true },
  );
  mount();
  await screen.findByText('[メイン] ' + messages[0]);
  await selectOption(screen.getByRole('combobox', { name: 'キャラを選択' }), '探索者');
  expect(stat('成功率')).toContain('100%');
  expect(await screen.findByText('ダイスログを読み込めませんでした')).toBeTruthy();
  expect(screen.queryByText('[メイン] ' + messages[1])).toBeNull();
});

test('保存済みの解析から選択していたキャラクターがなくなったら、集計と原文の両方を全体へ戻す', async () => {
  await seed(true);
  mount();
  await screen.findByText('[メイン] ' + messages[1]);
  await selectOption(screen.getByRole('combobox', { name: 'キャラを選択' }), '探索者');
  expect(stat('成功率')).toContain('100%');
  const changed = savedAnalysis(id, firebase.uid(), { showRecordDetails: true });
  changed.characterResults = changed.characterResults.slice(0, 1);
  await act(async () => firebase.seed('analyses/' + id, changed));
  await screen.findByText('[メイン] ' + messages[1]);
  expect(stat('成功率')).toContain('50%');
  await act(async () =>
    firebase.seed('analyses/' + id, savedAnalysis(id, firebase.uid(), { showRecordDetails: true })),
  );
  const selector = screen.getByRole('combobox', { name: 'キャラを選択' });
  await click(selector);
  await screen.findByRole('option', { name: '探索者' });
  expect(selector.textContent).toBe('[ALL]');
  expect(stat('成功率')).toContain('50%');
});
