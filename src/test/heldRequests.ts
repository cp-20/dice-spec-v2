import { waitFor } from '@testing-library/react';
import { type BrowserCommands, commands } from 'vitest/browser';

type HeldRequest = Parameters<BrowserCommands['holdRequests']>;

// 応答の速さに左右されず「送信中」の操作を再現する。応答は差し替えず、whileSending の後で実際のサーバーに送る。
export async function withRequestsHeld(
  [method, path]: HeldRequest,
  count: number,
  send: () => void,
  whileSending: () => Promise<unknown>,
) {
  await commands.holdRequests(method, path);
  try {
    send();
    await waitFor(async () => expect(await commands.countHeldRequests()).toBe(count));
    await whileSending();
  } finally {
    await commands.releaseRequests();
  }
}
