import { clientExceptionFingerprint, hasExceptionStack, shouldReportClientException } from './clientException';
import { testEnv } from './env';
import { scheduleIdleTask } from './scheduleIdleTask';

const dropNonActionable = (
  event: { message?: string; exception?: { values?: { type?: string; value?: string }[] } },
  original: unknown,
) => {
  if (original !== undefined && !shouldReportClientException(original)) return true;
  const exception = event.exception?.values?.[0];
  if (!exception) return event.message ? !shouldReportClientException(event.message) : false;
  return !shouldReportClientException({ name: exception.type ?? 'Error', message: exception.value ?? '' });
};

const sensitiveFields = ['forwarded', '-ip', 'remote-', 'via', '-user'];

const initializeSentry = async (dsn: string) => {
  const { init, captureException, captureRouterTransitionStart, addIntegration, replayIntegration } =
    await import('@sentry/nextjs');
  init({
    dsn,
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
      if (dropNonActionable(event, hint.originalException)) return null;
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

export const createSentryClient = (dsn: string | undefined) => {
  let initializing: Promise<Awaited<ReturnType<typeof initializeSentry>> | null> | undefined;
  const getSentry = () => {
    if (!dsn) return Promise.resolve(null);
    return (initializing ??= initializeSentry(dsn).catch((error) => {
      // オフライン中の失敗を保持せず、次の報告やページ遷移で取得し直す。
      initializing = undefined;
      console.error('Failed to load Sentry', error);
      return null;
    }));
  };
  const captureClientException = (error: unknown) => {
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
  return { getSentry, captureClientException };
};

// Emulator を使う本番ビルドでも本番の監視・リプレイを起動しない。
export const { getSentry, captureClientException } = createSentryClient(
  testEnv
    ? undefined
    : 'https://d386299f61f671f59b628106b52774ba@o4510084181131264.ingest.us.sentry.io/4510084182245376',
);
