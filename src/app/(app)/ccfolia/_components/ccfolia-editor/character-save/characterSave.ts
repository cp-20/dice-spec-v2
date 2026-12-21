import { atom, type Getter } from 'jotai';

import { meLoadingAtom } from '@/features/account/firebase/accountStore';
import {
  CcfoliaCharacterConflictError,
  CcfoliaCharacterLimitError,
  CcfoliaCharacterNotFoundError,
} from '@/features/ccfolia/firebase/errors';
import { createCcfoliaCharacterAtom, updateCcfoliaCharacterAtom } from '@/features/ccfolia/firebase/mutations';
import {
  type CcfoliaEditorCharacter,
  CcfoliaCharacterTooLargeError,
  toCcfoliaCharacterData,
} from '@/features/ccfolia/model';
import { toast } from '@/shared/components/ui/use-toast';
import { sendGoogleAnalyticsEvent } from '@/shared/lib/googleAnalytics';
import { captureClientException } from '@/shared/lib/sentryClient';

import {
  editorContentVersionAtom,
  editorSessionAtom,
  formPortAtom,
  formSnapshotAtom,
} from '../character-form/editorForm';
import {
  hasUnsavedChangesAtom,
  hideCharacter,
  remoteConflictAtom,
  canCreateSavedCharacterAtom,
  selectionAtom,
} from '../saved-characters/savedCharacters';
import {
  type SaveIntent,
  type SaveOperation,
  saveOperationKey,
  savingOperationsAtom,
  saveFeedbackAtom,
} from './saveOperation';

export type { SaveIntent } from './saveOperation';

const editorValuesMatch = (left: CcfoliaEditorCharacter, right: CcfoliaEditorCharacter) =>
  JSON.stringify(left) === JSON.stringify(right);

export const reportInvalidEditor = () => {
  toast({
    title: '入力内容を保存できません',
    description: 'カラーコードなど、入力形式が正しいか確認してください。',
    variant: 'destructive',
  });
};

const canSubmitCharacter = (get: Getter) => {
  const { uid } = get(editorSessionAtom);
  const form = get(formSnapshotAtom);
  const accountLoading = get(meLoadingAtom);
  return uid !== null && !accountLoading && form.characterName.trim() !== '';
};

export const canCreateCharacterFromEditorAtom = atom(
  (get) => canSubmitCharacter(get) && get(canCreateSavedCharacterAtom),
);

export const overwriteTargetAtom = atom((get) => {
  const selection = get(selectionAtom);
  return selection.characterId !== null &&
    canSubmitCharacter(get) &&
    get(hasUnsavedChangesAtom) &&
    !get(remoteConflictAtom)
    ? selection
    : null;
});

export const saveCharacterAtom = atom(
  null,
  async (get, set, { editor, intent }: { editor: CcfoliaEditorCharacter; intent: SaveIntent }) => {
    const session = get(editorSessionAtom);
    const { form } = session;
    const target = intent === 'overwrite' ? get(overwriteTargetAtom) : null;
    if (!form || (intent === 'overwrite' ? !target : !get(canCreateCharacterFromEditorAtom))) return;

    const selection = get(selectionAtom);
    const editorContentVersion = get(editorContentVersionAtom);
    const operation: SaveOperation = { intent, characterId: selection.characterId, editorContentVersion };
    const operationKey = saveOperationKey(operation);
    if (get(savingOperationsAtom).has(operationKey)) return;
    set(savingOperationsAtom, (current) => new Map(current).set(operationKey, operation));
    set(saveFeedbackAtom, null);

    const operationIsCurrent = () => get(editorSessionAtom) === session;
    const operationStillOwnsEditor = () => {
      const currentSelection = get(selectionAtom);
      return (
        operationIsCurrent() &&
        get(editorContentVersionAtom) === editorContentVersion &&
        currentSelection.characterId === selection.characterId &&
        currentSelection.revision === selection.revision
      );
    };

    try {
      const submittedEditor = structuredClone(editor);
      const data = toCcfoliaCharacterData(submittedEditor);
      let characterId: string;
      let revision: number;
      if (target) {
        characterId = target.characterId;
        revision = await set(updateCcfoliaCharacterAtom, {
          characterId,
          expectedRevision: target.revision,
          data,
        });
      } else {
        characterId = await set(createCcfoliaCharacterAtom, data);
        revision = 1;
      }

      if (!operationIsCurrent()) return;
      sendGoogleAnalyticsEvent('save_ccfolia_character', { action: intent });
      if (operationStillOwnsEditor()) {
        set(selectionAtom, { characterId, revision });
        set(remoteConflictAtom, null);
        // 保存時に正規化した欄だけ戻し、行の識別子とフォーカスを保つ。
        const savedBaseline = { ...submittedEditor, name: data.name, externalUrl: data.externalUrl };
        const unchanged = editorValuesMatch(form.getValues(), submittedEditor);
        form.reset(savedBaseline, unchanged ? undefined : { keepValues: true });
        if (unchanged) set(saveFeedbackAtom, intent);
      }
    } catch (saveError) {
      if (!operationIsCurrent()) return;
      if (saveError instanceof CcfoliaCharacterConflictError || saveError instanceof CcfoliaCharacterNotFoundError) {
        sendGoogleAnalyticsEvent('save_ccfolia_character_error', { action: intent, reason: 'conflict' });
        // 追加ページは購読していないため、削除済みと分かった時点で一覧から外す。
        const deleted = saveError instanceof CcfoliaCharacterNotFoundError;
        if (deleted && target) hideCharacter(set, target.characterId);
        if (operationStillOwnsEditor()) {
          set(remoteConflictAtom, deleted ? 'deleted' : 'updated');
          toast({
            title: '別の場所で変更されています',
            description: '最新の状態を確認するか、現在の編集内容を新規キャラクターとして保存してください。',
            variant: 'destructive',
          });
        }
      } else if (saveError instanceof CcfoliaCharacterLimitError) {
        sendGoogleAnalyticsEvent('save_ccfolia_character_error', { action: intent, reason: 'limit' });
        toast({
          title: '保存件数の上限に達しました',
          description: '別のタブで保存上限に達しました。既存データを削除するか、PROプランをご利用ください。',
          variant: 'destructive',
        });
      } else if (saveError instanceof CcfoliaCharacterTooLargeError) {
        sendGoogleAnalyticsEvent('save_ccfolia_character_error', { action: intent, reason: 'too_large' });
        toast({
          title: 'データ量が大きすぎます',
          description: 'メモ、パラメータ、チャットパレットを短くしてから再度保存してください。',
          variant: 'destructive',
        });
      } else {
        console.error('Failed to save CCFOLIA character', saveError);
        captureClientException(saveError);
        toast({
          title: 'キャラクターを保存できませんでした',
          description: '時間をおいてもう一度お試しください。',
          variant: 'destructive',
        });
      }
    } finally {
      set(savingOperationsAtom, (current) => {
        if (current.get(operationKey) !== operation) return current;
        const next = new Map(current);
        next.delete(operationKey);
        return next;
      });
    }
  },
);

export const createFromCurrentEditorAtom = atom(null, (get, set) => {
  const form = get(formPortAtom);
  if (!form) return;
  form.submit((editor) => set(saveCharacterAtom, { editor, intent: 'create' }), reportInvalidEditor);
});
