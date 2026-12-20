import type Result from 'bcdice/lib/result';
import { useAtomValue, useSetAtom, useStore } from 'jotai';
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

export const useDiceRoll = () => {
  const { play, audioRef } = useDiceSound();
  const store = useStore();
  const disabled = useAtomValue(gameSystemAtom).status !== 'ready';
  const addItem = useSetAtom(addQuickInputAtom);
  const setLogs = useSetAtom(diceLogsAtom);

  const diceRoll = (command: string): RollOutcome => {
    // システムの選択直後でも、描画時に保持していた古いエンジンでは振らない。
    const { system, engine } = store.get(gameSystemAtom);
    sendGoogleAnalyticsEvent('diceRoll', [system, formatDiceCommand(command)]);
    let result: Result | null = null;
    let errorMessage: string | null = null;
    try {
      if (engine?.COMMAND_PATTERN.test(command)) result = engine.eval(command);
      if (result) errorMessage = commandError(result);
    } catch (error) {
      if (error instanceof Error && error.name === 'TooManyRandsError')
        errorMessage = '一度に振るダイスの数が多すぎます';
      else captureClientException(error);
    }

    if (!result || errorMessage) {
      sendGoogleAnalyticsEvent('diceRollFailed', [system, command]);
      return { result: null, error: errorMessage ?? '式を判定できませんでした。数値や演算子を確認してください' };
    }
    const log = { key: nanoid(), system, log: result.text, variant: diceLogVariant(result) };
    setLogs((previous) => [log].concat(previous));
    addItem(command);
    if (result.rands.length > 0) play();
    return { result, key: log.key };
  };
  return { diceRoll, disabled, audioRef };
};

export type DiceRollControls = Pick<ReturnType<typeof useDiceRoll>, 'diceRoll' | 'disabled'>;
