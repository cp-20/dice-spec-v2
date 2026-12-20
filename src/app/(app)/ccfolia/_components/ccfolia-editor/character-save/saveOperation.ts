import { atom } from 'jotai';
import { withAtomEffect } from 'jotai-effect';

export type SaveIntent = 'overwrite' | 'create';

export type SaveOperation = {
  intent: SaveIntent;
  characterId: string | null;
  editorContentVersion: number;
};

export const saveOperationKey = ({ intent, characterId, editorContentVersion }: SaveOperation) =>
  intent === 'overwrite'
    ? `overwrite:${characterId ?? 'new-character'}`
    : `create:${characterId ?? 'new-character'}:${editorContentVersion}`;

export const savingOperationsAtom = atom<ReadonlyMap<string, SaveOperation>>(new Map());

export const savingCharacterIdsAtom = atom((get) => {
  const characterIds = new Set<string>();
  for (const operation of get(savingOperationsAtom).values()) {
    if (operation.intent === 'overwrite' && operation.characterId) characterIds.add(operation.characterId);
  }
  return characterIds;
});

// 並行中の保存は文書別に管理するが、完了表示の対象は現在の編集内容だけ。
const savedIntentAtom = atom<SaveIntent | null>(null);
export const saveFeedbackAtom = withAtomEffect(savedIntentAtom, (get, set) => {
  if (!get(savedIntentAtom)) return;
  const timeout = setTimeout(() => set(savedIntentAtom, null), 1_500);
  return () => clearTimeout(timeout);
});
