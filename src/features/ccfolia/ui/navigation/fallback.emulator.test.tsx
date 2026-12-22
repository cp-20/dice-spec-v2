import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createStore, Provider } from 'jotai';

import { CcfoliaEditor } from '@/features/ccfolia/CcfoliaEditor';
import { authUserAtom } from '@/shared/lib/firebase/useFirebaseAuth';
import { setupFirebaseIntegration } from '@/test/firebase';

import { hasUnsavedChangesAtom, selectionAtom } from '../saved-characters/savedCharacters';

const firebase = setupFirebaseIntegration();

test('Navigation APIに対応しないブラウザでは、破棄した下書きが同じアカウントの次の編集に戻らない', async () => {
  expect(window.navigation).toBeUndefined();
  await firebase.seedUser();
  const store = createStore();
  const unsubscribe = store.sub(authUserAtom, () => undefined);
  const field = () => screen.getByRole<HTMLInputElement>('textbox', { name: '名前' });
  const mount = () =>
    render(
      <Provider store={store}>
        <CcfoliaEditor />
      </Provider>,
    );
  try {
    await waitFor(() => expect(store.get(authUserAtom)?.uid).toBe(firebase.uid()));
    const view = mount();
    fireEvent.change(field(), { target: { value: '離脱前の変更' } });
    expect(store.get(hasUnsavedChangesAtom)).toBe(true);
    view.unmount();
    mount();
    expect(field().value).toBe('');
    expect(store.get(selectionAtom)).toEqual({ characterId: null, revision: null });
    expect(store.get(hasUnsavedChangesAtom)).toBe(false);
  } finally {
    unsubscribe();
  }
});
