import type { QueryDocumentSnapshot } from 'firebase/firestore';
import { atom, type Atom } from 'jotai';
import { withAtomEffect } from 'jotai-effect';

import { asError } from '@/shared/lib/clientException';
import { captureClientException } from '@/shared/lib/sentryClient';
import { subscribeAfterLoad } from '@/shared/lib/subscribeAfterLoad';

import type { CcfoliaCharacterDocument } from './schema';

type AuthUserAtom = Atom<{ uid: string } | null | undefined>;

export type CcfoliaCharactersQueryState = {
  characters: CcfoliaCharacterDocument[];
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  error: Error | null;
};

type InternalCcfoliaCharactersQueryState = CcfoliaCharactersQueryState & {
  ownerUid: string | null;
};

const initialCharactersQueryState: InternalCcfoliaCharactersQueryState = {
  ownerUid: null,
  characters: [],
  loading: true,
  loadingMore: false,
  hasMore: false,
  error: null,
};

export const createCcfoliaCharactersQueryAtoms = (authUserAtom: AuthUserAtom) => {
  const queryStateAtom = atom<InternalCcfoliaCharactersQueryState>(initialCharactersQueryState);
  const cursorAtom = atom<QueryDocumentSnapshot | null>(null);
  const generationAtom = atom(0);

  const queryStateWithSubscriptionAtom = withAtomEffect(queryStateAtom, (get, set) => {
    const uid = get(authUserAtom)?.uid;
    set(generationAtom, (current) => current + 1);
    set(cursorAtom, null);
    if (!uid) {
      set(queryStateAtom, { ...initialCharactersQueryState, loading: false });
      return;
    }

    set(queryStateAtom, { ...initialCharactersQueryState, ownerUid: uid });
    const fail = (error: unknown) => {
      set(generationAtom, (current) => current + 1);
      set(cursorAtom, null);
      const loadError = asError(error, 'Failed to load CCFOLIA characters');
      captureClientException(loadError);
      set(queryStateAtom, {
        ...initialCharactersQueryState,
        ownerUid: uid,
        loading: false,
        error: loadError,
      });
    };

    const unsubscribe = subscribeAfterLoad(
      import('./queries'),
      ({ watchFirstPage }) =>
        watchFirstPage(
          uid,
          ({ characters, cursor, hasMore }) => {
            // 先頭ページの変更で後続ページのカーソルも変わるため、追加読込済みのページは破棄する。
            set(generationAtom, (current) => current + 1);
            set(cursorAtom, cursor);
            set(queryStateAtom, {
              ownerUid: uid,
              characters,
              loading: false,
              loadingMore: false,
              hasMore,
              error: null,
            });
          },
          fail,
        ),
      fail,
    );

    return () => {
      set(generationAtom, (current) => current + 1);
      set(cursorAtom, null);
      set(queryStateAtom, initialCharactersQueryState);
      unsubscribe();
    };
  });

  const loadMoreAtom = atom(null, async (get, set) => {
    const uid = get(authUserAtom)?.uid;
    const cursor = get(cursorAtom);
    const state = get(queryStateAtom);
    if (!uid || !cursor || state.loadingMore || !state.hasMore) return;
    const generation = get(generationAtom);

    set(queryStateAtom, (current) => ({ ...current, loadingMore: true }));
    try {
      const { getNextPage } = await import('./queries');
      const nextPage = await getNextPage(uid, cursor);
      if (get(generationAtom) !== generation) return;

      set(cursorAtom, nextPage.cursor);
      set(queryStateAtom, (current) => {
        const characters = new Map(current.characters.map((character) => [character.id, character]));
        for (const character of nextPage.characters) characters.set(character.id, character);
        return {
          ownerUid: uid,
          characters: [...characters.values()],
          loading: false,
          loadingMore: false,
          hasMore: nextPage.hasMore,
          error: null,
        };
      });
    } catch (error) {
      if (get(generationAtom) !== generation) return;
      const loadError = asError(error, 'Failed to load more CCFOLIA characters');
      captureClientException(loadError);
      set(queryStateAtom, (current) => ({ ...current, loadingMore: false, error: loadError }));
    }
  });

  const charactersAtom = atom((get): CcfoliaCharactersQueryState => {
    const uid = get(authUserAtom)?.uid ?? null;
    const state = get(queryStateWithSubscriptionAtom);
    if (state.ownerUid === uid) return state;
    return { ...initialCharactersQueryState, loading: Boolean(uid) };
  });

  return { charactersAtom, loadMoreAtom };
};

export type CcfoliaCharacterQueryState = {
  ownerUid: string | null;
  characterId: string | null;
  character: CcfoliaCharacterDocument | null;
  exists: boolean | null;
  loading: boolean;
  error: Error | null;
};

const initialCharacterQueryState: CcfoliaCharacterQueryState = {
  ownerUid: null,
  characterId: null,
  character: null,
  exists: null,
  loading: false,
  error: null,
};

export const createCcfoliaCharacterQueryAtom = (authUserAtom: AuthUserAtom, characterIdAtom: Atom<string | null>) => {
  const queryStateAtom = atom<CcfoliaCharacterQueryState>(initialCharacterQueryState);

  const queryStateWithSubscriptionAtom = withAtomEffect(queryStateAtom, (get, set) => {
    const uid = get(authUserAtom)?.uid;
    const characterId = get(characterIdAtom);
    if (!uid || !characterId) {
      set(queryStateAtom, initialCharacterQueryState);
      return;
    }

    set(queryStateAtom, {
      ...initialCharacterQueryState,
      ownerUid: uid,
      characterId,
      loading: true,
    });

    const fail = (error: unknown) => {
      const loadError = asError(error, 'Failed to load CCFOLIA character');
      captureClientException(loadError);
      set(queryStateAtom, {
        ownerUid: uid,
        characterId,
        character: null,
        exists: null,
        loading: false,
        error: loadError,
      });
    };

    const unsubscribe = subscribeAfterLoad(
      import('./queries'),
      ({ watchCharacter }) =>
        watchCharacter(
          uid,
          characterId,
          (character) => {
            set(queryStateAtom, {
              ownerUid: uid,
              characterId,
              character,
              exists: character !== null,
              loading: false,
              error: null,
            });
          },
          fail,
        ),
      fail,
    );

    return () => {
      set(queryStateAtom, initialCharacterQueryState);
      unsubscribe();
    };
  });

  return atom((get): CcfoliaCharacterQueryState => {
    const uid = get(authUserAtom)?.uid ?? null;
    const characterId = get(characterIdAtom);
    const state = get(queryStateWithSubscriptionAtom);
    if (state.ownerUid === uid && state.characterId === characterId) return state;
    return { ...initialCharacterQueryState, ownerUid: uid, characterId, loading: Boolean(uid && characterId) };
  });
};
