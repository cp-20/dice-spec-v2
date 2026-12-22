'use client';

import { IconAlertCircle } from '@tabler/icons-react';
import type { FC } from 'react';

import { useLogAnalysis, useLogFiles, useLogTabSelect } from './ui/hooks/useLogAnalysis';

export const AnalyzeLogsErrorAlert: FC = () => {
  const { result, system } = useLogAnalysis();
  const { logFiles } = useLogFiles();

  const { enabledTabs } = useLogTabSelect();
  if (logFiles.length === 0) return null;
  if (enabledTabs.length === 0 || system === null) {
    return (
      <output className="block rounded-md bg-slate-100 p-4 text-sm text-slate-700">
        {enabledTabs.length === 0
          ? '解析するタブを1つ以上選択してください。'
          : 'ゲームシステムを判別できませんでした。ゲームシステムを手動で選択するか、別のログを追加してください。'}
      </output>
    );
  }

  if (result?.type !== 'error') return null;

  return (
    <div role="alert" className="rounded-md bg-red-50 p-4">
      <div className="flex">
        <div className="shrink-0">
          <IconAlertCircle className="h-5 w-5 text-red-700" aria-hidden="true" />
        </div>
        <div className="ml-3">
          <h3 className="text-sm font-medium text-red-700">
            選択中のゲームシステムとタブで解析できる判定がありません。ゲームシステムやタブを変更するか、別のログを追加してください。
          </h3>
        </div>
      </div>
    </div>
  );
};
