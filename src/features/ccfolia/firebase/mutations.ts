import { atom, type Getter } from 'jotai';

import type { CcfoliaCharacterData } from '@/features/ccfolia/model';
import { authUserAtom } from '@/shared/lib/firebase/useFirebaseAuth';

import type { CharacterVersion, UpdateCcfoliaCharacter } from './writes';

// 操作を受け付けた時点の保存先を使う。読み込み中に画面やアカウントが切り替わっても変更しない。
const requireUid = (get: Getter) => {
  const user = get(authUserAtom);
  if (!user) throw new Error('Sign-in is required to change a CCFOLIA character');
  return user.uid;
};

export const createCcfoliaCharacterAtom = atom(null, async (get, _set, data: CcfoliaCharacterData) => {
  const uid = requireUid(get);
  const { createCcfoliaCharacter } = await import('./writes');
  return createCcfoliaCharacter(uid, data);
});

export const updateCcfoliaCharacterAtom = atom(null, async (get, _set, input: UpdateCcfoliaCharacter) => {
  const uid = requireUid(get);
  const { updateCcfoliaCharacter } = await import('./writes');
  return updateCcfoliaCharacter(uid, input);
});

export const deleteCcfoliaCharacterAtom = atom(null, async (get, _set, input: CharacterVersion) => {
  const uid = requireUid(get);
  const { deleteCcfoliaCharacter } = await import('./writes');
  return deleteCcfoliaCharacter(uid, input);
});
