import { act, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'jotai';
import { commands } from 'vitest/browser';

import { Toaster } from '@/shared/components/ui/toaster';
import { getFirebaseAuth } from '@/shared/lib/firebase/auth';
import { setupFirebaseIntegration } from '@/test/firebase';

import { GoogleSignIn } from './GoogleSignIn';

setupFirebaseIntegration();
const events = () => window.dataLayer.map((event) => Array.from(event as ArrayLike<unknown>));

test('Googleのスクリプトの取得に失敗しても認証画面を閉じても再試行でき、認証後のアカウントと通知は1件だけになる', async () => {
  const auth = getFirebaseAuth();
  await auth.signOut();
  await commands.restrictAuthNetwork(false);
  window.dataLayer = [];
  render(
    <Provider>
      <GoogleSignIn />
      <Toaster />
    </Provider>,
  );
  const login = screen.getByRole<HTMLButtonElement>('button', { name: 'Google でログイン' });
  await waitFor(() => expect(login.disabled).toBe(false));
  expect(screen.getByRole<HTMLAnchorElement>('link', { name: '利用規約' }).pathname).toBe('/terms');
  expect(screen.getByRole<HTMLAnchorElement>('link', { name: 'プライバシーポリシー' }).pathname).toBe(
    '/privacy-policy',
  );
  act(() => login.click());
  expect(await screen.findByText('ログインに失敗しました')).toBeTruthy();
  await waitFor(() => expect(login.disabled).toBe(false));
  await commands.restrictAuthNetwork(true);
  const other = window.open('about:blank', '_blank');
  expect(other).not.toBeNull();
  try {
    await act(async () => commands.useAuthPopup());
    expect(login.disabled).toBe(true);
    expect(other!.closed).toBe(false);
  } finally {
    other?.close();
  }
  // SDKは閉じたウィンドウを検出してから8秒間、直前の認証イベントを待つ。
  await waitFor(() => expect(login.disabled).toBe(false));
  expect(auth.currentUser).toBeNull();
  expect(events()).toEqual([['event', 'login_error', { method: 'Google', reason: 'cancelled' }]]);
  const email = 'dice-' + crypto.randomUUID() + '@dicespec.test';
  await act(async () => commands.useAuthPopup(email));
  await waitFor(() => {
    expect(auth.currentUser?.email).toBe(email);
    expect(login.disabled).toBe(false);
  });
  expect(auth.currentUser?.providerData[0]!.providerId).toBe('google.com');
  expect(auth.currentUser?.displayName).toBe('探索者');
  expect(events().slice(1)).toEqual([['event', 'login', { method: 'Google' }]]);
});
