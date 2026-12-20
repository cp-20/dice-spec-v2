import { render, screen } from '@testing-library/react';

import { selectOption } from '@/test/browserActions';
import { BrowserApp } from '@/test/BrowserApp';

import { GameSystemSelect } from './GameSystemSelect';

test('ダイアログのラベルからゲームシステム名の入力欄を操作できる', async () => {
  render(
    <BrowserApp>
      <GameSystemSelect />
    </BrowserApp>,
  );
  await selectOption(
    screen.getByRole('combobox', { name: 'ゲームシステムを選択' }),
    '他ゲームシステム対応をリクエスト',
  );

  const systemLabel = screen.getByText('ゲームシステム名');
  const systemInput = screen.getByLabelText('ゲームシステム名');
  expect((systemInput as HTMLInputElement).type).toBe('text');
  expect((systemLabel as HTMLLabelElement).htmlFor).toBe(systemInput.id);
});
