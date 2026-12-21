import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  activateNavigationSnapshot,
  commitClientNavigationState,
  createClientNavigationRenderSnapshot,
  getClientNavigationRenderContext,
} from 'vinext/shims/navigation';

import { click } from '@/test/browserActions';
import { BrowserRouter } from '@/test/BrowserApp';

import { NavigationProgress, ProgressLink } from './NavigationProgress';

const original = location.href;
beforeEach(() => history.replaceState(null, '', '/dice'));
afterEach(() => {
  cleanup();
  history.replaceState(null, '', original);
});
const indicator = () => screen.queryByRole('progressbar', { name: 'ページを読み込み中' });
const traverse = (delta: number) =>
  act(async () => {
    const popped = new Promise<void>((resolve) => window.addEventListener('popstate', () => resolve(), { once: true }));
    history.go(delta);
    await popped;
  });
const CurrentPage = () => (
  <p>
    {usePathname()}?{useSearchParams().toString()}
  </p>
);
const mount = () =>
  render(
    <BrowserRouter>
      <NavigationProgress />
      <CurrentPage />
      <ProgressLink href="/expect" prefetch={false} onNavigate={(event) => event.preventDefault()}>
        内部リンク
      </ProgressLink>
      <ProgressLink href="/expect" prefetch={false} onClick={(event) => event.preventDefault()}>
        中止
      </ProgressLink>
      <ProgressLink href="?sort=name" prefetch={false} onNavigate={(event) => event.preventDefault()}>
        絞り込み
      </ProgressLink>
    </BrowserRouter>,
  );

test('同じページの表示位置だけが変わった場合や、クリックの取消時には待機表示を出さない', async () => {
  mount();
  await click(screen.getByText('中止'));
  expect(indicator()).toBeNull();
  await act(async () => {
    const changed = new Promise<void>((resolve) =>
      window.addEventListener('hashchange', () => resolve(), { once: true }),
    );
    location.hash = 'part';
    await changed;
  });
  expect(indicator()).toBeNull();
});

test('内部リンクとクエリの変更は遷移開始からURL反映後まで進捗を表示し、連続操作で古いタイマーを残さない', async () => {
  mount();
  expect(indicator()).toBeNull();
  await click(screen.getByText('内部リンク'));
  expect(indicator()).toBeTruthy();
  await waitFor(() => expect(indicator()?.nextElementSibling?.getAttribute('style')).toContain('scaleX(0.85)'));
  act(() => history.pushState(null, '', '/expect'));
  await waitFor(() => expect(indicator()?.nextElementSibling?.getAttribute('style')).toContain('scaleX(1)'));
  fireEvent.click(screen.getByText('絞り込み'));
  await waitFor(() => expect(indicator()?.nextElementSibling?.getAttribute('style')).toContain('scaleX(0.85)'));
  act(() => history.replaceState(null, '', '/expect?sort=name'));
  const bar = indicator()!.nextElementSibling!;
  await waitFor(() => expect(indicator()).toBeNull());
  // 消える途中で進捗が先頭に巻き戻らない。
  expect(bar.getBoundingClientRect().width).toBeCloseTo(bar.parentElement!.getBoundingClientRect().width, 0);
});

test('履歴移動でパスや検索条件がすぐに反映されたら、遅れて待機表示を始めない', async () => {
  mount();
  await act(async () => history.pushState(null, '', '/expect?system=dx'));
  await screen.findByText('/expect?system=dx');
  expect(indicator()).toBeNull();
  await traverse(-1);
  expect(location.pathname).toBe('/dice');
  expect(location.search).toBe('');
  expect(screen.getByText('/dice?')).toBeTruthy();
  expect(indicator()).toBeNull();
});

test('戻る先の描画が遅い間だけ現在の本文と進捗を表示し、描画後は待機表示を消す', async () => {
  history.pushState(null, '', '/expect');
  const Snapshot = getClientNavigationRenderContext()!;
  const displayed = createClientNavigationRenderSnapshot(location.href, {});
  activateNavigationSnapshot();
  const page = (snapshot: typeof displayed | null) => (
    <BrowserRouter>
      <Snapshot value={snapshot}>
        <NavigationProgress />
        <CurrentPage />
      </Snapshot>
    </BrowserRouter>
  );
  const view = render(page(displayed));
  try {
    await traverse(-1);
    expect(location.pathname).toBe('/dice');
    expect(screen.getByText('/expect?')).toBeTruthy();
    expect(indicator()).toBeTruthy();
  } finally {
    act(() => commitClientNavigationState(undefined, { releaseSnapshot: true }));
  }
  view.rerender(page(null));
  expect(screen.getByText('/dice?')).toBeTruthy();
  await waitFor(() => expect(indicator()).toBeNull());
});

test('同じURLをリンクで開くと本文は先頭に戻り、戻る・進むでは履歴ごとに位置を復元する', async () => {
  render(
    <BrowserRouter>
      <NavigationProgress />
      <main data-page-scroll style={{ height: 120, overflowY: 'auto' }}>
        <div style={{ height: 1200 }} />
      </main>
    </BrowserRouter>,
  );
  const panel = screen.getByRole('main');
  // スクロール通知を待たずに次のページへ進む。履歴には移動直前の位置を残す。
  panel.scrollTop = 450;
  act(() => history.pushState(null, '', '/expect'));
  expect(panel.scrollTop).toBe(0);
  panel.scrollTop = 210;
  act(() => history.pushState(null, '', '/dice'));
  expect(panel.scrollTop).toBe(0);
  panel.scrollTop = 90;
  await traverse(-1);
  expect(panel.scrollTop).toBe(210);
  await traverse(-1);
  expect(panel.scrollTop).toBe(450);
  await traverse(2);
  expect(panel.scrollTop).toBe(90);
});
