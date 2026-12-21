'use client';

import clsx from 'clsx';
import { useSetAtom } from 'jotai';
import { type FC, type ReactNode, useEffect, useState } from 'react';

import { loadOnDemand } from '@/shared/components/elements/loadOnDemand';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/components/ui/tabs';
import { sendGoogleAnalyticsEvent } from '@/shared/lib/googleAnalytics';

import { commandDraftAtom } from './hooks/diceLogs';

import styles from './roll.module.css';

type DiceRollModeTabsProps = {
  simpleTabContent: ReactNode;
};

const AdvancedDiceRollPanel = loadOnDemand(
  'アドバンスドモード',
  () => import('./AdvancedDiceRollPanel').then((mod) => mod.AdvancedDiceRollPanel),
  { loading: <div className="min-h-40 animate-pulse rounded-md bg-slate-100" /> },
);

export const DiceRollModeTabs: FC<DiceRollModeTabsProps> = ({ simpleTabContent }) => {
  const [value, setValue] = useState('simple');
  const setDraft = useSetAtom(commandDraftAtom);
  useEffect(() => () => setDraft(''), [setDraft]);

  return (
    <Tabs
      value={value}
      onValueChange={(value) => {
        setValue(value);
        sendGoogleAnalyticsEvent('select_dice_mode', { mode: value });
      }}
    >
      <TabsList
        className={clsx(
          'relative mb-8 h-auto min-h-10 before:absolute before:inset-y-1 before:left-1 before:w-[calc(50%-0.25rem)] before:rounded-sm before:bg-white motion-safe:before:transition-transform before:ease-out',
          value === 'simple' && 'before:translate-x-0',
          value === 'advanced' && 'before:translate-x-full',
        )}
      >
        <TabsTrigger
          className="z-10 min-w-0 whitespace-normal wrap-anywhere data-[state=active]:bg-transparent data-[state=active]:shadow-none"
          value="simple"
        >
          シンプル
        </TabsTrigger>
        <TabsTrigger
          className="z-10 min-w-0 whitespace-normal wrap-anywhere data-[state=active]:bg-transparent data-[state=active]:shadow-none"
          value="advanced"
        >
          アドバンスド
        </TabsTrigger>
      </TabsList>
      <TabsContent className={styles['from-right']} value="simple">
        {simpleTabContent}
      </TabsContent>
      <TabsContent className={styles['from-left']} value="advanced">
        {value === 'advanced' && <AdvancedDiceRollPanel />}
      </TabsContent>
    </Tabs>
  );
};
