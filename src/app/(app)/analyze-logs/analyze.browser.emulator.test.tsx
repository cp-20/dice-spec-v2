import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { deleteUser, signInAnonymously } from 'firebase/auth';
import { disableNetwork, enableNetwork } from 'firebase/firestore';
import { commands } from 'vitest/browser';

import { analyzeCcfoliaLog } from '@/features/log-analysis/ccfolia';
import { generateAnalysisOgImage } from '@/features/log-analysis/ui/generateAnalysisOgImage';
import { useShareAnalysisResultImage } from '@/features/log-analysis/ui/hooks/useShareAnalysisResultImage';
import { useToast } from '@/shared/components/ui/use-toast';
import { clientEnv } from '@/shared/lib/env';
import { getFirebaseAuth } from '@/shared/lib/firebase/auth';
import { getFirebaseFirestore } from '@/shared/lib/firebase/firestore';
import { signOutWithGuard } from '@/shared/lib/firebase/signOut';
import { messages } from '@/test/analysis';
import { click, expectNotice, selectOption } from '@/test/browserActions';
import { BrowserApp } from '@/test/BrowserApp';
import { setupFirebaseIntegration, withRestrictedFirestore } from '@/test/firebase';

import AnalyzeLogsPage, { generateMetadata } from './page';

const firebase = setupFirebaseIntegration();
const mount = () =>
  render(
    <BrowserApp>
      <AnalyzeLogsPage />
    </BrowserApp>,
  );
const file = (name = 'シナリオ.html', tab = 'main', character = '探索者', index = 0) =>
  new File(
    [
      '<!DOCTYPE html><html><body><p style="color:#123456;"><span> [' +
        tab +
        ']</span><span>' +
        character +
        '</span> :<span>' +
        messages[index]!.replaceAll('<', '&lt;') +
        '</span></p></body></html>',
    ],
    name,
    { type: 'text/html' },
  );
const input = () => document.querySelector<HTMLInputElement>('#log-file-uploader')!;
const transfer = (...files: File[]) => {
  const data = new DataTransfer();
  for (const entry of files) data.items.add(entry);
  return data;
};
const upload = async (...files: File[]) => {
  const uploader = input();
  uploader.files = transfer(...files).files;
  fireEvent.change(uploader);
  await screen.findByText(files[0]!.name);
};
const stat = (label: string) => screen.getByText(label, { selector: 'p' }).parentElement!.textContent;
const checkbox = (name: string) => screen.getByRole<HTMLInputElement>('checkbox', { name });
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
const select = (name: string) => screen.getByRole<HTMLButtonElement>('combobox', { name });
const title = () => screen.getByLabelText<HTMLInputElement>('タイトル');
const saving = () => button('保存する');
afterEach(cleanup);

test('ドラッグ中・取消・空ドロップ・ファイルの混在を区別し、読み取れたものだけを追加する', async () => {
  await signOutWithGuard(getFirebaseAuth());
  mount();
  const zone = button(/クリックしてアップロード/);
  expect(screen.queryByText('ログインすると解析結果を保存できます')).toBeNull();
  expect(select('キャラを選択').disabled).toBe(true);
  expect(screen.queryByRole('button', { name: '解析結果をシェア' })).toBeNull();
  fireEvent.dragEnter(zone);
  const instruction = screen.getByText('離してアップロード');
  fireEvent.dragLeave(zone, { relatedTarget: instruction });
  expect(screen.getByText('離してアップロード')).toBe(instruction);
  expect(fireEvent.dragOver(zone)).toBe(false);
  fireEvent.dragLeave(zone);
  expect(screen.queryByText('離してアップロード')).toBeNull();
  fireEvent(zone, new DragEvent('drop', { bubbles: true, dataTransfer: transfer() }));
  fireEvent.change(input());
  expect(input().disabled).toBe(false);
  fireEvent(
    zone,
    new DragEvent('drop', { bubbles: true, dataTransfer: transfer(file(), new File(['abc'], '対象外.txt')) }),
  );
  await expectNotice(/対象外.txt: HTML・JSON・ZIP/);
  expect(await screen.findByText('ログインすると解析結果を保存できます')).toBeTruthy();
  expect(stat('成功率')).toContain('100%');
  expect(screen.getByText('シナリオ.html')).toBeTruthy();
  expect(button('ログを追加')).toBeTruthy();
  expect(input().value).toBe('');
});

test('威力表だけのログでも原文と回転分を含む出目を表示し、成功率は未評価にする', async () => {
  mount();
  const message = 'K20+3 KeyNo.20c[10]+3 ＞ 2D:[6,4 1,4]=10,5 ＞ 8,3+3 ＞ 1回転 ＞ 14';
  const html = '<p><span> [main]</span><span>剣士</span> :<span>' + message + '</span></p>';
  await upload(new File([html], '威力表.html'));
  await screen.findByText(/KeyNo\.20c/);
  expect(stat('成功率')).toBe('成功率-');
  expect(stat('平均')).toBe('平均7.5');
  expect(stat('ダイスを振った回数')).toContain('1回/ 2個');
});

test('会話だけのログでは判別できない理由と次の操作を示し、解析できるログを追加してから結果欄を開く', async () => {
  mount();
  await upload(new File(['<p><span> [雑談]</span><span>探索者</span> :<span>こんにちは</span></p>'], '会話.html'));
  const notice = /ゲームシステムを判別できませんでした。ゲームシステムを手動で選択するか、別のログを追加/;
  expect(screen.getByText(notice)).toBeTruthy();
  expect(select('ゲームシステムを選択').disabled).toBe(false);
  expect(button('ログを追加').disabled).toBe(false);
  expect(screen.queryByText('ダイスを振った回数')).toBeNull();
  expect(screen.queryByText('解析結果をシェア')).toBeNull();
  await upload(file());
  expect(screen.queryByText(notice)).toBeNull();
  expect(stat('ダイスを振った回数')).toContain('1回');
  await screen.findByRole('button', { name: '解析結果をシェア' });
});

test('複数ログをタブとキャラクターで絞り込む。手動指定が合わなければエラーを表示し、全消去で初期状態に戻す', async () => {
  await firebase.seedUser();
  mount();
  expect(screen.getByRole('group', { name: '解析するタブを選択' })).toBeTruthy();
  await upload(file());
  expect(select('ゲームシステムを選択').textContent).toBe('新クトゥルフ神話TRPG');
  await upload(file('別.html', 'info', '相棒', 1));
  expect(stat('成功率')).toContain('50%');
  fireEvent.click(checkbox('[情報]'));
  expect(stat('成功率')).toContain('100%');
  fireEvent.click(checkbox('[情報]'));
  await selectOption(select('キャラを選択'), '相棒');
  expect(stat('成功率')).toContain('0%');
  expect(screen.queryByText(/\[メイン\].*聞き耳/)).toBeNull();
  fireEvent.click(checkbox('[情報]'));
  expect(select('キャラを選択').textContent).toBe('[ALL]');
  fireEvent.click(checkbox('[情報]'));
  expect(select('キャラを選択').textContent).toBe('[ALL]');
  expect(stat('成功率')).toContain('50%');
  await selectOption(select('キャラを選択'), '相棒');
  expect(stat('成功率')).toContain('0%');
  fireEvent.click(checkbox('すべて'));
  expect(screen.getByText('解析するタブを1つ以上選択してください。')).toBeTruthy();
  expect(screen.queryByText('成功率')).toBeNull();
  expect(screen.queryByRole('button', { name: '解析結果をシェア' })).toBeNull();
  fireEvent.click(checkbox('すべて'));
  expect(select('キャラを選択').textContent).toBe('[ALL]');
  await selectOption(select('ゲームシステムを選択'), 'シノビガミ');
  expect(screen.getByRole('alert').textContent).toContain('解析できる判定がありません');
  expect(saving().disabled).toBe(true);
  fireEvent.click(button('選択したログを削除'));
  expect(select('ゲームシステムを選択').textContent).toBe('ゲームシステムを選択');
  expect(screen.queryByRole('alert')).toBeNull();
  expect(input().value).toBe('');
});

test('集計できるまで保存欄を出さず、集計が一時的に空のときは保存欄だけを編集できる', async () => {
  await firebase.seedUser();
  mount();
  expect(screen.queryByLabelText('タイトル')).toBeNull();
  await upload(file());
  fireEvent.change(await screen.findByLabelText('タイトル'), { target: { value: '入力済み' } });
  await upload(new File(['<p><span> [雑談]</span><span>探索者</span> :<span>こんにちは</span></p>'], '雑談.html'));
  fireEvent.click(checkbox('[メイン]'));
  expect(screen.getByRole('alert').textContent).toContain('解析できる判定がありません');
  expect(screen.queryByText('ダイスを振った回数')).toBeNull();
  expect(screen.queryByText('ログは保存されていません')).toBeNull();
  expect(screen.queryByText('技能サマリー')).toBeNull();
  expect(screen.queryByRole('img', { name: '出目の分布' })).toBeNull();
  expect(screen.queryByRole('button', { name: '解析結果をシェア' })).toBeNull();
  expect(title().value).toBe('入力済み');
  expect(saving().disabled).toBe(true);
  fireEvent.change(title(), { target: { value: '編集済み' } });
  await selectOption(select('公開範囲'), '限定公開');
  expect(saving().disabled).toBe(true);
  fireEvent.click(checkbox('[メイン]'));
  await waitFor(() => expect(saving().disabled).toBe(false));
  expect(title().value).toBe('編集済み');
  expect(select('公開範囲').textContent).toBe('限定公開');
  expect(screen.queryByRole('alert')).toBeNull();
  fireEvent.click(button('選択したログを削除'));
  expect(screen.queryByLabelText('タイトル')).toBeNull();
});

test('自動タイトルは最初のログから補完し、追加入力で編集を上書きしない。全消去で公開設定も初期化する', async () => {
  await firebase.seedUser();
  mount();
  await upload(file());
  await screen.findByLabelText('タイトル');
  await waitFor(() => expect(saving().disabled).toBe(false));
  expect(title().value).toBe('シナリオ');
  expect(select('公開範囲').textContent).toBe('非公開');
  const original = checkbox('ダイスログの原文を公開する');
  expect(original.checked).toBe(true);
  fireEvent.click(original);
  expect(original.checked).toBe(false);
  fireEvent.change(title(), { target: { value: '  ' } });
  expect(saving().disabled).toBe(true);
  fireEvent.change(title(), { target: { value: '入力済み' } });
  await upload(file('続き.html', 'info', '相棒', 1));
  expect(title().value).toBe('入力済み');
  await selectOption(select('公開範囲'), '公開');
  const date = screen.getByLabelText('セッション日');
  fireEvent.change(date, { target: { value: '' } });
  expect(saving().disabled).toBe(true);
  fireEvent.change(date, { target: { value: '2025-12-31' } });
  expect(saving().disabled).toBe(false);
  fireEvent.click(button('選択したログを削除'));
  await upload(file('次の卓.html'));
  expect((await screen.findByLabelText<HTMLInputElement>('タイトル')).value).toBe('次の卓');
  expect(select('公開範囲').textContent).toBe('非公開');
});

test.each([
  ['free', true],
  ['pro', false],
] as const)('保存件数3件のときの %s の保存可否を文書の件数から判定する', async (plan, disabled) => {
  await firebase.seedUser({ analysisCount: 3, plan });
  mount();
  await upload(file());
  await screen.findByLabelText('タイトル');
  await waitFor(() => expect(Boolean(screen.queryByText('保存件数の上限に達しました'))).toBe(disabled));
  await waitFor(() => expect(saving().disabled).toBe(disabled));
});

test('共有画像を作り直している間は投稿を無効にし、新しいタイトルを画像に反映する', async () => {
  await firebase.seedUser();
  mount();
  await upload(file());
  fireEvent.click(await screen.findByRole('button', { name: '解析結果をシェア' }));
  const dialog = within(screen.getByRole('dialog', { name: '解析結果をシェア' }));
  const image = () => dialog.findByAltText<HTMLImageElement>('解析結果シェア画像のプレビュー');
  const preview = (await image()).src;
  const post = dialog.getByRole<HTMLButtonElement>('button', { name: 'Xでシェア' });
  expect(post.disabled).toBe(false);
  const scenario = dialog.getByLabelText('シナリオ名 (任意)');
  fireEvent.change(scenario, { target: { value: '古いタイトル' } });
  fireEvent.change(scenario, { target: { value: '新しいタイトル' } });
  expect(post.disabled).toBe(true);
  expect(dialog.queryByRole('img')).toBeNull();
  const updated = await image();
  await updated.decode();
  expect(updated.naturalWidth / updated.naturalHeight).toBeCloseTo(1200 / 630);
  expect(updated.src).not.toBe(preview);
  expect(post.disabled).toBe(false);
  fireEvent.click(dialog.getByRole('button', { name: 'ほかのシェア先' }));
  expect(button('Blueskyでシェア')).toBeTruthy();
});

const metadataFor = async (ogp?: string | string[]) =>
  generateMetadata({ params: Promise.resolve({}), searchParams: Promise.resolve({ ogp }) });

test.each([
  ['X', false],
  ['Bluesky', true],
] as const)(
  '%sの投稿リンクに個別のOG画像を付ける。未ログインでも投稿と画像の閲覧にアカウントは不要',
  async (destination, loggedIn) => {
    if (loggedIn) await firebase.seedUser();
    else await signOutWithGuard(getFirebaseAuth());
    localStorage.removeItem('analysis-share-destination');
    await commands.blockSocialNavigation();
    mount();
    await upload(file());
    await click(await screen.findByRole('button', { name: '解析結果をシェア' }));
    const dialog = within(screen.getByRole('dialog', { name: '解析結果をシェア' }));
    const preview = await dialog.findByAltText<HTMLImageElement>('解析結果シェア画像のプレビュー');
    const pixels = await (await fetch(preview.src)).arrayBuffer();
    if (destination === 'Bluesky') await click(dialog.getByRole('button', { name: 'ほかのシェア先' }));
    await click(button(destination + 'でシェア'));
    let intent: string | undefined;
    await waitFor(async () => {
      intent = await commands.takeShareIntent();
      expect(intent).toBeDefined();
    });
    const target = new URL(intent!);
    const content = target.searchParams.get('text')!;
    expect(content).toContain('平均: 45');
    expect(content).toContain('成功率: 100%');
    expect(content).not.toContain('聞き耳');
    expect(content).not.toContain('シナリオ');
    const url = new URL(target.searchParams.get('url') ?? content.split('\n').at(-1)!);
    expect(url.origin + url.pathname).toBe('https://dicespec.app/analyze-logs');
    const ogp = url.searchParams.get('ogp');
    expect(ogp).toMatch(/^og_[a-zA-Z0-9_-]{32}$/);
    expect(getFirebaseAuth().currentUser !== null).toBe(loggedIn);
    if (loggedIn) await act(async () => signOutWithGuard(getFirebaseAuth()));
    const path = 'shared-images/analyze-logs/' + ogp!.slice(3);
    expect(await firebase.storagePaths('shared-images/analyze-logs')).toEqual([path]);
    const og = await metadataFor(ogp!);
    const card = og.openGraph?.images;
    if (typeof card !== 'string') throw new Error('共有画像のURLがありません');
    const image = new URL(card);
    expect(image.hostname).toBe('127.0.0.1');
    expect(decodeURIComponent(image.pathname)).toContain(path);
    expect(image.search).toBe('?alt=media');
    const response = await fetch(image);
    expect(response.ok).toBe(true);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array(pixels));
  },
);

test('未指定・複数値・不正なIDは共通画像、旧形式の同じバケットのURLは元画像を使う', async () => {
  const legacy = `https://firebasestorage.googleapis.com/v0/b/${clientEnv.firebaseStorageBucket}/o/shared-images%2Flegacy.png?alt=media`;
  for (const ogp of [
    undefined,
    ['og_a', 'og_b'],
    'og_',
    'og_a/b',
    'https://example.com/image.png',
    legacy.replace('appspot.com', 'appspotXcom'),
  ]) {
    expect((await metadataFor(ogp)).openGraph?.images).toBe('https://dicespec.app/ogp.png');
  }
  expect((await metadataFor(legacy)).openGraph?.images).toBe(legacy);
});

test('保存は一度だけ実行し、見ているキャラに関係なく全体から保存して詳細へ移動する', async () => {
  const before = location.href;
  await firebase.seedUser();
  try {
    mount();
    await upload(file(), file('続き.html', 'info', '相棒', 1));
    await selectOption(select('キャラを選択'), '相棒');
    await selectOption(select('公開範囲'), '限定公開');
    fireEvent.change(title(), { target: { value: '  二人の記録 ' } });
    fireEvent.change(screen.getByLabelText('セッション日'), { target: { value: '2025-03-01' } });
    fireEvent.click(checkbox('ダイスログの原文を公開する'));
    fireEvent.click(saving());
    expect(button('保存中').disabled).toBe(true);
    await waitFor(() => expect(location.pathname).toMatch(/^\/analyze-logs\/[a-zA-Z0-9]{20}$/));
    const id = location.pathname.split('/').at(-1)!;
    const data = (await firebase.read('analyses/' + id))!;
    expect(data).toMatchObject({
      title: '二人の記録',
      ownerUid: firebase.uid(),
      visibilityLevel: 'unlisted',
      showRecordDetails: false,
    });
    expect(data.sessionDate.toMillis()).toBe(Date.parse('2025-03-01'));
    expect(data.characterResults.map((r: { name: string }) => r.name)).toEqual(['[ALL]', '探索者', '相棒']);
    expect(await firebase.storagePaths('analysis-records/' + firebase.uid())).toHaveLength(1);
  } finally {
    history.replaceState(null, '', before);
  }
});

test('アカウント情報を取得できない間は、無料プランの上限を案内せずに保存を止め、再試行すると入力を保ったまま保存できる', async () => {
  await firebase.seedUser({ plan: 'pro' });
  await withRestrictedFirestore('none', async () => {
    mount();
    await upload(file());
    expect(await screen.findByText('アカウント情報を取得できないため、保存できません。')).toBeTruthy();
    expect(screen.queryByText(/フリープランでは/)).toBeNull();
    expect(saving().disabled).toBe(true);
    fireEvent.change(title(), { target: { value: '入力中' } });
  });
  await click(button('再試行'));
  await waitFor(() => expect(saving().disabled).toBe(false));
  expect(screen.queryByRole('button', { name: '再試行' })).toBeNull();
  expect(title().value).toBe('入力中');
});

test('利用者の文書の更新が拒否されたら入力を保ったまま再試行でき、原文は残さない', async () => {
  await firebase.seedUser({ unknownField: true });
  mount();
  await upload(file());
  await waitFor(() => expect(saving().disabled).toBe(false));
  fireEvent.click(saving());
  await expectNotice('保存に失敗しました');
  expect(saving().disabled).toBe(false);
  expect(title().value).toBe('シナリオ');
  expect(await firebase.storagePaths('analysis-records/' + firebase.uid())).toEqual([]);
});

test('別の卓に切り替えた後に前の保存が失敗しても、原文だけを片付けて新しい画面にエラーを出さない', async () => {
  await firebase.seedUser({ unknownField: true });
  mount();
  await upload(file());
  await waitFor(() => expect(saving().disabled).toBe(false));
  const firestore = getFirebaseFirestore();
  const originals = () => firebase.storagePaths('analysis-records/' + firebase.uid());
  const { result: notice } = renderHook(useToast);
  const previous = notice.current?.id;
  await disableNetwork(firestore);
  try {
    fireEvent.click(saving());
    await waitFor(async () => expect(await originals()).toHaveLength(1));
    fireEvent.click(button('選択したログを削除'));
    await upload(file('次の卓.html'));
  } finally {
    await enableNetwork(firestore);
  }
  await waitFor(async () => expect(await originals()).toEqual([]));
  await waitFor(() => expect(saving().disabled).toBe(false));
  expect(notice.current?.id).toBe(previous);
  expect(title().value).toBe('次の卓');
});

test('未ログインの共有画像が1MiB以上なら投稿を開かず、容量内の画像で再試行できる', async () => {
  await signOutWithGuard(getFirebaseAuth());
  await commands.blockSocialNavigation();
  window.dataLayer = [];
  const analysis = analyzeCcfoliaLog('SwordWorld2.5', [
    {
      tab: '[main]',
      character: '剣士',
      color: null,
      message: 'K20+3 KeyNo.20c[10]+3 ＞ 2D:[6,4 1,4]=10,5 ＞ 8,3+3 ＞ 1回転 ＞ 14',
    },
  ])[0]!;
  const { result } = renderHook(() => ({ ...useShareAnalysisResultImage(), notice: useToast() }));
  const shareEvents = () =>
    window.dataLayer.map((data) => Array.from(data as IArguments)[1]).filter((name) => name.startsWith('shareImage'));
  let completed = 0;
  const share = (image: string) =>
    result.current.shareImage('X', analysis.summary, image, () => {
      completed++;
    });
  const large = 'data:image/png;base64,' + btoa('\x00'.repeat(1024 * 1024));
  await act(async () => share(large));
  await waitFor(() =>
    expect(result.current.notice).toMatchObject({ title: '画像のシェアに失敗しました', variant: 'destructive' }),
  );
  expect(completed).toBe(0);
  expect(result.current.isSharingImage).toBe(false);
  expect(shareEvents()).toEqual(['shareImageFailed']);
  expect(await commands.takeShareIntent()).toBeUndefined();
  expect(await firebase.storagePaths('shared-images/analyze-logs')).toEqual([]);
  await act(async () => share(await generateAnalysisOgImage(analysis, '冒険')));
  await waitFor(() => expect(completed).toBe(1));
  expect(shareEvents()).toEqual(['shareImageFailed', 'shareImage']);
  let intent: string | undefined;
  await waitFor(async () => {
    intent = await commands.takeShareIntent();
    expect(intent).toBeDefined();
  });
  const content = new URL(intent!).searchParams.get('text');
  expect(content).toContain('成功率: -');
  expect(content).not.toContain('成功率: 0%');
  expect(await firebase.storagePaths('shared-images/analyze-logs')).toHaveLength(1);
  expect(getFirebaseAuth().currentUser).toBeNull();
});

test('アカウントを切り替えたら、別の所有者の公開設定と編集中のタイトルを保存フォームに引き継がない', async () => {
  const auth = getFirebaseAuth();
  const original = auth.currentUser!;
  await firebase.seedUser();
  await signOutWithGuard(auth);
  const { user: next } = await signInAnonymously(auth);
  try {
    await firebase.seedUser({ plan: 'pro' });
    await auth.updateCurrentUser(original);
    mount();
    await upload(file());
    await waitFor(() => expect(saving().disabled).toBe(false));
    await selectOption(select('公開範囲'), '公開');
    fireEvent.change(title(), { target: { value: '前のアカウントで編集中' } });
    await act(async () => auth.updateCurrentUser(next));
    await waitFor(() => expect(saving().disabled).toBe(false));
    expect(title().value).toBe('シナリオ');
    expect(select('公開範囲').textContent).toContain('非公開');
  } finally {
    cleanup();
    await deleteUser(original);
    await deleteUser(next);
  }
});

test('保存を始めた後にログを全消去して次のファイルを開いたら、前の詳細画面へ移動しない', async () => {
  const before = location.href;
  await firebase.seedUser();
  try {
    mount();
    await upload(file());
    await waitFor(() => expect(saving().disabled).toBe(false));
    fireEvent.click(saving());
    fireEvent.click(button('選択したログを削除'));
    await upload(file('新しい卓.html'));
    await waitFor(async () => expect(await firebase.storagePaths('analysis-og-images')).toHaveLength(1));
    await waitFor(() => expect(screen.getByText(/現在1件保存中/)).toBeTruthy());
    expect(location.href).toBe(before);
    expect(title().value).toBe('新しい卓');
    expect(saving().disabled).toBe(false);
  } finally {
    history.replaceState(null, '', before);
  }
});

test('保存上限と履歴の案内はボタンを入れ子にせず、キーボードでそれぞれ1回ずつ選べるリンクにする', async () => {
  window.dataLayer = [];
  await firebase.seedUser({ analysisCount: 3 });
  const { container } = mount();
  expect(screen.queryByRole('link', { name: 'PROプランにアップグレード' })).toBeNull();
  await upload(file());
  const upgrade = await screen.findByRole('link', { name: 'PROプランにアップグレード' });
  const history = screen.getByRole('link', { name: '保存した解析結果の一覧を見る' });
  expect(upgrade.getAttribute('href')).toBe('/pricing');
  expect(history.getAttribute('href')).toBe('/analyze-logs/list');
  expect(container.querySelector('a button,button a')).toBeNull();
  upgrade.addEventListener('click', (event) => event.preventDefault(), { once: true });
  fireEvent.click(upgrade);
  expect(window.dataLayer.map((event) => Array.from(event as IArguments))).toContainEqual([
    'event',
    'select_promotion',
    { promotion_id: 'pro', creative_slot: 'analysis_save_limit' },
  ]);
});
