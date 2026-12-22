import { useSetAtom } from 'jotai';
import { nanoid } from 'nanoid';

import { sendGoogleAnalyticsEvent } from '@/shared/lib/googleAnalytics';

import type { DiceCounts } from './simpleDiceTypes';
import { simpleDiceOutputAtom } from './useSimpleDiceOutput';

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

export const useSimpleDiceRoll = () => {
  const setOutput = useSetAtom(simpleDiceOutputAtom);
  const simpleDiceRoll = (counts: DiceCounts) => {
    const active = Object.entries(counts).filter(([, count]) => count > 0);
    if (!active.length) return;

    const commands = active.map(([faces, count]) => `${count}D${faces}`);
    const result = active.map(([faces, count]) => ({
      faces,
      result: Array.from({ length: count }, () => Math.floor(Math.random() * Number(faces)) + 1),
    }));
    const sums = result.map((roll) => sum(roll.result));
    const total = sum(sums);
    const details = result.map((roll, index) => `${sums[index]}[${roll.result.join(', ')}]`);
    const resultStr = [commands.join(' + '), details.join(' + '), total].join(' => ');
    const output = { key: nanoid(), result, sum: total, resultStr };
    setOutput(({ latestOutput, history }) => ({
      latestOutput: output,
      history: latestOutput ? [{ key: latestOutput.key, resultStr: latestOutput.resultStr }].concat(history) : history,
    }));
    sendGoogleAnalyticsEvent('simpleDiceRoll', commands.join('+'));
  };
  return { simpleDiceRoll };
};
