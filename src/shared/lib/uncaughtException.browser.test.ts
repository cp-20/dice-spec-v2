import { createSentryClient } from './sentryClient';

type ReportedException = {
  value: string;
  mechanism: { handled: boolean };
  stacktrace?: { frames: { filename: string }[] };
};
type Reported = { exception: { values: [ReportedException] } };

const inject = (code: string) => {
  const script = document.createElement('script');
  script.textContent = code;
  document.body.append(script);
  script.remove();
};

test('未処理の例外はSDKの読み込み前後とも、アプリで起きたものだけを発生元のファイルとともに一度ずつ送る', async () => {
  const inbox = new URL('/__test__/sentry/2', location.origin);
  const dsn = new URL(inbox);
  dsn.username = 'local';
  const client = createSentryClient(dsn.href, '/src/shared/lib/');
  const uncaught: unknown[] = [];
  const report = (event: ErrorEvent | PromiseRejectionEvent) => {
    uncaught.push('reason' in event ? event.reason : event.error);
    client.captureUncaughtException(event);
  };
  window.addEventListener('error', report);
  window.addEventListener('unhandledrejection', report);
  const extension = document.body.appendChild(document.createElement('iframe'));
  const { Error: ExtensionError } = extension.contentWindow as Window & typeof globalThis;

  const fail = async (label: string) => {
    const before = uncaught.length;
    void Promise.reject(new ExtensionError('Invalid call to runtime.sendMessage(). Tab not found.'));
    const denied = new Error(label + 'の権限エラー');
    denied.stack = String(denied);
    void Promise.reject(denied);
    // SDK はタイマーの例外と同じタスクで起きた拒否を無視するため、分けて発生させる。
    await vi.waitFor(() => expect(uncaught).toHaveLength(before + 2));
    // 直接実行すると、このテストの関数が呼び出し元としてスタックに残る。
    inject('setTimeout(function init() { currentInset; })');
    inject('setTimeout("if (")');
    setTimeout(() => {
      throw new RangeError(label + 'の計算失敗');
    });
    await vi.waitFor(() => expect(uncaught).toHaveLength(before + 5));
  };

  try {
    await fail('読み込み前');
    await client.getSentry();
    await fail('読み込み後');
    const sdk = await import('@sentry/nextjs');
    expect(await sdk.flush(4000)).toBe(true);
    const events: Reported[] = await (await fetch(inbox)).json();
    const sent = events.map(({ exception: { values } }) => {
      const [{ value, mechanism, stacktrace }] = values;
      const files = stacktrace?.frames.map(({ filename }) => filename.replace(/^.*\//, '').replace(/\?.*$/, '')) ?? [];
      return { value, handled: mechanism.handled, files: [...new Set(files)] };
    });
    const file = 'uncaughtException.browser.test.ts';
    expect(sent).toHaveLength(4);
    for (const label of ['読み込み前', '読み込み後']) {
      expect(sent).toContainEqual({ value: label + 'の権限エラー', handled: false, files: [] });
      expect(sent).toContainEqual({ value: label + 'の計算失敗', handled: false, files: [file] });
    }
    await sdk.close(1500);
  } finally {
    window.removeEventListener('error', report);
    window.removeEventListener('unhandledrejection', report);
    extension.remove();
  }
}, 15_000);
