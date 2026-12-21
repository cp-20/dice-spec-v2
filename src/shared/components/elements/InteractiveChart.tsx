'use client';

import type { ChartInteractionController, ChartValue } from '@tanstack/charts';
import { Chart, type ChartProps } from '@tanstack/charts/react/core';
import { useRef } from 'react';

import { chartRenderer } from '@/shared/lib/commonChartOption';

export function InteractiveChart<T, X extends ChartValue, Y extends ChartValue>({
  definition,
  ariaLabel,
}: Pick<ChartProps<T, X, Y>, 'definition' | 'ariaLabel'>) {
  const controller = useRef<ChartInteractionController<T, X, Y> | null>(null);
  const selected = useRef<string | null>(null);
  const touch = useRef(false);

  return (
    <div
      onPointerDownCapture={(event) => {
        // WebKitではタップから発生したclickのpointerTypeもmouseになる。
        touch.current = event.pointerType === 'touch';
      }}
      onClickCapture={(event) => {
        // 標準のピン留めは別の点でも解除される。タップでは同じ点のときだけ閉じる。
        if (!touch.current || !controller.current) return;
        touch.current = false;
        event.stopPropagation();
        const hit = controller.current.resolvePointer(event.clientX, event.clientY);
        const next = hit?.point.key === selected.current ? null : hit;
        controller.current.setControlledFocus(next, { pinned: true, source: 'pointer' });
      }}
    >
      <Chart
        definition={definition}
        renderer={chartRenderer}
        height={300}
        ariaLabel={ariaLabel}
        onRender={({ interaction }) => {
          controller.current = interaction;
        }}
        onFocusChange={(point) => {
          selected.current = point?.key ?? null;
        }}
      />
    </div>
  );
}
