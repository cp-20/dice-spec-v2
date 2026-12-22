import { testEnv } from '../env';
import { sentryDsn } from '../sentryDsn';

export const captureServerException = async (error: unknown, tags: Record<string, string>) => {
  const dsn = testEnv?.servicesPort ? `http://local@127.0.0.1:${testEnv.servicesPort}/sentry/1` : sentryDsn;
  if (!dsn) return;
  try {
    // Worker の起動を遅らせないよう、例外が起きたときだけ読み込む。
    const { captureException, flush, init, isInitialized } = await import('@sentry/nextjs');
    // 標準の統合はリクエストのヘッダーや本文を集めるため使わない。
    if (!isInitialized()) init({ dsn, defaultIntegrations: false });
    captureException(error, { tags });
    await flush(2_000);
  } catch (failure) {
    console.error('Failed to report to Sentry:', failure);
  }
};
