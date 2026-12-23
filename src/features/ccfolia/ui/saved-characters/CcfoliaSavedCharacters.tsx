'use client';

import { useAtomValue } from 'jotai';
import type { FC } from 'react';

import { accountAtom } from '@/features/account/accountStore';
import { GoogleSignIn } from '@/shared/components/elements/GoogleSignIn';

import { CharacterGridSkeleton } from './CcfoliaSavedCharacterGrid';
import { CcfoliaSavedCharactersContent } from './CcfoliaSavedCharactersContent';

const HEADING_ID = 'saved-characters-heading';

export const CcfoliaSavedCharacters: FC = () => {
  const { status } = useAtomValue(accountAtom);

  return (
    <section className="@container space-y-4" aria-labelledby={HEADING_ID}>
      <h2 id={HEADING_ID} className="text-base font-semibold">
        保存済みキャラクターを選択して入力
      </h2>
      {status === 'loading' ? (
        <CharacterGridSkeleton />
      ) : status === 'signedOut' ? (
        <div className="flex flex-col items-center justify-center gap-4 py-6">
          <p className="text-center text-sm text-muted-foreground">
            Googleでログインすると、キャラクターをアカウントに保存できます。
          </p>
          <div className="flex flex-col items-center gap-2">
            <GoogleSignIn />
          </div>
        </div>
      ) : (
        <CcfoliaSavedCharactersContent />
      )}
    </section>
  );
};
