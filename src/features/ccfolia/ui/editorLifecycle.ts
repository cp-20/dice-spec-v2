import { atom, type Setter } from 'jotai';
import { withAtomEffect } from 'jotai-effect';

import { authUserLoadingAtom } from '@/shared/lib/firebase/useFirebaseAuth';

import {
  editorContentVersionAtom,
  editorSessionAtom,
  formPortAtom,
  formSnapshotAtom,
} from './character-form/editorForm';
import { savingOperationsAtom, saveFeedbackAtom } from './character-save/saveOperation';
import { navigationAtom } from './navigation/navigationGuard';
import {
  deletedCharacterFeedbackAtom,
  hiddenCharacterIdsAtom,
  remoteConflictAtom,
  resetEditorToNew,
  selectionAtom,
} from './saved-characters/savedCharacters';

const previousUidStateAtom = atom<string | null | undefined>(undefined);

const clearAccountState = (set: Setter) => {
  set(hiddenCharacterIdsAtom, new Set());
  set(savingOperationsAtom, new Map());
  set(saveFeedbackAtom, null);
  set(deletedCharacterFeedbackAtom, null);
};

const authSessionAtom = withAtomEffect(previousUidStateAtom, (get, set) => {
  const { uid, form } = get(editorSessionAtom);
  if (!form || get(authUserLoadingAtom)) return;
  const previousUid = get(previousUidStateAtom);
  set(previousUidStateAtom, uid);
  if (previousUid == null || previousUid === uid) return;
  resetEditorToNew(set, form);
  clearAccountState(set);
});

const editorLifecycleAtom = atom((get) => {
  get(authSessionAtom);
  get(navigationAtom);
});

export const ccfoliaEditorAtom = withAtomEffect(editorLifecycleAtom, (_get, set) => {
  return () => {
    set(selectionAtom, { characterId: null, revision: null });
    set(remoteConflictAtom, null);
    set(formPortAtom, null);
    set(formSnapshotAtom, { characterName: '', isDirty: false });
    set(editorContentVersionAtom, 0);
    set(previousUidStateAtom, undefined);
    clearAccountState(set);
  };
});
