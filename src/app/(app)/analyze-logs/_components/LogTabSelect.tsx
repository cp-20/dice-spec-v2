'use client';

import { type FC, useId } from 'react';

import { formatLogTabName } from '@/features/log-analysis/ccfolia/tabName';
import { Checkbox } from '@/shared/components/ui/checkbox';

import { useLogTabSelect } from './hooks/useLogAnalysis';

export const LogTabSelect: FC = () => {
  const { tabs, enabledTabs, toggleTab, setAllTabsSelected } = useLogTabSelect();
  const allId = useId();
  const enabled = tabs.length > 0;
  const allSelected = enabled && enabledTabs.length === tabs.length;

  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="text-sm font-bold block">解析するタブを選択</legend>
      <div className="rounded-md border border-input bg-background p-3 shadow-xs">
        {enabled ? (
          <div className="flex flex-wrap gap-3">
            <label
              htmlFor={allId}
              className="inline-flex min-h-8 items-center gap-2 rounded-sm px-2 py-1 text-sm font-medium"
            >
              <Checkbox
                id={allId}
                checked={allSelected}
                onCheckedChange={(checked) => setAllTabsSelected(checked === true)}
                aria-label="すべて"
              />
              <span>すべて</span>
            </label>
            {tabs.map((tab) => (
              <label
                key={tab}
                className="inline-flex min-h-8 items-center gap-2 rounded-sm px-2 py-1 text-sm font-medium"
              >
                <Checkbox
                  checked={enabledTabs.includes(tab)}
                  onCheckedChange={() => toggleTab(tab)}
                  aria-label={formatLogTabName(tab)}
                />
                <span className="wrap-anywhere">{formatLogTabName(tab)}</span>
              </label>
            ))}
          </div>
        ) : (
          <div className="text-sm text-slate-500">ログをアップロードするとタブを選択できます</div>
        )}
      </div>
    </fieldset>
  );
};
