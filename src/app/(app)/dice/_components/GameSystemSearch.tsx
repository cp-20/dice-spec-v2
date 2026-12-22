import { IconCheck, IconSearch } from '@tabler/icons-react';
import { useAtomValue } from 'jotai';
import { type FC, type KeyboardEvent, useId, useRef, useState } from 'react';

import { gameSystemsById } from '@/shared/lib/bcdice/loader';
import { cn } from '@/shared/lib/shadcn-utils';

import { gameSystemListAtom } from './gameSystemHistory';
import { searchByName } from './searchByName';

export const GameSystemSearch: FC<{ selected: string; onSelect: (id: string) => void }> = ({ selected, onSelect }) => {
  const listId = useId();
  const list = useRef<HTMLDivElement>(null);
  const systems = useAtomValue(gameSystemListAtom);
  const [query, setQuery] = useState('');
  const [highlighted, setHighlighted] = useState<string>();

  const matches = searchByName(systems, query);
  const enabled = matches.filter(({ id }) => gameSystemsById.has(id));
  const active = enabled.find(({ id }) => id === highlighted) ?? enabled.at(0);
  const optionId = (id: string) => listId + id;

  const handleKeyDown = (event: KeyboardEvent) => {
    // Safariは変換を確定するEnterのkeydownを、変換の終了後に送る。
    if (!active || event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      onSelect(active.id);
      return;
    }
    const index = enabled.indexOf(active);
    const next = {
      ArrowDown: enabled[index + 1] ?? active,
      ArrowUp: enabled[index - 1] ?? active,
      Home: enabled.at(0),
      End: enabled.at(-1),
    }[event.key];
    if (!next) return;
    event.preventDefault();
    setHighlighted(next.id);
    document.getElementById(optionId(next.id))?.scrollIntoView({ block: 'nearest' });
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center border-b px-3">
        <IconSearch className="mr-2 size-4 shrink-0 opacity-50" aria-hidden="true" />
        <input
          role="combobox"
          aria-label="ゲームシステムを検索"
          aria-expanded
          aria-autocomplete="list"
          aria-controls={listId}
          aria-activedescendant={active && optionId(active.id)}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          placeholder="ゲームシステムを検索"
          className="h-11 w-full bg-transparent text-sm outline-hidden placeholder:text-muted-foreground"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setHighlighted(undefined);
            list.current?.scrollTo(0, 0);
          }}
          onKeyDown={handleKeyDown}
        />
      </div>
      <div
        ref={list}
        id={listId}
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- selectとdatalistでは、検索語で候補を並べ替えられない。
        role="listbox"
        aria-label="ゲームシステム"
        className="min-h-0 flex-1 overflow-y-auto p-1 pretty-scrollbar"
      >
        {matches.map(({ id, name }) => {
          const available = gameSystemsById.has(id);
          return (
            // oxlint-disable-next-line jsx-a11y/click-events-have-key-events -- キー操作はフォーカスのある検索欄で受ける。
            <div
              key={id}
              id={optionId(id)}
              // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- optionはselectの外に置けない。
              role="option"
              tabIndex={-1}
              aria-selected={id === active?.id}
              aria-disabled={!available}
              className={cn(
                'relative rounded-sm py-1.5 pr-2 pl-8 text-sm select-none [contain-intrinsic-size:auto_2rem] [content-visibility:auto]',
                id === active?.id && 'bg-accent text-accent-foreground',
                !available && 'pointer-events-none opacity-50',
              )}
              onPointerMove={() => setHighlighted(id)}
              onClick={() => onSelect(id)}
            >
              {id === selected && <IconCheck className="absolute top-2 left-2 size-4" aria-hidden="true" />}
              {name}
              {!available && ' (このバージョンでは利用できません)'}
            </div>
          );
        })}
      </div>
      {matches.length === 0 && (
        <output className="flex-1 text-center text-sm">該当するゲームシステムが見つかりませんでした。</output>
      )}
    </div>
  );
};
