import type { FC } from 'react';

import { Label } from '@/shared/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import { cn } from '@/shared/lib/shadcn-utils';

import { ALL_CHARACTER_ID } from './constants';

export type CharacterSelectViewProps = {
  enabled: boolean;
  characterId: string;
  setCharacterId: (id: string) => void;
  characters: { id: string; name: string }[];
};

export const CharacterSelectView: FC<CharacterSelectViewProps> = ({
  enabled,
  characterId,
  setCharacterId,
  characters,
}) => {
  return (
    <div className="space-y-4 @container">
      <div>
        <Label htmlFor="character-select" className="text-sm mb-1 font-bold block">
          キャラを選択
        </Label>
        <Select disabled={!enabled} value={enabled ? characterId : ALL_CHARACTER_ID} onValueChange={setCharacterId}>
          <SelectTrigger className="w-full font-bold" id="character-select">
            <SelectValue placeholder={<span className="text-slate-500">キャラを選択</span>} />
          </SelectTrigger>
          <SelectContent>
            {characters.map((character) => (
              <SelectItem
                key={character.id}
                value={character.id}
                className={cn(character.id === ALL_CHARACTER_ID && 'font-semibold')}
              >
                {character.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
};
