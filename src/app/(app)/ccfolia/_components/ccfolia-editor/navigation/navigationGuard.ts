import type { Getter } from 'jotai';
import { atomEffect } from 'jotai-effect';

import { BEFORE_SIGN_OUT_EVENT } from '@/shared/lib/firebase/signOut';
import { isInternalPageClick } from '@/shared/lib/navigation';

import { confirmDiscardChanges, hasUnsavedChangesAtom } from '../saved-characters/savedCharacters';

export const guardHistoryNavigation = (get: Getter) => (event: NavigateEvent) => {
  // iframe 内や連続した履歴移動など、取り消せない場合は確認も退避もしない。
  if (event.navigationType !== 'traverse' || !event.cancelable || event.defaultPrevented || event.hashChange) return;
  if (!confirmDiscardChanges(get)) event.preventDefault();
};

export const navigationAtom = atomEffect((get) => {
  if (!get(hasUnsavedChangesAtom)) return;

  const handleBeforeUnload = (event: BeforeUnloadEvent) => {
    event.preventDefault();
    event.returnValue = '';
  };
  const handleBeforeSignOut = (event: Event) => {
    if (!confirmDiscardChanges(get.peek)) event.preventDefault();
  };
  const handleHistoryNavigation = guardHistoryNavigation(get.peek);
  const handleLinkNavigation = (event: MouseEvent) => {
    const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href]');
    if (!link || !isInternalPageClick(event, link)) return;
    if (!confirmDiscardChanges(get.peek)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  };

  window.addEventListener('beforeunload', handleBeforeUnload);
  window.addEventListener(BEFORE_SIGN_OUT_EVENT, handleBeforeSignOut);
  window.navigation?.addEventListener('navigate', handleHistoryNavigation);
  document.addEventListener('click', handleLinkNavigation, true);
  return () => {
    window.removeEventListener('beforeunload', handleBeforeUnload);
    window.removeEventListener(BEFORE_SIGN_OUT_EVENT, handleBeforeSignOut);
    window.navigation?.removeEventListener('navigate', handleHistoryNavigation);
    document.removeEventListener('click', handleLinkNavigation, true);
  };
});
