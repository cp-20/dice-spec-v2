import type { BrowserCommands } from 'vitest/browser';
import { commands } from 'vitest/browser';

import { getFirebaseStorage } from '@/shared/lib/firebase/storage/client';

type NetworkRule = Parameters<BrowserCommands['blockStorage']>;

export async function withStorageDisconnected(
  method: NonNullable<NetworkRule[0]>,
  scope: NetworkRule[1],
  run: () => Promise<void>,
) {
  const storage = getFirebaseStorage();
  const { maxOperationRetryTime, maxUploadRetryTime } = storage;
  await commands.blockStorage(method, scope);
  try {
    // 切断を維持する間、SDKの再試行を何分も待たずに復旧処理へ進める。
    storage.maxOperationRetryTime = 1000;
    storage.maxUploadRetryTime = 1000;
    await run();
  } finally {
    storage.maxOperationRetryTime = maxOperationRetryTime;
    storage.maxUploadRetryTime = maxUploadRetryTime;
    await commands.blockStorage(null);
  }
}
