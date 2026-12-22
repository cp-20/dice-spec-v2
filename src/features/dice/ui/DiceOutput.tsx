'use client';

import { useAtomValue } from 'jotai';
import { memo } from 'react';

import { ContainerSection } from '@/shared/components/elements/ContainerSection';
import { cn } from '@/shared/lib/shadcn-utils';

import { type DiceLog, diceLogsAtom } from './hooks/diceLogs';
import { RollAnnouncement } from './RollAnnouncement';

const DiceLogRow = memo(function DiceLogRow({ log }: { log: DiceLog }) {
  return (
    <div className="wrap-anywhere text-sm">
      <span className="mr-2 text-slate-600">{log.system}</span>
      <span className={cn(log.variant === 'success' && 'text-blue-500', log.variant === 'failed' && 'text-red-600')}>
        {log.log}
      </span>
    </div>
  );
});

export const DiceOutput = memo(function DiceOutput() {
  const logs = useAtomValue(diceLogsAtom);
  const latest = logs.at(0);
  return (
    <>
      <ContainerSection ref={(output) => output?.scrollTo({ top: 0 })} label="出力" scrollable className="h-40">
        {logs.map((log) => (
          <DiceLogRow key={log.key} log={log} />
        ))}
      </ContainerSection>
      {/* 「＞」は「大なり」と読まれ、目標値との比較と区別できない。 */}
      <RollAnnouncement roll={latest && { key: latest.key, text: latest.log.replaceAll(' ＞ ', '、') }} />
    </>
  );
});
