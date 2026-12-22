import { atom } from 'jotai';

import type { DiceResult } from '@/shared/lib/bcdice/loader';

export type DiceLog = {
  key: string;
  system: string;
  log: string;
  variant: 'success' | 'failed' | 'default';
};

export const diceLogVariant = (
  result: Pick<DiceResult, 'success' | 'failure' | 'critical' | 'fumble'>,
): DiceLog['variant'] =>
  result.critical || result.success ? 'success' : result.failure || result.fumble ? 'failed' : 'default';

export const diceLogsAtom = atom<DiceLog[]>([]);
