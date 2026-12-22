'use client';

import { IconLoader2, IconSelector } from '@tabler/icons-react';
import type { FC } from 'react';
import { useState } from 'react';

import { Button } from '@/shared/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/components/ui/popover';
import { gameSystemsById } from '@/shared/lib/bcdice/loader';

import { GameSystemSearch } from './GameSystemSearch';
import { useGameSystem } from './hooks/useGameSystem';

export const GameSystemSelect: FC = () => {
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
          <GameSystemSearch
            selected={system}
            onSelect={(id) => {
              setSystem(id);
              setOpen(false);
            }}
          />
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
