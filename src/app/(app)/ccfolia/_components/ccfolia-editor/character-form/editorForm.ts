import { atom } from 'jotai';

import type { CcfoliaEditorCharacter } from '@/features/ccfolia/model';
import { authUserAtom } from '@/shared/lib/firebase/useFirebaseAuth';

export const CCFOLIA_EDITOR_FORM_ID = 'ccfolia-editor-form';

export type EditorFormPort = {
  getValues: () => CcfoliaEditorCharacter;
  reset: (values: CcfoliaEditorCharacter, options?: { keepDefaultValues?: boolean; keepValues?: boolean }) => void;
  submit: (onValid: (editor: CcfoliaEditorCharacter) => void | Promise<void>, onInvalid: () => void) => void;
};

export const formPortAtom = atom<EditorFormPort | null>(null);
export const editorSessionAtom = atom((get) => ({
  form: get(formPortAtom),
  uid: get(authUserAtom)?.uid ?? null,
}));
export const formSnapshotAtom = atom({ characterName: '', isDirty: false });
export const editorContentVersionAtom = atom(0);

export const syncEditorFormAtom = atom(
  null,
  (_get, set, { port, characterName, isDirty }: { port: EditorFormPort; characterName: string; isDirty: boolean }) => {
    set(formPortAtom, port);
    set(formSnapshotAtom, (current) => {
      if (current.characterName === characterName && current.isDirty === isDirty) return current;
      return { characterName, isDirty };
    });
  },
);
