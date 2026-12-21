'use client';

import { useAtomValue, useSetAtom } from 'jotai';
import { type FC, useLayoutEffect, useMemo } from 'react';

import { reportInvalidEditor, saveCharacterAtom } from '../character-save/characterSave';
import { saveFeedbackAtom } from '../character-save/saveOperation';
import { selectionAtom } from '../saved-characters/savedCharacters';
import { CCFOLIA_EDITOR_FORM_ID, editorContentVersionAtom, syncEditorFormAtom } from './editorForm';
import { InputForm } from './InputForm';
import { ResultView } from './ResultView';
import { useInputForm } from './useInputForm';

export const CcfoliaEditorForm: FC = () => {
  const { form, formResult, characterName, isDirty } = useInputForm();
  const selectedCharacterId = useAtomValue(selectionAtom).characterId;
  const advanceEditorContentVersion = useSetAtom(editorContentVersionAtom);
  const setSaveFeedback = useSetAtom(saveFeedbackAtom);
  const syncForm = useSetAtom(syncEditorFormAtom);
  const saveCharacter = useSetAtom(saveCharacterAtom);

  const formPort = useMemo(
    () => ({
      getValues: () => form.getValues(),
      reset: (...args: Parameters<typeof form.reset>) => {
        setSaveFeedback(null);
        advanceEditorContentVersion((current) => current + 1);
        form.reset(...args);
      },
      submit: (
        onValid: Parameters<typeof form.handleSubmit>[0],
        onInvalid: NonNullable<Parameters<typeof form.handleSubmit>[1]>,
      ) => {
        void form.handleSubmit(onValid, onInvalid)();
      },
    }),
    [advanceEditorContentVersion, form, setSaveFeedback],
  );

  // 保存直後の描画に変更前のisDirtyを残すと、上書きボタンと離脱確認が一瞬だけ有効になる。
  // oxlint-disable-next-line dice/no-effect -- React Hook Formの変更を描画前に離脱確認と保存ボタンへ反映する。
  useLayoutEffect(() => {
    if (isDirty) setSaveFeedback(null);
    syncForm({ port: formPort, characterName, isDirty });
  }, [characterName, isDirty, formPort, setSaveFeedback, syncForm]);

  return (
    <>
      <InputForm
        form={form}
        formId={CCFOLIA_EDITOR_FORM_ID}
        onSubmit={(editor) =>
          saveCharacter({
            editor,
            intent: selectedCharacterId ? 'overwrite' : 'create',
          })
        }
        onInvalid={reportInvalidEditor}
      />
      <ResultView formResult={formResult} />
    </>
  );
};
