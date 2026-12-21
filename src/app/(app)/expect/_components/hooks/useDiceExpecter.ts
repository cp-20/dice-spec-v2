import { atom, useAtom, useAtomValue, useSetAtom } from 'jotai';
import { useEffect } from 'react';

import { diceExpecter, type DiceExpecterResult } from '@/features/dice-expectation/expecter';
import { formatDiceCommand } from '@/shared/lib/formatDiceCommand';
import { sendGoogleAnalyticsEvent } from '@/shared/lib/googleAnalytics';

const commandAtom = atom('');
const calculationAtom = atom<{ command: string; result: DiceExpecterResult | null }>({ command: '', result: null });
const autoRecalculationAtom = atom(true);

// ボタン、Enter、入力例、自動計算のすべてで同じ式を記録し、結果と一緒に確定する。
const calculateAtom = atom(null, (get, set, example?: string) => {
  if (example !== undefined) set(commandAtom, example);
  const command = get(commandAtom);
  if (command) sendGoogleAnalyticsEvent('diceExpecter', formatDiceCommand(command));
  set(calculationAtom, { command, result: command ? diceExpecter(command) : null });
});

export const useCalculateCommand = () => useSetAtom(calculateAtom);
export const useDiceExpecterResult = () => useAtomValue(calculationAtom);

export const useDiceCommandInput = () => {
  const [command, setCommand] = useAtom(commandAtom);
  const [autoRecalculation, setAutoRecalculation] = useAtom(autoRecalculationAtom);
  const { command: calculated, result } = useDiceExpecterResult();
  const calculate = useCalculateCommand();

  useEffect(() => {
    if (!autoRecalculation || command === calculated) return;
    const timer = setTimeout(() => calculate(), 500);
    return () => clearTimeout(timer);
  }, [autoRecalculation, command, calculated, calculate]);

  return { command, setCommand, autoRecalculation, setAutoRecalculation, calculate, result };
};
