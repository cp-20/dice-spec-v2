import { atom, useAtomValue } from 'jotai';

type SimpleDiceOutput = {
  key: string;
  // dice はダイスの面数
  result: { dice: string; result: number[] }[];
  sum: number;
  resultStr: string;
};

// 個々のダイスを描画するのは最新の1回だけ。履歴は全出目と合計を含む表示文を新しい順に残す。
export const simpleDiceOutputAtom = atom<{
  latestOutput: SimpleDiceOutput | null;
  history: Pick<SimpleDiceOutput, 'key' | 'resultStr'>[];
}>({ latestOutput: null, history: [] });

export const useSimpleDiceOutput = () => useAtomValue(simpleDiceOutputAtom);
