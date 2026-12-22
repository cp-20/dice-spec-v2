import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';

import { NumberField } from './common';

const Field = () => {
  const [value, setValue] = useState(2);
  return (
    <>
      <NumberField label="修正値" value={value} onChange={setValue} min={-5} max={10} />
      <output>{value}</output>
    </>
  );
};

test('ゲーム別の数値は小数部分を捨ててから上下限に収め、入力途中の空欄では結果を保つ', () => {
  render(<Field />);
  const input = screen.getByRole<HTMLInputElement>('spinbutton', { name: '修正値' });
  for (const [raw, expected] of [
    ['2.5', '2'],
    ['-2.5', '-2'],
    ['-9.9', '-5'],
    ['12', '10'],
  ]) {
    fireEvent.change(input, { target: { value: raw } });
    expect(screen.getByRole('status').textContent).toBe(expected);
    fireEvent.blur(input);
    expect(input.value).toBe(expected);
  }
  fireEvent.change(input, { target: { value: '' } });
  expect(input.value).toBe('');
  expect(screen.getByRole('status').textContent).toBe('10');
  fireEvent.blur(input);
  expect(input.value).toBe('10');
});

test('負の値が入らない欄だけ数字のキーボードを開き、マイナスが要る欄では使わない', () => {
  render(
    <>
      <NumberField label="技能値" value={50} onChange={() => {}} min={1} max={100} />
      <NumberField label="修正値" value={0} onChange={() => {}} />
      <NumberField label="補正" value={0} onChange={() => {}} min={-5} />
    </>,
  );
  expect(screen.getByRole('spinbutton', { name: '技能値' }).inputMode).toBe('numeric');
  expect(screen.getByRole('spinbutton', { name: '修正値' }).inputMode).toBe('');
  expect(screen.getByRole('spinbutton', { name: '補正' }).inputMode).toBe('');
});
