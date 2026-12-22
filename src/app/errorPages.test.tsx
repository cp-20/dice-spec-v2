import { act, cleanup, render, screen } from '@testing-library/react';
import { type ComponentType, startTransition, use } from 'react';

const pages = import.meta.glob<ComponentType<{ error: unknown }>>('./**/{error,global-error}.tsx', {
  eager: true,
  import: 'default',
});

const failure = (digest?: string) => Object.assign(new Error('internal'), { digest, stack: '' });
const reloadedAt = () => sessionStorage.getItem('dicespec-chunk-reload');

afterEach(async () => {
  cleanup();
  await new Promise((resolve) => setTimeout(resolve, 0));
  sessionStorage.clear();
});

describe.each(Object.entries(pages))('%s', (path, ErrorPage) => {
  const browserFailure = failure();

  test.each([
    ['ブラウザ', browserFailure, browserFailure],
    // サーバーで起きた例外は、描画のたびに digest が同じ別のオブジェクトになる。
    ['サーバー', failure(path), failure(path)],
  ])('%sの不具合は内部情報を見せず、描画し直しても一度だけSentryに報告する', (_, first, again) => {
    const page = render(<ErrorPage error={first} />);
    expect(screen.getByRole('button', { name: /再読み込み/ })).toBeTruthy();
    expect(document.body.textContent).not.toContain('internal');
    // テスト環境では送信しないため、報告時に補われるスタックで確認する。
    expect(first.stack).toContain('captureClientException');
    again.stack = '';
    page.rerender(<ErrorPage error={again} />);
    expect(again.stack).toBe('');
  });

  test('Error以外が投げられても再読み込みを案内する', () => {
    render(<ErrorPage error={undefined} />);
    expect(screen.getByRole('button', { name: /再読み込み/ })).toBeTruthy();
  });

  test('画面の移動中にチャンクを取得できないときは、移動先に切り替わってから読み直す', async () => {
    const rest = Promise.withResolvers<null>();
    const Rest = () => use(rest.promise);
    const page = render('移動元');
    // URL は画面と同時に切り替わる。描画の途中で読み直すと、移動元に戻ってしまう。
    await act(async () => {
      startTransition(() =>
        page.rerender(
          <>
            <ErrorPage error={new TypeError('Importing a module script failed.')} />
            <Rest />
          </>,
        ),
      );
    });
    expect(document.body.textContent).toBe('移動元');
    expect(reloadedAt()).toBeNull();
    await act(async () => rest.resolve(null));
    expect(screen.getByRole('button', { name: /再読み込み/ })).toBeTruthy();
    expect(reloadedAt()).not.toBeNull();
  });
});
