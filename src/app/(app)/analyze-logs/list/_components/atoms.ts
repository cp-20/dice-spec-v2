import { IconSortAscending, IconSortAscendingNumbers } from '@tabler/icons-react';
import { atom } from 'jotai';

import { createCharacterSelection } from '@/app/(app)/analyze-logs/_components/characterSelection';
import { ALL_CHARACTER_ID, ALL_CHARACTER_NAME } from '@/app/(app)/analyze-logs/_components/constants';
import { myAnalysesAtom } from '@/features/log-analysis/firebase/userAnalyses';
import { systemIds, systemNames } from '@/features/log-analysis/model';
import { ALL_SYSTEM_ID, type AnalysisSort, type AnalysisSystemFilter } from '@/features/log-analysis/query';

interface SortOptionItem {
  value: AnalysisSort;
  label: string;
  icon: typeof IconSortAscending;
}

export const sortOptions = [
  { value: 'newest', label: '新しい順', icon: IconSortAscending },
  { value: 'oldest', label: '古い順', icon: IconSortAscending },
  {
    value: 'deviationScoreDesc',
    label: '偏差値が高い順',
    icon: IconSortAscendingNumbers,
  },
  { value: 'deviationScoreAsc', label: '偏差値が低い順', icon: IconSortAscendingNumbers },
] as const satisfies SortOptionItem[];

export type SortOption = AnalysisSort;
export { ALL_SYSTEM_ID };

export const systemOptions = [
  { id: ALL_SYSTEM_ID, name: '' },
  ...systemIds.map((id) => ({ id, name: systemNames[id] })),
] as const;

export type SystemFilterOption = AnalysisSystemFilter;

const baseActiveTabAtom = atom<'public' | 'mine'>('mine');

export const selectedSystemAtom = atom<SystemFilterOption>(ALL_SYSTEM_ID);
export const sortOptionAtom = atom<SortOption>('newest');

export const activeTabAtom = atom(
  (get) => get(baseActiveTabAtom),
  (get, set, newValue: string) => {
    if (newValue !== 'public' && newValue !== 'mine') return;

    const prevValue = get(baseActiveTabAtom);

    if (prevValue !== newValue) {
      set(selectedSystemAtom, ALL_SYSTEM_ID);
      set(selectedCharacterIdAtom, ALL_CHARACTER_ID);
      set(sortOptionAtom, 'newest');
    }

    set(baseActiveTabAtom, newValue);
  },
);

export const allCharactersAtom = atom((get) => {
  if (get(baseActiveTabAtom) === 'public') return [];
  const allAnalyses = get(myAnalysesAtom);
  const characterMap = new Map<string, { name: string; count: number }>();

  for (const analysis of allAnalyses) {
    for (const character of analysis.characterResults) {
      if (character.id === ALL_CHARACTER_ID) continue;
      const existing = characterMap.get(character.id);
      if (existing) {
        existing.count++;
      } else {
        characterMap.set(character.id, { name: character.name, count: 1 });
      }
    }
  }

  const characters = Array.from(characterMap, ([id, { name, count }]) => ({
    id,
    name: `${name} (${count})`,
    count,
  })).sort((a, b) => b.count - a.count);

  return [{ id: ALL_CHARACTER_ID, name: ALL_CHARACTER_NAME, count: 0 }, ...characters];
});

export const { selectedCharacterIdAtom } = createCharacterSelection((get) => get(allCharactersAtom));

export const filteredAndSortedMyAnalysesAtom = atom((get) => {
  const system = get(selectedSystemAtom);
  const characterId = get(selectedCharacterIdAtom);
  const sort = get(sortOptionAtom);

  // 表示とソートで同じ集計値を使う。先に絞り込み、比較のたびにキャラを探し直さない。
  const cards = get(myAnalysesAtom).flatMap((analysis) => {
    if (system !== ALL_SYSTEM_ID && analysis.systemId !== system) return [];
    const character = analysis.characterResults.find((result) => result.id === characterId);
    return character ? [{ analysis, deviationScore: character.summary.deviationScore }] : [];
  });

  switch (sort) {
    case 'newest':
      return cards.sort((a, b) => b.analysis.sessionDate.toMillis() - a.analysis.sessionDate.toMillis());
    case 'oldest':
      return cards.sort((a, b) => a.analysis.sessionDate.toMillis() - b.analysis.sessionDate.toMillis());
    case 'deviationScoreDesc':
      return cards.sort((a, b) => b.deviationScore - a.deviationScore);
    case 'deviationScoreAsc':
      return cards.sort((a, b) => a.deviationScore - b.deviationScore);
  }
});
