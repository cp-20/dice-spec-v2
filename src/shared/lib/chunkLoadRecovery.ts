import { isChunkLoadError, isLineInAppInvalidHookCall } from './clientException';

const storageKey = 'dicespec-chunk-reload';
const automaticReloadInterval = 10 * 60_000;

export const reloadPage = () => window.location.reload();

// 失敗した import() は再描画では取り直されない。読み直しても直らないときに繰り返さないよう、前回の時刻を残す。
export const reloadOnceOnChunkLoadError = (error: unknown) => {
  if (!isChunkLoadError(error) && !isLineInAppInvalidHookCall(error)) return false;
  try {
    const now = Date.now();
    if (now - Number(sessionStorage.getItem(storageKey)) < automaticReloadInterval) return true;
    sessionStorage.setItem(storageKey, String(now));
  } catch {
    return true;
  }
  // 進行中の読み込みを中断しないよう、現在のターンが終わってから再読み込みする。
  window.setTimeout(reloadPage, 0);
  return true;
};
