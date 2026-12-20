import { act, renderHook, waitFor } from '@testing-library/react';
import { Provider } from 'jotai';

import { setupFirebaseIntegration } from '@/test/firebase';

import { getFirebaseAuth } from './auth';
import { BEFORE_SIGN_OUT_EVENT } from './signOut';
import { useFirebaseAuth } from './useFirebaseAuth';

const firebase = setupFirebaseIntegration();

test('破棄確認の中止時だけ認証を保ち、ログアウト完了時にだけイベントを送る', async () => {
  const { result } = renderHook(useFirebaseAuth, { wrapper: Provider });
  await waitFor(() => expect(result.current.loading).toBe(false));
  const uid = firebase.uid();
  expect(result.current.authUser?.uid).toBe(uid);
  window.dataLayer = [];
  window.addEventListener(BEFORE_SIGN_OUT_EVENT, (event) => event.preventDefault(), { once: true });
  await act(async () => result.current.signOut());
  expect(getFirebaseAuth().currentUser?.uid).toBe(uid);
  expect(result.current.authUser?.uid).toBe(uid);
  expect(window.dataLayer).toEqual([]);

  await act(async () => result.current.signOut());
  await waitFor(() => expect(result.current.authUser).toBeNull());
  expect(getFirebaseAuth().currentUser).toBeNull();
  expect(Array.from(window.dataLayer[0] as IArguments)).toEqual(['event', 'logout', {}]);
});
