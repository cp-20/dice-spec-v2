import {
  clearChunkReloadGuard,
  clearChunkReloadGuardWhenDisplayed,
  reloadOnceOnChunkLoadError,
} from './chunkLoadRecovery';
import {
  asError,
  clientExceptionFingerprint,
  isExpectedClipboardFailure,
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

test('想定内のブラウザ失敗は送らず、別の例外は種類とメッセージで分ける', () => {
  const clipboard = new DOMException(
    "Failed to execute 'readText' on 'Clipboard': Read permission denied.",
    'NotAllowedError',
  );
  const database = new DOMException('Connection is closing because of: Internal inconsistency', 'UnknownError');
  const aborted = new DOMException('AbortError', 'AbortError');
  const chunk = new TypeError('Failed to fetch dynamically imported module: /_next/static/chunks/a.js');
  const binding = new SyntaxError("Importing binding name 'n' is not found.");
  const bug = new Error('評価失敗');

  expect(isExpectedClipboardFailure(new TypeError("Cannot read properties of undefined (reading 'readText')"))).toBe(
    true,
  );
  expect(shouldReportClientException(clipboard)).toBe(false);
  expect(shouldReportClientException(database)).toBe(false);
  expect(shouldReportClientException(aborted)).toBe(false);
  expect(shouldReportClientException(chunk)).toBe(false);
  expect(shouldReportClientException(binding)).toBe(false);
  expect(shouldReportClientException(bug)).toBe(true);
  expect(shouldReportClientException(new DOMException('geolocation denied', 'NotAllowedError'))).toBe(true);
  expect(shouldReportClientException(new DOMException('The operation was aborted.', 'AbortError'))).toBe(true);
  expect(shouldReportClientException(new ReferenceError("Can't find variable: currentInset"))).toBe(false);
  expect(shouldReportClientException(new ReferenceError('currentInset is not defined'))).toBe(false);
  expect(shouldReportClientException("Can't find variable: currentInset")).toBe(false);
  expect(shouldReportClientException(new ReferenceError("Can't find variable: dice"))).toBe(true);
  expect(shouldReportClientException(new TypeError("Can't find variable: currentInset"))).toBe(true);
  expect(clientExceptionFingerprint(database)).toEqual([
    '{{ default }}',
    'UnknownError: Connection is closing because of: Internal inconsistency',
  ]);
  expect(clientExceptionFingerprint(bug)).toEqual(['{{ default }}', 'Error: 評価失敗']);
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
