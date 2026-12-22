'use client';

import type { FC, ReactNode } from 'react';
import { useId, useState } from 'react';

import type { DistributionResult } from '@/features/dice-expectation/system-specific';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import { cn } from '@/shared/lib/shadcn-utils';

import { percent } from './percent';

export const NumberField: FC<{
  id?: string;
  label: string;
  value: number;
  min?: number;
  max?: number;
  className?: string;
  onChange: (value: number) => void;
}> = ({ id, label, value, min, max, className, onChange }) => {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const [draft, setDraft] = useState<string | null>(null);

  return (
    <div className="max-w-full space-y-2">
      <Label htmlFor={fieldId} className="text-sm font-bold text-slate-600">
        {label}
      </Label>
      <Input
        id={fieldId}
        className={cn('w-32 max-w-full', className)}
        type="number"
        // iOSの数字だけのキーボードにはマイナスがないため、負の値が入らない欄に限る。
        inputMode={min !== undefined && min >= 0 ? 'numeric' : undefined}
        min={min}
        max={max}
        step="any"
        value={draft ?? value}
        onBlur={() => setDraft(null)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) setDraft(null);
        }}
        onChange={(event) => {
          const { value: text, valueAsNumber: next } = event.currentTarget;
          if (!Number.isFinite(next)) {
            setDraft(text);
            return;
          }
          const integer = Math.trunc(next);
          const clamped = Math.max(min ?? -Infinity, Math.min(max ?? Infinity, integer));
          // 範囲外はすぐ戻す。範囲内の小数点を途中で消すと、次の桁が整数部に連結される。
          setDraft(integer === clamped ? text : null);
          onChange(clamped);
        }}
      />
    </div>
  );
};

export const BonusPenaltySelect: FC<{
  id?: string;
  label: string;
  value: number;
  onChange: (value: number) => void;
  fullWidth?: boolean;
}> = ({ id, label, value, onChange, fullWidth }) => {
  const generatedId = useId();
  const fieldId = id ?? generatedId;

  return (
    <div className={cn('max-w-full space-y-2', fullWidth && 'w-full')}>
      <Label htmlFor={fieldId} className="text-sm font-bold text-slate-600">
        {label}
      </Label>
      <Select value={String(value)} onValueChange={(nextValue) => onChange(Number(nextValue))}>
        <SelectTrigger id={fieldId} className={cn('max-w-full', fullWidth ? 'w-full' : 'w-32')}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="2">ボーナス2</SelectItem>
          <SelectItem value="1">ボーナス1</SelectItem>
          <SelectItem value="0">なし</SelectItem>
          <SelectItem value="-1">ペナルティ1</SelectItem>
          <SelectItem value="-2">ペナルティ2</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
};

export const SystemPanel: FC<{
  title: string;
  description: string;
  children: ReactNode;
}> = ({ title, description, children }) => (
  <section className="@container space-y-5 rounded-md border p-4">
    <div className="space-y-1">
      <h2 className="text-lg font-bold text-slate-800">{title}</h2>
      <p className="text-sm leading-6 text-slate-600">{description}</p>
    </div>

    {children}
  </section>
);

export const ProbabilityBars: FC<{
  result: DistributionResult;
  formatPercent: (value: number) => number;
}> = ({ result, formatPercent }) => {
  const maxProbability = Math.max(...result.rows.map((row) => row.probability));

  return (
    <div className="space-y-2">
      {result.rows.map((row) => (
        <div
          key={row.label}
          className="grid grid-cols-[minmax(0,12rem)_minmax(2rem,1fr)_auto] items-center gap-3 @max-[14rem]:grid-cols-[1fr_auto] @max-[14rem]:gap-1 text-sm"
        >
          <div className="wrap-anywhere font-medium text-slate-700">{row.label}</div>
          <div className="h-3 @max-[14rem]:col-span-full @max-[14rem]:row-start-2 overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-slate-600"
              style={{ width: `${(row.probability / maxProbability) * 100}%` }}
            />
          </div>
          <div className="text-right tabular-nums text-slate-600">{formatPercent(row.probability)}%</div>
        </div>
      ))}
    </div>
  );
};

export const OpposedProbabilityBar: FC<{
  activeProbability: number;
  passiveProbability: number;
  drawProbability?: number;
}> = ({ activeProbability, passiveProbability, drawProbability = 0 }) => {
  const outcomes = [
    { label: '能動側', probability: activeProbability, color: 'bg-slate-800' },
    ...(drawProbability > 0 ? [{ label: '引き分け', probability: drawProbability, color: 'bg-slate-200' }] : []),
    { label: '受動側', probability: passiveProbability, color: 'bg-slate-500' },
  ];

  return (
    <div className="space-y-2">
      <ul
        aria-label="対抗ロールの確率"
        className="flex justify-between gap-2 text-sm font-semibold tabular-nums @max-[14rem]:flex-col"
      >
        {outcomes.map(({ label, probability, color }) => (
          <li key={label} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={cn('size-2.5 shrink-0 rounded-sm', color)} />
            <span>
              {label} <br className="hidden @min-[14rem]:@max-[22rem]:block" />
              {percent(probability)}%
            </span>
          </li>
        ))}
      </ul>
      <div className="flex h-5 overflow-hidden rounded-md" aria-hidden="true">
        {outcomes.map(({ label, probability, color }) => (
          <div key={label} className={color} style={{ width: `${probability * 100}%` }} />
        ))}
      </div>
    </div>
  );
};
