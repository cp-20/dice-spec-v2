import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { deleteUser, signInAnonymously } from 'firebase/auth';
import { disableNetwork, enableNetwork, Timestamp } from 'firebase/firestore';
import { createStore, Provider } from 'jotai';
import { commands, userEvent } from 'vitest/browser';

import { accountAtom } from '@/features/account/accountStore';
import {
  CCFOLIA_CHARACTER_PAGE_SIZE,
  CCFOLIA_CHARACTER_SAVE_LIMIT_FREE,
  createDefaultCcfoliaEditorCharacter,
  stringifyCcfoliaClipboardCharacter,
  toCcfoliaCharacterData,
} from '@/features/ccfolia/model';
import { Toaster } from '@/shared/components/ui/toaster';
import { getFirebaseAuth } from '@/shared/lib/firebase/auth';
import { getFirebaseFirestore } from '@/shared/lib/firebase/firestore';
import { signOutWithGuard } from '@/shared/lib/firebase/signOut';
import { expectNotice } from '@/test/browserActions';
import { setupFirebaseIntegration, waitForSubscription, withRestrictedFirestore } from '@/test/firebase';
import { withRequestsHeld } from '@/test/heldRequests';

import { CcfoliaEditor } from './CcfoliaEditor';
import { editorSessionAtom, formPortAtom } from './ui/character-form/editorForm';
import { createFromCurrentEditorAtom, saveCharacterAtom } from './ui/character-save/characterSave';
import { savingOperationsAtom } from './ui/character-save/saveOperation';
import {
  applyClipboardCharacterAtom,
  loadClipboardCharacterAtom,
  readClipboardCharacter,
} from './ui/clipboard/clipboardImport';
import { guardHistoryNavigation } from './ui/navigation/navigationGuard';
import {
  continueAsNewAtom,
  loadLatestCharacterAtom,
  savedCharactersAtom,
  selectedCharacterQueryAtom,
  deletedCharacterFeedbackAtom,
  deleteCharacterAtom,
  hasUnsavedChangesAtom,
  remoteConflictAtom,
  selectableCharactersAtom,
  selectionAtom,
  selectCharacterAtom,
} from './ui/saved-characters/savedCharacters';

const firebase = setupFirebaseIntegration();
const readAccount = (store: ReturnType<typeof createStore>) => {
  const account = store.get(accountAtom);
  return account.status === 'ready' ? account.me : undefined;
};
const character = (id: string, name: string, date = 1000) => ({
  ...toCcfoliaCharacterData({ ...createDefaultCcfoliaEditorCharacter(), name }),
  id,
  schemaVersion: 1,
  revision: 1,
  createdAt: Timestamp.fromMillis(1000),
  updatedAt: Timestamp.fromMillis(date),
});
const path = (id: string) => `users/${firebase.uid()}/ccfoliaCharacters/${id}`;
const read = (id: string) => act(() => firebase.read(path(id)));
const waitForCharacters = (store: ReturnType<typeof createStore>) =>
  waitFor(() => {
    expect(readAccount(store)?.id).toBe(firebase.uid());
    expect(store.get(savedCharactersAtom).loading).toBe(false);
  });
const waitForEmptyAccount = (store: ReturnType<typeof createStore>) =>
  waitFor(() => {
    expect(store.get(savedCharactersAtom).characters).toEqual([]);
    expect(readAccount(store)?.ccfoliaCharacterCount).toBe(0);
  });
const selectSaved = async (store: ReturnType<typeof createStore>, target: HTMLElement) => {
  fireEvent.click(target);
  await waitFor(() =>
    expect(store.get(selectedCharacterQueryAtom)).toMatchObject({
      characterId: store.get(selectionAtom).characterId,
      exists: true,
      loading: false,
    }),
  );
};
const mountEditor = async (...names: string[]) => {
  await firebase.seedUser({
    name: '利用者',
    plan: 'pro',
    stripeSubscriptionId: 'sub_exists',
    ccfoliaCharacterCount: names.length,
  });
  if (names.length)
    await firebase.seedMany(
      names.map((name, i) => {
        const data = character('character-' + i, name, 2000 - i);
        return { path: path(data.id), data };
      }),
    );
  const store = createStore();
  const ui = render(
    <Provider store={store}>
      <CcfoliaEditor />
      <Toaster />
    </Provider>,
  );
  await waitForCharacters(store);
  if (names.length) await screen.findAllByText(names[0]!);
  // Clipboard API はフォーカスされた文書でだけ利用できる。
  field().focus();
  return { ...ui, store };
};
const button = (name: string | RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement;
const field = () => screen.getByRole<HTMLInputElement>('textbox', { name: '名前' });
const edit = (value: string) => fireEvent.change(field(), { target: { value } });

beforeAll(async () => commands.observeDialogs());
afterEach(async () => commands.checkDialogs());
beforeEach(() => {
  window.dataLayer = [];
});
const events = (name: string) =>
  window.dataLayer.map((entry) => Array.from(entry as IArguments)).filter(([, event]) => event === name);
const dialog = async (accept: boolean, action: () => void) => {
  await commands.answerDialog(accept);
  await act(async () => {
    action();
    expect(await commands.takeDialog()).toBe('未保存の変更を破棄しますか？');
  });
};
const save = (store: ReturnType<typeof createStore>, intent: 'overwrite' | 'create' = 'overwrite') =>
  store.set(saveCharacterAtom, { editor: store.get(formPortAtom)!.getValues(), intent });

const overwriteAfterRemoteChange = async (store: ReturnType<typeof createStore>, change: () => Promise<void>) => {
  const db = getFirebaseFirestore();
  await act(async () => {
    await disableNetwork(db);
    let writing: Promise<void>;
    try {
      await change();
      writing = save(store);
    } finally {
      await enableNetwork(db);
    }
    const [account] = await Promise.all([waitForSubscription('users/' + firebase.uid()), writing]);
    expect(account?.id).toBe(readAccount(store)?.id);
  });
};

test('上書きと新規保存を区別し、削除確認のキャンセル時は編集も保存内容も保持する', async () => {
  const { store } = await mountEditor('探索者');
  expect(screen.getByRole('heading', { name: '保存済みキャラクターを選択して入力' })).toBeTruthy();
  expect(screen.getByText('または')).toBeTruthy();
  expect(button('クリップボードから読み込む')).toBeTruthy();
  expect(button('アカウントに新規保存')).toBeTruthy();
  expect(screen.queryByRole('button', { name: '上書き保存' })).toBeNull();
  await selectSaved(store, button(/^探索者/));
  expect(field().value).toBe('探索者');
  expect(button('上書き保存').disabled).toBe(true);
  expect(button('アカウントに新規保存').disabled).toBe(false);
  edit('編集中');
  expect(button('上書き保存').disabled).toBe(false);
  await commands.answerDialog(false);
  await act(async () => {
    fireEvent.click(button('削除: 探索者'));
  });
  expect(await commands.takeDialog()).toBe('探索者 をアカウントから削除しますか？現在の未保存の変更も失われます。');
  expect(field().value).toBe('編集中');
  expect(await read('character-0')).toMatchObject({ name: '探索者', revision: 1 });
  await commands.answerDialog(true);
  fireEvent.click(button('削除: 探索者'));
  await waitFor(() => expect(field().value).toBe(''));
  await waitForEmptyAccount(store);
  expect(await commands.takeDialog()).toBe('探索者 をアカウントから削除しますか？現在の未保存の変更も失われます。');
  expect(await read('character-0')).toBeUndefined();
});

test('保存中に追記しても未保存のまま残り、二重送信と再保存を区別する', async () => {
  const { store } = await mountEditor('原稿');
  await selectSaved(store, button(/^原稿/));
  edit('保存対象');
  let writing: Promise<void>;
  act(() => {
    writing = save(store);
    void save(store);
  });
  expect(store.get(savingOperationsAtom).size).toBe(1);
  expect(field().disabled).toBe(false);
  edit('保存中の追記');
  await act(async () => writing);
  expect(await read('character-0')).toMatchObject({ revision: 2, name: '保存対象' });
  expect(field().value).toBe('保存中の追記');
  expect(store.get(hasUnsavedChangesAtom)).toBe(true);
  expect(screen.queryByRole('button', { name: '保存しました' })).toBeNull();
  expect(events('save_ccfolia_character')).toHaveLength(1);
  expect(button('上書き保存').disabled).toBe(false);
  fireEvent.click(button('上書き保存'));
  await screen.findByRole('button', { name: '保存しました' });
  expect(await read('character-0')).toMatchObject({ revision: 3, name: '保存中の追記' });
  expect(store.get(hasUnsavedChangesAtom)).toBe(false);
});

test('保存直後の編集でボタンと読み上げの完了表示を消し、待たずに上書き保存できる', async () => {
  const { store } = await mountEditor('原稿');
  await selectSaved(store, button(/^原稿/));
  edit('第二版');
  await act(async () => save(store));
  const notice = () => screen.queryByText('保存しました', { selector: 'output span' });
  expect(notice()).toBeTruthy();
  expect(button('保存しました').disabled).toBe(true);
  edit('第三版');
  expect(notice()).toBeNull();
  expect(button('上書き保存').disabled).toBe(false);
  fireEvent.click(button('上書き保存'));
  await waitFor(() => expect(store.get(selectedCharacterQueryAtom).character?.revision).toBe(3));
  await waitFor(() => expect(notice()).toBeTruthy());
  expect(await read('character-0')).toMatchObject({ name: '第三版', revision: 3 });
  await waitFor(() => expect(notice()).toBeNull());
  expect(button('上書き保存').disabled).toBe(true);
});

test('保存中に別のキャラクターへ切り替えて並行保存しても、各更新を元の文書に反映する', async () => {
  const { store } = await mountEditor('甲', '乙');
  await selectSaved(store, button(/^甲/));
  edit('甲の変更');
  await commands.answerDialog(true);
  let first: Promise<void>;
  act(() => {
    first = save(store);
    store.set(selectCharacterAtom, 'character-1');
  });
  expect(field().value).toBe('乙');
  edit('乙の変更');
  await act(async () => {
    await Promise.all([first, save(store)]);
  });
  await waitFor(() => expect(store.get(savedCharactersAtom).characters.map((item) => item.revision)).toEqual([2, 2]));
  expect(await commands.takeDialog()).toBe('未保存の変更を破棄しますか？');
  expect(await read('character-0')).toMatchObject({ revision: 2, name: '甲の変更' });
  expect(await read('character-1')).toMatchObject({ revision: 2, name: '乙の変更' });
  expect(field().value).toBe('乙の変更');
  expect(store.get(selectionAtom)).toEqual({ characterId: 'character-1', revision: 2 });
  expect(events('save_ccfolia_character')).toHaveLength(2);
  expect(store.get(remoteConflictAtom)).toBeNull();
});

test('別端末の更新は未編集時だけ自動反映し、編集中は本人の確認後に最新版を読み込む', async () => {
  const { store } = await mountEditor('初版');
  await selectSaved(store, button(/^初版/));
  const publish = async (revision: number, name: string) =>
    act(async () =>
      firebase.seed(path('character-0'), {
        ...character('character-0', name, 3000 + revision),
        revision,
      }),
    );
  await publish(2, '第二版');
  await waitFor(() => expect(field().value).toBe('第二版'));
  expect(button(/^第二版/)).toBeTruthy();
  edit('手元の追記');
  await publish(3, '第三版');
  const load = await screen.findByRole('button', { name: '現在の編集を破棄して最新を読み込む' });
  expect(store.get(remoteConflictAtom)).toBe('updated');
  expect(button('上書き保存').disabled).toBe(true);
  await dialog(false, () => fireEvent.click(load));
  expect(field().value).toBe('手元の追記');
  await dialog(true, () => fireEvent.click(load));
  expect(field().value).toBe('第三版');
  expect(store.get(selectionAtom)).toMatchObject({ revision: 3 });
  expect(store.get(hasUnsavedChangesAtom)).toBe(false);
});

test.each([false, true])(
  '追加ページから選択した文書が別端末で削除されたら、カードを除外し編集を新規に引き継げる (上書き中=%s)',
  async (writing) => {
    const id = 'character-' + CCFOLIA_CHARACTER_PAGE_SIZE;
    const { store } = await mountEditor(
      ...Array.from({ length: CCFOLIA_CHARACTER_PAGE_SIZE }, (_, index) => '探索者' + index),
      '最後の探索者',
    );
    expect(screen.queryByText('最後の探索者')).toBeNull();
    fireEvent.click(button('保存済みキャラクターをさらに読み込む'));
    await selectSaved(store, await screen.findByRole('button', { name: /^最後の探索者/ }));
    edit('未保存の編集');
    const remove = () => firebase.remove(path(id));
    if (writing) {
      await overwriteAfterRemoteChange(store, remove);
      await expectNotice('別の場所で変更されています');
    } else await act(remove);
    await waitFor(() => expect(store.get(selectedCharacterQueryAtom).exists).toBe(false));
    const resume = await screen.findByRole('button', { name: '現在の内容を新規として編集' });
    expect(store.get(remoteConflictAtom)).toBe('deleted');
    expect(screen.queryByText('最後の探索者')).toBeNull();
    expect(field().value).toBe('未保存の編集');
    fireEvent.click(resume);
    expect(store.get(selectionAtom)).toEqual({ characterId: null, revision: null });
    expect(store.get(hasUnsavedChangesAtom)).toBe(true);
    expect(field().value).toBe('未保存の編集');
    expect(store.get(remoteConflictAtom)).toBeNull();
  },
);

test('同名のカードの識別子を表示せず、削除中のカードだけを無効にし、削除ごとに通知する', async () => {
  const { store } = await mountEditor('同名', '同名');
  expect(screen.getAllByText('同名')).toHaveLength(2);
  for (const article of screen.getAllByRole('article')) expect(article.textContent).not.toContain('charac');
  const [first, second] = screen.getAllByRole('button', { name: '削除: 同名' }) as [
    HTMLButtonElement,
    HTMLButtonElement,
  ];
  await commands.answerDialog(true);
  await commands.answerDialog(true);
  fireEvent.click(first);
  expect(first.disabled).toBe(true);
  expect(second.disabled).toBe(false);
  fireEvent.click(second);
  await waitFor(() => expect(store.get(deletedCharacterFeedbackAtom)).toEqual({ value: '同名', invocation: 2 }));
  await waitForEmptyAccount(store);
  expect(await commands.takeDialog()).toBe('同名 をアカウントから削除しますか？');
  expect(await commands.takeDialog()).toBe('同名 をアカウントから削除しますか？');
  expect(screen.getByText('同名を削除しました')).toBeTruthy();
  expect(events('delete_saved_ccfolia_character')).toHaveLength(2);
});

test('削除開始後に追記された内容は新規の未保存データとして退避する', async () => {
  const { store } = await mountEditor('探索者');
  await selectSaved(store, button(/^探索者/));
  await commands.answerDialog(true);
  fireEvent.click(button('削除: 探索者'));
  edit('削除中に追記');
  await waitFor(() => expect(store.get(selectionAtom).characterId).toBeNull());
  await waitForEmptyAccount(store);
  expect(await commands.takeDialog()).toBe('探索者 をアカウントから削除しますか？');
  expect(field().value).toBe('削除中に追記');
  expect(store.get(hasUnsavedChangesAtom)).toBe(true);
  expect(store.get(remoteConflictAtom)).toBeNull();
});

test('保存後に古い版を削除しても競合表示を戻さず、別の文書の削除失敗も現在の編集を変えない', async () => {
  const { store } = await mountEditor('初版', '別の文書');
  const [first, second] = store.get(selectableCharactersAtom);
  await selectSaved(store, button(/^初版/));
  edit('改訂版');
  await act(async () => save(store));
  await act(async () => firebase.remove(path(second!.id)));
  await waitFor(() => {
    expect(store.get(savedCharactersAtom).characters).toMatchObject([{ id: first!.id, revision: 2 }]);
    expect(store.get(selectedCharacterQueryAtom).character?.revision).toBe(2);
  });
  edit('次の改訂');
  for (const document of [first!, second!]) {
    await commands.answerDialog(true);
    await act(async () => store.set(deleteCharacterAtom, document));
    expect(await commands.takeDialog()).toContain(document.name);
    expect(field().value).toBe('次の改訂');
    expect(store.get(remoteConflictAtom)).toBeNull();
  }
  expect(events('delete_saved_ccfolia_character_error').map((event) => event[2])).toEqual([
    { reason: 'conflict' },
    { reason: 'not_found' },
  ]);
  expect(await read(first!.id)).toMatchObject({ name: '改訂版', revision: 2 });
});

const clipboardCharacter = stringifyCcfoliaClipboardCharacter({
  ...createDefaultCcfoliaEditorCharacter(),
  name: '転送元',
});

test('クリップボードを読み取る間の追記を、反映直前の破棄確認で保護する', async () => {
  const { store } = await mountEditor();
  await navigator.clipboard.writeText(clipboardCharacter);
  await commands.answerDialog(false);
  const load = store.set(loadClipboardCharacterAtom);
  edit('読み取り中に入力');
  expect(await load).toBe(false);
  expect(await commands.takeDialog()).toBe('未保存の変更を破棄しますか？');
  expect(field().value).toBe('読み取り中に入力');
  expect(events('load_ccfolia_character')).toEqual([]);
  await commands.answerDialog(true);
  fireEvent.click(button('クリップボードから読み込む'));
  await screen.findByRole('button', { name: '読み込みました' });
  expect(await commands.takeDialog()).toBe('未保存の変更を破棄しますか？');
  expect(field().value).toBe('転送元');
  expect(store.get(hasUnsavedChangesAtom)).toBe(true);
  expect(events('load_ccfolia_character')).toHaveLength(1);
});

test('読取待ちでフォームを離れた場合は結果を破棄し、再接続で以前の選択を引き継がない', async () => {
  const { store, unmount } = await mountEditor('保存済み');
  await selectSaved(store, button(/^保存済み/));
  await navigator.clipboard.writeText(clipboardCharacter);
  const load = store.set(loadClipboardCharacterAtom);
  unmount();
  expect(await load).toBe(false);
  expect(events('load_ccfolia_character')).toHaveLength(0);
  render(
    <Provider store={store}>
      <CcfoliaEditor />
    </Provider>,
  );
  await screen.findByText('保存済み');
  expect(field().value).toBe('');
  expect(store.get(selectionAtom).characterId).toBeNull();
});

test('不正なデータと読み取り権限の拒否時には内容を残して失敗を表示する', async () => {
  const { store } = await mountEditor('保存済み');
  await selectSaved(store, button(/^保存済み/));
  for (const invalid of ['{', '{"kind":"other"}', JSON.stringify({ kind: 'character', data: { name: '探索\n者' } })]) {
    await navigator.clipboard.writeText(invalid);
    fireEvent.click(button('クリップボードから読み込む'));
    expect(field().value).toBe('保存済み');
    await expectNotice('クリップボードから読み込みに失敗しました');
    expect(button('クリップボードから読み込む').disabled).toBe(false);
  }
  await navigator.clipboard.writeText(clipboardCharacter);
  await commands.allowClipboard(false);
  try {
    expect((await navigator.permissions.query({ name: 'clipboard-read' as PermissionName })).state).toBe('denied');
    fireEvent.click(button('クリップボードから読み込む'));
    await expectNotice('クリップボードから読み込みに失敗しました');
    expect(field().value).toBe('保存済み');
    expect(button('クリップボードから読み込む').disabled).toBe(false);
    expect(events('load_ccfolia_character_error').map(([, , reason]) => reason)).toEqual([
      { reason: 'invalid_clipboard' },
      { reason: 'invalid_clipboard' },
      { reason: 'invalid_clipboard' },
    ]);
  } finally {
    await commands.allowClipboard(true);
  }
});

test('チャットカラーの途中入力でも出力を更新し、有効値に戻した結果をコピーする', async () => {
  await mountEditor();
  const color = screen.getByRole('textbox', { name: 'チャットカラーの16進カラーコード' });
  const result = screen.getByRole('textbox', { name: '出力結果' }) as HTMLTextAreaElement;
  edit('手元の探索者');
  for (const value of ['#88888', '#123abc', '#F44336']) {
    fireEvent.change(color, { target: { value } });
    await waitFor(() => expect(JSON.parse(result.value).data.color).toBe(value));
  }
  expect(button('チャットカラーに#f44336を選択').getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(button('クリップボードにコピー'));
  await screen.findByRole('button', { name: 'コピーしました' });
  expect(await navigator.clipboard.readText()).toBe(result.value);
  expect(JSON.parse(result.value).data.name).toBe('手元の探索者');
  fireEvent.change(color, { target: { value: '#aabbcc' } });
  expect(screen.queryByRole('button', { name: 'コピーしました' })).toBeNull();
  expect(screen.queryByText('コピーしました', { selector: 'output' })).toBeNull();
  fireEvent.click(button('クリップボードにコピー'));
  await screen.findByRole('button', { name: 'コピーしました' });
  expect(JSON.parse(await navigator.clipboard.readText()).data.color).toBe('#aabbcc');
});

test('連続で同じカードを出力したら、後の操作を起点に成功表示を消す', async () => {
  await mountEditor('保存済み');
  const exportButton = button('エクスポート: 保存済み');
  fireEvent.click(exportButton);
  await screen.findByRole('button', { name: 'コピーしました: 保存済み' });
  expect(JSON.parse(await navigator.clipboard.readText()).data.name).toBe('保存済み');
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 950));
  });
  fireEvent.click(exportButton);
  await waitFor(() => expect(events('export_saved_ccfolia_character')).toHaveLength(2));
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 700));
  });
  expect(button('コピーしました: 保存済み')).toBe(exportButton);
  await screen.findByRole('button', { name: 'エクスポート: 保存済み' });
});

test('ログアウトの取り消し時だけ編集中の内容を保持し、完了時にアカウントのデータを消す', async () => {
  const { store } = await mountEditor('探索者');
  await selectSaved(store, button(/^探索者/));
  edit('編集中');
  for (const accept of [false, true]) {
    await commands.answerDialog(accept);
    await act(async () => {
      expect(await signOutWithGuard(getFirebaseAuth())).toBe(accept);
    });
    expect(await commands.takeDialog()).toBe('未保存の変更を破棄しますか？');
    await waitFor(() => expect(field().value).toBe(accept ? '' : '編集中'));
  }
  expect(store.get(accountAtom)).toEqual({ status: 'signedOut' });
  expect(store.get(selectionAtom).characterId).toBeNull();
  expect(store.get(selectableCharactersAtom)).toEqual([]);
});

test('ログアウト後にクリップボードの結果が届いたら、同じフォームにも反映しない', async () => {
  const { store } = await mountEditor('保存済み');
  await selectSaved(store, button(/^保存済み/));
  await navigator.clipboard.writeText(clipboardCharacter);
  const session = store.get(editorSessionAtom);
  const read = readClipboardCharacter(session);
  await act(async () => {
    await signOutWithGuard(getFirebaseAuth());
  });
  await waitFor(() => expect(store.get(editorSessionAtom).uid).toBeNull());
  const result = await read;
  expect(result.character?.name).toBe('転送元');
  expect(store.get(formPortAtom)).toBe(session.form);
  expect(store.set(applyClipboardCharacterAtom, result)).toBe(false);
  expect(field().value).toBe('');
  expect(events('load_ccfolia_character')).toHaveLength(0);
});

test('2つの編集画面で同じ版を同時に保存してから選択を移しても、以前の競合を現在の編集に表示しない', async () => {
  const { store, container } = await mountEditor('原本', '次の文書');
  const first = within(container);
  const other = createStore();
  const second = within(
    render(
      <Provider store={other}>
        <CcfoliaEditor />
      </Provider>,
    ).container,
  );
  await second.findByText('原本');
  await waitForCharacters(other);
  for (const [index, editor] of [first, second].entries()) {
    await selectSaved(index === 0 ? store : other, editor.getByRole('button', { name: /^原本/ }));
    fireEvent.change(editor.getByLabelText('名前'), { target: { value: `編集${index}` } });
  }
  await commands.answerDialog(true);
  await commands.answerDialog(true);
  await act(async () => {
    const writes = [save(store), save(other)];
    store.set(selectCharacterAtom, 'character-1');
    other.set(selectCharacterAtom, 'character-1');
    await Promise.all(writes);
  });
  expect(await commands.takeDialog()).toBe('未保存の変更を破棄しますか？');
  expect(events('save_ccfolia_character')).toHaveLength(1);
  expect(await commands.takeDialog()).toBe('未保存の変更を破棄しますか？');
  expect(events('save_ccfolia_character_error').map(([, , reason]) => reason)).toEqual([
    { action: 'overwrite', reason: 'conflict' },
  ]);
  expect(await read('character-0')).toMatchObject({ revision: 2, name: expect.stringMatching(/^編集[01]$/) });
  for (const state of [store, other]) {
    expect(state.get(selectionAtom).characterId).toBe('character-1');
    expect(state.get(formPortAtom)?.getValues().name).toBe('次の文書');
    expect(state.get(remoteConflictAtom)).toBeNull();
  }
  expect(screen.queryByText('別の場所で変更されています')).toBeNull();
});

test('新規保存と複製の成功は操作したボタンに表示し、元の文書を変更しない', async () => {
  const { store } = await mountEditor();
  edit('新しい探索者');
  const create = button('アカウントに新規保存');
  fireEvent.click(create);
  await screen.findByRole('button', { name: '保存しました' });
  const first = store.get(selectionAtom).characterId!;
  expect(await read(first)).toMatchObject({ name: '新しい探索者', revision: 1 });
  expect(button('上書き保存').disabled).toBe(true);
  edit('コピーした探索者');
  const copy = button('アカウントに新規保存');
  expect(copy.disabled).toBe(false);
  fireEvent.click(copy);
  await waitFor(() => expect(store.get(selectionAtom).characterId).not.toBe(first));
  expect(button('保存しました')).toBe(copy);
  const last = store.get(selectionAtom).characterId!;
  expect(await read(last)).toMatchObject({ name: 'コピーした探索者', revision: 1 });
  expect(await read(first)).toMatchObject({ name: '新しい探索者', revision: 1 });
  await waitFor(() => expect(readAccount(store)?.ccfoliaCharacterCount).toBe(2));
  fireEvent.click(button(/^新しいキャラクター/));
  expect(field().value).toBe('');
  expect(store.get(selectionAtom).characterId).toBeNull();
});

const inputAt = (label: string, index = 0) => screen.getAllByLabelText(label)[index] as HTMLInputElement;
const typeNumber = async (label: string, value: string, index = 0) => {
  const input = inputAt(label, index);
  await act(async () => {
    input.focus();
    await userEvent.keyboard('{Control>}a{/Control}{Backspace}' + value);
  });
  expect(input.validity.valid).toBe(true);
  expect(input.valueAsNumber).toBe(value === '' ? Number.NaN : Number(value));
};

test('イニシアティブとステータスは小数・指数を手入力して保存、再読込、コピー、取込しても同じ値になる', async () => {
  const { store } = await mountEditor();
  edit('数値の探索者');
  await typeNumber('イニシアティブ', '-2.5');
  await typeNumber('現在値', '1e2');
  await typeNumber('最大値', '125.25');
  await typeNumber('現在値', '', 1);
  await typeNumber('最大値', '', 1);
  fireEvent.click(button('アカウントに新規保存'));
  await screen.findByRole('button', { name: '保存しました' });
  const id = store.get(selectionAtom).characterId!;
  const data = await read(id);
  const hp = { label: 'HP', value: 100, max: 125.25 };
  expect(data).toMatchObject({ initiative: -2.5 });
  expect(data?.status.slice(0, 2)).toEqual([hp, { label: 'MP', value: null, max: null }]);
  fireEvent.click(button(/^新しいキャラクター/));
  expect(inputAt('イニシアティブ').value).toBe('');
  await selectSaved(store, button(/^数値の探索者/));
  expect(inputAt('イニシアティブ').valueAsNumber).toBe(-2.5);
  expect(inputAt('最大値').valueAsNumber).toBe(125.25);
  expect(inputAt('現在値', 1).value).toBe('');
  fireEvent.click(button('クリップボードにコピー'));
  await screen.findByRole('button', { name: 'コピーしました' });
  const { data: copied } = JSON.parse(await navigator.clipboard.readText());
  expect(copied.initiative).toBe(-2.5);
  expect(copied.status.slice(0, 2)).toEqual([hp, { label: 'MP', value: 0, max: 0 }]);
  fireEvent.click(button(/^新しいキャラクター/));
  fireEvent.click(button('クリップボードから読み込む'));
  await waitFor(() => expect(inputAt('イニシアティブ').valueAsNumber).toBe(-2.5));
  expect(inputAt('最大値').valueAsNumber).toBe(125.25);
  expect(inputAt('現在値').valueAsNumber).toBe(100);
  await typeNumber('イニシアティブ', '');
  expect(store.get(formPortAtom)!.getValues().initiative).toBeUndefined();
});

test('追加・編集・削除は選んだ行だけに反映し、パラメータの値は文字列のまま出力する', async () => {
  await mountEditor();
  const change = (label: string, value: string, index = 0) =>
    fireEvent.change(inputAt(label, index), { target: { value } });
  fireEvent.click(button('新しいステータスを追加'));
  change('ラベル', '残り時間', 3);
  change('現在値', '-0.5', 3);
  change('最大値', '1e2', 3);
  fireEvent.click(button('MPのステータスを削除'));
  fireEvent.click(button('新しいパラメータを追加'));
  change('ラベル', '技量', 3);
  change('値', '1e2');
  fireEvent.click(button('新しいパラメータを追加'));
  change('ラベル', '一時枠', 4);
  fireEvent.click(button('一時枠のパラメータを削除'));
  const swatch = button('チャットカラーに#e0e0e0を選択');
  fireEvent.click(swatch);
  expect(swatch.getAttribute('aria-pressed')).toBe('true');
  const output = screen.getByRole('textbox', { name: '出力結果' }) as HTMLTextAreaElement;
  await waitFor(() =>
    expect(JSON.parse(output.value).data).toMatchObject({
      color: '#e0e0e0',
      status: [{ label: 'HP' }, { label: 'SAN' }, { label: '残り時間', value: -0.5, max: 100 }],
      params: [{ label: '技量', value: '1e2' }],
    }),
  );
  fireEvent.click(button('残り時間のステータスを削除'));
  expect(screen.getAllByLabelText('ラベル').map((element) => (element as HTMLInputElement).value)).toEqual([
    'HP',
    'SAN',
    '技量',
  ]);
});

test('ポインターで行を消すと別の入力に移らず、最後の行をキーボードで消すと追加ボタンに戻る', async () => {
  await mountEditor();
  const removeByClick = async (label: string) => {
    await act(async () => userEvent.click(button(label)));
    expect(document.activeElement).not.toBeInstanceOf(HTMLInputElement);
  };
  await removeByClick('MPのステータスを削除');
  fireEvent.click(button('新しいパラメータを追加'));
  fireEvent.change(inputAt('ラベル', 2), { target: { value: 'STR' } });
  await removeByClick('STRのパラメータを削除');
  await removeByClick('SANのステータスを削除');
  button('HPのステータスを削除').focus();
  await act(async () => userEvent.keyboard('{Enter}'));
  expect(document.activeElement).toBe(button('新しいステータスを追加'));
});

test('コピーを拒否しても出力内容は残り、成功を通知・計測せずに再試行できる', async () => {
  await mountEditor();
  edit('書き込み禁止');
  await commands.allowClipboard(false);
  try {
    fireEvent.click(button('クリップボードにコピー'));
    await expectNotice('クリップボードへのコピーに失敗しました');
    expect(events('copy_ccfolia_character')).toHaveLength(0);
    expect(field().value).toBe('書き込み禁止');
  } finally {
    await commands.allowClipboard(true);
  }
  fireEvent.click(button('クリップボードにコピー'));
  await screen.findByRole('button', { name: 'コピーしました' });
  expect(events('copy_ccfolia_character')).toHaveLength(1);
  expect(JSON.parse(await navigator.clipboard.readText()).data.name).toBe('書き込み禁止');
});

test('下書きの破棄を取り消したら、新規作成・カード選択のどちらでも選択と入力を維持する', async () => {
  const { store } = await mountEditor('元のカード', '別のカード');
  await selectSaved(store, button(/^元のカード/));
  edit('編集後');
  for (const name of [/^新しいキャラクター/, /^別のカード/]) {
    await dialog(false, () => fireEvent.click(button(name)));
    expect(field().value).toBe('編集後');
    expect(store.get(selectionAtom).characterId).toBe('character-0');
    expect(store.get(hasUnsavedChangesAtom)).toBe(true);
  }
  await commands.answerDialog(true);
  await selectSaved(store, button(/^別のカード/));
  expect(await commands.takeDialog()).toBe('未保存の変更を破棄しますか？');
  expect(field().value).toBe('別のカード');
});

test('名前が空白の間は保存を抑止し、カラーコードを直せば前後の空白を除いた名前と行の識別子を保持する', async () => {
  const { store } = await mountEditor();
  edit('　 ');
  expect(button('アカウントに新規保存').disabled).toBe(true);
  await act(async () => save(store, 'create'));
  expect(store.get(savingOperationsAtom).size).toBe(0);
  edit('　名前   ');
  fireEvent.click(button('新しいパラメータを追加'));
  const param = inputAt('値');
  fireEvent.change(param, { target: { value: '12' } });
  const color = inputAt('チャットカラーの16進カラーコード');
  fireEvent.change(color, { target: { value: '#1234' } });
  fireEvent.click(button('アカウントに新規保存'));
  await expectNotice('入力内容を保存できません');
  expect(store.get(selectionAtom).characterId).toBeNull();
  expect(events('save_ccfolia_character')).toEqual([]);
  fireEvent.click(button('チャットカラーに#222222を選択'));
  fireEvent.click(button('アカウントに新規保存'));
  await screen.findByRole('button', { name: '保存しました' });
  expect(field().value).toBe('名前');
  expect(inputAt('値')).toBe(param);
  expect(store.get(hasUnsavedChangesAtom)).toBe(false);
  expect(await read(store.get(selectionAtom).characterId!)).toMatchObject({
    name: '名前',
    params: [{ label: '', value: '12' }],
  });
});

test('各欄が上限内でも合計800,000バイトを超えたら保存せず、編集内容を保持する', async () => {
  const { store } = await mountEditor();
  const params = Array.from({ length: 27 }, (_, i) => ({ label: String(i), value: '字'.repeat(10000) }));
  await navigator.clipboard.writeText(JSON.stringify({ kind: 'character', data: { name: '大容量', params } }));
  await act(async () => {
    expect(await store.set(loadClipboardCharacterAtom)).toBe(true);
  });
  await act(async () => save(store, 'create'));
  await expectNotice('データ量が大きすぎます');
  expect(store.get(formPortAtom)?.getValues().params).toMatchObject(params);
  expect(store.get(selectionAtom).characterId).toBeNull();
  expect(store.get(savingOperationsAtom).size).toBe(0);
  expect(readAccount(store)?.ccfoliaCharacterCount).toBe(0);
  expect(events('save_ccfolia_character_error')[0]?.[2]).toEqual({ action: 'create', reason: 'too_large' });
});

test('再接続時に次の版が送信内容と同じなら、上書きの完了を表示し次の編集をその版から保存できる', async () => {
  const { store } = await mountEditor('原本');
  await selectSaved(store, button(/^原本/));
  edit('同じ編集');
  const latest = { ...character('character-0', '同じ編集'), revision: 2 };
  await overwriteAfterRemoteChange(store, () => firebase.seed(path(latest.id), latest));
  await screen.findByRole('button', { name: '保存しました' });
  expect(screen.queryByText('別の場所で変更されています')).toBeNull();
  expect(store.get(hasUnsavedChangesAtom)).toBe(false);
  expect(await read(latest.id)).toEqual(latest);

  edit('次の編集');
  await act(async () => save(store));
  expect(await read(latest.id)).toMatchObject({ name: '次の編集', revision: 3 });
});

test.each(['updated', 'deleted'] as const)(
  '同期待ちの間に別端末が原本を変更したら、上書き・削除を中断し手元の編集を残す (%s)',
  async (conflict) => {
    const { store } = await mountEditor('原本');
    const first = store.get(selectableCharactersAtom)[0]!;
    await selectSaved(store, button(/^原本/));
    edit('手元の変更');
    const latest = conflict === 'deleted' ? null : { ...character(first.id, '別端末'), revision: 2 };
    await overwriteAfterRemoteChange(store, () =>
      latest ? firebase.seed(path(first.id), latest) : firebase.remove(path(first.id)),
    );
    await expectNotice('別の場所で変更されています');
    // トランザクションの応答と、接続再開後の一覧・選択文書の通知は別々に届く。
    await waitFor(() => {
      expect(store.get(savedCharactersAtom).characters).toEqual(latest ? [latest] : []);
      expect(store.get(selectedCharacterQueryAtom).character).toEqual(latest);
      expect(store.get(selectedCharacterQueryAtom).exists).toBe(Boolean(latest));
    });
    expect(store.get(remoteConflictAtom)).toBe(conflict);
    expect(events('save_ccfolia_character_error')[0]?.[2]).toEqual({ action: 'overwrite', reason: 'conflict' });
    await commands.answerDialog(true);
    await act(async () => store.set(deleteCharacterAtom, first));
    await expectNotice('別の場所で変更されています');
    expect(await commands.takeDialog()).toContain('現在の未保存の変更も失われます');
    expect(events('delete_saved_ccfolia_character_error')[0]?.[2]).toEqual({
      reason: conflict === 'deleted' ? 'not_found' : 'conflict',
    });
    expect(field().value).toBe('手元の変更');
    expect(store.get(hasUnsavedChangesAtom)).toBe(true);
    expect(store.get(remoteConflictAtom)).toBe(conflict);
    expect(await read(first.id)).toEqual(latest ?? undefined);
  },
);

test('新規保存の送信待ちに別端末で無料枠が埋まった場合は、上限を表示し下書きを保持する', async () => {
  const { store } = await mountEditor();
  edit('保存待ち');
  const db = getFirebaseFirestore();
  await act(async () => {
    await disableNetwork(db);
    let writing: Promise<void>;
    try {
      writing = save(store, 'create');
      await firebase.seedUser({ plan: 'free', ccfoliaCharacterCount: CCFOLIA_CHARACTER_SAVE_LIMIT_FREE });
    } finally {
      await enableNetwork(db);
    }
    await writing;
  });
  await expectNotice('保存件数の上限に達しました');
  expect(events('save_ccfolia_character_error')[0]?.[2]).toEqual({ action: 'create', reason: 'limit' });
  expect(field().value).toBe('保存待ち');
  expect(store.get(hasUnsavedChangesAtom)).toBe(true);
  expect(store.get(selectionAtom).characterId).toBeNull();
  expect(readAccount(store)?.ccfoliaCharacterCount).toBe(CCFOLIA_CHARACTER_SAVE_LIMIT_FREE);
});

// 保存と削除を同時に送ると利用者の件数を取り合い、エミュレータが確定した後に権限エラーを返すことがある。
test.each([
  ['保存', undefined, 2],
  ['削除', '既存 をアカウントから削除しますか？', 0],
])(
  '%sの完了前にフォームを離れたら、完了通知や選択を次の編集画面に持ち越さない',
  async (operation, confirmation, count) => {
    const { store, unmount } = await mountEditor('既存');
    const existing = store.get(selectableCharactersAtom)[0]!;
    edit('編集中');
    if (confirmation) await commands.answerDialog(true);
    await act(async () => {
      const writing = operation === '保存' ? save(store, 'create') : store.set(deleteCharacterAtom, existing);
      unmount();
      await writing;
    });
    expect(await commands.takeDialog()).toBe(confirmation);
    expect(store.get(selectionAtom).characterId).toBeNull();
    expect(store.get(deletedCharacterFeedbackAtom)).toBeNull();
    expect(store.get(savingOperationsAtom).size).toBe(0);
    expect(events('save_ccfolia_character')).toEqual([]);
    expect(events('delete_saved_ccfolia_character')).toEqual([]);
    expect(await firebase.read('users/' + firebase.uid())).toMatchObject({ ccfoliaCharacterCount: count });
    expect(await store.set(loadClipboardCharacterAtom)).toBe(false);
    await store.set(deleteCharacterAtom, existing);
    store.set(continueAsNewAtom);
    store.set(loadLatestCharacterAtom);
    store.set(createFromCurrentEditorAtom);
    expect(store.get(formPortAtom)).toBeNull();
    expect(events('resolve_ccfolia_character_conflict')).toEqual([]);
  },
);

test('編集中だけ離脱を確認し、取り消したリンク遷移は中断し、許可した遷移は通す', async () => {
  const { unmount } = await mountEditor();
  const unload = () => window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
  expect(unload()).toBe(true);
  const link = document.createElement('a');
  link.href = '/dice';
  link.textContent = 'ダイスロール';
  document.body.appendChild(link);
  try {
    edit('編集中');
    expect(unload()).toBe(false);
    let clicks = 0;
    link.addEventListener('click', (event) => {
      event.preventDefault();
      clicks++;
    });
    fireEvent.click(link, { ctrlKey: true });
    expect(clicks).toBe(1);
    await dialog(false, () => fireEvent.click(link));
    expect(clicks).toBe(1);
    expect(field().value).toBe('編集中');
    await dialog(true, () => fireEvent.click(link));
    expect(clicks).toBe(2);
    unmount();
    expect(unload()).toBe(true);
  } finally {
    link.remove();
  }
});

test('未保存の変更があるとき、ハッシュ移動は通し、戻る操作を取り消すと履歴と入力を保ち、許可すると前のページへ戻る', async () => {
  const { store } = await mountEditor();
  await act(async () => userEvent.keyboard('編集中'));
  // iframe では履歴移動を取り消せないため、同一オリジンの親画面で実際の履歴を操作する。
  const navigation = window.parent.navigation!;
  const original = navigation.currentEntry!;
  const guard = guardHistoryNavigation(store.get);
  navigation.addEventListener('navigate', guard);
  try {
    window.parent.history.pushState(null, '', '/ccfolia');
    const editor = navigation.currentEntry!;
    await navigation.navigate('#top').finished;
    await navigation.back().finished;
    expect(navigation.currentEntry!.key).toBe(editor.key);
    expect(await commands.takeDialog()).toBeUndefined();

    await userEvent.click(field());
    await commands.answerDialog(false);
    const { committed, finished } = navigation.back();
    await expect(Promise.all([committed, finished])).rejects.toMatchObject({ name: 'AbortError' });
    expect(await commands.takeDialog()).toBe('未保存の変更を破棄しますか？');
    expect(navigation.currentEntry!.key).toBe(editor.key);
    expect(field().value).toBe('編集中');

    await userEvent.click(field());
    await commands.answerDialog(true);
    await navigation.back().finished;
    expect(await commands.takeDialog()).toBe('未保存の変更を破棄しますか？');
    expect(navigation.currentEntry!.key).toBe(original.key);
  } finally {
    navigation.removeEventListener('navigate', guard);
    if (navigation.currentEntry!.key !== original.key) await navigation.traverseTo(original.key).finished;
  }
});

test('埋め込み表示で取り消せない履歴移動には確認を出さず、再表示しても下書きを復元しない', async () => {
  const original = location.href;
  history.replaceState(null, '', '/dice');
  history.pushState(null, '', '/ccfolia');
  const { unmount, store } = await mountEditor();
  try {
    edit('履歴移動中');
    await window.navigation!.back().finished;
    expect(await commands.takeDialog()).toBeUndefined();
    expect(location.pathname).toBe('/dice');
    unmount();
    render(
      <Provider store={store}>
        <CcfoliaEditor />
      </Provider>,
    );
    await waitForCharacters(store);
    expect(field().value).toBe('');
    expect(store.get(hasUnsavedChangesAtom)).toBe(false);
  } finally {
    history.replaceState(null, '', original);
  }
});

test('アカウント情報を取得できない間は、保存件数や申込の案内を出さずに新規保存を止め、再試行すると保存できる', async () => {
  await firebase.seedUser({ plan: 'unknown' });
  await firebase.seedMany([{ path: path('saved'), data: character('saved', '保存済み') }]);
  render(
    <Provider>
      <CcfoliaEditor />
    </Provider>,
  );
  await screen.findByText('アカウント情報を取得できないため、新しく保存できません。');
  expect(await screen.findByRole('button', { name: /^保存済み/ })).toBeTruthy();
  expect(screen.queryByText(/件保存中|PROプラン|上限/)).toBeNull();
  edit('新しい駒');
  expect(button('アカウントに新規保存').disabled).toBe(true);

  fireEvent.click(button('再試行'));
  await firebase.seedUser({ plan: 'pro' });
  await waitFor(() => expect(button('アカウントに新規保存').disabled).toBe(false));
  expect(field().value).toBe('新しい駒');
  expect(screen.queryByText(/件保存中/)).toBeNull();
});

test('無料枠が埋まっても上書き・コピーを利用でき、コピー権限がなくても元の文書を維持する', async () => {
  const { store } = await mountEditor('甲', '乙', '丙');
  await act(async () => firebase.seedUser({ plan: 'free', ccfoliaCharacterCount: 3 }));
  await screen.findByText(/3 \/ 3件保存中/);
  expect(button('アカウントに新規保存').disabled).toBe(true);
  const promotion = screen.getByRole('link', { name: 'PROプランを見る' });
  promotion.addEventListener('click', (event) => event.preventDefault(), { once: true });
  fireEvent.click(promotion);
  expect(events('select_promotion')[0]?.[2]).toMatchObject({ creative_slot: 'ccfolia_save_limit' });
  await selectSaved(store, button(/^甲/));
  edit('改訂版');
  expect(button('上書き保存').disabled).toBe(false);
  await commands.allowClipboard(false);
  try {
    fireEvent.click(button('エクスポート: 甲'));
    await expectNotice('クリップボードへのコピーに失敗しました');
  } finally {
    await commands.allowClipboard(true);
  }
  expect(events('export_saved_ccfolia_character')).toHaveLength(0);
  expect(field().value).toBe('改訂版');
  expect(await read('character-0')).toMatchObject({ name: '甲', revision: 1 });
  await act(async () => save(store));
  expect(await read('character-0')).toMatchObject({ name: '改訂版', revision: 2 });
  expect(readAccount(store)?.ccfoliaCharacterCount).toBe(3);
});

test('削除済みの名前はログアウト時に通知からも消え、再ログイン時は未ログイン中の入力を引き継ぐ', async () => {
  const auth = getFirebaseAuth();
  const next = auth.currentUser!;
  await firebase.seedUser();
  await signOutWithGuard(auth);
  const { user: previous } = await signInAnonymously(auth);
  const { store } = await mountEditor('個人用');
  await commands.answerDialog(true);
  fireEvent.click(button('削除: 個人用'));
  await screen.findByText('個人用を削除しました');
  await waitForEmptyAccount(store);
  expect(await commands.takeDialog()).toContain('個人用');
  await act(async () => {
    await signOutWithGuard(auth);
    await deleteUser(previous);
  });
  await screen.findByText('Googleでログインすると、キャラクターをアカウントに保存できます。');
  expect(screen.queryByText('個人用を削除しました')).toBeNull();
  edit('ログイン前の下書き');
  await act(async () => auth.updateCurrentUser(next));
  await waitForCharacters(store);
  expect(firebase.uid()).toBe(next.uid);
  expect(store.get(selectableCharactersAtom)).toEqual([]);
  expect(field().value).toBe('ログイン前の下書き');
  expect(button('アカウントに新規保存').disabled).toBe(false);
});

test('編集中のカードや一覧から消えたカードを選んでも破棄確認を出さず入力を保つ', async () => {
  const { store } = await mountEditor('原稿', '別の文書');
  await selectSaved(store, button(/^原稿/));
  edit('手元の変更');
  fireEvent.click(button(/^原稿/));
  await act(async () => firebase.remove(path('character-1')));
  await waitFor(() => expect(screen.queryByText('別の文書')).toBeNull());
  store.set(selectCharacterAtom, 'character-1');
  expect(await commands.takeDialog()).toBeUndefined();
  expect(field().value).toBe('手元の変更');
  expect(store.get(selectionAtom).characterId).toBe('character-0');
});

test('保存と削除が権限で拒否されても編集中の内容と元の文書を残し、権限の回復後に再試行できる', async () => {
  const { store } = await mountEditor('原本');
  await selectSaved(store, button(/^原本/));
  const original = store.get(selectableCharactersAtom)[0]!;
  edit('権限の回復後に保存');
  await withRestrictedFirestore('readOwnUser', async () => {
    await act(async () => save(store, 'create'));
    await expectNotice('キャラクターを保存できませんでした');
    await act(async () => save(store));
    await expectNotice('キャラクターを保存できませんでした');
    await commands.answerDialog(true);
    await act(async () => store.set(deleteCharacterAtom, original));
    await expectNotice('キャラクターを削除できませんでした');
    expect(await commands.takeDialog()).toContain('現在の未保存の変更も失われます');
  });
  expect(field().value).toBe('権限の回復後に保存');
  expect(store.get(selectionAtom)).toEqual({ characterId: original.id, revision: 1 });
  expect(store.get(remoteConflictAtom)).toBeNull();
  expect(readAccount(store)?.ccfoliaCharacterCount).toBe(1);
  expect(await read(original.id)).toMatchObject({ name: '原本', revision: 1 });
  expect(events('save_ccfolia_character')).toEqual([]);
  expect(events('delete_saved_ccfolia_character')).toEqual([]);
  fireEvent.click(button('上書き保存'));
  await screen.findByRole('button', { name: '保存しました' });
  expect(await read(original.id)).toMatchObject({ name: '権限の回復後に保存', revision: 2 });
});

test('画面を離れてから保存や削除の失敗が届いても、次の編集画面にエラーを表示しない', async () => {
  const { store, unmount } = await mountEditor('原本');
  const original = store.get(selectableCharactersAtom)[0]!;
  edit('古い画面の編集');
  await commands.answerDialog(true);
  await withRestrictedFirestore('readOwnUser', async () => {
    await act(async () => {
      const saving = save(store, 'create');
      const deleting = store.set(deleteCharacterAtom, original);
      unmount();
      await Promise.all([saving, deleting]);
    });
  });
  expect(await commands.takeDialog()).toContain('原本');
  render(
    <Provider store={store}>
      <CcfoliaEditor />
      <Toaster />
    </Provider>,
  );
  await waitForCharacters(store);
  expect(screen.queryByText(/キャラクターを(保存|削除)できませんでした/)).toBeNull();
  expect(field().value).toBe('');
  expect(await read(original.id)).toMatchObject({ name: '原本', revision: 1 });
  expect(readAccount(store)?.ccfoliaCharacterCount).toBe(1);
});

test('上書きと削除の送信中にログアウトしたら失敗通知を破棄し、残った削除操作も受け付けない', async () => {
  const { store } = await mountEditor('原本');
  await selectSaved(store, button(/^原本/));
  const original = store.get(selectableCharactersAtom)[0]!;
  const originalPath = path(original.id);
  edit('手元の変更');
  await commands.answerDialog(true);
  await commands.answerDialog(true);
  await withRestrictedFirestore('readOwnUser', async () => {
    let sending: Promise<unknown> | undefined;
    await withRequestsHeld(
      ['POST', ':batchGet'],
      2,
      () => {
        sending = Promise.all([save(store), store.set(deleteCharacterAtom, original)]);
      },
      () => act(async () => signOutWithGuard(getFirebaseAuth())),
    );
    await act(async () => sending);
  });
  expect(await commands.takeDialog()).toContain('原本');
  expect(await commands.takeDialog()).toBe('未保存の変更を破棄しますか？');
  expect(store.get(editorSessionAtom).uid).toBeNull();
  expect(screen.queryByText(/キャラクターを(保存|削除)できませんでした/)).toBeNull();
  expect(field().value).toBe('');
  expect(await firebase.exists(originalPath)).toBe(true);
  await store.set(deleteCharacterAtom, original);
  expect(await commands.takeDialog()).toBeUndefined();
});

test('選択中の文書が読み込めない状態になっても下書きを保ち、訂正後は新しい内容を確認できる', async () => {
  const { store } = await mountEditor('原本');
  await selectSaved(store, button(/^原本/));
  edit('手元の変更');
  const original = store.get(selectableCharactersAtom)[0]!;
  await act(async () => firebase.seed(path(original.id), { ...original, id: '別の文書' }));
  await screen.findByText('保存済みキャラクターを読み込めませんでした');
  await waitFor(() => expect(store.get(selectedCharacterQueryAtom).error).toBeInstanceOf(Error));
  expect(field().value).toBe('手元の変更');
  expect(store.get(remoteConflictAtom)).toBeNull();
  expect(screen.queryByText('原本')).toBeNull();
  await act(async () => firebase.seed(path(original.id), { ...original, name: '訂正版', revision: 2 }));
  await screen.findByText('訂正版');
  await screen.findByRole('button', { name: '現在の編集を破棄して最新を読み込む' });
  expect(screen.queryByText('保存済みキャラクターを読み込めませんでした')).toBeNull();
  expect(field().value).toBe('手元の変更');
});
