import { reloadOnceOnChunkLoadError } from './chunkLoadRecovery';
import { captureClientException } from './sentryClient';

const handled = new Set<unknown>();

// 画面を移動する間の描画では URL がまだ移動元を指すため、エラー画面が確定した後に ref から呼ぶ。
export const recoverOrReport = (error: unknown) => {
  // サーバー由来の例外は描画のたびに作り直されるため、digest で同じものと判定する。
  const key = (error instanceof Error && 'digest' in error && error.digest) || error;
  if (handled.has(key)) return;
  handled.add(key);
  if (!reloadOnceOnChunkLoadError(error)) captureClientException(error);
};
