'use client';

import { IconChevronsRight } from '@tabler/icons-react';
import { type FC, useState } from 'react';

import {
  DiceD3,
  DiceD4,
  DiceD6,
  DiceD8,
  DiceD10,
  DiceD12,
  DiceD20,
  DiceD100,
  DiceGeneric,
  type DiceProps,
} from '@/shared/components/elements/Dice';

import { type SimpleRoll, useSimpleDiceOutput } from './ui/hooks/useSimpleDiceOutput';
import { RollAnnouncement } from './ui/RollAnnouncement';

import styles from './ui/roll.module.css';

export const SimpleDiceOutput: FC = () => {
  const { latestOutput } = useSimpleDiceOutput();
  return (
    <div>
      <SimpleDiceResult />
      <RollAnnouncement roll={latestOutput ? { key: latestOutput.key, text: announce(latestOutput) } : undefined} />
    </div>
  );
};

const announce = ({ result, sum }: SimpleRoll) => {
  const counts = result.flatMap((roll) => roll.result);
  return counts.length === 1 ? `出目は${sum}` : `合計${sum}、出目は${counts.join('、')}`;
};

const SimpleDiceResult: FC = () => {
  const { latestOutput, history } = useSimpleDiceOutput();
  // oxlint-disable-next-line dice/no-state-copy -- 開いた瞬間のキーを記録し、過去のロールのアニメーションを再生しない。
  const [initialKey] = useState(latestOutput?.key);

  if (latestOutput === null) {
    return <div className="grid h-36 place-content-center text-slate-500">ここに結果が表示されます</div>;
  }

  const animate = initialKey !== latestOutput.key;
  const diceElements = [];
  for (const { faces, result } of latestOutput.result) {
    const DiceComponent = diceComponents[faces] ?? DiceGeneric;
    for (const count of result) {
      const index = diceElements.length;
      diceElements.push(
        <DiceComponent
          key={`${latestOutput.key}-${index}`}
          count={count}
          className={animate ? styles.die : undefined}
        />,
      );
    }
  }

  return (
    <div className="text-center tabular-nums">
      <figure aria-label="出目と合計" className="flex min-h-12 flex-wrap items-center justify-center">
        {diceElements}
        <div className="flex items-center gap-1">
          <IconChevronsRight className="size-5 text-slate-500" />
          <div className="text-2xl font-bold">{latestOutput.sum}</div>
        </div>
      </figure>
      <div className="mt-1 wrap-anywhere">{latestOutput.resultStr}</div>
      <div className="mt-2 h-15 overflow-y-auto text-sm text-slate-500 wrap-anywhere [scrollbar-gutter:stable_both-edges] pretty-scrollbar">
        {history.map((output) => (
          <div key={output.key}>{output.resultStr}</div>
        ))}
      </div>
    </div>
  );
};

const diceComponents: Partial<Record<string, FC<DiceProps>>> = {
  3: DiceD3,
  4: DiceD4,
  6: DiceD6,
  8: DiceD8,
  10: DiceD10,
  12: DiceD12,
  20: DiceD20,
  100: DiceD100,
};
