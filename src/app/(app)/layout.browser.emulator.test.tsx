import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { ErrorBoundary } from 'vinext/shims/error-boundary';

import { getFirebaseAuth } from '@/shared/lib/firebase/auth';
import { navLinks } from '@/shared/lib/navigation';
import { click } from '@/test/browserActions';
import { BrowserRouter } from '@/test/BrowserApp';
import { setupFirebaseIntegration } from '@/test/firebase';

import List, { generateMetadata as listMetadata } from './analyze-logs/list/page';
import Editor, { generateMetadata as editorMetadata } from './ccfolia/page';
import ErrorPage from './error';
import AppLayout from './layout';
import Pricing, { generateMetadata as pricingMetadata } from './pricing/page';

const firebase = setupFirebaseIntegration();
const original = location.href;
const props = { params: Promise.resolve({}), searchParams: Promise.resolve({}) };
const navigate = (path: string) =>
  act(() => {
    window.history.replaceState(null, '', path);
  });
const layouts = (path: string, body: ReactNode = <p>本文</p>) => {
  navigate(path);
  return render(
    <BrowserRouter>
      <AppLayout>{body}</AppLayout>
    </BrowserRouter>,
  );
};
afterEach(() => {
  cleanup();
  navigate(original);
});

test('ナビゲーションは幅ごとに定義したページを並べ、末尾スラッシュを除いた現在地を伝える', async () => {
  await firebase.seedUser();
  layouts('/expect/');
  const links = (name: string) =>
    within(screen.getByRole('navigation', { name })).getAllByRole<HTMLAnchorElement>('link');
  const wide = links('全機能');
  const narrow = links('主要機能');
  expect(wide.map((link) => link.pathname)).toEqual(navLinks.map((link) => link.href));
  expect(narrow.map((link) => link.pathname)).toEqual(['/expect', '/dice', '/analyze-logs', '/ccfolia']);
  for (const list of [wide, narrow]) {
    expect(list.filter((link) => link.getAttribute('aria-current') === 'page').map((link) => link.pathname)).toEqual([
      '/expect',
    ]);
  }
  expect(screen.getByRole<HTMLAnchorElement>('link', { name: 'ダイススペック' }).pathname).toBe('/');
  expect(screen.getByRole('main').textContent).toContain('本文');
  await screen.findByRole('button', { name: 'ユーザーメニュー' });
  navigate('/profile');
  await waitFor(() => expect(document.querySelector('[aria-current=page]')).toBeNull());
  expect(screen.getByRole('banner')).toBeTruthy();
  navigate('/analyze-logs/Docid123');
  expect(screen.getByRole('main')).toBeTruthy();
  navigate('/outside');
  await waitFor(() => expect(screen.queryByRole('banner')).toBeNull());
  expect(screen.getByText('本文')).toBeTruthy();
});

test('ヘッダーのフィードバックは明示的に開くまで表示せず、キャンセル後に開き直せる', async () => {
  await getFirebaseAuth().signOut();
  layouts('/dice');
  const control = () => screen.getByRole('button', { name: 'フィードバック' });
  fireEvent.pointerEnter(control());
  fireEvent.focus(control());
  expect(screen.queryByRole('dialog')).toBeNull();
  await click(control());
  const dialog = await screen.findByRole('dialog', { name: 'フィードバック' });
  expect(within(dialog).getByRole('textbox', { name: 'フィードバック' })).toBeTruthy();
  fireEvent.keyDown(dialog, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await click(control());
  expect(await screen.findByRole('dialog')).toBeTruthy();
});

test('PROの案内は実際の月額・年額と無料枠を明示し、未ログインならログインに誘導する', async () => {
  await getFirebaseAuth().signOut();
  const meta = await pricingMetadata(props);
  render(
    <BrowserRouter>
      <Pricing />
    </BrowserRouter>,
  );
  await waitFor(() =>
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Google でログイン' }).disabled).toBe(false),
  );
  expect(meta.alternates?.canonical).toBe('https://dicespec.app/pricing');
  expect(meta.description).toContain('月額300円・年額3000円');
  expect(screen.getByRole('heading', { name: 'PROプラン' })).toBeTruthy();
  const table = screen.getByRole('table');
  expect(within(table).getByRole('row', { name: /ログ解析結果の保存 3件まで 無制限/ })).toBeTruthy();
  expect(within(table).getByRole('row', { name: /ココフォリアのキャラクター保存 3件まで 無制限/ })).toBeTruthy();
});

test('ログインが必要な解析一覧は検索対象外で、キャラクター編集は未ログインでも使える', async () => {
  await getFirebaseAuth().signOut();
  const [listMeta, editorMeta] = await Promise.all([listMetadata(props), editorMetadata(props)]);
  const view = render(
    <BrowserRouter>
      <List />
    </BrowserRouter>,
  );
  await screen.findByText('この機能を利用するにはログインが必要です');
  expect(listMeta).toMatchObject({
    robots: { index: false, follow: false },
    alternates: { canonical: 'https://dicespec.app/analyze-logs/list' },
  });
  expect(screen.getByRole('heading', { name: '解析一覧' })).toBeTruthy();
  view.rerender(
    <BrowserRouter>
      <Editor />
    </BrowserRouter>,
  );
  expect(editorMeta).toMatchObject({
    robots: { index: true },
    alternates: { canonical: 'https://dicespec.app/ccfolia' },
  });
  expect(screen.getByRole('heading', { name: 'ココフォリア出力' })).toBeTruthy();
  expect(await screen.findByRole('textbox', { name: '名前' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'アカウントに新規保存' })).toBeNull();
});

test('画面の不具合では操作できるナビゲーションを残してエラー画面を出し、Sentryに報告する', async () => {
  const error = new Error('internal');
  // テスト環境では送信しないため、報告時に補われるスタックで確認する。
  error.stack = '';
  const Broken = () => {
    throw error;
  };
  layouts(
    '/expect',
    <ErrorBoundary fallback={ErrorPage}>
      <Broken />
    </ErrorBoundary>,
  );
  expect(await screen.findByText('予期せぬエラーが発生しました')).toBeTruthy();
  expect(screen.getByRole('navigation', { name: '全機能' })).toBeTruthy();
  expect(error.stack).toContain('captureClientException');
});
