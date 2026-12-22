'use client';

import { IconCheck, IconLoader2, IconSelector } from '@tabler/icons-react';
import { useAtomValue } from 'jotai';
import type { FC } from 'react';
import { useState } from 'react';

import { Button } from '@/shared/components/ui/button';
import { Command, CommandEmpty, CommandList, CommandInput, CommandItem } from '@/shared/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/components/ui/popover';
import { gameSystemsById } from '@/shared/lib/bcdice/loader';
import { cn } from '@/shared/lib/shadcn-utils';

import { gameSystemListAtom } from './gameSystemHistory';
import { useGameSystem } from './hooks/useGameSystem';

export const GameSystemSelect: FC = () => {
  const systems = useAtomValue(gameSystemListAtom);

  const {
    selection: { system, status },
    setSystem,
  } = useGameSystem();
  const [open, setOpen] = useState(false);

  return (
    <div className="space-y-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            aria-expanded={open}
            className="w-full justify-between whitespace-normal wrap-anywhere"
            aria-busy={status === 'loading'}
          >
            {gameSystemsById.get(system)?.name ?? 'ゲームシステムを選択'}
            {status === 'loading' ? (
              <output className="ml-2 shrink-0">
                <IconLoader2 aria-hidden="true" className="size-4 animate-spin" />
                <span className="sr-only">読み込み中…</span>
              </output>
            ) : (
              <IconSelector className="ml-2 size-4 shrink-0 opacity-50" aria-hidden="true" />
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="h-60 max-h-(--radix-popover-content-available-height) w-(--radix-popover-trigger-width) p-0">
          <Command className="h-full">
            <CommandInput aria-label="ゲームシステムを検索" placeholder="ゲームシステムを検索" />
            <CommandList className="min-h-0 overflow-y-auto p-1 pretty-scrollbar">
              <CommandEmpty>該当するゲームシステムが見つかりませんでした。</CommandEmpty>
              {systems.map((s) => (
                <CommandItem
                  key={s.id}
                  value={s.name}
                  disabled={!gameSystemsById.has(s.id)}
                  onSelect={() => {
                    setSystem(s.id);
                    setOpen(false);
                  }}
                >
                  <IconCheck className={cn('mr-2 size-4', system !== s.id && 'invisible')} aria-hidden="true" />
                  {s.name}
                  {!gameSystemsById.has(s.id) && ` (${'このバージョンでは利用できません'})`}
                </CommandItem>
              ))}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {status === 'error' && (
        <p role="alert" className="text-sm text-red-500">
          ゲームシステムを読み込めませんでした。{' '}
          <Button type="button" variant="link" onClick={() => setSystem(system)}>
            再試行
          </Button>
        </p>
      )}
    </div>
  );
};
