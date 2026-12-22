import { atom, type Getter } from 'jotai';
import { withAtomEffect } from 'jotai-effect';

import { ALL_CHARACTER_ID } from './constants';

export const createCharacterSelection = <T extends { id: string }>(
  characters: (get: Getter) => readonly T[] | undefined,
) => {
  const requestedId = atom<string>(ALL_CHARACTER_ID);
  const selected = atom((get) => {
    const results = characters(get);
    const id = get(requestedId);
    return results?.find((result) => result.id === id) ?? results?.[0];
  });
  const selectedResultAtom = withAtomEffect(selected, (get, set) => {
    const id = get(selected)?.id ?? ALL_CHARACTER_ID;
    if (id !== get(requestedId)) set(requestedId, id);
  });
  const selectedCharacterIdAtom = atom(
    (get) => get(selectedResultAtom)?.id ?? ALL_CHARACTER_ID,
    (_get, set, id: string) => set(requestedId, id),
  );
  return { selectedResultAtom, selectedCharacterIdAtom };
};
