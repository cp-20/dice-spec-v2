import { atom, useAtom, useSetAtom } from 'jotai';
import { useParams } from 'next/navigation';
import { useEffect } from 'react';

import { analysisRecordsAtomFamily } from '@/features/log-analysis/firebase/analysisRecordsStore';
import { canReadAnalysisRecords } from '@/features/log-analysis/firebase/privacy';
import { analysisAtomFamily } from '@/features/log-analysis/firebase/singleAnalysis';
import { systemNames } from '@/features/log-analysis/model';
import { authUserAtom } from '@/shared/lib/firebase/useFirebaseAuth';

import { createCharacterSelection } from '../../_components/characterSelection';
import { ALL_CHARACTER_ID } from '../../_components/constants';

const internalAnalysisIdAtom = atom<string | undefined>(undefined);

export const analysisIdAtom = atom((get) => get(internalAnalysisIdAtom));

export const useAnalysisIdSync = () => {
  const id = useParams<{ id: string }>()?.id;
  const [currentId, setAnalysisId] = useAtom(internalAnalysisIdAtom);
  const setCharacterId = useSetAtom(selectedCharacterIdAtom);

  useEffect(() => {
    setAnalysisId(id);
    setCharacterId(ALL_CHARACTER_ID);
  }, [id, setAnalysisId, setCharacterId]);

  // URL が変わった直後の描画で前の解析や編集ダイアログを表示しない。
  return currentId === id;
};

export const currentAnalysisAtom = atom((get) => {
  const id = get(analysisIdAtom);
  return get(analysisAtomFamily(id));
});

export const isOwnerAtom = atom((get) => {
  const { analysis } = get(currentAnalysisAtom);
  const authUser = get(authUserAtom);
  return analysis !== null && authUser !== null && analysis.ownerUid === authUser.uid;
});

export const canViewRecordsAtom = atom((get) => {
  const { analysis } = get(currentAnalysisAtom);
  const isOwner = get(isOwnerAtom);
  if (analysis === null) return false;
  return canReadAnalysisRecords(analysis) || isOwner;
});

export const systemNameAtom = atom((get) => {
  const { analysis } = get(currentAnalysisAtom);
  return analysis && systemNames[analysis.systemId];
});

export const { selectedResultAtom: selectedCharacterResultAtom, selectedCharacterIdAtom } = createCharacterSelection(
  (get) => get(currentAnalysisAtom).analysis?.characterResults,
);

export const charactersAtom = atom((get) => {
  const { analysis } = get(currentAnalysisAtom);

  if (analysis === null) return [];

  return analysis.characterResults.map((c) => ({ id: c.id, name: c.name }));
});

export const currentAnalysisRecordsStateAtom = atom(
  (get) => get(analysisRecordsAtomFamily(get(analysisIdAtom))),
  (get, set) => set(analysisRecordsAtomFamily(get(analysisIdAtom))),
);

export const currentAnalysisRecordsAtom = atom((get) => {
  const characterId = get(selectedCharacterIdAtom);
  const { records } = get(currentAnalysisRecordsStateAtom);

  if (records === null) return null;

  const characterRecord = records.characterRecords.find((c) => c.characterId === characterId);
  return characterRecord?.records ?? null;
});
