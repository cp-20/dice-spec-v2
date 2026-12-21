import { atom, type ExtractAtomValue } from 'jotai';
import { ValiError } from 'valibot';

import { parseCcfoliaClipboardCharacter } from '@/features/ccfolia/model';
import { toast } from '@/shared/components/ui/use-toast';
import { sendGoogleAnalyticsEvent } from '@/shared/lib/googleAnalytics';
import { captureClientException } from '@/shared/lib/sentryClient';

import { editorSessionAtom } from '../character-form/editorForm';
import {
  confirmDiscardChanges,
  remoteConflictAtom,
  resetEditorAsUnsavedNew,
  selectionAtom,
} from '../saved-characters/savedCharacters';

export const readClipboardCharacter = async (session: ExtractAtomValue<typeof editorSessionAtom>) => {
  try {
    return { session, character: parseCcfoliaClipboardCharacter(await navigator.clipboard.readText()) };
  } catch (error) {
    return { session, error };
  }
};

export const applyClipboardCharacterAtom = atom(
  null,
  (get, set, result: Awaited<ReturnType<typeof readClipboardCharacter>>) => {
    const { session } = result;
    if (!session.form || session !== get(editorSessionAtom)) return false;
    if (result.character) {
      if (!confirmDiscardChanges(get)) return false;
      set(selectionAtom, { characterId: null, revision: null });
      set(remoteConflictAtom, null);
      resetEditorAsUnsavedNew(session.form, result.character);
      sendGoogleAnalyticsEvent('load_ccfolia_character');
      return true;
    }

    const loadError = result.error;
    console.error('CCFOLIA_CLIPBOARD_LOAD_FAILED');
    if (loadError instanceof SyntaxError || loadError instanceof ValiError) {
      sendGoogleAnalyticsEvent('load_ccfolia_character_error', { reason: 'invalid_clipboard' });
    } else {
      captureClientException(loadError);
    }
    toast({
      title: 'クリップボードから読み込みに失敗しました',
      description: '形式が正しくないか、クリップボードからの読み込みが許可されていません',
      variant: 'destructive',
    });
    return false;
  },
);

export const loadClipboardCharacterAtom = atom(null, async (get, set) => {
  const session = get(editorSessionAtom);
  if (!session.form) return false;
  return set(applyClipboardCharacterAtom, await readClipboardCharacter(session));
});
