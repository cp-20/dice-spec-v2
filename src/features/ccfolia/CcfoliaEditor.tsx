'use client';

import { useAtomValue } from 'jotai';
import type { FC } from 'react';

import { CcfoliaEditorAnnouncements } from './ui/CcfoliaEditorAnnouncements';
import { CcfoliaEditorForm } from './ui/character-form/CcfoliaEditorForm';
import { CcfoliaSaveActions } from './ui/character-save/CcfoliaSaveActions';
import { LoadClipboardButton } from './ui/clipboard/LoadClipboardButton';
import { ccfoliaEditorAtom } from './ui/editorLifecycle';
import { CcfoliaSavedCharacters } from './ui/saved-characters/CcfoliaSavedCharacters';

const CcfoliaEditorEffects: FC = () => {
  useAtomValue(ccfoliaEditorAtom);
  return null;
};

export const CcfoliaEditor: FC = () => (
  <>
    <CcfoliaEditorEffects />
    <div className="space-y-12">
      <CcfoliaSavedCharacters />
      <div className="space-y-3">
        <div className="flex items-center gap-3 text-xs font-medium text-muted-foreground">
          <span aria-hidden="true" className="h-px flex-1 bg-border" />
          <span>または</span>
          <span aria-hidden="true" className="h-px flex-1 bg-border" />
        </div>
        <LoadClipboardButton />
      </div>
      <CcfoliaEditorForm />
      <CcfoliaSaveActions />
      <CcfoliaEditorAnnouncements />
    </div>
  </>
);
