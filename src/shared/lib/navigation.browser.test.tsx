import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import { ProgressLink } from '@/shared/components/elements/NavigationProgress';

import { isInternalPageClick } from './navigation';

afterEach(cleanup);

test('新しいタブ、ダウンロード、別サイト、同じURL、ページ内の移動と取消済みの操作は画面遷移から除く', () => {
  const results: boolean[] = [];
  render(
    <ProgressLink
      prefetch={false}
      href="/expect"
      onClick={(event) => {
        results.push(isInternalPageClick(event.nativeEvent, event.currentTarget));
        event.preventDefault();
      }}
    >
      移動
    </ProgressLink>,
  );
  const anchor = screen.getByRole<HTMLAnchorElement>('link');
  for (const init of [{}, { button: 1 }, { metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }]) {
    fireEvent.click(anchor, init);
  }
  const canceled = new MouseEvent('click', { bubbles: true, cancelable: true });
  canceled.preventDefault();
  fireEvent(anchor, canceled);
  expect(results).toEqual([true, false, false, false, false, false, false]);
  results.length = 0;
  for (const href of ['https://example.com/path', location.href, location.href + '#id', '?sort=date']) {
    anchor.href = href;
    fireEvent.click(anchor);
  }
  anchor.download = 'data';
  fireEvent.click(anchor);
  anchor.removeAttribute('download');
  anchor.target = '_blank';
  fireEvent.click(anchor);
  anchor.target = '_self';
  fireEvent.click(anchor);
  expect(results).toEqual([false, false, false, true, false, false, true]);
});
