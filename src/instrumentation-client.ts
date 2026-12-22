import { reloadOnceOnChunkLoadError } from '@/shared/lib/chunkLoadRecovery';
import { shouldReportClientException } from '@/shared/lib/clientException';
import { afterPageLoad, scheduleIdleTask } from '@/shared/lib/scheduleIdleTask';
import { captureUncaughtException, getSentry } from '@/shared/lib/sentryClient';

export { captureRouterTransition as onRouterTransitionStart } from '@/shared/lib/sentryClient';

afterPageLoad(window, () => scheduleIdleTask(getSentry, 8_000, 8_000));

window.addEventListener('error', (event) => {
  if (!reloadOnceOnChunkLoadError(event.error ?? event.message)) captureUncaughtException(event);
});
window.addEventListener('unhandledrejection', (event) => {
  const reason: unknown = event.reason;
  if (reloadOnceOnChunkLoadError(reason) || !shouldReportClientException(reason)) event.preventDefault();
  else captureUncaughtException(event);
});
