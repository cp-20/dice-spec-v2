import type Result from 'bcdice/lib/result';
import { atom } from 'jotai';

export type DiceLog = {
  key: string;
  system: string;
  log: string;
  variant: 'success' | 'failed' | 'default';
};

export const diceLogVariant = (
  result: Pick<Result, 'success' | 'failure' | 'critical' | 'fumble'>,
): DiceLog['variant'] =>
  result.critical || result.success ? 'success' : result.failure || result.fumble ? 'failed' : 'default';

export const diceLogsAtom = atom<DiceLog[]>([]);
export const commandDraftAtom = atom('');
