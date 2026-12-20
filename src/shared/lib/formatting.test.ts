import { checkIsDarkColor } from './isDarkColor';
import { round } from './round';

test('色の明暗は輝度128から明るい色と判定し、3桁表記を各桁の繰り返しと解釈する', () => {
  expect(checkIsDarkColor('#7f7f7f')).toBe(true);
  expect(checkIsDarkColor('808080')).toBe(false);
  expect(checkIsDarkColor('#03F')).toBe(checkIsDarkColor('#0033ff'));
  expect(checkIsDarkColor('fFf')).toBe(false);
  expect(() => checkIsDarkColor('3333')).toThrow('Invalid hex value');
});
test('表示桁数で四捨五入し、負数の中点は正の方向に寄せる', () => {
  expect(round(1.2345, 3)).toBe(1.235);
  expect(round(2.5, 0)).toBe(3);
  expect(round(-1.25, 1)).toBe(-1.2);
});
