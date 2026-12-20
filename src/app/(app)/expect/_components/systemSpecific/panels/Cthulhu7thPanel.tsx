'use client';

import type { FC } from 'react';
import { useMemo, useState } from 'react';

import { calculateCthulhu7thOpposedRoll, calculateCthulhu7thRoll } from '@/features/dice-expectation/system-specific';
import { Stats } from '@/shared/components/elements/Stats';
import { round } from '@/shared/lib/round';

import { BonusPenaltySelect, NumberField, ProbabilityBars, OpposedProbabilityBar, SystemPanel } from '../common';
import { percent } from '../percent';

export const Cthulhu7thPanel: FC = () => {
  const [activeTarget, setActiveTarget] = useState(60);
  const [passiveTarget, setPassiveTarget] = useState(50);
  const [activeBonusPenaltyDice, setActiveBonusPenaltyDice] = useState(0);
  const [passiveBonusPenaltyDice, setPassiveBonusPenaltyDice] = useState(0);
  const [singleTarget, setSingleTarget] = useState(60);
  const [singleBonusPenaltyDice, setSingleBonusPenaltyDice] = useState(0);
  const opposedResult = useMemo(
    () => calculateCthulhu7thOpposedRoll(activeTarget, passiveTarget, activeBonusPenaltyDice, passiveBonusPenaltyDice),
    [activeTarget, passiveTarget, activeBonusPenaltyDice, passiveBonusPenaltyDice],
  );
  const [activeWin, draw, passiveWin] = opposedResult.rows;
  const singleResult = useMemo(
    () => calculateCthulhu7thRoll(singleTarget, singleBonusPenaltyDice),
    [singleTarget, singleBonusPenaltyDice],
  );

  return (
    <div className="space-y-5">
      <SystemPanel
        title="新クトゥルフ神話TRPG: 対抗ロール"
        description="成功度を比較し、同じ成功度なら技能値が高い側を勝ちとして計算します。両者失敗、または同技能値の同成功度は引き分けです。"
      >
        <div className="grid grid-cols-1 gap-3 @min-[18rem]:grid-cols-2 @min-[18rem]:gap-6">
          <div className="flex flex-wrap gap-3">
            <NumberField label="能動側の技能値" min={1} max={100} value={activeTarget} onChange={setActiveTarget} />
            <BonusPenaltySelect
              label="能動側の補正"
              value={activeBonusPenaltyDice}
              onChange={setActiveBonusPenaltyDice}
            />
          </div>
          <div className="flex flex-wrap gap-3 @min-[18rem]:justify-end">
            <NumberField label="受動側の技能値" min={1} max={100} value={passiveTarget} onChange={setPassiveTarget} />
            <BonusPenaltySelect
              label="受動側の補正"
              value={passiveBonusPenaltyDice}
              onChange={setPassiveBonusPenaltyDice}
            />
          </div>
        </div>
        <OpposedProbabilityBar
          activeLabel="能動側"
          passiveLabel="受動側"
          activeProbability={activeWin.probability}
          passiveProbability={passiveWin.probability}
          drawProbability={draw.probability}
        />
      </SystemPanel>

      <SystemPanel
        title="新クトゥルフ神話TRPG: ボーナス・ペナルティダイス"
        description="ボーナス/ペナルティダイス込みの1D100について、成功度ごとの分布を計算します。"
      >
        <div className="grid gap-3 grid-cols-1 @min-[18rem]:grid-cols-2 @min-[36rem]:grid-cols-4">
          <NumberField
            label="技能値"
            min={1}
            max={100}
            value={singleTarget}
            onChange={setSingleTarget}
            className="w-full"
          />
          <BonusPenaltySelect
            label="補正"
            value={singleBonusPenaltyDice}
            onChange={setSingleBonusPenaltyDice}
            fullWidth
          />
        </div>
        <div className="grid gap-2 grid-cols-1 @min-[27rem]:grid-cols-3">
          <Stats label="成功率" number={percent(singleResult.chance)} unit="%" />
          <Stats label="平均" number={round(singleResult.mean, 3)} />
        </div>
        <ProbabilityBars result={singleResult} formatPercent={percent} />
      </SystemPanel>
    </div>
  );
};
