'use client';

import type { FC } from 'react';
import type { FieldErrors, UseFormReturn } from 'react-hook-form';

import {
  type CcfoliaEditorCharacter,
  MAX_CCFOLIA_CHARACTER_COMMANDS_LENGTH,
  MAX_CCFOLIA_CHARACTER_EXTERNAL_URL_LENGTH,
  MAX_CCFOLIA_CHARACTER_MEMO_LENGTH,
  MAX_CCFOLIA_CHARACTER_NAME_LENGTH,
} from '@/features/ccfolia/model';
import { FormField } from '@/shared/components/ui/form';
import { Input } from '@/shared/components/ui/input';
import { Textarea } from '@/shared/components/ui/textarea';

import { ColorInput } from './ColorInput';
import { readNumber } from './inputValues';
import { ParameterInput } from './ParameterInput';
import { StatusInput } from './StatusInput';

type InputFormProps = {
  form: UseFormReturn<CcfoliaEditorCharacter>;
  onSubmit: (value: CcfoliaEditorCharacter) => void | Promise<void>;
  onInvalid: (errors: FieldErrors<CcfoliaEditorCharacter>) => void;
  formId: string;
};

export const InputForm: FC<InputFormProps> = ({ form, onSubmit, onInvalid, formId }) => {
  const fieldProps = { control: form.control, errorMessage: '入力内容を確認してください。' };
  return (
    <form id={formId} aria-label="キャラクター編集フォーム" onSubmit={form.handleSubmit(onSubmit, onInvalid)}>
      <div className="space-y-8">
        <FormField
          {...fieldProps}
          name="name"
          label="名前"
          render={(field) => (
            <Input
              ref={field.ref}
              maxLength={MAX_CCFOLIA_CHARACTER_NAME_LENGTH}
              placeholder="キャラクター名"
              autoComplete="off"
              value={field.value}
              onChange={field.onChange}
            />
          )}
        />
        <FormField
          {...fieldProps}
          name="memo"
          label="メモ"
          render={(field) => (
            <Textarea
              ref={field.ref}
              maxLength={MAX_CCFOLIA_CHARACTER_MEMO_LENGTH}
              placeholder="メモ"
              value={field.value}
              onChange={field.onChange}
            />
          )}
        />
        <FormField
          {...fieldProps}
          name="initiative"
          label="イニシアティブ"
          description="キャラの行動力を示す値です。キャラの表示順序に影響します。"
          render={(field) => (
            <Input
              ref={field.ref}
              type="number"
              step="any"
              placeholder="イニシアティブ"
              value={field.value ?? ''}
              onChange={(event) => field.onChange(readNumber(event.currentTarget))}
            />
          )}
        />
        <FormField
          {...fieldProps}
          name="externalUrl"
          label="参照URL"
          description="キャラの参照先のURLです。通常はキャラシのURLが入ります。"
          render={(field) => (
            <Input
              ref={field.ref}
              maxLength={MAX_CCFOLIA_CHARACTER_EXTERNAL_URL_LENGTH}
              placeholder="https://example.com/some_character"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={field.value}
              onChange={field.onChange}
            />
          )}
        />
        <FormField
          {...fieldProps}
          name="status"
          label="ステータス"
          description={
            'HPやMPなど、キャラに連動して変動するステータスを設定します。{ラベル名} のように発言するとチャットから現在値を参照することができます。'
          }
          descriptionPosition="before"
          render={(field) => <StatusInput ref={field.ref} value={field.value} onChange={field.onChange} />}
        />
        <FormField
          {...fieldProps}
          name="params"
          label="パラメータ"
          description={
            'キャラの能力値など、めったに変動しないパラメータを設定します。{ラベル名} のように発言するとチャットから値を参照することができます。'
          }
          descriptionPosition="before"
          render={(field) => <ParameterInput ref={field.ref} value={field.value} onChange={field.onChange} />}
        />
        <FormField
          {...fieldProps}
          name="color"
          label="チャットカラー"
          errorMessage="# に続けて0〜9・A〜Fの6文字を入力してください。"
          render={(field) => <ColorInput ref={field.ref} value={field.value} onChange={field.onChange} />}
        />
        <FormField
          {...fieldProps}
          name="commands"
          label="チャットパレット"
          description={
            'キャラを選択したときにチャットから素早く入力できるコマンドです。{攻撃力} のようにすることでステータス・パラメータの値を参照できます。'
          }
          render={(field) => (
            <Textarea
              ref={field.ref}
              maxLength={MAX_CCFOLIA_CHARACTER_COMMANDS_LENGTH}
              placeholder={'CC<=70 【目星】'}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={field.value}
              onChange={field.onChange}
            />
          )}
        />
      </div>
    </form>
  );
};
