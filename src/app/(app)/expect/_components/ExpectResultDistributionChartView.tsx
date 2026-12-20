'use client';

import { areaY } from '@tanstack/charts/area';
import { crosshair } from '@tanstack/charts/crosshair';
import { dot } from '@tanstack/charts/dot';
import { focusGroupX, focusNearestX } from '@tanstack/charts/focus';
import { lineY } from '@tanstack/charts/line';
import { scaleLinear } from '@tanstack/charts/scales/linear';
import { scalePoint } from '@tanstack/charts/scales/point';
import { defineChart } from '@tanstack/charts/scene';
import { type FC, useMemo } from 'react';

import type { SuccessExpectResult } from '@/features/dice-expectation/expecter';
import { InteractiveChart } from '@/shared/components/elements/InteractiveChart';
import { commonChartAxis, commonChartOption, probabilityFormat } from '@/shared/lib/commonChartOption';

const target = { fill: 'rgba(51, 65, 85, 0.5)', stroke: '#334155' };
const central = { fill: 'rgba(100, 116, 139, 0.5)', stroke: '#64748b' };
const tail = { fill: 'rgba(100, 116, 139, 0.2)', stroke: '#94a3b8' };

export const ExpectResultDistributionChartView: FC<{ result: SuccessExpectResult; command?: string }> = ({
  result,
  command,
}) => {
  const definition = useMemo(() => {
    const points = Object.entries(result.distribution)
      .sort(([a], [b]) => Number(a) - Number(b))
      .map(([value, probability]) => ({ value, probability }));

    const color = (left: number, right = left) => {
      if (result.withTarget && result.target.boundary !== null) {
        const { sign, boundary } = result.target;
        if (sign === '<=' ? right <= boundary : left >= boundary) return target;
      }
      return left >= result.CI.min && right <= result.CI.max ? central : tail;
    };

    const segments: { points: typeof points; color: typeof target }[] = [];
    for (let i = 1; i < points.length; i++) {
      const left = points[i - 1];
      const right = points[i];
      const segmentColor = color(Number(left.value), Number(right.value));
      const previous = segments.at(-1);
      if (previous?.color === segmentColor) previous.points.push(right);
      else segments.push({ points: [left, right], color: segmentColor });
    }

    // 線の両端を使って点も描くと、達成する出目が1つのときに色が付かず、区間の境界では点が重なる。
    // 点が重なる密な分布は線だけで描き、SVG要素数を抑える。
    const markers =
      points.length <= 100
        ? [tail, central, target].map((style) =>
            dot(
              points.filter(({ value }) => color(Number(value)) === style),
              {
                x: 'value',
                y: 'probability',
                fill: style.stroke,
                r: 2.5,
              },
            ),
          )
        : [];

    return defineChart({
      ...commonChartOption,
      // 密な分布でもフォーカス用の要素を出目ごとに生成せず、ガイドを1つ描く。
      focusRing: false,
      marks: [
        ...segments.flatMap(({ points: segmentPoints, color: { fill, stroke } }) => [
          areaY(segmentPoints, { x: 'value', y: 'probability', fill, fillOpacity: 0.55 }),
          lineY(segmentPoints, { x: 'value', y: 'probability', stroke, strokeWidth: 2.5 }),
        ]),
        ...markers,
        crosshair({
          y: false,
          stroke: '#94a3b8',
          strokeDasharray: '3 3',
          marker: { fill: '#ffffff', stroke: '#334155', radius: 4 },
          motion: false,
        }),
      ],
      scales: {
        x: { ...commonChartAxis, grid: false, scale: scalePoint<string>().domain(points.map(({ value }) => value)) },
        y: {
          ...commonChartAxis,
          scale: scaleLinear()
            .domain([0, points.reduce((max, point) => Math.max(max, point.probability), 0)])
            .nice(5),
          axis: {
            ...commonChartAxis.axis,
            ticks: { ...commonChartAxis.axis.ticks, format: (value: number) => probabilityFormat.format(value) },
          },
        },
      },
      // 点・線・塗りを別々に選ばず、タップも矢印キーも同じ出目を1つの候補にする。
      focus: { ...focusNearestX, navigation: (points) => focusGroupX.navigation(points) },
      tooltip: {
        ...commonChartOption.tooltip,
        content: ([point]) => ({
          title: `出目 ${point.xValue}`,
          rows: [{ label: '確率', value: probabilityFormat.format(Number(point.yValue)) }],
        }),
      },
    });
  }, [result]);

  // 式を変えた直後に前の出目を選択できないよう、読み込み状態を保ったまま描画だけを作り直す。
  return <InteractiveChart key={command} definition={definition} ariaLabel="確率分布" />;
};
