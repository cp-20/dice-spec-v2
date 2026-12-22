'use client';

import type { FC } from 'react';
import { useMemo, useState } from 'react';

import { calculateEmokloreSuccessDistribution } from '@/features/dice-expectation/system-specific';
import { Stats } from '@/shared/components/elements/Stats';
import { round } from '@/shared/lib/round';

import { NumberField, ProbabilityBars, SystemPanel } from '../common';
import { percent } from '../percent';

export const EmoklorePanel: FC = () => {
  const [diceCount, setDiceCount] = useState(2);
  const [target, setTarget] = useState(7);
  const result = useMemo(() => calculateEmokloreSuccessDistribution(diceCount, target), [diceCount, target]);

  return (
    <SystemPanel
      title="エモクロアTRPG: 成功度の分布"
      description="出目1を成功数+2、目標値以下を+1、出目10を-1として、成功度ごとの分布を計算します。"
    >
      <div className="grid gap-3 grid-cols-1 @min-[18rem]:grid-cols-2 @min-[36rem]:grid-cols-4">
        <NumberField label="ダイス数" min={1} max={20} value={diceCount} onChange={setDiceCount} className="w-full" />
        <NumberField label="目標値" min={1} max={10} value={target} onChange={setTarget} className="w-full" />
      </div>
      <div className="grid gap-2 grid-cols-1 @min-[27rem]:grid-cols-3">
        <Stats label="成功率" number={percent(result.chance)} unit="%" />
        <Stats label="平均成功数" number={round(result.mean, 3)} />
      </div>
      <ProbabilityBars result={result} formatPercent={percent} />
    </SystemPanel>
  );
};
