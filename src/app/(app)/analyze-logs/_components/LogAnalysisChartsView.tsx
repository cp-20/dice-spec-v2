'use client';

import { barX, barY } from '@tanstack/charts/bar';
import { scaleBand } from '@tanstack/charts/scales/band';
import { defineChart } from '@tanstack/charts/scene';
import { type FC, useMemo } from 'react';

import { systemRules } from '@/features/log-analysis/ccfolia/messageParser';
import { aggregateResults } from '@/features/log-analysis/ccfolia/resultAggregator';
import type { MessageParserResult, System } from '@/features/log-analysis/model';
import { InteractiveChart } from '@/shared/components/elements/InteractiveChart';
import { commonChartAxis, commonChartOption, countChartAxis } from '@/shared/lib/commonChartOption';

interface LogAnalysisChartsViewProps {
  system: System;
  records: MessageParserResult[];
}

export const LogAnalysisChartsView: FC<LogAnalysisChartsViewProps> = ({ system, records }) => {
  const { resultChart, evaluationChart } = useMemo(() => {
    const { labels, data } = aggregateResults(records, system);
    const resultRows = labels.map((label, index) => ({ label, count: data[index] }));
    const evaluations = new Map<string, number>();
    for (const { evaluation } of records) evaluations.set(evaluation, (evaluations.get(evaluation) ?? 0) + 1);
    const evaluationRows = systemRules[system].stats.evaluations.map(({ label }) => ({
      label,
      count: evaluations.get(label) ?? 0,
    }));

    return {
      resultChart: defineChart({
        ...commonChartOption,
        marks: [barY(resultRows, { x: 'label', y: 'count', fill: 'rgba(100, 116, 139, 0.5)', radius: 3 })],
        scales: {
          x: { ...commonChartAxis, grid: false, scale: () => scaleBand<string>().padding(0.28) },
          y: countChartAxis(Math.max(0, ...data)),
        },
        tooltip: {
          ...commonChartOption.tooltip,
          content: ([point]) => ({
            title: `出目 ${point.xValue}`,
            rows: [{ label: '回数', value: `${point.yValue}回` }],
          }),
        },
      }),
      evaluationChart: defineChart({
        ...commonChartOption,
        // 横棒の長さが変わっても、矢印キーは上から評価名の順に移動する。
        focus: 'group-y',
        marks: [barX(evaluationRows, { x: 'count', y: 'label', fill: 'rgba(100, 116, 139, 0.5)', radius: 3 })],
        scales: {
          x: countChartAxis(Math.max(0, ...evaluationRows.map(({ count }) => count))),
          y: { ...commonChartAxis, grid: false, scale: () => scaleBand<string>().padding(0.28) },
        },
        tooltip: {
          ...commonChartOption.tooltip,
          content: ([point]) => ({
            title: String(point.yValue),
            rows: [{ label: '回数', value: `${point.xValue}回` }],
          }),
        },
      }),
    };
  }, [system, records]);

  return (
    <div className="space-y-4 @container">
      <div className="flex flex-col gap-8 @xl:flex-row">
        <div className="min-w-0 flex-1">
          <p className="mb-3 text-sm font-medium">出目の分布</p>
          <InteractiveChart definition={resultChart} ariaLabel="出目の分布" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="mb-3 text-sm font-medium">判定結果の内訳</p>
          <InteractiveChart definition={evaluationChart} ariaLabel="判定結果の内訳" />
        </div>
      </div>
    </div>
  );
};
