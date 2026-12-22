'use client';

import { useAtomValue } from 'jotai';
import type { FC } from 'react';

import { saveFeedbackAtom } from './character-save/saveOperation';
import { deletedCharacterFeedbackAtom } from './saved-characters/savedCharacters';

export const CcfoliaEditorAnnouncements: FC = () => {
  const saved = useAtomValue(saveFeedbackAtom);
  const deletedCharacterFeedback = useAtomValue(deletedCharacterFeedbackAtom);

  return (
    <>
      <output className="sr-only" aria-live="polite">
        {saved && <span>保存しました</span>}
      </output>
      <output className="sr-only" aria-live="polite">
        {deletedCharacterFeedback ? (
          <span key={deletedCharacterFeedback.invocation}>{`${deletedCharacterFeedback.value}を削除しました`}</span>
        ) : (
          ''
        )}
      </output>
    </>
  );
};
