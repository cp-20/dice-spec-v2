'use client';

import { IconChevronsRight } from '@tabler/icons-react';
import clsx from 'clsx';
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

import { useSimpleDiceOutput } from './hooks/useSimpleDiceOutput';

import styles from './roll.module.css';

export const SimpleDiceOutput: FC = () => {
  const { latestOutput, history } = useSimpleDiceOutput();
  // oxlint-disable-next-line dice/no-state-copy -- 開いた瞬間のキーを記録し、過去のロールのアニメーションを再生しない。
  const [initialKey] = useState(latestOutput?.key);

  if (latestOutput === null) {
    return <div className="grid h-36 place-content-center text-slate-500">ここに結果が表示されます</div>;
  }

  const animate = initialKey !== latestOutput.key;
  const diceComponentCount = latestOutput.result.reduce((acc, { result }) => acc + result.length, 0);
  const animationDelayStep = diceComponentCount > 10 ? 0.3 / diceComponentCount : 0.03;
  const diceElements = [];
  for (const { dice, result } of latestOutput.result) {
    const DiceComponent = diceComponents[dice] ?? DiceGeneric;
    for (const count of result) {
      const index = diceElements.length;
      diceElements.push(
        <DiceComponent
          key={`${latestOutput.key}-${index}`}
          count={count}
          className={animate ? styles.die : undefined}
          style={animate ? { transitionDelay: `${index * animationDelayStep}s` } : undefined}
        />,
      );
    }
  }

  return (
    <div>
      <figure aria-label="出目と合計" className="flex flex-wrap items-center min-h-12">
        {diceElements}
        <div
          className={clsx('flex items-center', animate && styles['from-left'])}
          style={animate ? { transitionDelay: `${diceComponentCount * animationDelayStep + 0.2}s` } : undefined}
          key={latestOutput.key}
        >
          <IconChevronsRight />
          <div className="text-xl font-bold">{latestOutput.sum}</div>
        </div>
      </figure>
      <div className="text-slate-700">{latestOutput.resultStr}</div>
      <div className="h-16 overflow-auto mt-2 text-slate-500 pretty-scrollbar">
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
