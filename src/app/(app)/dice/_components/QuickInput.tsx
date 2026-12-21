'use client';

import { IconStar, IconStarFilled } from '@tabler/icons-react';
import { useAtomValue, useSetAtom } from 'jotai';
import { type FC, useState } from 'react';

import { Button } from '@/shared/components/ui/button';
import { toast } from '@/shared/components/ui/use-toast';

import { diceLogsAtom } from './hooks/diceLogs';
import { quickInputItemsAtom, toggleFavoriteAtom } from './hooks/quickInput';
import type { DiceRollControls } from './hooks/useDiceRoll';
import { gameSystemAtom } from './hooks/useGameSystem';

export const QuickInput: FC<Pick<DiceRollControls, 'diceRoll'>> = ({ diceRoll }) => {
  const items = useAtomValue(quickInputItemsAtom);
  const toggleFavorite = useSetAtom(toggleFavoriteAtom);
  const { engine } = useAtomValue(gameSystemAtom);
  const lastRoll = useAtomValue(diceLogsAtom)[0]?.key;
  // 星とクイック入力は即時保存し、手入力で振るか開き直すまで、連打した位置のコマンドを変えない。
  const [fixed, setFixed] = useState<{ lastRoll?: string; positions: Map<string, number> }>();
  const position = (command: string) => fixed?.positions.get(command) ?? Number.MAX_SAFE_INTEGER;
  const displayed =
    fixed && fixed.lastRoll === lastRoll ? items.toSorted((a, b) => position(a.command) - position(b.command)) : items;

  const keepOrder = (key = lastRoll) =>
    setFixed({ lastRoll: key, positions: new Map(displayed.map(({ command }, i) => [command, i])) });

  return (
    <fieldset aria-label="クイック入力" className="flex min-w-0 gap-2 overflow-x-auto pb-2 pretty-scrollbar">
      {displayed.map((item) => (
        <div key={item.command} className="flex max-w-full shrink-0">
          <Button
            variant="outline"
            size="icon"
            className="size-8 shrink-0 rounded-e-none border-r-0"
            onClick={() => {
              keepOrder();
              toggleFavorite(item.command);
            }}
            aria-label={item.isFavorite ? `${item.command}をお気に入りから削除` : `${item.command}をお気に入りに登録`}
          >
            {item.isFavorite ? <IconStarFilled size="16" /> : <IconStar size="16" />}
          </Button>
          <Button
            variant="outline"
            className="h-8 min-w-0 rounded-s-none px-3"
            disabled={!engine?.COMMAND_PATTERN.test(item.command)}
            title={item.command}
            onClick={() => {
              const outcome = diceRoll(item.command);
              if (outcome.result) keepOrder(outcome.key);
              else toast({ title: outcome.error, variant: 'destructive' });
            }}
          >
            <span className="truncate">{item.command}</span>
          </Button>
        </div>
      ))}
    </fieldset>
  );
};
