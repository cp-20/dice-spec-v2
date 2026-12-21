import type Result from 'bcdice/lib/result';
import { atom, useSetAtom } from 'jotai';
import { nanoid } from 'nanoid';

import { commandError } from '@/shared/lib/bcdice/commandError';
import { formatDiceCommand } from '@/shared/lib/formatDiceCommand';
import { sendGoogleAnalyticsEvent } from '@/shared/lib/googleAnalytics';
import { captureClientException } from '@/shared/lib/sentryClient';

import { diceLogsAtom, diceLogVariant } from './diceLogs';
import { addQuickInputAtom } from './quickInput';
import { useDiceSound } from './useDiceSound';
import { gameSystemAtom } from './useGameSystem';

type RollOutcome = { result: Result; key: string } | { result: null; error: string };

const rollAtom = atom(null, (get, set, command: string): RollOutcome => {
  // システムの選択直後でも、描画時に保持していた古いエンジンでは振らない。
  const { system, engine } = get(gameSystemAtom);
  sendGoogleAnalyticsEvent('diceRoll', [system, formatDiceCommand(command)]);
  let result: Result | null = null;
  let errorMessage: string | null = null;
  try {
    if (engine?.COMMAND_PATTERN.test(command)) result = engine.eval(command);
    if (result) errorMessage = commandError(result);
  } catch (error) {
    if (error instanceof Error && error.name === 'TooManyRandsError') errorMessage = '一度に振るダイスの数が多すぎます';
    else captureClientException(error);
  }

  if (!result || errorMessage) {
    sendGoogleAnalyticsEvent('diceRollFailed', [system, command]);
    return { result: null, error: errorMessage ?? '式を判定できませんでした。数値や演算子を確認してください' };
  }
  const log = { key: nanoid(), system, log: result.text, variant: diceLogVariant(result) };
  set(diceLogsAtom, (previous) => [log].concat(previous));
  set(addQuickInputAtom, command);
  return { result, key: log.key };
});

export const useDiceRoll = () => {
  const { play, audioRef } = useDiceSound();
  const roll = useSetAtom(rollAtom);
  const diceRoll = (command: string) => {
    const outcome = roll(command);
    if (outcome.result?.rands.length) play();
    return outcome;
  };
  return { diceRoll, audioRef };
};

export type DiceRollControls = Pick<ReturnType<typeof useDiceRoll>, 'diceRoll'>;
