import {
  clearChunkReloadGuard,
  clearChunkReloadGuardWhenDisplayed,
  reloadOnceOnChunkLoadError,
} from './chunkLoadRecovery';
import {
  asError,
  clientExceptionFingerprint,
  isThrownByInjectedScript,
  shouldReportClientException,
} from './clientException';

test('読み込み失敗は元の例外を維持し、Error以外の拒否理由もcauseから確認できる', () => {
  const error = new TypeError('読み込みに失敗しました');
  expect(asError(error, '再読み込み')).toBe(error);
  const reason = { code: 'cancelled' };
  const wrapped = asError(reason, '読み込みを中止しました');
  expect(wrapped).toBeInstanceOf(Error);
  expect(wrapped.message).toBe('読み込みを中止しました');
  expect(wrapped.cause).toBe(reason);
});

test('発生位置がアプリの配信物にない例外だけを注入されたコードとみなし、位置が分からない例外は判断しない', () => {
  const app = { filename: 'app:///_next/static/chunks/a.js', lineno: 1 };
  const page = { filename: 'app:///dice', lineno: 503 };
  const extension = { filename: 'chrome-extension://abcdef/content.js', lineno: 7 };
  const inline = { filename: '<anonymous>', lineno: 1 };
  const native = { filename: '[native code]' };
  const injected = (...frames: { filename?: string; lineno?: number }[]) =>
    isThrownByInjectedScript(frames, '/_next/static/');

  expect(injected(page, page)).toBe(true);
  expect(injected(extension, native)).toBe(true);
  expect(injected(inline)).toBe(true);
  expect(injected(app)).toBe(false);
  expect(injected(extension, app)).toBe(false);
  expect(injected()).toBe(false);
  expect(injected(native, {})).toBe(false);
  expect(injected({ filename: 'app:///dice', lineno: 0 })).toBe(false);
});

test('LINE 内ブラウザの Invalid hook call だけ送らない', () => {
  const hook = new Error('Invalid hook call. Hooks can only be called inside of the body of a function component.');
  expect(shouldReportClientException(hook)).toBe(true);
  const settings = (window as unknown as import('happy-dom').Window).happyDOM.settings;
  const previous = settings.navigator.userAgent;
  try {
    settings.navigator.userAgent = 'Line/26.16.1';
    expect(shouldReportClientException(hook)).toBe(false);
    expect(shouldReportClientException(new Error('別の例外'))).toBe(true);
  } finally {
    settings.navigator.userAgent = previous;
  }
});

test('名前やスタックを持たない例外でも分類できる', () => {
  expect(clientExceptionFingerprint('障害')).toEqual(['{{ default }}', '障害']);
  expect(clientExceptionFingerprint(null)).toEqual(['{{ default }}', 'null']);
  expect(clientExceptionFingerprint({ name: 3, message: 42 })).toEqual(['{{ default }}', '[object Object]']);
  expect(shouldReportClientException('Loading chunk main-a failed')).toBe(false);
  expect(shouldReportClientException('Loading application failed')).toBe(true);
});

test('同じURLでは再読込の記録を残し、表示の完了後だけ次の失敗から復旧できる', async () => {
  const key = 'dicespec-chunk-reload';
  const current = location.pathname + location.search;
  const view = window as Window & { __NEXT_HYDRATED?: boolean; __NEXT_HYDRATED_CB?: () => void };
  const error = new TypeError('Importing a module script failed.');
  try {
    expect(reloadOnceOnChunkLoadError(new Error('評価失敗'))).toBe(false);
    expect(sessionStorage.getItem(key)).toBeNull();
    sessionStorage.setItem(key, '/dice?before=1');
    clearChunkReloadGuardWhenDisplayed();
    expect(reloadOnceOnChunkLoadError(error)).toBe(true);
    expect(sessionStorage.getItem(key)).toBe(current);
    expect(reloadOnceOnChunkLoadError(error)).toBe(true);
    view.__NEXT_HYDRATED_CB?.();
    clearChunkReloadGuard();
    expect(sessionStorage.getItem(key)).toBe(current);
    await new Promise((resolve) => setTimeout(resolve, 0));

    // 新しい読み込みでも水和完了までは記録を消さない。
    clearChunkReloadGuardWhenDisplayed();
    expect(sessionStorage.getItem(key)).toBe(current);
    view.__NEXT_HYDRATED_CB?.();
    expect(sessionStorage.getItem(key)).toBeNull();
    sessionStorage.setItem(key, current);
    view.__NEXT_HYDRATED = true;
    clearChunkReloadGuardWhenDisplayed();
    expect(sessionStorage.getItem(key)).toBeNull();
    expect(reloadOnceOnChunkLoadError(error)).toBe(true);
    expect(sessionStorage.getItem(key)).toBe(current);
    await new Promise((resolve) => setTimeout(resolve, 0));
  } finally {
    delete view.__NEXT_HYDRATED;
    delete view.__NEXT_HYDRATED_CB;
    sessionStorage.clear();
  }
});
