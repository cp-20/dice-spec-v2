import { atom, useAtom, useAtomValue, useSetAtom } from 'jotai';
import { withAtomEffect } from 'jotai-effect';

import { diceExpecter } from '@/features/dice-expectation/expecter';
import { formatDiceCommand } from '@/shared/lib/formatDiceCommand';
import { sendGoogleAnalyticsEvent } from '@/shared/lib/googleAnalytics';

const commandAtom = atom('');
const calculatedCommandAtom = atom('');
const calculationAtom = atom((get) => {
  const command = get(calculatedCommandAtom);
  return { command, result: command ? diceExpecter(command) : null };
});

// ボタン、Enter、入力例、自動計算のすべてで同じ式を記録し、結果と一緒に確定する。
const calculateAtom = atom(null, (get, set, example?: string) => {
  if (example !== undefined) set(commandAtom, example);
  const command = get(commandAtom);
  if (command) sendGoogleAnalyticsEvent('diceExpecter', formatDiceCommand(command));
  set(calculatedCommandAtom, command);
});

const autoEnabledAtom = atom(true);
const autoRecalculationAtom = withAtomEffect(autoEnabledAtom, (get, set) => {
  if (!get(autoEnabledAtom) || get(commandAtom) === get(calculatedCommandAtom)) return;
  const timer = setTimeout(() => set(calculateAtom), 500);
  return () => clearTimeout(timer);
});

export const useCalculateCommand = () => useSetAtom(calculateAtom);
export const useDiceExpecterResult = () => useAtomValue(calculationAtom);

export const useDiceCommandInput = () => {
  const [command, setCommand] = useAtom(commandAtom);
  const [autoRecalculation, setAutoRecalculation] = useAtom(autoRecalculationAtom);
  const { result } = useDiceExpecterResult();
  const calculate = useCalculateCommand();

  return { command, setCommand, autoRecalculation, setAutoRecalculation, calculate, result };
};
