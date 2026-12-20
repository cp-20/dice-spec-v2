'use client';

import clsx from 'clsx';
import { useAtomValue } from 'jotai';
import { memo, useLayoutEffect, useRef } from 'react';

import { ContainerSection } from '@/app/(app)/_components/ContainerSection';

import { type DiceLog, diceLogsAtom } from './hooks/diceLogs';

const DiceLogRow = memo(function DiceLogRow({ log }: { log: DiceLog }) {
  return (
    <div className="wrap-anywhere text-sm">
      <span className="mr-2 text-slate-600">{log.system}</span>
      <span className={clsx(log.variant === 'success' && 'text-blue-500', log.variant === 'failed' && 'text-red-600')}>
        {log.log}
      </span>
    </div>
  );
});

export const DiceOutput = memo(function DiceOutput() {
  const logs = useAtomValue(diceLogsAtom);
  const output = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    output.current?.scrollTo({ top: 0 });
  }, [logs]);
  return (
    <ContainerSection ref={output} label="出力" scrollable className="h-40">
      {logs.map((log) => (
        <DiceLogRow key={log.key} log={log} />
      ))}
    </ContainerSection>
  );
});
