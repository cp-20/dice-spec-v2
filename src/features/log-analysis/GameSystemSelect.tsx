'use client';

import { IconMessageReply } from '@tabler/icons-react';
import { type FC, useRef, useState } from 'react';
import * as v from 'valibot';

import { systemIds, systemNames } from '@/features/log-analysis/model';
import { GameSystemRequestForm } from '@/shared/components/elements/GameSystemRequestForm';
import { Dialog, DialogContent } from '@/shared/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';

import { useLogAnalysisSystem } from './ui/hooks/useLogAnalysis';

export const GameSystemSelect: FC = () => {
  const { system, changeSystem } = useLogAnalysisSystem();
  const trigger = useRef<HTMLButtonElement>(null);
  const [requestOpen, setRequestOpen] = useState(false);

  return (
    <div>
      <label htmlFor="gamesystem-select" className="text-sm mb-1 font-bold block">
        ゲームシステムを選択
      </label>
      <Select
        value={system ?? ''}
        onValueChange={(value) => {
          if (value === 'request') setRequestOpen(true);
          else changeSystem(v.parse(v.picklist(systemIds), value));
        }}
      >
        <SelectTrigger ref={trigger} className="w-full font-bold" id="gamesystem-select">
          <SelectValue placeholder={<span className="text-slate-500">ゲームシステムを選択</span>} />
        </SelectTrigger>
        <SelectContent
          onCloseAutoFocus={(event) => {
            if (requestOpen) event.preventDefault();
          }}
        >
          {systemIds.map((id) => (
            <SelectItem key={id} value={id}>
              {systemNames[id]}
            </SelectItem>
          ))}
          <SelectItem value="request" className="mt-1 border-t">
            <span className="flex items-center gap-2">
              <IconMessageReply className="size-5 shrink-0" />
              他ゲームシステム対応をリクエスト
            </span>
          </SelectItem>
        </SelectContent>
      </Select>
      <Dialog open={requestOpen} onOpenChange={setRequestOpen}>
        <DialogContent
          className="sm:max-w-2xl"
          title="他ゲームシステム対応をリクエスト"
          description="対応してほしいゲームシステムをお知らせください。"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            trigger.current?.focus();
          }}
        >
          <GameSystemRequestForm hideHeader onSubmitted={() => setRequestOpen(false)} />
        </DialogContent>
      </Dialog>
    </div>
  );
};
