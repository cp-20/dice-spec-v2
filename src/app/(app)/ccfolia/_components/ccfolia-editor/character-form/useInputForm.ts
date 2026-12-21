import { valibotResolver } from '@hookform/resolvers/valibot';
import { useMemo } from 'react';
import { type DeepPartial, useForm, useWatch } from 'react-hook-form';

import {
  ccfoliaEditorCharacterSchema,
  createDefaultCcfoliaEditorCharacter,
  type CcfoliaEditorCharacter,
  stringifyCcfoliaClipboardCharacter,
} from '@/features/ccfolia/model';

// 行を作り直すと表示用のkeyだけが変わる。コピー用JSONでは空欄と0が同じになるため、編集値で比較する。
const editableContent = (values: DeepPartial<CcfoliaEditorCharacter> | undefined) =>
  JSON.stringify(values, (key, value: unknown) => (key === 'key' ? undefined : value));

export const useInputForm = () => {
  const defaultValues = useMemo(() => createDefaultCcfoliaEditorCharacter(), []);
  const form = useForm<CcfoliaEditorCharacter>({
    resolver: valibotResolver(ccfoliaEditorCharacterSchema),
    defaultValues,
  });
  useWatch({ control: form.control });
  const values = form.getValues();
  const formResult = stringifyCcfoliaClipboardCharacter(values);
  const baseline = form.formState.defaultValues;
  const original = useMemo(() => editableContent(baseline), [baseline]);
  const isDirty = form.formState.isDirty && editableContent(values) !== original;

  return { form, formResult, characterName: values.name, isDirty };
};
