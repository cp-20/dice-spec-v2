import { fireEvent, render, screen } from '@testing-library/react';
import { atom, getDefaultStore, useAtom, useAtomValue } from 'jotai';

const text = atom('');
const Field = () => {
  const [value, setValue] = useAtom(text);
  return <input aria-label="コマンド" value={value} onChange={(event) => setValue(event.target.value)} />;
};
const shown = atom(false);
const Late = () => useAtomValue(shown) && <Field />;

test('後から表示された入力欄を見つけてすぐ操作しても、最初の入力から画面に反映する', async () => {
  render(<Late />);
  setTimeout(() => getDefaultStore().set(shown, true));
  const input = await screen.findByRole<HTMLInputElement>('textbox', { name: 'コマンド' });
  fireEvent.change(input, { target: { value: '2D1' } });
  expect(input.value).toBe('2D1');
});
