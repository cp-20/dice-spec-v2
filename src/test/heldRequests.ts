import { waitFor } from '@testing-library/react';
import { type BrowserCommands, commands } from 'vitest/browser';

type HeldRequest = Parameters<BrowserCommands['holdRequests']>;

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
