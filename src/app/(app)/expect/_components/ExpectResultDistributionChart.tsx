'use client';

import type { FC } from 'react';

import type { DiceExpecterResult } from '@/features/dice-expectation/expecter';
import { loadOnDemand } from '@/shared/components/elements/loadOnDemand';

import { useDiceExpecterResult } from './hooks/useDiceExpecter';

const ExpectResultDistributionChartView = loadOnDemand(
  '確率分布',
  () => import('./ExpectResultDistributionChartView').then((mod) => mod.ExpectResultDistributionChartView),
  { loading: <div style={{ height: 300 }} /> },
);

export const ExpectResultDistributionChart: FC = () => {
  const calculated = useDiceExpecterResult();
  return <PreDefinedExpectResultDistributionChart {...calculated} />;
};

export const PreDefinedExpectResultDistributionChart: FC<{ result: DiceExpecterResult | null; command?: string }> = ({
  result,
  command,
}) => {
  if (!result?.success) return null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <span className="font-medium">確率分布</span>
        <span className="inline-flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-sm bg-slate-400/50" />
          信頼区間 (P95): {result.CI.min}~{result.CI.max}
        </span>
        {result.withTarget && (
          <span className="inline-flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-sm bg-slate-700/70" />
            目標範囲: {result.target.text}
            {result.target.sign === '>=' ? '以上' : '以下'}
          </span>
        )}
      </div>
      <ExpectResultDistributionChartView result={result} command={command} />
    </div>
  );
};
