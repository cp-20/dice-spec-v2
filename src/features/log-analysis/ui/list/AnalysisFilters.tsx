import { IconUser } from '@tabler/icons-react';
import { useAtom, useAtomValue } from 'jotai';
import type { FC } from 'react';
import * as v from 'valibot';

import { analysisSortSchema, analysisSystemFilterSchema } from '@/features/log-analysis/firebase/query';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';

import {
  ALL_SYSTEM_ID,
  activeTabAtom,
  allCharactersAtom,
  selectedCharacterIdAtom,
  selectedSystemAtom,
  sortOptionAtom,
  sortOptions,
  systemOptions,
} from './atoms';

export const AnalysisFilters: FC = () => {
  const activeTab = useAtomValue(activeTabAtom);
  const [selectedSystem, setSelectedSystem] = useAtom(selectedSystemAtom);
  const [selectedCharacterId, setSelectedCharacterId] = useAtom(selectedCharacterIdAtom);
  const [sortOption, setSortOption] = useAtom(sortOptionAtom);
  const allCharacterNames = useAtomValue(allCharactersAtom);

  const isPublicTab = activeTab === 'public';

  return (
    <div className="@container">
      <div className="flex @max-2xl:flex-col flex-row gap-3">
        <Select
          value={selectedSystem}
          onValueChange={(value) => setSelectedSystem(v.parse(analysisSystemFilterSchema, value))}
        >
          <SelectTrigger aria-label="ゲームシステム" className="flex-1 @max-2xl:w-full">
            <SelectValue placeholder="ゲームシステム" />
          </SelectTrigger>
          <SelectContent>
            {systemOptions.map((system) => (
              <SelectItem key={system.id} value={system.id}>
                {system.id === ALL_SYSTEM_ID ? 'すべてのシステム' : system.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {!isPublicTab && (
          <Select value={selectedCharacterId} onValueChange={setSelectedCharacterId}>
            <SelectTrigger aria-label="キャラクター" className="w-64 @max-2xl:w-full">
              <div className="flex items-center gap-2">
                <IconUser className="size-4" />
                <SelectValue placeholder="キャラクター" />
              </div>
            </SelectTrigger>
            <SelectContent>
              {allCharacterNames.map((char) => (
                <SelectItem key={char.id} value={char.id}>
                  {char.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        <Select value={sortOption} onValueChange={(value) => setSortOption(v.parse(analysisSortSchema, value))}>
          <SelectTrigger aria-label="並び替え" className="w-48 @max-2xl:w-full">
            <div className="flex items-center gap-2">
              <SelectValue placeholder="並び替え" />
            </div>
          </SelectTrigger>
          <SelectContent>
            {sortOptions.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                <span className="inline-flex items-center gap-2">
                  <option.icon className="size-4" />
                  {option.label}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
};
