'use client';

import { useAtom, useAtomValue } from 'jotai';
import { type FC, type FormEventHandler, useState } from 'react';

import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';

import { commandDraftAtom } from './hooks/diceLogs';
import type { DiceRollControls } from './hooks/useDiceRoll';
import { gameSystemAtom } from './hooks/useGameSystem';

export const DiceCommandInput: FC<DiceRollControls> = ({ diceRoll, disabled }) => {
  const { engine, system } = useAtomValue(gameSystemAtom);
  const [command, setCommand] = useAtom(commandDraftAtom);
  const [failure, setFailure] = useState<{ system: string; message: string } | null>(null);
  if (failure && failure.system !== system) setFailure(null);
  const empty = !command.trim();
  const invalid = engine && !empty && !engine.COMMAND_PATTERN.test(command);
  const error = invalid ? 'コマンドの形式が不正です' : failure?.message;

  const handleSubmit: FormEventHandler<HTMLFormElement> = (event) => {
    event.preventDefault();
    if (disabled || empty || invalid) return;
    const outcome = diceRoll(command);
    if (!outcome.result) {
      setFailure({ system, message: outcome.error });
      return;
    }
    setFailure(null);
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
          className="min-w-24 flex-1"
          value={command}
          onChange={(event) => {
            setFailure(null);
            setCommand(event.target.value);
          }}
        />
        <Button type="submit" className="font-bold" disabled={disabled || empty || !!invalid}>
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
