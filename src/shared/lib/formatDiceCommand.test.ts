import { formatDiceCommand } from './formatDiceCommand';

test.each([
  ['  10d100 + 2d6   ', '10D100 + 2D6'],
  ['1d', '1D'],
  ['CCB<=60 図書館', 'CCB<=60 図書館'],
  ['  1d6 day 2D6  ', '1D6 day 2D6'],
  ['1d 6', '1D 6'],
])('計測用のコマンドは前後の空白を除き、個数の直後のdだけ大文字にする (%s)', (input, expected) => {
  expect(formatDiceCommand(input)).toBe(expected);
});
