'use client';

import { useAtomValue } from 'jotai';
import type { FC } from 'react';

import { Skeleton } from '@/shared/components/ui/skeleton';

import { NewCharacterCard, SavedCharacterCard } from './SavedCharacterCard';
import { savedCharactersAtom, selectableCharactersAtom } from './savedCharacters';

const gridClass = 'grid gap-3 @min-[27rem]:grid-cols-2 @min-[42rem]:grid-cols-3';

export const CharacterGridSkeleton: FC = () => (
  <div className={gridClass}>
    {Array.from({ length: 3 }, (_, index) => (
      <Skeleton key={index} className="h-32 w-full rounded-lg" />
    ))}
  </div>
);

export const CcfoliaSavedCharacterGrid: FC = () => {
  const charactersLoading = useAtomValue(savedCharactersAtom).loading;
  const selectableCharacters = useAtomValue(selectableCharactersAtom);

  if (charactersLoading) return <CharacterGridSkeleton />;

  return (
    <div className={gridClass}>
      {selectableCharacters.map((character) => (
        <SavedCharacterCard key={character.id} character={character} />
      ))}
      <NewCharacterCard />
    </div>
  );
};
