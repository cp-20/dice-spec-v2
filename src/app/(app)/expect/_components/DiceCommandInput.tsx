'use client';

import type { FC } from 'react';

import { MAX_OUTCOMES, MAX_PAIRS } from '@/features/dice-expectation/expecter';
import { Button } from '@/shared/components/ui/button';
import { Checkbox } from '@/shared/components/ui/checkbox';
import { Input } from '@/shared/components/ui/input';

import { useDiceCommandInput } from './hooks/useDiceExpecter';

const errorMessages = {
  outcomes: `途中の計算も含め、出目が${MAX_OUTCOMES.toLocaleString('ja-JP')}通り以内になるようにしてください。`,
  work: `計算量の上限を超えました。ダイスの個数や面数を減らすか、式全体の組み合わせを${MAX_PAIRS.toLocaleString('ja-JP', { notation: 'compact' })}組以内にしてください。`,
  invalid: '計算に失敗しました。計算式を確認してください。',
};

export const DiceCommandInput: FC = () => {
  const { command, setCommand, autoRecalculation, setAutoRecalculation, calculate, result } = useDiceCommandInput();
  const failed = result && !result.success;
  return (
    <div className="space-y-4">
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          calculate();
        }}
      >
        <Input
          id="dice-command"
          aria-label="計算式"
          aria-invalid={!!failed}
          aria-describedby={failed ? 'dice-command-error' : undefined}
          className="flex-1"
          placeholder="計算式を入力してください"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={command}
          onChange={(e) => setCommand(e.target.value)}
        />
        <Button type="submit" className="font-bold">
          計算
        </Button>
      </form>
      {failed && (
        <p id="dice-command-error" role="alert" className="text-sm text-red-600">
          {errorMessages[result.limit ?? 'invalid']}
        </p>
      )}
      <div className="items-top flex space-x-2">
        <Checkbox
          id="autoRecalculation"
          checked={autoRecalculation}
          onCheckedChange={(checked) => setAutoRecalculation(checked === true)}
        />
        <label
          htmlFor="autoRecalculation"
          className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
        >
          変更時に自動で再計算
        </label>
      </div>
    </div>
  );
};
