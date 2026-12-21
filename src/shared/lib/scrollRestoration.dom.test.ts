import { createScrollRestoration } from './scrollRestoration';

test('履歴ごとの位置を保存できない環境でも初回とアンカー移動を尊重し、新しいページは先頭から表示する', () => {
  const previous = location.href;
  const scroller = document.documentElement;
  const top = scroller.scrollTop;
  try {
    const display = createScrollRestoration();
    history.replaceState(null, '', '/blogs');
    scroller.scrollTop = 260;
    display('/blogs');
    expect(scroller.scrollTop).toBe(260);
    history.replaceState(null, '', '/blogs/dice#example');
    display('/blogs/dice');
    expect(scroller.scrollTop).toBe(260);
    history.replaceState(null, '', '/expect');
    display('/expect');
    expect(scroller.scrollTop).toBe(0);
  } finally {
    scroller.scrollTop = top;
    history.replaceState(null, '', previous);
  }
});
