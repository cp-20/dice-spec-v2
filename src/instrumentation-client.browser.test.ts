import { reloadOnceOnChunkLoadError } from '@/shared/lib/chunkLoadRecovery';
import { captureClientException, getSentry } from '@/shared/lib/sentryClient';
import { fillStorage } from '@/test/browserStorage';

test('再読み込みを記録できないときは、チャンクを取得し直すループに入らない', () => {
  const free = fillStorage(sessionStorage);
  try {
    expect(reloadOnceOnChunkLoadError(new Error('Loading chunk abc failed'))).toBe(true);
    expect(sessionStorage.getItem('dicespec-chunk-reload')).toBeNull();
  } finally {
    free();
  }
});

const errorWithoutStack = (message: string) => {
  const error = new Error(message);
  error.stack = '';
  return error;
};

test('テスト環境では本番の監視を開始せず、復元できない例外にも呼び出し側のスタックを用意する', async () => {
  expect(await getSentry()).toBeNull();
  const frozen = Object.defineProperty(new Error('変更禁止'), 'stack', { value: '', writable: false });
  expect(() => captureClientException(frozen)).not.toThrow();
  expect(frozen.stack).toBe('');
  const error = errorWithoutStack('スタックなし');
  captureClientException(error);
  expect(error.stack).toContain('captureClientException');
  const ignored = new TypeError("Cannot read properties of undefined (reading 'clipboard')");
  ignored.stack = '';
  captureClientException(ignored);
  expect(ignored.stack).toBe('');
});

test('未処理の拒否のうち、復旧や案内の対象になるものだけをブラウザのエラー表示から除く', async () => {
  const { onRouterTransitionStart } = await import('./instrumentation-client');
  onRouterTransitionStart('/dice', 'push');
  const rejection = (reason: unknown) =>
    window.dispatchEvent(
      new PromiseRejectionEvent('unhandledrejection', { cancelable: true, promise: Promise.resolve(), reason }),
    );
  expect(rejection(new DOMException('Clipboard unavailable', 'NotAllowedError'))).toBe(false);
  expect(rejection(new Error('非同期処理失敗'))).toBe(true);
  const key = 'dicespec-chunk-reload';
  sessionStorage.setItem(key, location.pathname + location.search);
  try {
    const chunk = new Error('Loading chunk abc failed');
    expect(rejection(chunk)).toBe(false);
    for (const init of [{ error: chunk }, { message: chunk.message }, { error: new Error('スクリプト失敗') }]) {
      window.dispatchEvent(new ErrorEvent('error', init));
    }
    expect(sessionStorage.getItem(key)).toBe(location.pathname + location.search);
  } finally {
    sessionStorage.removeItem(key);
  }
});
