import { atom, useAtomValue } from 'jotai';

export type SimpleRoll = {
  key: string;
  result: { faces: string; result: number[] }[];
  sum: number;
  resultStr: string;
};

export const simpleDiceOutputAtom = atom<{
  latestOutput: SimpleRoll | null;
  history: Pick<SimpleRoll, 'key' | 'resultStr'>[];
}>({ latestOutput: null, history: [] });

export const useSimpleDiceOutput = () => useAtomValue(simpleDiceOutputAtom);
