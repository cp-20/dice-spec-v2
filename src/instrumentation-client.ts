import { clearChunkReloadGuardWhenDisplayed, reloadOnceOnChunkLoadError } from '@/shared/lib/chunkLoadRecovery';
import { shouldReportClientException } from '@/shared/lib/clientException';
import { afterPageLoad, scheduleIdleTask } from '@/shared/lib/scheduleIdleTask';
import { captureClientException, getSentry } from '@/shared/lib/sentryClient';

afterPageLoad(window, () => scheduleIdleTask(getSentry, 8_000, 8_000));

clearChunkReloadGuardWhenDisplayed();

const reportOnce = () => {
  let reported = false;
  return (error: unknown) => {
    if (reloadOnceOnChunkLoadError(error) || !shouldReportClientException(error)) return false;
    if (!reported) {
      reported = true;
      captureClientException(error);
    }
    return true;
  };
};

const reportError = reportOnce();
const reportRejection = reportOnce();

window.addEventListener('error', (event) => reportError(event.error ?? event.message));
window.addEventListener('unhandledrejection', (event) => {
  if (!reportRejection(event.reason)) event.preventDefault();
});

type RouterTransitionArgs = Parameters<(typeof import('@sentry/nextjs'))['captureRouterTransitionStart']>;

export const onRouterTransitionStart = (...args: RouterTransitionArgs) => {
  void getSentry()
    .then((Sentry) => Sentry?.captureRouterTransitionStart(...args))
    .catch(console.error);
};
