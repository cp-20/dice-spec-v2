import { cleanup, render, screen } from '@testing-library/react';
import { commands } from 'vitest/browser';

import { click } from '@/test/browserActions';
import { BrowserApp } from '@/test/BrowserApp';
import { setupFirebaseIntegration } from '@/test/firebase';

import ProfilePage from './page';

const firebase = setupFirebaseIntegration();

afterEach(cleanup);

test('プロフィールの読み込みを再試行すると本人のアカウント情報を表示する', async () => {
  await firebase.seedUser({ name: '再接続した人' });
  await commands.blockScript('profile', true);
  try {
    render(
      <BrowserApp>
        <ProfilePage />
      </BrowserApp>,
    );
    expect((await screen.findByRole('alert')).textContent).toContain('プロフィールを読み込めませんでした');
    expect(screen.queryByRole('textbox', { name: '表示名' })).toBeNull();
  } finally {
    await commands.blockScript('profile', false);
  }
  await click(screen.getByRole('button', { name: '再試行' }));
  expect((await screen.findByRole<HTMLInputElement>('textbox', { name: '表示名' })).value).toBe('再接続した人');
});
