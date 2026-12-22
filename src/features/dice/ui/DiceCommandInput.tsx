'use client';

import { useAtom, useAtomValue } from 'jotai';
import { type FC, type FormEventHandler, use, useState } from 'react';

import { CommandDraftContext } from '@/features/dice/DiceRollModeTabs';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';

import type { DiceRollControls } from './hooks/useDiceRoll';
import { gameSystemAtom } from './hooks/useGameSystem';

export const DiceCommandInput: FC<DiceRollControls> = ({ diceRoll }) => {
  const selection = useAtomValue(gameSystemAtom);
  const { engine } = selection;
  const [command, setCommand] = useAtom(use(CommandDraftContext)!);
  const [failure, setFailure] = useState<{ selection: typeof selection; message: string }>();
  const empty = !command.trim();
  const invalid = !!engine && !empty && !engine.COMMAND_PATTERN.test(command);
  const disabled = !engine || empty || invalid;
  const error = invalid ? 'コマンドの形式が不正です' : failure?.selection === selection ? failure.message : undefined;

  const handleSubmit: FormEventHandler<HTMLFormElement> = (event) => {
    event.preventDefault();
    if (disabled) return;
    const outcome = diceRoll(command);
    if (!outcome.result) {
      setFailure({ selection, message: outcome.error });
      return;
    }
    setFailure(undefined);
    setCommand('');
  };

  return (
    <form className="space-y-2" onSubmit={handleSubmit}>
      <div className="flex flex-wrap gap-4">
        <Input
          aria-label="ダイスコマンド"
          aria-invalid={!!error}
          aria-describedby={error ? 'command-error' : undefined}
          placeholder="コマンドを入力してください"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className="min-w-24 flex-1"
          value={command}
          onChange={(event) => {
            setFailure(undefined);
            setCommand(event.target.value);
          }}
        />
        <Button type="submit" className="font-bold" disabled={disabled}>
          ダイスを振る
        </Button>
      </div>
      {error && (
        <p role="alert" id="command-error" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </form>
  );
};
