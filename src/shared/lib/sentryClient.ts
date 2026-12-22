import {
  clientExceptionFingerprint,
  hasExceptionStack,
  isThrownByInjectedScript,
  shouldReportClientException,
} from './clientException';
import { scheduleIdleTask } from './scheduleIdleTask';
import { sentryDsn } from './sentryDsn';

type ReportedException = {
  type?: string;
  value?: string;
  mechanism?: { handled?: boolean };
  stacktrace?: { frames?: { filename?: string; lineno?: number }[] };
};

const dropNonActionable = (
  event: { message?: string; exception?: { values?: ReportedException[] } },
  original: unknown,
  appScripts: string,
) => {
  if (original !== undefined && !shouldReportClientException(original)) return true;
  const exceptions = event.exception?.values ?? [];
  const exception = exceptions[0];
  if (!exception) return event.message ? !shouldReportClientException(event.message) : false;
  if (!shouldReportClientException({ name: exception.type ?? 'Error', message: exception.value ?? '' })) return true;
  // アプリが捕捉した例外は、外部の SDK の中で発生していてもアプリの操作の失敗なので除外しない。
  const uncaught = exceptions.some(({ mechanism }) => mechanism?.handled === false);
  const frames = exceptions.flatMap(({ stacktrace }) => stacktrace?.frames ?? []);
  return uncaught && isThrownByInjectedScript(frames, appScripts);
};

const sensitiveFields = ['forwarded', '-ip', 'remote-', 'via', '-user'];

const initializeSentry = async (dsn: string, appScripts: string) => {
  const { init, captureException, captureRouterTransitionStart, addIntegration, replayIntegration } =
    await import('@sentry/nextjs');
  init({
    dsn,
    // 影響した件数だけを数え、利用者を識別しないよう、画面を読み込むたびに変わる値を使う。
    initialScope: { user: { id: Math.random().toString(36).slice(2) } },
    tracesSampleRate: 1,
    // SDK の既定値が変わっても収集範囲が広がらないようにする。
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: {
        request: { deny: sensitiveFields },
        response: { deny: sensitiveFields },
      },
      httpBodies: [],
      urlQueryParams: { deny: sensitiveFields },
      genAI: { inputs: false, outputs: false },
      databaseQueryData: false,
      queues: false,
      graphQL: { document: false, variables: false },
    },
    replaysSessionSampleRate: 0.1,
    replaysOnErrorSampleRate: 1,
    debug: false,
    beforeSend(event, hint) {
      if (dropNonActionable(event, hint.originalException, appScripts)) return null;
      return event;
    },
  });

  // SDKと同じ版を利用する。外部CDNからリプレイ用スクリプトを再取得しない。
  scheduleIdleTask(() => {
    try {
      addIntegration(replayIntegration({ maskAllText: true, maskAllInputs: true, blockAllMedia: true }));
    } catch (error) {
      /* v8 ignore next -- @preserve Replayの登録時にSDK内部が例外を投げる場合。実SDKでは起動と送信を検証する。 */
      console.error('Failed to start Sentry Replay', error);
    }
  }, 2_000);
  return { captureException, captureRouterTransitionStart };
};

// SDK は別オリジンのスクリプトも app:// に正規化するため、オリジンではアプリのコードを見分けられない。
export const createSentryClient = (dsn: string | undefined, appScripts = '/_next/static/') => {
  let initializing: Promise<Awaited<ReturnType<typeof initializeSentry>> | null> | undefined;
  let listening = false;
  const getSentry = () => {
    if (!dsn) return Promise.resolve(null);
    return (initializing ??= initializeSentry(dsn, appScripts).then(
      (Sentry) => {
        listening = true;
        return Sentry;
      },
      (error) => {
        initializing = undefined;
        console.error('Failed to load Sentry', error);
        return null;
      },
    ));
  };
  // captureException では発生元のファイルと位置が失われるため、イベントを通知し直して SDK に受け取らせる。
  const captureUncaughtException = (event: ErrorEvent | PromiseRejectionEvent) => {
    if (listening) return;
    void getSentry().then((Sentry) => {
      if (!Sentry) return;
      window.dispatchEvent(
        'reason' in event ? new PromiseRejectionEvent(event.type, event) : new ErrorEvent(event.type, event),
      );
    });
  };
  const captureClientException = (error: unknown) => {
    console.error(error);
    if (!shouldReportClientException(error)) return;
    // SDK の読み込みは非同期なので、stack のない例外は捕捉用 Promise の中でまとめて分類される。
    const syntheticException = new Error();
    const stackless = !hasExceptionStack(error);
    if (stackless && error instanceof Error) {
      try {
        error.stack = syntheticException.stack;
      } catch {
        // stack を書けない例外は syntheticException 側の呼び出し元を使う。
      }
    }

    void getSentry()
      .then((Sentry) =>
        Sentry?.captureException(error, {
          syntheticException,
          captureContext: stackless ? { fingerprint: clientExceptionFingerprint(error) } : undefined,
        }),
      )
      .catch(console.error);
  };
  const captureRouterTransition = (
    ...args: Parameters<(typeof import('@sentry/nextjs'))['captureRouterTransitionStart']>
  ) => {
    void getSentry().then((Sentry) => Sentry?.captureRouterTransitionStart(...args));
  };
  return { getSentry, captureClientException, captureUncaughtException, captureRouterTransition };
};

export const { getSentry, captureClientException, captureUncaughtException, captureRouterTransition } =
  createSentryClient(sentryDsn);
