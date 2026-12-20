import { ParserError, parseDiceCommand } from './parser';

const integer = (value: number) => ({ type: 'number', value: BigInt(value) });

describe('parseDiceCommand', () => {
  test.each(['123', ' 123 ', '\t123\t'])('前後の空白を取り除いて整数を読み取る (%s)', (input) => {
    expect(parseDiceCommand(input)).toEqual(integer(123));
  });

  test('整数と比較値の桁を丸めずに読み取る', () => {
    expect(parseDiceCommand('9007199254740993 <= 0.30000000000000000001')).toEqual({
      type: 'comparing',
      expression: { type: 'number', value: BigInt('9007199254740993') },
      sign: '<=',
      target: '0.30000000000000000001',
    });
  });

  test('ダイスをパースできる', () => {
    expect(parseDiceCommand('1d6')).toEqual({
      type: 'dice',
      kind: 'normal',
      num: 1,
      faces: 6,
    });
  });

  test('Dが大文字のダイスをパースできる', () => {
    expect(parseDiceCommand('1D6')).toEqual({
      type: 'dice',
      kind: 'normal',
      num: 1,
      faces: 6,
    });
  });

  test('単純な計算式をパースできる', () => {
    expect(parseDiceCommand('1 + 2')).toEqual({
      type: 'operation',
      operator: '+',
      left: integer(1),
      right: integer(2),
    });
  });

  test('マイナスもパースできる', () => {
    expect(parseDiceCommand('1 - 2')).toEqual({
      type: 'operation',
      operator: '-',
      left: integer(1),
      right: integer(2),
    });
  });

  test('複雑な計算式をパースできる', () => {
    expect(parseDiceCommand('1 + 2 * 3')).toEqual({
      type: 'operation',
      operator: '+',
      left: integer(1),
      right: {
        type: 'operation',
        operator: '*',
        left: integer(2),
        right: integer(3),
      },
    });
  });

  test('括弧を含む計算式をパースできる', () => {
    expect(parseDiceCommand('(1 + 2) / 3')).toEqual({
      type: 'operation',
      operator: '/',
      left: {
        type: 'operation',
        operator: '+',
        left: integer(1),
        right: integer(2),
      },
      right: integer(3),
    });
  });

  test('ダイスを含む計算式をパースできる', () => {
    expect(parseDiceCommand('1 + 2d6')).toEqual({
      type: 'operation',
      operator: '+',
      left: integer(1),
      right: { type: 'dice', kind: 'normal', num: 2, faces: 6 },
    });
  });

  test('ダイスと括弧を含む計算式をパースできる', () => {
    expect(parseDiceCommand('(1 + 2d3) * 2 + 10d6')).toEqual({
      type: 'operation',
      operator: '+',
      left: {
        type: 'operation',
        operator: '*',
        left: {
          type: 'operation',
          operator: '+',
          left: integer(1),
          right: { type: 'dice', kind: 'normal', num: 2, faces: 3 },
        },
        right: integer(2),
      },
      right: { type: 'dice', kind: 'normal', num: 10, faces: 6 },
    });
  });

  test('比較式をパースできる', () => {
    expect(parseDiceCommand('1 + 2d6 >= 10')).toEqual({
      type: 'comparing',
      expression: {
        type: 'operation',
        operator: '+',
        left: integer(1),
        right: { type: 'dice', kind: 'normal', num: 2, faces: 6 },
      },
      target: '10',
      sign: '>=',
    });
  });

  test('比較対象の空値・不正値・比較演算子の重複を拒否する', () => {
    expect(() => parseDiceCommand('1d6 >= ')).toThrowError(new ParserError('Invalid target'));
    expect(() => parseDiceCommand('1d6 >= Infinity')).toThrowError(new ParserError('Invalid target'));
    expect(() => parseDiceCommand('1d6 >= 2 <= 3')).toThrowError(new ParserError('Invalid comparison'));
  });

  test('不正な計算式はパースできない', () => {
    expect(() => parseDiceCommand('1 + 1d6 + ')).toThrowError(new ParserError('Invalid expression'));

    expect(() => parseDiceCommand('1 + 2) * 3')).toThrowError(new ParserError('Invalid expression'));

    expect(() => parseDiceCommand('((2 * 2d6) + 3')).toThrowError(new ParserError('Invalid expression'));
  });
});
